import WebSocket, { WebSocketServer } from 'ws';
import { verifyToken } from './utils/auth.js';

const AUTH_TIMEOUT_MS = 10_000;

/**
 * Live-activity socket for the admin dashboard.
 * Everything broadcast here (orders, visitor actions) is for the shop owner only, so a client must
 * prove it is an admin by sending {"type":"auth","token":"<access token>"} within 10 seconds.
 * Unauthenticated clients receive nothing and are disconnected.
 */
export function attachWebsocket(server, options = {}) {
  const wss = new WebSocketServer({ server, path: options.path || '/ws', maxPayload: 4 * 1024 });

  wss.on('connection', (ws) => {
    ws.isAlive = true;
    ws.isAdmin = false;
    ws.on('pong', () => { ws.isAlive = true; });
    const authTimer = setTimeout(() => { if (!ws.isAdmin) ws.close(4401, 'auth required'); }, AUTH_TIMEOUT_MS);
    ws.on('close', () => clearTimeout(authTimer));

    ws.on('message', (message) => {
      let data;
      try { data = JSON.parse(message.toString()); } catch { return; }

      if (data?.type === 'auth') {
        try {
          const payload = verifyToken(String(data.token || ''));
          if (payload.tokenId || !payload.isAdmin) throw new Error('not an admin access token');
          ws.isAdmin = true;
          clearTimeout(authTimer);
          ws.send(JSON.stringify({ type: 'auth_ok' }));
        } catch {
          ws.close(4403, 'forbidden');
        }
        return;
      }
      if (data?.type === 'ping') ws.send(JSON.stringify({ type: 'pong' }));
    });
  });

  const interval = setInterval(() => {
    wss.clients.forEach((ws) => {
      if (ws.isAlive === false) return ws.terminate();
      ws.isAlive = false;
      ws.ping(() => {});
    });
  }, 30000);

  function broadcast(data) {
    const text = typeof data === 'string' ? data : JSON.stringify(data);
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN && client.isAdmin) client.send(text);
    });
  }

  return { wss, broadcast, close: () => { clearInterval(interval); wss.close(); } };
}

export default attachWebsocket;
