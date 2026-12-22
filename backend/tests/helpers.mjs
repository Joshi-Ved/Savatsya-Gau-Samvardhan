import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';

const here = path.dirname(fileURLToPath(import.meta.url));

export const freePort = () => new Promise((resolve) => {
  const srv = net.createServer();
  srv.listen(0, () => { const { port } = srv.address(); srv.close(() => resolve(port)); });
});

/** Boots an in-memory MongoDB plus the real backend (index.js) as a child process */
export async function startBackend(extraEnv = {}) {
  const mongo = await MongoMemoryServer.create();
  const port = await freePort();
  const env = {
    ...process.env,
    MONGO_URI: mongo.getUri('sgs_test'),
    JWT_SECRET: 'test-secret',
    PORT: String(port),
    NODE_ENV: 'test',
    SENDGRID_API_KEY: '',
    ...extraEnv,
  };
  const child = spawn(process.execPath, ['index.js'], { cwd: path.join(here, '..'), env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`${base}/api/health`); if (r.ok) break; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
    if (i === 99) throw new Error(`backend did not start\n${log}`);
  }
  const api = async (method, url, body, token) => {
    const res = await fetch(`${base}/api${url}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body?.__headers || {}) },
      body: body ? JSON.stringify(body.__raw ?? body) : undefined,
    });
    let data = null;
    try { data = await res.json(); } catch { /* empty */ }
    return { status: res.status, data };
  };
  return {
    base, api, env, mongoUri: env.MONGO_URI,
    log: () => log,
    stop: async () => { child.kill(); await mongo.stop(); },
  };
}

/** Tiny stand-in for the Razorpay / PayPal REST APIs so the gateway code paths run for real */
export async function startMockGateways() {
  const state = { paypalCaptureValue: null, paypalOrders: {}, razorpayOrders: {} };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
      const json = body && req.headers['content-type']?.includes('json') ? JSON.parse(body) : {};
      if (req.url === '/v1/orders' && req.method === 'POST') {
        const id = `order_mock${Object.keys(state.razorpayOrders).length + 1}`;
        state.razorpayOrders[id] = json;
        return send(200, { id, amount: json.amount, currency: json.currency });
      }
      if (req.url === '/v1/oauth2/token') return send(200, { access_token: 'mock-token' });
      if (req.url === '/v2/checkout/orders' && req.method === 'POST') {
        const id = `PP${Object.keys(state.paypalOrders).length + 1}`;
        state.paypalOrders[id] = json.purchase_units[0];
        return send(200, { id, links: [{ rel: 'payer-action', href: `https://paypal.test/approve/${id}` }] });
      }
      const cap = req.url.match(/^\/v2\/checkout\/orders\/(\w+)\/capture$/);
      if (cap) {
        const unit = state.paypalOrders[cap[1]];
        if (!unit) return send(404, { message: 'not found' });
        const value = state.paypalCaptureValue || unit.amount.value;
        return send(201, { status: 'COMPLETED', purchase_units: [{ custom_id: unit.custom_id, payments: { captures: [{ id: 'CAP1', status: 'COMPLETED', amount: { currency_code: unit.amount.currency_code, value } }] } }] });
      }
      send(404, { message: 'unknown' });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, state, stop: () => server.close() };
}
