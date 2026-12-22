import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import Order, { ORDER_STATUSES } from '../models/Order.js';
import Product from '../models/Product.js';
import User from '../models/User.js';
import { authenticateJWT, requireAdmin } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler, AppError } from '../middleware/errorHandler.js';
import { markOrderPaid, broadcastOrderEvent } from '../utils/orderFulfillment.js';
import { notifyOrderStatus } from '../utils/orderNotifications.js';
import logger from '../utils/logger.js';

const router = express.Router();

const createOrderSchema = z.object({
  items: z.array(z.object({
    productId: z.string().min(1, 'Product ID is required'),
    quantity: z.number().int().min(1, 'Quantity must be at least 1').max(99),
  })).min(1, 'At least one item is required'),
  addressId: z.string().min(1, 'A shipping address is required'),
});

const isId = (id) => mongoose.Types.ObjectId.isValid(id);

function pagination(req, defaultLimit) {
  const page = Math.max(parseInt(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit) || defaultLimit, 1), 100);
  return { page, limit, skip: (page - 1) * limit };
}

// GET /api/orders - the signed-in customer's orders
router.get('/', authenticateJWT, asyncHandler(async (req, res) => {
  const { page, limit, skip } = pagination(req, 20);
  const filter = { userId: req.user.userId };
  const [orders, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Order.countDocuments(filter),
  ]);
  res.json({ orders, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
}));

// GET /api/orders/all - admin list
router.get('/all', authenticateJWT, requireAdmin, asyncHandler(async (req, res) => {
  const { page, limit, skip } = pagination(req, 50);
  const [orders, total] = await Promise.all([
    Order.find().sort({ createdAt: -1 }).skip(skip).limit(limit).populate('userId', 'name email phone'),
    Order.countDocuments(),
  ]);
  res.json({ orders, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
}));

// GET /api/orders/:id - one order (owner or admin), used by the tracking view
router.get('/:id', authenticateJWT, asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw new AppError('Order not found', 404);
  const filter = req.user.isAdmin ? { _id: req.params.id } : { _id: req.params.id, userId: req.user.userId };
  const order = await Order.findOne(filter);
  if (!order) throw new AppError('Order not found', 404);
  res.json({ order });
}));

// POST /api/orders - create an UNPAID order. Prices come from the database, never from the client.
// Payment is attached afterwards through /api/payments/*.
router.post('/', authenticateJWT, validate(createOrderSchema), asyncHandler(async (req, res) => {
  const userId = req.user.userId;
  const { items, addressId } = req.body;

  // Merge duplicate lines, then resolve each id as ObjectId or slug (the storefront may use either)
  const wanted = new Map();
  for (const it of items) wanted.set(it.productId, (wanted.get(it.productId) || 0) + it.quantity);
  const ids = [...wanted.keys()];
  const products = await Product.find({
    isActive: true,
    $or: [{ _id: { $in: ids.filter(isId) } }, { slug: { $in: ids } }],
  });

  const lines = [];
  const missing = [];
  const outOfStock = [];
  for (const [key, quantity] of wanted) {
    const product = products.find((p) => String(p._id) === key || p.slug === key);
    if (!product) { missing.push(key); continue; }
    if (product.stock < quantity) { outOfStock.push({ productId: key, name: product.name, available: product.stock }); continue; }
    lines.push({ productId: product._id, productName: product.name, quantity, price: product.price });
  }
  if (missing.length) return res.status(400).json({ error: 'Some products are no longer available', missingProductIds: missing });
  if (outOfStock.length) return res.status(409).json({ error: 'Some items do not have enough stock', outOfStock });

  const user = await User.findById(userId);
  const addr = user?.address?.find((a) => a.id === addressId);
  if (!addr) return res.status(400).json({ error: 'Selected shipping address was not found' });

  const total = lines.reduce((sum, l) => sum + l.price * l.quantity, 0);
  const order = await Order.create({
    userId,
    items: lines,
    total,
    status: 'pending',
    paymentStatus: 'pending',
    shippingAddress: { label: addr.label, street: addr.street, city: addr.city, state: addr.state, pincode: addr.pincode },
  });

  logger.info('orders', `Order created: ${order._id} (${order.orderNumber}), total: ${total}`);
  broadcastOrderEvent(req.app, 'order.created', order);
  res.status(201).json({ order, message: 'Order created. Complete payment to confirm it.' });
}));

// POST /api/orders/:id/cancel - customer cancels an order that has not been paid for
router.post('/:id/cancel', authenticateJWT, asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw new AppError('Order not found', 404);
  const order = await Order.findOne({ _id: req.params.id, userId: req.user.userId });
  if (!order) throw new AppError('Order not found', 404);
  if (order.paymentStatus === 'verified') throw new AppError('Paid orders can only be cancelled by the store. Please contact us.', 409);
  if (order.status === 'cancelled') return res.json({ order });
  order.status = 'cancelled';
  order.statusHistory.push({ status: 'cancelled', note: 'Cancelled by customer' });
  await order.save();
  res.json({ order });
}));

// PATCH /api/orders/:id/payment - admin confirms or rejects a manual UPI payment after checking the bank statement
const paymentActionSchema = z.object({ action: z.enum(['verify', 'reject']) });
router.patch('/:id/payment', authenticateJWT, requireAdmin, validate(paymentActionSchema), asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw new AppError('Order not found', 404);
  const order = await Order.findById(req.params.id);
  if (!order) throw new AppError('Order not found', 404);
  if (order.paymentMethod !== 'upi') throw new AppError('Only manual UPI payments are confirmed by hand', 400);

  if (req.body.action === 'verify') {
    const { order: paid } = await markOrderPaid(order._id, { method: 'upi', app: req.app });
    return res.json({ order: paid });
  }
  order.paymentStatus = 'failed';
  order.paymentTransactionId = undefined;
  await order.save();
  broadcastOrderEvent(req.app, 'order.updated', order);
  res.json({ order });
}));

// PATCH /api/orders/:id/status - admin updates fulfilment status, tracking details and delivery window
const dateField = z.coerce.date();
const statusUpdateSchema = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
  note: z.string().trim().max(300).optional(),
  tracking: z.object({
    carrier: z.string().trim().max(80).optional(),
    trackingNumber: z.string().trim().max(80).optional(),
    url: z.string().trim().url().optional().or(z.literal('')),
  }).optional(),
  estimatedDelivery: z.object({ from: dateField, to: dateField }).refine((d) => d.to >= d.from, 'End date must not be before start date').optional(),
});

router.patch('/:id/status', authenticateJWT, requireAdmin, validate(statusUpdateSchema), asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw new AppError('Order not found', 404);
  const order = await Order.findById(req.params.id);
  if (!order) throw new AppError('Order not found', 404);
  const { status, note, tracking, estimatedDelivery } = req.body;

  if (status && ['confirmed', 'processing', 'shipped', 'delivered', 'completed'].includes(status) && order.paymentStatus !== 'verified') {
    throw new AppError('This order has not been paid yet, so it cannot move forward', 409);
  }

  const previous = order.status;
  if (tracking) order.tracking = { ...(order.tracking?.toObject?.() ?? {}), ...tracking };
  if (estimatedDelivery) order.estimatedDelivery = estimatedDelivery;
  if (status && status !== previous) {
    order.status = status;
    order.statusHistory.push({ status, note });
    if (status === 'shipped') order.tracking = { ...(order.tracking?.toObject?.() ?? {}), shippedAt: new Date() };
    if (status === 'delivered') order.tracking = { ...(order.tracking?.toObject?.() ?? {}), deliveredAt: new Date() };
  }
  await order.save();

  broadcastOrderEvent(req.app, 'order.updated', order);
  if (status && status !== previous) notifyOrderStatus(order).catch(() => {});
  res.json({ order });
}));

export default router;
