import { useCallback, useEffect, useState } from 'react';
import { Package, Calendar, ChevronDown, RefreshCw } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Link } from 'react-router-dom';
import { API_ENDPOINTS } from '@/config/api';
import { apiJson } from '@/lib/apiFetch';
import { Order, describeStatus, inr, paymentLabel, toneClasses } from '@/lib/orders';
import OrderTracking from '@/components/orders/OrderTracking';
import NotificationToggle from '@/components/NotificationToggle';
import { cn } from '@/lib/utils';

const OrderHistory = () => {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const fetchOrders = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await apiJson<{ orders: Order[] }>(`${API_ENDPOINTS.ORDERS}?limit=50`);
      setOrders(data.orders || []);
      setError(null);
    } catch (err) {
      if (!silent) setError(err instanceof Error ? err.message : 'Failed to load orders');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchOrders();
    // Orders change while the page is open (payment confirmed, shipped): refresh when the tab regains focus and every minute
    const onFocus = () => { void fetchOrders(true); };
    window.addEventListener('focus', onFocus);
    const timer = setInterval(onFocus, 60_000);
    return () => { window.removeEventListener('focus', onFocus); clearInterval(timer); };
  }, [fetchOrders]);

  const header = (
    <CardHeader>
      <CardTitle className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-center"><Package className="mr-2 h-5 w-5" />Order History{orders.length > 0 && ` (${orders.length})`}</span>
        <span className="flex gap-2">
          <NotificationToggle />
          <Button onClick={() => fetchOrders()} variant="outline" size="sm"><RefreshCw className="h-4 w-4" />Refresh</Button>
        </span>
      </CardTitle>
    </CardHeader>
  );

  if (loading) {
    return (
      <Card>{header}
        <CardContent><div className="space-y-3">{[0, 1].map((i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-muted" />)}</div></CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card>{header}
        <CardContent className="py-12 text-center">
          <p className="mb-4 text-muted-foreground">{error}</p>
          <Button onClick={() => fetchOrders()} variant="outline">Try again</Button>
        </CardContent>
      </Card>
    );
  }

  if (orders.length === 0) {
    return (
      <Card>{header}
        <CardContent className="py-12 text-center">
          <Package className="mx-auto mb-4 h-14 w-14 text-muted-foreground" />
          <h3 className="mb-2 text-lg font-medium">No orders yet</h3>
          <p className="mb-6 text-muted-foreground">Your orders will show up here once you place one.</p>
          <Button asChild><Link to="/products">Start shopping</Link></Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>{header}
      <CardContent className="space-y-3">
        {orders.map((order) => {
          const status = describeStatus(order);
          const isOpen = open === order._id;
          return (
            <div key={order._id} className="rounded-xl border border-border bg-card transition-shadow hover:shadow-sm">
              <button
                type="button"
                onClick={() => setOpen(isOpen ? null : order._id)}
                aria-expanded={isOpen}
                className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left"
              >
                <div>
                  <h3 className="font-semibold">Order {order.orderNumber}</h3>
                  <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                    <span className="flex items-center"><Calendar className="mr-1 h-3.5 w-3.5" />{new Date(order.createdAt).toLocaleDateString('en-IN')}</span>
                    <span>{inr(order.total)}</span>
                    <span>{paymentLabel(order)}</span>
                  </p>
                </div>
                <span className="flex items-center gap-3">
                  <span className={cn('rounded-full border px-2.5 py-1 text-xs font-medium', toneClasses[status.tone])}>{status.label}</span>
                  <ChevronDown className={cn('h-4 w-4 text-muted-foreground transition-transform', isOpen && 'rotate-180')} />
                </span>
              </button>

              {isOpen && (
                <div className="space-y-5 border-t border-border p-4">
                  <OrderTracking order={order} />
                  <div className="space-y-2">
                    {order.items.map((item, i) => (
                      <div key={i} className="flex items-center justify-between rounded-lg bg-muted/50 px-3 py-2 text-sm">
                        <span>{item.productName} <span className="text-muted-foreground">× {item.quantity}</span></span>
                        <span className="font-medium">{inr(item.price * item.quantity)}</span>
                      </div>
                    ))}
                    <div className="flex justify-between px-3 pt-1 font-semibold"><span>Total</span><span>{inr(order.total)}</span></div>
                  </div>
                  {order.shippingAddress && (
                    <p className="text-sm text-muted-foreground">
                      <strong className="text-foreground">Ship to:</strong> {order.shippingAddress.street}, {order.shippingAddress.city}, {order.shippingAddress.state} – {order.shippingAddress.pincode}
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
};

export default OrderHistory;
