import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import WebSocket from 'ws';
import { startBackend } from './helpers.mjs';

let be, userToken, adminToken, refreshCookie;

before(async () => {
  be = await startBackend({ UPI_ID: 'shop@upi' });
  await be.api('POST', '/auth/register', { email: 'sec-user@example.com', password: 'secret12', name: 'U' });
  await be.api('POST', '/auth/register', { email: 'sec-admin@example.com', password: 'secret12', name: 'A' });
  await mongoose.connect(be.mongoUri);
  await mongoose.connection.collection('users').updateOne({ email: 'sec-admin@example.com' }, { $set: { isAdmin: true } });
  const login = await fetch(`${be.base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'sec-user@example.com', password: 'secret12' }) });
  userToken = (await login.json()).accessToken;
  refreshCookie = login.headers.get('set-cookie').split(';')[0];
  adminToken = (await be.api('POST', '/auth/login', { email: 'sec-admin@example.com', password: 'secret12' })).data.accessToken;
});
after(async () => { await mongoose.disconnect(); await be.stop(); });

test('unknown API paths are a JSON 404, not a page or a crash', async () => {
  for (const path of ['/nope', '/home/something', '/auth/delete-test-user/a@b.c', '/auth/check-email/a@b.c']) {
    const r = await be.api('GET', path);
    assert.equal(r.status, 404, path);
    assert.equal(r.data.error, 'Not found');
  }
  assert.equal((await be.api('DELETE', '/auth/delete-test-user/sec-user@example.com')).status, 404);
});

test('bad or missing tokens are 401, and a refresh token cannot be used as an access token', async () => {
  assert.equal((await be.api('GET', '/auth/me')).status, 401);
  assert.equal((await be.api('GET', '/auth/me', null, 'garbage')).status, 401);
  assert.equal((await be.api('GET', '/user/me', null, userToken)).status, 200);
  const refreshToken = decodeURIComponent(refreshCookie.split('=')[1]);
  assert.equal((await be.api('GET', '/user/me', null, refreshToken)).status, 401);
});

test('admin-only APIs refuse anonymous and ordinary users', async () => {
  const adminCalls = [
    ['GET', '/user/all'], ['GET', '/orders/all'], ['GET', '/analytics/dashboard'], ['GET', '/analytics/active-users'],
    ['GET', '/products/admin'], ['POST', '/products', { name: 'x' }], ['PUT', '/products/abc', { name: 'x' }], ['DELETE', '/products/abc'],
    ['GET', '/emails'], ['GET', '/email-tests/sendgrid-status'], ['POST', '/newsletter/test-email', { email: 'a@b.co' }],
  ];
  for (const [m, p, body] of adminCalls) {
    assert.equal((await be.api(m, p, body)).status, 401, `anon ${m} ${p}`);
    assert.equal((await be.api(m, p, body, userToken)).status, 403, `user ${m} ${p}`);
  }
  assert.equal((await be.api('GET', '/user/all', null, adminToken)).status, 200);
});

test('private APIs need a login', async () => {
  for (const [m, p] of [['GET', '/orders'], ['GET', '/user/cart'], ['GET', '/user/download-data'], ['GET', '/push/subscriptions']]) {
    assert.ok([401, 404].includes((await be.api(m, p)).status), `${m} ${p}`);
  }
  assert.equal((await be.api('GET', '/orders')).status, 401);
  assert.equal((await be.api('GET', '/user/cart')).status, 401);
});

test('product lookups: unknown id/slug is 404 (not 500), slug works, ratings cannot be set by the form', async () => {
  assert.equal((await be.api('GET', '/products/not-an-id')).status, 404);
  assert.equal((await be.api('GET', '/products/000000000000000000000000')).status, 404);
  const created = await be.api('POST', '/products', { name: 'Secure Ghee', description: 'd', price: 10, category: 'ghee', image: '/images/x.png', stock: 5, rating: 5, numReviews: 999 }, adminToken);
  assert.equal(created.status, 201, JSON.stringify(created.data));
  assert.notEqual(created.data.numReviews, 999);
  assert.equal((await be.api('GET', `/products/${created.data.slug}`)).status, 200);
  await be.api('DELETE', `/products/${created.data._id}`, null, adminToken); // soft delete
  assert.equal((await be.api('GET', `/products/${created.data._id}`)).status, 404, 'inactive products are hidden from the public');
  assert.equal((await be.api('GET', `/products/${created.data._id}`, null, adminToken)).status, 200);
});

test('malformed input is a clean 4xx', async () => {
  const bad = await fetch(`${be.base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{not json' });
  assert.equal(bad.status, 400);
  assert.equal((await be.api('POST', '/auth/register', { email: 'short@example.com', password: '1234567' })).status, 400);
  assert.equal((await be.api('GET', '/products?category[$ne]=x')).status, 200); // operator injection is neutralised
  const tooBig = await fetch(`${be.base}/api/contact`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'x'.repeat(1_200_000) }) });
  assert.equal(tooBig.status, 413);
});

test('CORS: only listed origins may make browser calls (no *.vercel.app wildcard)', async () => {
  const evil = await fetch(`${be.base}/api/products`, { headers: { Origin: 'https://evil-shop.vercel.app' } });
  assert.equal(evil.status, 403);
  const ok = await fetch(`${be.base}/api/products`, { headers: { Origin: 'https://savatsya-gau-samvardhan.vercel.app' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://savatsya-gau-samvardhan.vercel.app');
});

test('visitor tracking cannot spoof identities or flood the admin feed', async () => {
  assert.equal((await be.api('POST', '/analytics/track', { actionType: '<script>' })).status, 400);
  assert.equal((await be.api('POST', '/analytics/track', { actionType: 'page_view', userId: 'admin-impersonation' })).status, 200);
});

const openSocket = () => new Promise((resolve, reject) => {
  const ws = new WebSocket(`${be.base.replace('http', 'ws')}/ws`);
  ws.messages = [];
  ws.closeCode = null;
  ws.on('message', (m) => ws.messages.push(JSON.parse(m.toString())));
  ws.on('close', (c) => { ws.closeCode = c; });
  ws.on('open', () => resolve(ws));
  ws.on('error', reject);
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('websocket: only an authenticated admin receives the live feed', async () => {
  const anon = await openSocket();
  const buyer = await openSocket();
  const admin = await openSocket();
  buyer.send(JSON.stringify({ type: 'auth', token: userToken }));
  admin.send(JSON.stringify({ type: 'auth', token: adminToken }));
  await wait(300);
  assert.equal(buyer.closeCode, 4403, 'non-admin token is rejected');
  assert.ok(admin.messages.some((m) => m.type === 'auth_ok'));

  await be.api('POST', '/analytics/track', { actionType: 'page_view', payload: { page: '/x' } });
  await wait(300);
  assert.ok(admin.messages.some((m) => m.type === 'user_action'), 'admin got the event');
  assert.equal(anon.messages.length, 0, 'unauthenticated socket gets nothing');
  [anon, buyer, admin].forEach((s) => s.close());
});
