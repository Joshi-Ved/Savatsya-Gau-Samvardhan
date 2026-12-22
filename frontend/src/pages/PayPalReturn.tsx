import { useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { API_ENDPOINTS } from '@/config/api';
import { apiJson } from '@/lib/apiFetch';
import { useCart } from '@/contexts/CartContext';

/** PayPal sends the customer back here after approval; we capture the payment on the server. */
const PayPalReturn = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { clearCart } = useCart();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // StrictMode runs effects twice; capture must happen once
    started.current = true;
    const orderId = params.get('orderId');
    const paypalOrderId = params.get('token');
    if (!orderId || !paypalOrderId) { navigate('/cart', { replace: true }); return; }

    apiJson(API_ENDPOINTS.PAYMENTS.PAYPAL_CAPTURE, { method: 'POST', body: JSON.stringify({ orderId, paypalOrderId }) })
      .then(() => {
        clearCart();
        toast.success('Payment successful — order confirmed!');
        navigate(`/checkout-success?orderId=${orderId}`, { replace: true });
      })
      .catch((err) => {
        toast.error(err instanceof Error ? err.message : 'PayPal payment could not be completed');
        navigate('/checkout', { replace: true });
      });
  }, [params, navigate, clearCart]);

  return (
    <div className="section-container flex min-h-[50vh] flex-col items-center justify-center gap-3 text-center">
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
      <p className="font-medium">Confirming your PayPal payment…</p>
      <p className="text-sm text-muted-foreground">Please do not close this page.</p>
    </div>
  );
};

export default PayPalReturn;
