import Order from '../models/Order.js';
import Product from '../models/Product.js';
import { computeDeliveryWindow } from './deliveryWindow.js';
import { notifyOrderPaid } from './orderNotifications.js';
import logger from './logger.js';

/** Minimal, PII-free event for the (unauthenticated) websocket feed */
export function broadcastOrderEvent(app, type, order) {
  try {
    const broadcast = app?.locals?.broadcast;
    if (typeof broadcast === 'function') {
      broadcast({
        type,
        data: { _id: order._id, orderNumber: order.orderNumber, total: order.total, status: order.status, paymentStatus: order.paymentStatus, createdAt: order.createdAt },
      });
    }
  } catch (err) {
    logger.warn('orders', `Failed to broadcast ${type}`, { error: err?.message });
  }
}

/**
 * Mark an order as paid. Idempotent and race-safe: the conditional update means only the first
 * caller (client verify call or gateway webhook, whichever lands first) performs the transition
 * and triggers notifications.
 * @returns {{order, alreadyPaid:boolean}}
 */
export async function markOrderPaid(orderId, { transactionId, providerOrderId, method, app } = {}) {
  const now = new Date();
  const set = {
    paymentStatus: 'verified',
    paidAt: now,
    status: 'confirmed',
    estimatedDelivery: computeDeliveryWindow(now),
  };
  if (transactionId) set.paymentTransactionId = transactionId;
  if (providerOrderId) set.paymentProviderOrderId = providerOrderId;
  if (method) set.paymentMethod = method;

  const order = await Order.findOneAndUpdate(
    { _id: orderId, paymentStatus: { $ne: 'verified' }, status: { $ne: 'cancelled' } },
    { $set: set, $push: { statusHistory: { status: 'confirmed', note: 'Payment verified', at: now } } },
    { returnDocument: 'after' },
  );

  if (!order) {
    const existing = await Order.findById(orderId);
    return { order: existing, alreadyPaid: existing?.paymentStatus === 'verified' };
  }

  // Deduct stock (never blocks a paid order; the owner is warned if stock ran short)
  for (const item of order.items) {
    const r = await Product.updateOne({ _id: item.productId, stock: { $gte: item.quantity } }, { $inc: { stock: -item.quantity } });
    if (r.modifiedCount === 0) logger.warn('orders', `Insufficient stock while fulfilling ${order.orderNumber}`, { productId: String(item.productId) });
  }
  await Order.updateOne({ _id: order._id }, { $set: { stockReserved: true } });

  logger.info('orders', `Order ${order.orderNumber} paid via ${order.paymentMethod}`);
  broadcastOrderEvent(app, 'order.paid', order);
  // Fire-and-forget; failures are logged inside
  notifyOrderPaid(order).catch(() => {});
  return { order, alreadyPaid: false };
}
