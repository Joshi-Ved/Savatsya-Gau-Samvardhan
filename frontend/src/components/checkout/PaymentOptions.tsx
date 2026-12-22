import { useEffect, useState } from 'react';
import QRCode from 'react-qr-code';
import { CreditCard, Landmark, Smartphone, Copy, Loader2, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { API_ENDPOINTS } from '@/config/api';
import { apiJson } from '@/lib/apiFetch';
import { Order, inr } from '@/lib/orders';
import { cn } from '@/lib/utils';

type Config = {
  razorpay: { enabled: boolean; keyId?: string };
  paypal: { enabled: boolean; currency?: string; inrPerUnit?: number };
  upi: { enabled: boolean; vpa?: string; name?: string };
};

type Method = 'razorpay' | 'paypal' | 'upi';

interface Props {
  order: Pick<Order, '_id' | 'orderNumber' | 'total'>;
  /** Payment confirmed by the server (Razorpay/PayPal) */
  onPaid: (order: Order) => void;
  /** UPI reference submitted; the owner still has to confirm it */
  onAwaitingVerification: (order: Order) => void;
}

declare global {
  interface Window { Razorpay?: new (opts: Record<string, unknown>) => { open: () => void; on: (e: string, cb: (r: any) => void) => void } }
}

const loadRazorpay = () => new Promise<boolean>((resolve) => {
  if (window.Razorpay) return resolve(true);
  const script = document.createElement('script');
  script.src = 'https://checkout.razorpay.com/v1/checkout.js';
  script.onload = () => resolve(true);
  script.onerror = () => resolve(false);
  document.body.appendChild(script);
});

const PaymentOptions = ({ order, onPaid, onAwaitingVerification }: Props) => {
  const [config, setConfig] = useState<Config | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [method, setMethod] = useState<Method | null>(null);
  const [busy, setBusy] = useState(false);
  const [utr, setUtr] = useState('');

  useEffect(() => {
    apiJson<Config>(API_ENDPOINTS.PAYMENTS.CONFIG)
      .then((c) => {
        setConfig(c);
        setMethod(c.razorpay.enabled ? 'razorpay' : c.upi.enabled ? 'upi' : c.paypal.enabled ? 'paypal' : null);
      })
      .catch(() => setLoadError(true));
  }, []);

  const fail = (err: unknown, fallback: string) => toast.error(err instanceof Error ? err.message : fallback);

  const payWithRazorpay = async () => {
    setBusy(true);
    try {
      if (!(await loadRazorpay())) throw new Error('Could not load Razorpay. Check your connection and try again.');
      const created = await apiJson<{ keyId: string; razorpayOrderId: string; amount: number; currency: string }>(
        API_ENDPOINTS.PAYMENTS.RAZORPAY_CREATE, { method: 'POST', body: JSON.stringify({ orderId: order._id }) });

      const rz = new window.Razorpay!({
        key: created.keyId,
        order_id: created.razorpayOrderId,
        amount: created.amount,
        currency: created.currency,
        name: 'Savatsya Gau Samvardhan',
        description: `Order ${order.orderNumber}`,
        theme: { color: '#8B6e4F' },
        modal: { ondismiss: () => setBusy(false) },
        handler: async (response: Record<string, string>) => {
          try {
            const verified = await apiJson<{ order: Order }>(API_ENDPOINTS.PAYMENTS.RAZORPAY_VERIFY, {
              method: 'POST', body: JSON.stringify({ orderId: order._id, ...response }),
            });
            onPaid(verified.order);
          } catch (err) {
            // Money may have moved: the gateway webhook will still confirm the order server-side
            fail(err, 'We could not confirm your payment yet. If money was deducted your order will be confirmed automatically.');
            setBusy(false);
          }
        },
      });
      rz.on('payment.failed', (r) => { toast.error(r?.error?.description || 'Payment failed. Please try again.'); setBusy(false); });
      rz.open();
    } catch (err) {
      fail(err, 'Could not start the payment');
      setBusy(false);
    }
  };

  const payWithPayPal = async () => {
    setBusy(true);
    try {
      const { approveUrl } = await apiJson<{ approveUrl: string }>(API_ENDPOINTS.PAYMENTS.PAYPAL_CREATE, { method: 'POST', body: JSON.stringify({ orderId: order._id }) });
      window.location.assign(approveUrl); // returns to /checkout/paypal-return
    } catch (err) {
      fail(err, 'Could not start PayPal');
      setBusy(false);
    }
  };

  const submitUtr = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiJson<{ order: Order }>(API_ENDPOINTS.PAYMENTS.UPI_SUBMIT, { method: 'POST', body: JSON.stringify({ orderId: order._id, utr: utr.trim() }) });
      onAwaitingVerification(res.order);
    } catch (err) {
      fail(err, 'Could not submit your payment reference');
      setBusy(false);
    }
  };

  if (loadError) return <p className="text-sm text-destructive">Could not load payment options. Please refresh the page.</p>;
  if (!config) return <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading payment options…</div>;
  if (!method) return <p className="text-sm text-destructive">No payment method is available right now. Please contact us to place your order.</p>;

  const upiLink = config.upi.vpa
    ? `upi://pay?pa=${encodeURIComponent(config.upi.vpa)}&pn=${encodeURIComponent(config.upi.name || 'Savatsya Gau Samvardhan')}&am=${order.total.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Order ${order.orderNumber}`)}&tr=${encodeURIComponent(order.orderNumber)}`
    : '';

  const options: { id: Method; enabled: boolean; icon: typeof CreditCard; title: string; hint: string }[] = [
    { id: 'razorpay', enabled: config.razorpay.enabled, icon: CreditCard, title: 'UPI, cards, netbanking & wallets', hint: 'Instant confirmation via Razorpay' },
    { id: 'upi', enabled: config.upi.enabled, icon: Smartphone, title: 'Pay directly via UPI', hint: 'Scan the QR / open your UPI app, then enter the reference' },
    { id: 'paypal', enabled: config.paypal.enabled, icon: Landmark, title: 'PayPal', hint: config.paypal.currency ? `Charged in ${config.paypal.currency}` : 'International cards & PayPal balance' },
  ];

  return (
    <div className="space-y-5">
      <div role="radiogroup" aria-label="Payment method" className="grid gap-3">
        {options.filter((o) => o.enabled).map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={method === o.id}
            onClick={() => setMethod(o.id)}
            className={cn(
              'flex items-center gap-4 rounded-xl border p-4 text-left transition-colors',
              method === o.id ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border hover:bg-muted/50',
            )}
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><o.icon className="h-5 w-5" /></span>
            <span>
              <span className="block font-medium">{o.title}</span>
              <span className="block text-sm text-muted-foreground">{o.hint}</span>
            </span>
          </button>
        ))}
      </div>

      {method === 'razorpay' && (
        <Button size="lg" className="w-full" onClick={payWithRazorpay} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : <ShieldCheck />} Pay {inr(order.total)} securely
        </Button>
      )}

      {method === 'paypal' && (
        <div className="space-y-2">
          {config.paypal.inrPerUnit && (
            <p className="text-sm text-muted-foreground">
              PayPal charges in {config.paypal.currency}: about {config.paypal.currency} {(order.total / config.paypal.inrPerUnit).toFixed(2)} for {inr(order.total)}.
            </p>
          )}
          <Button size="lg" className="w-full" onClick={payWithPayPal} disabled={busy}>
            {busy && <Loader2 className="animate-spin" />} Continue to PayPal
          </Button>
        </div>
      )}

      {method === 'upi' && (
        <div className="space-y-5 rounded-xl border border-border bg-card p-4">
          <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
            <div className="rounded-xl bg-white p-3 shadow-sm"><QRCode value={upiLink} size={168} level="M" /></div>
            <div className="space-y-2 text-sm">
              <p className="text-base font-medium">Pay {inr(order.total)} to {config.upi.name}</p>
              <p className="flex items-center gap-2 text-muted-foreground">
                UPI ID: <code className="rounded bg-muted px-1.5 py-0.5 text-foreground">{config.upi.vpa}</code>
                <button type="button" aria-label="Copy UPI ID" className="text-primary" onClick={() => { void navigator.clipboard?.writeText(config.upi.vpa!); toast.success('UPI ID copied'); }}><Copy className="h-4 w-4" /></button>
              </p>
              <a href={upiLink} className="inline-block rounded-lg bg-primary px-4 py-2 font-medium text-primary-foreground md:hidden">Open UPI app</a>
              <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                <li>Keep the amount exactly {inr(order.total)}.</li>
                <li>Note: our order number <strong className="text-foreground">{order.orderNumber}</strong> is added as the payment note.</li>
              </ul>
            </div>
          </div>

          <form onSubmit={submitUtr} className="space-y-2 border-t border-border pt-4">
            <Label htmlFor="utr">After paying, enter the 12-digit UPI reference (UTR)</Label>
            <Input id="utr" inputMode="numeric" pattern="\d{12}" maxLength={12} placeholder="e.g. 412345678901" value={utr} onChange={(e) => setUtr(e.target.value.replace(/\D/g, ''))} required />
            <p className="text-xs text-muted-foreground">
              Found in your UPI app under the payment details as “UPI Ref No.” / “UTR”. We match it with our bank account and confirm your order — this is done by a person, so it can take a few hours.
            </p>
            <Button type="submit" size="lg" className="w-full" disabled={busy || utr.length !== 12}>
              {busy && <Loader2 className="animate-spin" />} I have paid — submit reference
            </Button>
          </form>
        </div>
      )}
    </div>
  );
};

export default PaymentOptions;
