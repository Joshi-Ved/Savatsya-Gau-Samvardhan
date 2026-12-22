import express from 'express';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import Order from '../models/Order.js';
import { authenticateJWT } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler, AppError } from '../middleware/errorHandler.js';
import { markOrderPaid, broadcastOrderEvent } from '../utils/orderFulfillment.js';
import { pushToAdmins, notifyOwnerNtfy } from '../utils/push.js';
import logger from '../utils/logger.js';

const router = express.Router();

// ---------------------------------------------------------------------------
// Provider configuration (all from environment; nothing is enabled by default)
// ---------------------------------------------------------------------------
const razorpay = () => ({
  keyId: process.env.RAZORPAY_KEY_ID,
  keySecret: process.env.RAZORPAY_KEY_SECRET,
  webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET,
  enabled: !!(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
});

const paypal = () => {
  const rate = parseFloat(process.env.PAYPAL_INR_PER_USD);
  return {
    clientId: process.env.PAYPAL_CLIENT_ID,
    secret: process.env.PAYPAL_CLIENT_SECRET,
    base: process.env.PAYPAL_API_BASE || (process.env.PAYPAL_ENV === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com'),
    currency: process.env.PAYPAL_CURRENCY || 'USD',
    inrPerUnit: rate,
    // PayPal cannot settle INR for most Indian merchants, so a conversion rate is mandatory
    enabled: !!(process.env.PAYPAL_CLIENT_ID && process.env.PAYPAL_CLIENT_SECRET && rate > 0),
  };
};

const upi = () => ({
  vpa: process.env.UPI_ID && !process.env.UPI_ID.includes('your-upi-id') ? process.env.UPI_ID : null,
  name: process.env.UPI_PAYEE_NAME || 'Savatsya Gau Samvardhan',
});

const razorpayBase = () => process.env.RAZORPAY_API_BASE || 'https://api.razorpay.com';
const frontendUrl = () => (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');

async function fetchJson(url, options = {}) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(15000) });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON error body */ }
  if (!res.ok) {
    const err = new AppError(json?.error?.description || json?.message || `Payment provider error (${res.status})`, 502);
    err.providerBody = json;
    throw err;
  }
  return json;
}

const safeEqual = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/** Load an order that belongs to the caller and is still payable */
async function loadPayableOrder(orderId, userId) {
  if (!mongoose.Types.ObjectId.isValid(orderId)) throw new AppError('Invalid order id', 400);
  const order = await Order.findOne({ _id: orderId, userId });
  if (!order) throw new AppError('Order not found', 404);
  if (order.paymentStatus === 'verified') throw new AppError('This order is already paid', 409);
  if (order.status === 'cancelled') throw new AppError('This order was cancelled', 409);
  return order;
}

const orderIdSchema = z.object({ orderId: z.string().min(1) });

// GET /api/payments/config - which payment methods the storefront may offer
router.get('/config', (req, res) => {
  const rz = razorpay();
  const pp = paypal();
  const u = upi();
  res.json({
    razorpay: rz.enabled ? { enabled: true, keyId: rz.keyId } : { enabled: false },
    paypal: pp.enabled ? { enabled: true, currency: pp.currency, inrPerUnit: pp.inrPerUnit } : { enabled: false },
    upi: u.vpa ? { enabled: true, vpa: u.vpa, name: u.name } : { enabled: false },
  });
});

// ---------------------------------------------------------------------------
// Razorpay: create order -> Checkout in browser -> server verifies signature
// ---------------------------------------------------------------------------
router.post('/razorpay/create', authenticateJWT, validate(orderIdSchema), asyncHandler(async (req, res) => {
  const rz = razorpay();
  if (!rz.enabled) throw new AppError('Razorpay is not configured', 503);
  const order = await loadPayableOrder(req.body.orderId, req.user.userId);

  const rzOrder = await fetchJson(`${razorpayBase()}/v1/orders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Basic ${Buffer.from(`${rz.keyId}:${rz.keySecret}`).toString('base64')}`,
    },
    body: JSON.stringify({
      amount: Math.round(order.total * 100), // paise
      currency: 'INR',
      receipt: order.orderNumber,
      notes: { orderId: String(order._id), orderNumber: order.orderNumber },
    }),
  });

  order.paymentMethod = 'razorpay';
  order.paymentProviderOrderId = rzOrder.id;
  await order.save();

  res.json({ keyId: rz.keyId, razorpayOrderId: rzOrder.id, amount: rzOrder.amount, currency: rzOrder.currency, orderNumber: order.orderNumber });
}));

const razorpayVerifySchema = z.object({
  orderId: z.string().min(1),
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
});

router.post('/razorpay/verify', authenticateJWT, validate(razorpayVerifySchema), asyncHandler(async (req, res) => {
  const rz = razorpay();
  if (!rz.enabled) throw new AppError('Razorpay is not configured', 503);
  const { orderId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

  const order = await Order.findOne({ _id: orderId, userId: req.user.userId });
  if (!order) throw new AppError('Order not found', 404);
  // The Razorpay order must be the one we created for THIS order
  if (!order.paymentProviderOrderId || order.paymentProviderOrderId !== razorpay_order_id) {
    throw new AppError('Payment does not belong to this order', 400);
  }

  const expected = crypto.createHmac('sha256', rz.keySecret).update(`${razorpay_order_id}|${razorpay_payment_id}`).digest('hex');
  if (!safeEqual(expected, razorpay_signature)) {
    logger.warn('payments', `Razorpay signature mismatch for ${order.orderNumber}`);
    throw new AppError('Payment signature verification failed', 400);
  }

  const { order: paid } = await markOrderPaid(order._id, { transactionId: razorpay_payment_id, providerOrderId: razorpay_order_id, method: 'razorpay', app: req.app });
  res.json({ success: true, order: paid });
}));

// Razorpay webhook: safety net for customers who pay but close the tab before /verify runs.
// Configure it in the Razorpay dashboard -> https://<backend>/api/payments/razorpay/webhook
router.post('/razorpay/webhook', asyncHandler(async (req, res) => {
  const rz = razorpay();
  if (!rz.webhookSecret) return res.status(503).json({ error: 'Webhook secret not configured' });
  const signature = req.get('x-razorpay-signature');
  if (!signature || !req.rawBody) return res.status(400).json({ error: 'Missing signature' });

  const expected = crypto.createHmac('sha256', rz.webhookSecret).update(req.rawBody).digest('hex');
  if (!safeEqual(expected, signature)) return res.status(400).json({ error: 'Invalid signature' });

  const event = req.body?.event;
  const payment = req.body?.payload?.payment?.entity;
  if ((event === 'payment.captured' || event === 'order.paid') && payment?.order_id) {
    const order = await Order.findOne({ paymentProviderOrderId: payment.order_id });
    if (order && payment.amount === Math.round(order.total * 100) && payment.currency === 'INR') {
      await markOrderPaid(order._id, { transactionId: payment.id, providerOrderId: payment.order_id, method: 'razorpay', app: req.app });
    } else {
      logger.warn('payments', 'Razorpay webhook did not match an order/amount', { event, orderId: payment.order_id });
    }
  }
  res.json({ received: true });
}));

// ---------------------------------------------------------------------------
// PayPal Orders v2 (redirect flow): create -> customer approves on PayPal -> capture
// ---------------------------------------------------------------------------
async function paypalToken(pp) {
  const data = await fetchJson(`${pp.base}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${Buffer.from(`${pp.clientId}:${pp.secret}`).toString('base64')}`,
    },
    body: 'grant_type=client_credentials',
  });
  return data.access_token;
}

const paypalAmount = (pp, inr) => (inr / pp.inrPerUnit).toFixed(2);

router.post('/paypal/create', authenticateJWT, validate(orderIdSchema), asyncHandler(async (req, res) => {
  const pp = paypal();
  if (!pp.enabled) throw new AppError('PayPal is not configured', 503);
  const order = await loadPayableOrder(req.body.orderId, req.user.userId);
  const token = await paypalToken(pp);

  const ppOrder = await fetchJson(`${pp.base}/v2/checkout/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'PayPal-Request-Id': `sgs-${order._id}-${order.total}` },
    body: JSON.stringify({
      intent: 'CAPTURE',
      purchase_units: [{
        reference_id: order.orderNumber,
        custom_id: String(order._id),
        description: `Savatsya Gau Samvardhan order ${order.orderNumber}`,
        amount: { currency_code: pp.currency, value: paypalAmount(pp, order.total) },
      }],
      payment_source: {
        paypal: {
          experience_context: {
            brand_name: 'Savatsya Gau Samvardhan',
            user_action: 'PAY_NOW',
            shipping_preference: 'NO_SHIPPING',
            return_url: `${frontendUrl()}/checkout/paypal-return?orderId=${order._id}`,
            cancel_url: `${frontendUrl()}/checkout?cancelled=1`,
          },
        },
      },
    }),
  });

  const approve = (ppOrder.links || []).find((l) => l.rel === 'payer-action' || l.rel === 'approve');
  if (!approve) throw new AppError('PayPal did not return an approval link', 502);

  order.paymentMethod = 'paypal';
  order.paymentProviderOrderId = ppOrder.id;
  await order.save();
  res.json({ approveUrl: approve.href, paypalOrderId: ppOrder.id });
}));

const paypalCaptureSchema = z.object({ orderId: z.string().min(1), paypalOrderId: z.string().min(1) });

router.post('/paypal/capture', authenticateJWT, validate(paypalCaptureSchema), asyncHandler(async (req, res) => {
  const pp = paypal();
  if (!pp.enabled) throw new AppError('PayPal is not configured', 503);
  const { orderId, paypalOrderId } = req.body;

  const order = await Order.findOne({ _id: orderId, userId: req.user.userId });
  if (!order) throw new AppError('Order not found', 404);
  if (order.paymentStatus === 'verified') return res.json({ success: true, order });
  if (order.paymentProviderOrderId !== paypalOrderId) throw new AppError('Payment does not belong to this order', 400);

  const token = await paypalToken(pp);
  let result;
  try {
    result = await fetchJson(`${pp.base}/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: '{}',
    });
  } catch (err) {
    // Already captured (e.g. page refreshed): fall back to reading the order
    if (err.providerBody?.details?.some((d) => d.issue === 'ORDER_ALREADY_CAPTURED')) {
      result = await fetchJson(`${pp.base}/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}`, { headers: { Authorization: `Bearer ${token}` } });
    } else throw err;
  }

  const unit = result.purchase_units?.[0];
  const capture = unit?.payments?.captures?.[0];
  const expectedValue = paypalAmount(pp, order.total);
  const okAmount = capture && capture.amount?.currency_code === pp.currency && capture.amount?.value === expectedValue;
  if (result.status !== 'COMPLETED' || capture?.status !== 'COMPLETED' || !okAmount || unit.custom_id !== String(order._id)) {
    logger.warn('payments', `PayPal capture not valid for ${order.orderNumber}`, { status: result.status, captureStatus: capture?.status });
    throw new AppError('PayPal payment was not completed', 402);
  }

  const { order: paid } = await markOrderPaid(order._id, { transactionId: capture.id, providerOrderId: paypalOrderId, method: 'paypal', app: req.app });
  res.json({ success: true, order: paid });
}));

// ---------------------------------------------------------------------------
// Direct UPI to the shop's own VPA. NOT auto-verifiable: the customer pays in their UPI app and
// submits the 12-digit UTR; the owner confirms it against the bank statement (admin endpoint in orders.js).
// ---------------------------------------------------------------------------
const upiSubmitSchema = z.object({
  orderId: z.string().min(1),
  utr: z.string().trim().regex(/^\d{12}$/, 'UTR / transaction reference must be exactly 12 digits'),
});

router.post('/upi/submit', authenticateJWT, validate(upiSubmitSchema), asyncHandler(async (req, res) => {
  if (!upi().vpa) throw new AppError('UPI payments are not configured', 503);
  const order = await loadPayableOrder(req.body.orderId, req.user.userId);

  order.paymentMethod = 'upi';
  order.paymentStatus = 'awaiting_verification';
  order.paymentTransactionId = req.body.utr;
  try {
    await order.save();
  } catch (err) {
    if (err.code === 11000) throw new AppError('This UTR has already been used for another order', 409);
    throw err;
  }

  broadcastOrderEvent(req.app, 'order.payment_submitted', order);
  const message = `${order.orderNumber} - Rs ${order.total} - UTR ${order.paymentTransactionId}. Verify it in your bank app.`;
  pushToAdmins({ title: 'UPI payment to verify', body: message, url: '/admin/orders', tag: `upi-${order._id}` }).catch(() => {});
  notifyOwnerNtfy({ title: 'UPI payment to verify', message }).catch(() => {});

  res.json({ success: true, awaitingVerification: true, order });
}));

export default router;
