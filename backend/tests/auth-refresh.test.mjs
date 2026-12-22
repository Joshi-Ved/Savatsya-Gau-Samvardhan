import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startBackend } from './helpers.mjs';

let be;
before(async () => { be = await startBackend(); });
after(async () => { await be.stop(); });

const cookieFrom = (res) => (res.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).find((c) => c.startsWith('refreshToken='));
const refresh = (cookie) => fetch(`${be.base}/api/auth/refresh`, { method: 'POST', headers: { cookie } });

test('two simultaneous refreshes with the same cookie both succeed (no random logouts)', async () => {
  await be.api('POST', '/auth/register', { email: 'race@example.com', password: 'secret12', name: 'Race' });
  const login = await fetch(`${be.base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'race@example.com', password: 'secret12' }) });
  const cookie = cookieFrom(login);
  assert.ok(cookie, 'login sets the refresh cookie');

  const [a, b] = await Promise.all([refresh(cookie), refresh(cookie)]);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);

  // The rotated cookie keeps working, and a bogus one does not
  const next = cookieFrom(a);
  assert.equal((await refresh(next)).status, 200);
  assert.equal((await refresh('refreshToken=garbage')).status, 401);
});

test('refresh requests no longer write the refresh token to the server log', async () => {
  assert.equal(/Refresh called/.test(be.log()), false);
  assert.equal(/eyJhbGciOi/.test(be.log()), false);
});
