import { API_ENDPOINTS } from '@/config/api';
import { apiFetch, apiJson } from '@/lib/apiFetch';

export type PushState = 'unsupported' | 'denied' | 'unconfigured' | 'off' | 'on';

const urlBase64ToUint8Array = (base64: string) => {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

export const isPushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function getRegistration() {
  // Registered from index.html in production; wait for it instead of registering twice
  return navigator.serviceWorker.getRegistration().then((r) => r ?? navigator.serviceWorker.register('/service-worker.js'));
}

export async function getPushState(): Promise<PushState> {
  if (!isPushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub && Notification.permission === 'granted') return 'on';
  } catch { /* fall through */ }
  return 'off';
}

/** Ask permission, subscribe this browser and register it with the server */
export async function enablePush(): Promise<PushState> {
  if (!isPushSupported()) return 'unsupported';
  const keyRes = await fetch(API_ENDPOINTS.PUSH.PUBLIC_KEY);
  if (!keyRes.ok) return 'unconfigured';
  const { publicKey } = await keyRes.json();

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off';

  const reg = await getRegistration();
  await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription())
    ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) }));
  await apiJson(API_ENDPOINTS.PUSH.SUBSCRIBE, { method: 'POST', body: JSON.stringify(sub.toJSON()) });
  return 'on';
}

export async function disablePush(): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await apiFetch(API_ENDPOINTS.PUSH.UNSUBSCRIBE, { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
  await sub.unsubscribe();
}
