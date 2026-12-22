import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useCart } from '@/contexts/CartContext';
import { useAuth } from '@/contexts/AuthContext';
import AddressSelection from '@/components/checkout/AddressSelection';
import OrderSummary from '@/components/checkout/OrderSummary';
import PaymentOptions from '@/components/checkout/PaymentOptions';
import { Button } from '@/components/ui/button';
import AnimatedPage from '@/components/ui/AnimatedPage';
import { API_ENDPOINTS } from '@/config/api';
import { apiFetch, apiJson } from '@/lib/apiFetch';
import type { Order } from '@/lib/orders';

const Checkout = () => {
  const { items, clearCart } = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const [step, setStep] = useState<'address' | 'payment'>('address');
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [creating, setCreating] = useState(false);
  const finished = useRef(false);
  // Remember what the pending order was created for, so going back and forth never creates duplicates
  const orderSignature = useRef('');

  useEffect(() => {
    if (params.get('cancelled')) toast.info('PayPal payment was cancelled. You can choose another method.');
  }, [params]);

  useEffect(() => {
    if (items.length === 0 && !finished.current) navigate('/cart');
  }, [items, navigate]);

  useEffect(() => {
    if (user?.address?.length && !selectedAddressId) {
      setSelectedAddressId((user.address.find((a) => a.isDefault) || user.address[0]).id);
    }
  }, [user, selectedAddressId]);

  const signature = JSON.stringify([selectedAddressId, items.map((i) => [i.product.id, i.quantity])]);

  const handleProceedToPayment = async () => {
    if (!selectedAddressId) return toast.error('Please select a shipping address');
    if (order && orderSignature.current === signature) return setStep('payment');

    setCreating(true);
    try {
      // The cart changed since the last attempt: drop the stale unpaid order first
      if (order) await apiFetch(API_ENDPOINTS.ORDER_CANCEL(order._id), { method: 'POST' }).catch(() => undefined);
      const res = await apiJson<{ order: Order }>(API_ENDPOINTS.ORDERS, {
        method: 'POST',
        // Only ids and quantities are sent: the server prices the order from the database
        body: JSON.stringify({ items: items.map((i) => ({ productId: i.product.id, quantity: i.quantity })), addressId: selectedAddressId }),
      });
      orderSignature.current = signature;
      setOrder(res.order);
      setStep('payment');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not create your order');
    } finally {
      setCreating(false);
    }
  };

  const complete = (placed: Order, awaiting = false) => {
    finished.current = true;
    clearCart();
    toast.success(awaiting ? 'Payment reference received' : 'Payment successful — order confirmed!');
    navigate(`/checkout-success?orderId=${placed._id}`, { state: { orderId: placed._id }, replace: true });
  };

  return (
    <AnimatedPage>
      <div className="section-container py-8">
        <h1 className="mb-8 font-serif text-3xl text-foreground">Checkout</h1>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          <div className="space-y-8 lg:col-span-2">
            {step === 'address' || !order ? (
              <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
                <AddressSelection selectedAddressId={selectedAddressId} onSelectAddress={setSelectedAddressId} />
                <div className="mt-6 flex justify-end">
                  <Button onClick={handleProceedToPayment} size="lg" disabled={creating}>
                    {creating && <Loader2 className="animate-spin" />} Proceed to Payment
                  </Button>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
                <div className="mb-6 flex items-center justify-between">
                  <div>
                    <h2 className="font-serif text-xl font-medium">Payment</h2>
                    <p className="text-sm text-muted-foreground">Order {order.orderNumber}</p>
                  </div>
                  <Button variant="ghost" onClick={() => setStep('address')}>Change address / cart</Button>
                </div>
                <PaymentOptions
                  order={order}
                  onPaid={(o) => complete(o)}
                  onAwaitingVerification={(o) => complete(o, true)}
                />
              </div>
            )}
          </div>

          <div className="lg:col-span-1">
            <div className="sticky top-24">
              <OrderSummary />
            </div>
          </div>
        </div>
      </div>
    </AnimatedPage>
  );
};

export default Checkout;
