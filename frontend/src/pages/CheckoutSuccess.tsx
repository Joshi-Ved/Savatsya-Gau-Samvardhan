import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Clock, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { API_ENDPOINTS } from '@/config/api';
import { apiJson } from '@/lib/apiFetch';
import { Order, inr, paymentLabel } from '@/lib/orders';
import OrderTracking from '@/components/orders/OrderTracking';
import NotificationToggle from '@/components/NotificationToggle';

const CheckoutSuccess = () => {
  const location = useLocation();
  const [params] = useSearchParams();
  const orderId: string | undefined = params.get('orderId') || location.state?.orderId;
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState(false);

  // Always show what is actually stored in the database, not what the browser remembers
  useEffect(() => {
    if (!orderId) return;
    apiJson<{ order: Order }>(API_ENDPOINTS.ORDER(orderId)).then((r) => setOrder(r.order)).catch(() => setError(true));
  }, [orderId]);

  if (!orderId || error) {
    return (
      <div className="section-container flex min-h-[60vh] flex-col items-center justify-center text-center">
        <h1 className="mb-3 font-serif text-2xl">We could not find that order</h1>
        <p className="mb-6 text-muted-foreground">Check your order history for the latest status.</p>
        <Button asChild><Link to="/profile?tab=orders">View my orders</Link></Button>
      </div>
    );
  }
  if (!order) {
    return <div className="section-container flex min-h-[60vh] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }

  const awaiting = order.paymentStatus === 'awaiting_verification';

  return (
    <div className="section-container flex min-h-[70vh] items-center justify-center">
      <div className="w-full max-w-xl space-y-6 text-center">
        <div className={`mx-auto flex h-20 w-20 items-center justify-center rounded-full ${awaiting ? 'bg-amber-100 text-amber-600' : 'bg-green-100 text-green-600'}`}>
          {awaiting ? <Clock className="h-10 w-10" /> : <CheckCircle2 className="h-10 w-10" />}
        </div>

        <div>
          <h1 className="font-serif text-3xl font-medium">{awaiting ? 'Payment reference received' : 'Thank you for your order!'}</h1>
          <p className="mt-2 text-muted-foreground">
            {awaiting
              ? 'Your order is reserved. We will confirm it as soon as we see your UPI payment in our bank account, and notify you.'
              : 'Your payment is confirmed. A confirmation has been sent to your email.'}
          </p>
        </div>

        <div className="space-y-5 rounded-2xl border border-border bg-card p-6 text-left shadow-sm">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-muted-foreground">Order number</dt><dd className="font-mono font-medium">{order.orderNumber}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Total</dt><dd className="font-medium">{inr(order.total)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Payment</dt><dd>{paymentLabel(order)}{awaiting ? ' (verifying)' : ''}</dd></div>
            {order.shippingAddress && (
              <div className="flex justify-between gap-6"><dt className="text-muted-foreground">Shipping to</dt><dd className="text-right">{order.shippingAddress.street}, {order.shippingAddress.city} – {order.shippingAddress.pincode}</dd></div>
            )}
          </dl>
          <OrderTracking order={order} />
        </div>

        <div className="flex flex-col items-center gap-3">
          <NotificationToggle />
          <div className="flex flex-col justify-center gap-3 sm:flex-row">
            <Button asChild><Link to="/products">Continue shopping</Link></Button>
            <Button asChild variant="outline"><Link to="/profile?tab=orders">View my orders</Link></Button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CheckoutSuccess;
