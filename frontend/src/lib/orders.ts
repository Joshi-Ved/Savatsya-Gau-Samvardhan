export type OrderStatus = 'pending' | 'confirmed' | 'processing' | 'shipped' | 'delivered' | 'cancelled' | 'completed';
export type PaymentStatus = 'pending' | 'awaiting_verification' | 'verified' | 'failed' | 'refunded';

export interface OrderItem {
  productId: string;
  productName: string;
  quantity: number;
  price: number;
}

export interface Order {
  _id: string;
  orderNumber: string;
  items: OrderItem[];
  total: number;
  status: OrderStatus;
  paymentMethod: string;
  paymentStatus: PaymentStatus;
  paymentTransactionId?: string;
  paidAt?: string;
  statusHistory?: { status: OrderStatus; note?: string; at: string }[];
  estimatedDelivery?: { from?: string; to?: string };
  tracking?: { carrier?: string; trackingNumber?: string; url?: string; shippedAt?: string; deliveredAt?: string };
  shippingAddress?: { label?: string; street: string; city: string; state: string; pincode: string };
  createdAt: string;
  updatedAt: string;
  userId?: string | { name?: string; email?: string; phone?: string };
}

export const inr = (n: number) => `₹${Number(n).toLocaleString('en-IN')}`;

const dayFmt: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' };

export function formatDeliveryWindow(w?: { from?: string; to?: string }) {
  if (!w?.from || !w?.to) return null;
  const from = new Date(w.from).toLocaleDateString('en-IN', dayFmt);
  const to = new Date(w.to).toLocaleDateString('en-IN', dayFmt);
  return from === to ? from : `${from} – ${to}`;
}

export const paymentLabel = (o: Pick<Order, 'paymentMethod' | 'paymentStatus'>) => {
  const method = ({ razorpay: 'Razorpay', paypal: 'PayPal', upi: 'UPI', cod: 'Cash on delivery' } as Record<string, string>)[o.paymentMethod?.toLowerCase()] || o.paymentMethod;
  return method;
};

/** Customer-facing label combining payment + fulfilment state */
export function describeStatus(o: Pick<Order, 'status' | 'paymentStatus'>): { label: string; tone: 'warn' | 'ok' | 'info' | 'bad' } {
  if (o.status === 'cancelled') return { label: 'Cancelled', tone: 'bad' };
  if (o.paymentStatus === 'awaiting_verification') return { label: 'Verifying payment', tone: 'warn' };
  if (o.paymentStatus === 'failed') return { label: 'Payment failed', tone: 'bad' };
  if (o.paymentStatus !== 'verified') return { label: 'Awaiting payment', tone: 'warn' };
  switch (o.status) {
    case 'shipped': return { label: 'Shipped', tone: 'info' };
    case 'delivered': case 'completed': return { label: 'Delivered', tone: 'ok' };
    case 'processing': return { label: 'Packing', tone: 'info' };
    default: return { label: 'Confirmed', tone: 'ok' };
  }
}

export const toneClasses = {
  warn: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800',
  ok: 'bg-green-100 text-green-800 border-green-200 dark:bg-green-900/30 dark:text-green-300 dark:border-green-800',
  info: 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-900/30 dark:text-sky-300 dark:border-sky-800',
  bad: 'bg-red-100 text-red-800 border-red-200 dark:bg-red-900/30 dark:text-red-300 dark:border-red-800',
} as const;
