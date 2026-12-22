import { useEffect, useState } from 'react';
import { Bell, BellOff, BellRing } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { disablePush, enablePush, getPushState, PushState } from '@/lib/push';

/** Opt in/out of order notifications on this device */
const NotificationToggle = ({ className = '' }: { className?: string }) => {
  const [state, setState] = useState<PushState>('off');
  const [busy, setBusy] = useState(false);

  useEffect(() => { getPushState().then(setState); }, []);

  if (state === 'unsupported') return null;

  const toggle = async () => {
    setBusy(true);
    try {
      if (state === 'on') {
        await disablePush();
        setState('off');
        toast.success('Notifications turned off on this device');
      } else {
        const next = await enablePush();
        setState(next);
        if (next === 'on') toast.success('You will be notified about your orders on this device');
        else if (next === 'denied') toast.error('Notifications are blocked in your browser settings');
        else if (next === 'unconfigured') toast.info('Push notifications are not set up on the server yet');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not change notification settings');
    } finally {
      setBusy(false);
    }
  };

  const Icon = state === 'on' ? BellRing : state === 'denied' ? BellOff : Bell;
  return (
    <Button type="button" variant="outline" size="sm" onClick={toggle} disabled={busy || state === 'denied'} className={className}>
      <Icon className="h-4 w-4" />
      {state === 'on' ? 'Order alerts on' : state === 'denied' ? 'Alerts blocked in browser' : 'Get order alerts on this device'}
    </Button>
  );
};

export default NotificationToggle;
