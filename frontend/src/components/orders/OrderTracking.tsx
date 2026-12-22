import { Check, Package, Truck, Home, ClipboardCheck, ExternalLink } from 'lucide-react';
import { Order, formatDeliveryWindow } from '@/lib/orders';
import { cn } from '@/lib/utils';

const STEPS = [
  { key: 'placed', label: 'Order placed', icon: ClipboardCheck },
  { key: 'confirmed', label: 'Payment confirmed', icon: Check },
  { key: 'shipped', label: 'Shipped', icon: Truck },
  { key: 'delivered', label: 'Delivered', icon: Home },
] as const;

function currentStep(order: Order) {
  if (order.status === 'delivered' || order.status === 'completed') return 3;
  if (order.status === 'shipped') return 2;
  if (order.paymentStatus === 'verified') return 1;
  return 0;
}

const when = (order: Order, status: string) => {
  const entry = [...(order.statusHistory || [])].reverse().find((h) => h.status === status);
  return entry ? new Date(entry.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : null;
};

/** Progress timeline + estimated delivery window + carrier tracking link */
const OrderTracking = ({ order }: { order: Order }) => {
  const step = currentStep(order);
  const window = formatDeliveryWindow(order.estimatedDelivery);
  const t = order.tracking;

  if (order.status === 'cancelled') {
    return <p className="text-sm text-destructive">This order was cancelled.</p>;
  }

  return (
    <div className="space-y-4">
      <ol className="grid grid-cols-4 gap-2" aria-label="Order progress">
        {STEPS.map((s, i) => {
          const done = i <= step && !(i === 0 && false);
          const Icon = s.icon;
          const date = i === 0 ? new Date(order.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : when(order, ['', 'confirmed', 'shipped', 'delivered'][i]);
          return (
            <li key={s.key} className="relative flex flex-col items-center text-center">
              {i > 0 && <span className={cn('absolute top-4 right-1/2 h-0.5 w-full -z-0', i <= step ? 'bg-primary' : 'bg-border')} aria-hidden />}
              <span className={cn('relative z-10 flex h-8 w-8 items-center justify-center rounded-full border-2 transition-colors', done ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground')}>
                <Icon className="h-4 w-4" />
              </span>
              <span className={cn('mt-2 text-xs font-medium leading-tight', done ? 'text-foreground' : 'text-muted-foreground')}>{s.label}</span>
              {done && date && <span className="text-[11px] text-muted-foreground">{date}</span>}
            </li>
          );
        })}
      </ol>

      {window && step < 3 && (
        <div className="flex items-start gap-3 rounded-xl border border-primary/20 bg-primary/5 p-3">
          <Package className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div>
            <p className="text-sm font-medium">Estimated delivery</p>
            <p className="text-sm text-muted-foreground">{window}</p>
          </div>
        </div>
      )}
      {order.paymentStatus === 'awaiting_verification' && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
          We have your UPI reference and are matching it with our bank account. You will be notified as soon as it is confirmed — usually within a few hours.
        </p>
      )}
      {t?.trackingNumber && (
        <div className="rounded-xl border border-border p-3 text-sm">
          <p><span className="text-muted-foreground">Carrier:</span> <strong>{t.carrier || '—'}</strong></p>
          <p><span className="text-muted-foreground">Tracking number:</span> <strong className="font-mono">{t.trackingNumber}</strong></p>
          {t.url && (
            <a href={t.url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-primary hover:underline">
              Track on carrier site <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      )}
    </div>
  );
};

export default OrderTracking;
