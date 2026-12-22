import API_BASE_URL from '@/config/api';

const wsBase = () => API_BASE_URL.replace(/^http/, 'ws');

/**
 * Websocket to the API server (not the page's own host: the frontend and API are deployed separately).
 * Reconnects with backoff so live views recover after the server restarts or sleeps.
 * Messages are re-dispatched as `ws:message` window events.
 */
export function createSocket(url?: string) {
  const wsUrl = url || `${wsBase()}/ws`;
  let socket: WebSocket | null = null;
  let closedByCaller = false;
  let attempt = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;

  const connect = () => {
    socket = new WebSocket(wsUrl);
    socket.addEventListener('open', () => {
      attempt = 0;
      heartbeat = setInterval(() => { if (socket?.readyState === WebSocket.OPEN) socket.send('{"type":"ping"}'); }, 25_000);
    });
    socket.addEventListener('message', (ev) => {
      try {
        window.dispatchEvent(new CustomEvent('ws:message', { detail: JSON.parse(ev.data) }));
      } catch {
        window.dispatchEvent(new CustomEvent('ws:message', { detail: ev.data }));
      }
    });
    socket.addEventListener('close', () => {
      clearInterval(heartbeat);
      if (closedByCaller) return;
      const delay = Math.min(30_000, 1000 * 2 ** attempt++);
      retryTimer = setTimeout(connect, delay);
    });
    socket.addEventListener('error', () => socket?.close());
  };

  connect();

  // Same shape the callers already use: .close()
  return {
    close() {
      closedByCaller = true;
      clearTimeout(retryTimer);
      clearInterval(heartbeat);
      socket?.close();
    },
  };
}

export default createSocket;
