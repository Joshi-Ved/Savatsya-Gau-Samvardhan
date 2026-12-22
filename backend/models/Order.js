import mongoose from 'mongoose';
import crypto from 'crypto';

export const ORDER_STATUSES = ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'completed'];
export const PAYMENT_STATUSES = ['pending', 'awaiting_verification', 'verified', 'failed', 'refunded'];
export const PAYMENT_METHODS = ['razorpay', 'paypal', 'upi', 'cod'];

const orderItemSchema = new mongoose.Schema({
  productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  productName: { type: String, required: true },
  quantity: { type: Number, required: true, min: 1 },
  price: { type: Number, required: true, min: 0 },
}, { _id: false });

const statusHistorySchema = new mongoose.Schema({
  status: { type: String, enum: ORDER_STATUSES, required: true },
  note: String,
  at: { type: Date, default: Date.now },
}, { _id: false });

const orderSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  items: { type: [orderItemSchema], validate: (v) => v.length > 0 },
  total: { type: Number, required: true, min: 0 },
  status: { type: String, default: 'pending', enum: ORDER_STATUSES },
  statusHistory: [statusHistorySchema],

  // Payment. `paymentStatus` only becomes "verified" through server-side verification
  // (gateway signature / capture, or the owner confirming a UPI transfer) - never from client input.
  paymentMethod: { type: String, default: 'upi', enum: PAYMENT_METHODS, lowercase: true },
  paymentStatus: { type: String, default: 'pending', enum: PAYMENT_STATUSES },
  paymentTransactionId: { type: String },   // gateway payment id, or the customer's UPI UTR
  paymentProviderOrderId: { type: String }, // Razorpay order id / PayPal order id
  paidAt: { type: Date },

  shippingAddress: {
    label: String,
    street: String,
    city: String,
    state: String,
    pincode: String,
  },

  // Delivery window shown to the customer ("arrives between <from> and <to>")
  estimatedDelivery: {
    from: Date,
    to: Date,
  },
  tracking: {
    carrier: String,
    trackingNumber: String,
    url: String,
    shippedAt: Date,
    deliveredAt: Date,
  },

  stockReserved: { type: Boolean, default: false }, // stock was deducted for this order
  orderNumber: { type: String, unique: true },
}, {
  timestamps: true,
});

orderSchema.index({ userId: 1, createdAt: -1 });
orderSchema.index({ status: 1 });
orderSchema.index({ paymentProviderOrderId: 1 }, { sparse: true });
// A UPI reference (UTR) may only be claimed by one order
orderSchema.index(
  { paymentTransactionId: 1 },
  { unique: true, partialFilterExpression: { paymentMethod: 'upi', paymentTransactionId: { $type: 'string' } } },
);

orderSchema.pre('save', function () {
  if (!this.orderNumber) {
    this.orderNumber = `SGS-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  }
  if (this.isNew && this.statusHistory.length === 0) {
    this.statusHistory.push({ status: this.status, note: 'Order placed' });
  }
});

export default mongoose.model('Order', orderSchema);
