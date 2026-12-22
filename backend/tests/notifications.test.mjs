import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import mongoose from 'mongoose';
import * as webpush from 'web-push';
import { startBackend } from './helpers.mjs';

let be, pushService, token, adminToken, addressId;
const pushHits = [];

before(async () => {
  // Stand-in for the browser vendor's push service (FCM / Mozilla autopush)
  pushService = http.createServer((req, res) => {
    pushHits.push({ url: req.url, auth: req.headers.authorization, ttl: req.headers.ttl, enc: req.headers['content-encoding'], bytes: Number(req.headers['content-length']) });
    req.resume(); res.writeHead(201); res.end();
  });
  await new Promise((r) => pushService.listen(0, '127.0.0.1', r));

  const vapid = webpush.generateVAPIDKeys();
  const preload = new URL('./plain-https.mjs', import.meta.url).href;
  be = await startBackend({ NODE_OPTIONS: `--import ${preload}`, UPI_ID: 'shop@upi', VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey, VAPID_SUBJECT: 'mailto:owner@example.com' });
  await be.api('POST', '/auth/register', { email: 'push-buyer@example.com', password: 'secret12', name: 'Buyer' });
  await be.api('POST', '/auth/register', { email: 'push-owner@example.com', password: 'secret12', name: 'Owner' });
  await mongoose.connect(be.mongoUri);
  await mongoose.connection.collection('users').updateOne({ email: 'push-owner@example.com' }, { $set: { isAdmin: true } });
  token = (await be.api('POST', '/auth/login', { email: 'push-buyer@example.com', password: 'secret12' })).data.accessToken;
  adminToken = (await be.api('POST', '/auth/login', { email: 'push-owner@example.com', password: 'secret12' })).data.accessToken;
  await be.api('POST', '/user/addresses', { id: 'addr_p1', street: '1 Rd', city: 'Pune', state: 'MH', pincode: '411001' }, token);
  addressId = 'addr_p1';
});

after(async () => { await mongoose.disconnect(); await be.stop(); pushService.close(); });

// A subscription like the one a browser creates: endpoint + P-256 public key + 16-byte auth secret
const fakeSubscription = (path) => {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  return {
    endpoint: `http://127.0.0.1:${pushService.address().port}/${path}`,
    keys: { p256dh: ecdh.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') },
  };
};

test('public key is served and a device can subscribe', async () => {
  const key = await be.api('GET', '/push/public-key');
  assert.equal(key.status, 200);
  assert.ok(key.data.publicKey.length > 60);
  assert.equal((await be.api('POST', '/push/subscribe', fakeSubscription('buyer'), token)).status, 201);
  assert.equal((await be.api('POST', '/push/subscribe', fakeSubscription('owner'), adminToken)).status, 201);
});

test('paid order pushes a notification to the customer device and to the owner device', async () => {
  const order = (await be.api('POST', '/orders', { items: [{ productId: 'ghee-1', quantity: 1 }], addressId }, token)).data.order;
  await be.api('POST', '/payments/upi/submit', { orderId: order._id, utr: '101010101010' }, token);
  pushHits.length = 0;
  assert.equal((await be.api('PATCH', `/orders/${order._id}/payment`, { action: 'verify' }, adminToken)).status, 200);

  for (let i = 0; i < 50 && !(pushHits.some((h) => h.url === '/buyer') && pushHits.some((h) => h.url === '/owner')); i++) await new Promise((r) => setTimeout(r, 100));
  const buyer = pushHits.find((h) => h.url === '/buyer');
  const owner = pushHits.find((h) => h.url === '/owner');
  assert.ok(buyer, 'customer device received a push');
  assert.ok(owner, 'owner device received a push');
  assert.match(buyer.auth, /^vapid /);
  assert.equal(buyer.enc, 'aes128gcm'); // payload is encrypted end-to-end
  assert.ok(buyer.bytes > 50);
});

test('shipping the order pushes an update to the customer only', async () => {
  const mine = (await be.api('GET', '/orders', null, token)).data.orders.find((o) => o.paymentStatus === 'verified');
  pushHits.length = 0;
  await be.api('PATCH', `/orders/${mine._id}/status`, { status: 'shipped', tracking: { carrier: 'India Post', trackingNumber: 'EE1IN' } }, adminToken);
  for (let i = 0; i < 50 && !pushHits.length; i++) await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(pushHits.map((h) => h.url), ['/buyer']);
});

test('a dead subscription (410 Gone) is removed instead of retried forever', async () => {
  const dead = fakeSubscription('dead');
  await be.api('POST', '/push/subscribe', dead, token);
  const gone = http.createServer((req, res) => { req.resume(); res.writeHead(410); res.end(); });
  await new Promise((r) => gone.listen(0, '127.0.0.1', r));
  await mongoose.connection.collection('pushsubscriptions').updateOne({ endpoint: dead.endpoint }, { $set: { endpoint: `http://127.0.0.1:${gone.address().port}/x` } });

  const ord = (await be.api('POST', '/orders', { items: [{ productId: 'ghee-1', quantity: 1 }], addressId }, token)).data.order;
  await be.api('POST', '/payments/upi/submit', { orderId: ord._id, utr: '202020202020' }, token);
  const vr = await be.api('PATCH', `/orders/${ord._id}/payment`, { action: 'verify' }, adminToken);
  for (let i = 0; i < 50; i++) {
    if (!(await mongoose.connection.collection('pushsubscriptions').findOne({ endpoint: { $regex: `:${gone.address().port}/` } }))) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.equal(await mongoose.connection.collection('pushsubscriptions').findOne({ endpoint: { $regex: `:${gone.address().port}/` } }), null);
  gone.close();
});
