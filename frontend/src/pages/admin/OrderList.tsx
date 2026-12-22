import { useCallback, useEffect, useState } from 'react';
import { Search, RefreshCw, Check, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { API_ENDPOINTS } from '@/config/api';
import { apiJson } from '@/lib/apiFetch';
import { Order, OrderStatus, describeStatus, inr, paymentLabel, toneClasses } from '@/lib/orders';
import { cn } from '@/lib/utils';

const STATUSES: OrderStatus[] = ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'];
const toDateInput = (d?: string) => (d ? new Date(d).toISOString().slice(0, 10) : '');

const OrderList = () => {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [editing, setEditing] = useState<Order | null>(null);
  const [form, setForm] = useState({ status: 'pending' as OrderStatus, carrier: '', trackingNumber: '', url: '', from: '', to: '', note: '' });
  const [saving, setSaving] = useState(false);

  const fetchOrders = useCallback(async (silent = false) => {
    try {
      // The API answers { orders, pagination }
      const data = await apiJson<{ orders: Order[] }>(`${API_ENDPOINTS.ORDERS}/all?limit=100`);
      setOrders(data.orders || []);
    } catch (error) {
      if (!silent) toast.error(error instanceof Error ? error.message : 'Failed to load orders');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchOrders();
    // New orders / payments arrive over the websocket: refresh the list when one does
    const onMessage = (e: Event) => {
      const type = (e as CustomEvent).detail?.type;
      if (typeof type === 'string' && type.startsWith('order.')) void fetchOrders(true);
    };
    window.addEventListener('ws:message', onMessage);
    let socket: { close: () => void } | undefined;
    import('@/lib/socket').then((m) => { socket = m.createSocket(); });
    const timer = setInterval(() => void fetchOrders(true), 60_000);
    return () => { window.removeEventListener('ws:message', onMessage); clearInterval(timer); socket?.close(); };
  }, [fetchOrders]);

  const customer = (o: Order) => (typeof o.userId === 'object' && o.userId ? o.userId : {});

  const filtered = orders.filter((o) => {
    const q = searchTerm.toLowerCase();
    const c = customer(o);
    const matchesSearch = !q || o.orderNumber?.toLowerCase().includes(q) || c.name?.toLowerCase().includes(q) || c.email?.toLowerCase().includes(q) || o.paymentTransactionId?.includes(q);
    const matchesStatus = statusFilter === 'all'
      || (statusFilter === 'verify' ? o.paymentStatus === 'awaiting_verification' : o.status === statusFilter);
    return matchesSearch && matchesStatus;
  });

  const replace = (updated: Order) => setOrders((prev) => prev.map((o) => (o._id === updated._id ? { ...o, ...updated, userId: o.userId } : o)));

  const decidePayment = async (order: Order, action: 'verify' | 'reject') => {
    try {
      const res = await apiJson<{ order: Order }>(API_ENDPOINTS.ORDER_PAYMENT(order._id), { method: 'PATCH', body: JSON.stringify({ action }) });
      replace(res.order);
      toast.success(action === 'verify' ? `Payment confirmed — customer notified (${order.orderNumber})` : 'Payment rejected');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update the payment');
    }
  };

  const openEditor = (o: Order) => {
    setEditing(o);
    setForm({
      status: o.status,
      carrier: o.tracking?.carrier || '',
      trackingNumber: o.tracking?.trackingNumber || '',
      url: o.tracking?.url || '',
      from: toDateInput(o.estimatedDelivery?.from),
      to: toDateInput(o.estimatedDelivery?.to),
      note: '',
    });
  };

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      const body: Record<string, unknown> = { status: form.status };
      if (form.note) body.note = form.note;
      if (form.carrier || form.trackingNumber || form.url) body.tracking = { carrier: form.carrier, trackingNumber: form.trackingNumber, url: form.url };
      if (form.from && form.to) body.estimatedDelivery = { from: form.from, to: form.to };
      const res = await apiJson<{ order: Order }>(API_ENDPOINTS.ORDER_STATUS(editing._id), { method: 'PATCH', body: JSON.stringify(body) });
      replace(res.order);
      toast.success('Order updated');
      setEditing(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update the order');
    } finally {
      setSaving(false);
    }
  };

  const StatusBadge = ({ o }: { o: Order }) => {
    const s = describeStatus(o);
    return <span className={cn('rounded-full border px-2 py-1 text-xs font-medium', toneClasses[s.tone])}>{s.label}</span>;
  };

  const Actions = ({ o }: { o: Order }) => (
    <div className="flex flex-wrap justify-end gap-2">
      {o.paymentStatus === 'awaiting_verification' && (
        <>
          <Button size="sm" onClick={() => decidePayment(o, 'verify')}><Check className="h-4 w-4" />Payment received</Button>
          <Button size="sm" variant="outline" onClick={() => decidePayment(o, 'reject')}><X className="h-4 w-4" />Not found</Button>
        </>
      )}
      <Button size="sm" variant="outline" onClick={() => openEditor(o)}>Manage</Button>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="font-serif text-3xl font-bold">Orders</h1>
        <Button variant="outline" size="sm" onClick={() => fetchOrders()}><RefreshCw className="h-4 w-4" />Refresh</Button>
      </div>

      <div className="flex flex-col gap-4 md:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Search by order #, name, email or UTR…" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="pl-10" />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full md:w-[220px]"><SelectValue placeholder="Filter" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All orders</SelectItem>
            <SelectItem value="verify">UPI payments to verify</SelectItem>
            {STATUSES.map((s) => <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {/* Mobile */}
      <div className="space-y-4 md:hidden">
        {loading ? <p className="py-8 text-center text-muted-foreground">Loading…</p>
          : filtered.length === 0 ? <p className="py-8 text-center text-muted-foreground">No orders found</p>
          : filtered.map((o) => (
            <div key={o._id} className="space-y-3 rounded-xl border border-border bg-card p-4 shadow-sm">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-medium">#{o.orderNumber}</p>
                  <p className="text-sm text-muted-foreground">{customer(o).name || customer(o).email || 'Unknown'}</p>
                </div>
                <StatusBadge o={o} />
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">{new Date(o.createdAt).toLocaleDateString('en-IN')} · {paymentLabel(o)}{o.paymentTransactionId ? ` · UTR ${o.paymentTransactionId}` : ''}</span>
                <span className="font-semibold">{inr(o.total)}</span>
              </div>
              <Actions o={o} />
            </div>
          ))}
      </div>

      {/* Desktop */}
      <div className="hidden overflow-hidden rounded-xl border border-border bg-card shadow-sm md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Order #</TableHead><TableHead>Customer</TableHead><TableHead>Date</TableHead>
              <TableHead>Total</TableHead><TableHead>Payment</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? <TableRow><TableCell colSpan={7} className="py-8 text-center">Loading…</TableCell></TableRow>
              : filtered.length === 0 ? <TableRow><TableCell colSpan={7} className="py-8 text-center">No orders found</TableCell></TableRow>
              : filtered.map((o) => (
                <TableRow key={o._id}>
                  <TableCell className="font-medium">{o.orderNumber}</TableCell>
                  <TableCell>
                    <div className="flex flex-col"><span className="font-medium">{customer(o).name || 'Unknown'}</span><span className="text-xs text-muted-foreground">{customer(o).email}</span></div>
                  </TableCell>
                  <TableCell>{new Date(o.createdAt).toLocaleDateString('en-IN')}</TableCell>
                  <TableCell>{inr(o.total)}</TableCell>
                  <TableCell className="text-sm">{paymentLabel(o)}{o.paymentTransactionId && <span className="block font-mono text-xs text-muted-foreground">{o.paymentTransactionId}</span>}</TableCell>
                  <TableCell><StatusBadge o={o} /></TableCell>
                  <TableCell><Actions o={o} /></TableCell>
                </TableRow>
              ))}
          </TableBody>
        </Table>
      </div>

      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Manage order {editing?.orderNumber}</DialogTitle>
            <DialogDescription>Changing the status to shipped, delivered or cancelled notifies the customer.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label>Status</Label>
              <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v as OrderStatus })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{STATUSES.map((s) => <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2"><Label htmlFor="carrier">Carrier</Label><Input id="carrier" value={form.carrier} onChange={(e) => setForm({ ...form, carrier: e.target.value })} placeholder="India Post, Delhivery…" /></div>
              <div className="grid gap-2"><Label htmlFor="tn">Tracking number</Label><Input id="tn" value={form.trackingNumber} onChange={(e) => setForm({ ...form, trackingNumber: e.target.value })} /></div>
            </div>
            <div className="grid gap-2"><Label htmlFor="turl">Tracking link (optional)</Label><Input id="turl" type="url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://…" /></div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2"><Label htmlFor="from">Delivery from</Label><Input id="from" type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} /></div>
              <div className="grid gap-2"><Label htmlFor="to">Delivery by</Label><Input id="to" type="date" min={form.from} value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} /></div>
            </div>
            <div className="grid gap-2"><Label htmlFor="note">Note (shown in history)</Label><Input id="note" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default OrderList;
