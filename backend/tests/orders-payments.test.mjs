import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { startBackend, startMockGateways } from './helpers.mjs';
import { computeDeliveryWindow, addBusinessDays } from '../utils/deliveryWindow.js';

let be, gw, userToken, adminToken, addressId;
const RZ_SECRET = 'rz_secret';
const WEBHOOK_SECRET = 'wh_secret';

async function register(email, name) {
  await be.api('POST', '/auth/register', { email, password: 'secret12', name });
  return (await be.api('POST', '/auth/login', { email, password: 'secret12' })).data.accessToken;
}

const newOrder = async (items = [{ productId: 'ghee-1', quantity: 1 }], token = userToken) =>
  (await be.api('POST', '/orders', { items, addressId }, token)).data.order;

before(async () => {
  gw = await startMockGateways();
  be = await startBackend({
    UPI_ID: 'shop@upi',
    RAZORPAY_KEY_ID: 'rzp_test_x', RAZORPAY_KEY_SECRET: RZ_SECRET, RAZORPAY_WEBHOOK_SECRET: WEBHOOK_SECRET, RAZORPAY_API_BASE: gw.url,
    PAYPAL_CLIENT_ID: 'pp', PAYPAL_CLIENT_SECRET: 'pps', PAYPAL_API_BASE: gw.url, PAYPAL_INR_PER_USD: '100',
  });
  userToken = await register('buyer@example.com', 'Buyer');
  await be.api('POST', '/user/addresses', { id: 'addr_test1', label: 'Home', street: '1 Main Rd', city: 'Pune', state: 'MH', pincode: '411001' }, userToken);
  addressId = 'addr_test1';

  await register('owner@example.com', 'Owner');
  await mongoose.connect(be.mongoUri);
  await mongoose.connection.collection('users').updateOne({ email: 'owner@example.com' }, { $set: { isAdmin: true } });
  adminToken = (await be.api('POST', '/auth/login', { email: 'owner@example.com', password: 'secret12' })).data.accessToken;
});

after(async () => { await mongoose.disconnect(); await be.stop(); gw.stop(); });

test('server recalculates prices; client cannot set total or mark an order paid', async () => {
  const r = await be.api('POST', '/orders', { items: [{ productId: 'ghee-1', quantity: 2, price: 1 }], addressId, total: 1, paymentStatus: 'verified', paymentTransactionId: 'x' }, userToken);
  assert.equal(r.status, 201);
  assert.equal(r.data.order.total, 2200);
  assert.equal(r.data.order.paymentStatus, 'pending');
  assert.equal(r.data.order.status, 'pending');
  assert.equal(r.data.order.paymentTransactionId, undefined);
});

test('order needs a valid address and in-stock products', async () => {
  assert.equal((await be.api('POST', '/orders', { items: [{ productId: 'ghee-1', quantity: 1 }], addressId: 'nope' }, userToken)).status, 400);
  assert.equal((await be.api('POST', '/orders', { items: [{ productId: 'does-not-exist', quantity: 1 }], addressId }, userToken)).status, 400);
  assert.equal((await be.api('POST', '/orders', { items: [{ productId: 'ghee-1', quantity: 5000 }], addressId }, userToken)).status, 400); // schema max 99
  assert.equal((await be.api('POST', '/orders', { items: [{ productId: 'ghee-1', quantity: 1 }], addressId })).status, 401);
});

test('Razorpay: create -> verify signature -> order confirmed with delivery window, stock deducted', async () => {
  const order = await newOrder([{ productId: 'incense-2', quantity: 3 }]);
  const before = (await be.api('GET', '/products')).data.find((p) => p.slug === 'incense-2').stock;
  const created = await be.api('POST', '/payments/razorpay/create', { orderId: order._id }, userToken);
  assert.equal(created.status, 200);
  assert.equal(created.data.amount, 12000); // 3 x Rs 40 in paise
  const rzOrder = created.data.razorpayOrderId;

  const bad = await be.api('POST', '/payments/razorpay/verify', { orderId: order._id, razorpay_order_id: rzOrder, razorpay_payment_id: 'pay_1', razorpay_signature: 'deadbeef' }, userToken);
  assert.equal(bad.status, 400);
  assert.equal((await be.api('GET', `/orders/${order._id}`, null, userToken)).data.order.paymentStatus, 'pending');

  const sig = crypto.createHmac('sha256', RZ_SECRET).update(`${rzOrder}|pay_1`).digest('hex');
  const ok = await be.api('POST', '/payments/razorpay/verify', { orderId: order._id, razorpay_order_id: rzOrder, razorpay_payment_id: 'pay_1', razorpay_signature: sig }, userToken);
  assert.equal(ok.status, 200);
  assert.equal(ok.data.order.paymentStatus, 'verified');
  assert.equal(ok.data.order.status, 'confirmed');
  assert.ok(ok.data.order.estimatedDelivery.from && ok.data.order.estimatedDelivery.to);
  assert.ok(new Date(ok.data.order.estimatedDelivery.to) >= new Date(ok.data.order.estimatedDelivery.from));
  const after = (await be.api('GET', '/products')).data.find((p) => p.slug === 'incense-2').stock;
  assert.equal(after, before - 3);

  // replaying the same verification must not double-deduct stock
  await be.api('POST', '/payments/razorpay/verify', { orderId: order._id, razorpay_order_id: rzOrder, razorpay_payment_id: 'pay_1', razorpay_signature: sig }, userToken);
  assert.equal((await be.api('GET', '/products')).data.find((p) => p.slug === 'incense-2').stock, before - 3);
});

test('Razorpay: a signature for a different order is rejected', async () => {
  const a = await newOrder();
  const b = await newOrder();
  const ra = (await be.api('POST', '/payments/razorpay/create', { orderId: a._id }, userToken)).data.razorpayOrderId;
  const rb = (await be.api('POST', '/payments/razorpay/create', { orderId: b._id }, userToken)).data.razorpayOrderId;
  const sigB = crypto.createHmac('sha256', RZ_SECRET).update(`${rb}|pay_9`).digest('hex');
  const r = await be.api('POST', '/payments/razorpay/verify', { orderId: a._id, razorpay_order_id: rb, razorpay_payment_id: 'pay_9', razorpay_signature: sigB }, userToken);
  assert.equal(r.status, 400);
  assert.ok(ra);
});

test('Razorpay webhook: signed event confirms the order; bad signature and wrong amount do not', async () => {
  const order = await newOrder();
  const rzOrder = (await be.api('POST', '/payments/razorpay/create', { orderId: order._id }, userToken)).data.razorpayOrderId;
  const event = (amount) => JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_wh', order_id: rzOrder, amount, currency: 'INR' } } } });
  const post = (raw, sig) => fetch(`${be.base}/api/payments/razorpay/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': sig }, body: raw });
  const sign = (raw) => crypto.createHmac('sha256', WEBHOOK_SECRET).update(raw).digest('hex');

  assert.equal((await post(event(110000), 'bad')).status, 400);
  await post(event(5), sign(event(5))); // signed but wrong amount
  assert.equal((await be.api('GET', `/orders/${order._id}`, null, userToken)).data.order.paymentStatus, 'pending');
  assert.equal((await post(event(110000), sign(event(110000)))).status, 200);
  assert.equal((await be.api('GET', `/orders/${order._id}`, null, userToken)).data.order.paymentStatus, 'verified');
});

test('PayPal: create returns approval link; capture verifies amount before confirming', async () => {
  const order = await newOrder(); // Rs 1100 -> USD 11.00 at 100 INR/USD
  const created = await be.api('POST', '/payments/paypal/create', { orderId: order._id }, userToken);
  assert.equal(created.status, 200);
  assert.match(created.data.approveUrl, /paypal\.test\/approve/);

  gw.state.paypalCaptureValue = '1.00'; // gateway "captured" less than owed
  const short = await be.api('POST', '/payments/paypal/capture', { orderId: order._id, paypalOrderId: created.data.paypalOrderId }, userToken);
  assert.equal(short.status, 402);
  assert.equal((await be.api('GET', `/orders/${order._id}`, null, userToken)).data.order.paymentStatus, 'pending');

  gw.state.paypalCaptureValue = null;
  const ok = await be.api('POST', '/payments/paypal/capture', { orderId: order._id, paypalOrderId: created.data.paypalOrderId }, userToken);
  assert.equal(ok.status, 200);
  assert.equal(ok.data.order.paymentStatus, 'verified');
});

test('Direct UPI: UTR is validated, deduplicated, and only the admin can confirm it', async () => {
  const o1 = await newOrder();
  assert.equal((await be.api('POST', '/payments/upi/submit', { orderId: o1._id, utr: 'abc' }, userToken)).status, 400);
  const sub = await be.api('POST', '/payments/upi/submit', { orderId: o1._id, utr: '123456789012' }, userToken);
  assert.equal(sub.status, 200);
  assert.equal(sub.data.order.paymentStatus, 'awaiting_verification');
  assert.equal(sub.data.order.status, 'pending'); // NOT confirmed until the owner checks the bank

  const o2 = await newOrder();
  assert.equal((await be.api('POST', '/payments/upi/submit', { orderId: o2._id, utr: '123456789012' }, userToken)).status, 409);

  assert.equal((await be.api('PATCH', `/orders/${o1._id}/payment`, { action: 'verify' }, userToken)).status, 403);
  const v = await be.api('PATCH', `/orders/${o1._id}/payment`, { action: 'verify' }, adminToken);
  assert.equal(v.status, 200);
  assert.equal(v.data.order.paymentStatus, 'verified');
  assert.equal(v.data.order.status, 'confirmed');

  const o3 = await newOrder();
  await be.api('POST', '/payments/upi/submit', { orderId: o3._id, utr: '999999999999' }, userToken);
  const rej = await be.api('PATCH', `/orders/${o3._id}/payment`, { action: 'reject' }, adminToken);
  assert.equal(rej.data.order.paymentStatus, 'failed');
});

test('another customer cannot pay for or read someone else\'s order', async () => {
  const other = await register('other@example.com', 'Other');
  const order = await newOrder();
  assert.equal((await be.api('POST', '/payments/upi/submit', { orderId: order._id, utr: '555555555555' }, other)).status, 404);
  assert.equal((await be.api('GET', `/orders/${order._id}`, null, other)).status, 404);
});

test('admin: sees every order, cannot ship unpaid orders, adds tracking and delivery window', async () => {
  const all = await be.api('GET', '/orders/all', null, adminToken);
  assert.equal(all.status, 200);
  assert.ok(Array.isArray(all.data.orders) && all.data.orders.length >= 5);
  assert.ok(all.data.orders[0].userId.email);

  const unpaid = await newOrder();
  assert.equal((await be.api('PATCH', `/orders/${unpaid._id}/status`, { status: 'shipped' }, adminToken)).status, 409);

  const paid = (await be.api('GET', '/orders', null, userToken)).data.orders.find((o) => o.paymentStatus === 'verified');
  const upd = await be.api('PATCH', `/orders/${paid._id}/status`, {
    status: 'shipped', note: 'Handed to courier',
    tracking: { carrier: 'India Post', trackingNumber: 'EE123456789IN', url: 'https://example.com/track/EE123456789IN' },
    estimatedDelivery: { from: '2027-01-02', to: '2027-01-05' },
  }, adminToken);
  assert.equal(upd.status, 200);
  const mine = (await be.api('GET', `/orders/${paid._id}`, null, userToken)).data.order;
  assert.equal(mine.status, 'shipped');
  assert.equal(mine.tracking.trackingNumber, 'EE123456789IN');
  assert.ok(mine.tracking.shippedAt);
  assert.equal(new Date(mine.estimatedDelivery.from).toISOString().slice(0, 10), '2027-01-02');
  assert.ok(mine.statusHistory.length >= 3);

  assert.equal((await be.api('PATCH', `/orders/${paid._id}/status`, { estimatedDelivery: { from: '2027-01-05', to: '2027-01-02' } }, adminToken)).status, 400);
});

test('customer can cancel an unpaid order but not a paid one', async () => {
  const o = await newOrder();
  assert.equal((await be.api('POST', `/orders/${o._id}/cancel`, {}, userToken)).data.order.status, 'cancelled');
  assert.equal((await be.api('POST', '/payments/upi/submit', { orderId: o._id, utr: '777777777777' }, userToken)).status, 409);
  const paid = (await be.api('GET', '/orders', null, userToken)).data.orders.find((x) => x.paymentStatus === 'verified');
  assert.equal((await be.api('POST', `/orders/${paid._id}/cancel`, {}, userToken)).status, 409);
});

test('cart is stored per account and duplicate lines are merged', async () => {
  assert.deepEqual((await be.api('GET', '/user/cart', null, userToken)).data.items, []);
  const put = await be.api('PUT', '/user/cart', { items: [{ productId: 'ghee-1', quantity: 2 }, { productId: 'ghee-1', quantity: 1 }, { productId: 'incense-1', quantity: 4 }] }, userToken);
  assert.equal(put.status, 200);
  assert.deepEqual((await be.api('GET', '/user/cart', null, userToken)).data.items, [{ productId: 'ghee-1', quantity: 3 }, { productId: 'incense-1', quantity: 4 }]);
  assert.equal((await be.api('PUT', '/user/cart', { items: [{ productId: 'x', quantity: 0 }] }, userToken)).status, 400);
});

test('addresses keep one id between UI and database; update/delete hit the same record', async () => {
  const add = await be.api('POST', '/user/addresses', { id: 'addr_ui1', street: '9 Lake View', city: 'Nashik', state: 'MH', pincode: '422001' }, userToken);
  assert.equal(add.data.address.id, 'addr_ui1');
  await be.api('PUT', '/user/addresses/addr_ui1', { city: 'Mumbai' }, userToken);
  let me = (await be.api('GET', '/user/me', null, userToken)).data;
  assert.equal(me.address.find((a) => a.id === 'addr_ui1').city, 'Mumbai');
  assert.equal((await be.api('DELETE', '/user/addresses/addr_ui1', null, userToken)).status, 200);
  me = (await be.api('GET', '/user/me', null, userToken)).data;
  assert.equal(me.address.some((a) => a.id === 'addr_ui1'), false);
  assert.equal((await be.api('POST', '/user/addresses', { street: 'x', city: 'y', state: 'z', pincode: '12' }, userToken)).status, 400);
});

test('profile update does not leak the password hash', async () => {
  const r = await be.api('PUT', '/user/profile', { name: 'Buyer Renamed' }, userToken);
  assert.equal(r.data.user.name, 'Buyer Renamed');
  assert.equal(r.data.user.password, undefined);
  assert.equal(r.data.user.refreshTokens, undefined);
});

test('delivery window skips Sundays and never ends before it starts', () => {
  const sat = new Date('2026-12-26T12:00:00'); // Saturday
  assert.equal(addBusinessDays(sat, 1).getDay(), 1); // Sunday is skipped, so the next business day is Monday
  const w = computeDeliveryWindow(new Date('2026-12-22T10:00:00+05:30'));
  assert.ok(w.to >= w.from);
  assert.notEqual(w.from.getDay(), 0);
  assert.notEqual(w.to.getDay(), 0);
});

test('push endpoints: public key is unavailable without VAPID, subscribe is rejected', async () => {
  assert.equal((await be.api('GET', '/push/public-key')).status, 503);
  assert.equal((await be.api('POST', '/push/subscribe', { endpoint: 'https://push.example/1', keys: { p256dh: 'a', auth: 'b' } }, userToken)).status, 503);
});

test('admin can create a product without sending a slug; dashboard revenue counts paid orders only', async () => {
  const created = await be.api('POST', '/products', { name: 'Camphor Tablets', description: 'Pure camphor', price: 90, category: 'other', image: '/images/x.jpg', stock: 5 }, adminToken);
  assert.equal(created.status, 201);
  assert.equal(created.data.slug, 'camphor-tablets');
  const again = await be.api('POST', '/products', { name: 'Camphor Tablets', description: 'Second', price: 95, category: 'other', image: '/images/x.jpg' }, adminToken);
  assert.equal(again.data.slug, 'camphor-tablets-2');

  const orders = (await be.api('GET', '/orders/all?limit=100', null, adminToken)).data.orders;
  const expected = orders.filter((o) => o.paymentStatus === 'verified' && o.status !== 'cancelled').reduce((n, o) => n + o.total, 0);
  const dash = await be.api('GET', '/analytics/dashboard', null, adminToken);
  assert.equal(dash.data.totalRevenue, expected);
  assert.ok(orders.some((o) => o.paymentStatus !== 'verified'), 'there are unpaid orders that must not be counted');
});
