import API_BASE_URL, { API_ENDPOINTS } from '@/config/api';
import { getAccessToken, setAccessToken } from './authToken';

const resolveUrl = (input: string) => (input.startsWith('http') ? input : `${API_BASE_URL}${input}`);

// One refresh at a time, even if several callers need one together (page load, parallel 401s, StrictMode)
let refreshing: Promise<{ ok: boolean; status: number; data: any }> | null = null;

/** Exchange the HttpOnly refresh cookie for a new access token (single-flight). */
export function refreshSession(): Promise<{ ok: boolean; status: number; data: any }> {
  if (!refreshing) {
    refreshing = (async () => {
      const res = await fetch(API_ENDPOINTS.AUTH.REFRESH, { method: 'POST', credentials: 'include' });
      const data = res.ok ? await res.json().catch(() => null) : null;
      if (data?.accessToken) setAccessToken(data.accessToken);
      return { ok: res.ok && !!data?.accessToken, status: res.status, data };
    })().finally(() => { refreshing = null; });
  }
  return refreshing;
}

async function refreshAccessToken(): Promise<string | null> {
  try {
    const r = await refreshSession();
    return r.ok ? (r.data.accessToken as string) : null;
  } catch {
    return null; // network error: caller sees the original 401
  }
}

/**
 * fetch() with the auth header attached. Access tokens last 20 minutes, so on a 401 it silently
 * refreshes the token and retries once instead of letting the user's change fail.
 */
export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const build = (token: string | null) => {
    const headers = new Headers(init.headers || {});
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    return { ...init, headers, credentials: init.credentials ?? ('include' as RequestCredentials) };
  };

  const res = await fetch(resolveUrl(input), build(getAccessToken()));
  if (res.status !== 401) return res;

  const fresh = await refreshAccessToken();
  if (!fresh) return res;
  return fetch(resolveUrl(input), build(fresh));
}

export class ApiError extends Error {
  status: number;
  data: any;
  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

/** apiFetch + JSON parsing; throws ApiError carrying the server's `error` message */
export async function apiJson<T = any>(input: string, init: RequestInit = {}): Promise<T> {
  const res = await apiFetch(input, init);
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error || `Request failed (${res.status})`, res.status, data);
  return data as T;
}

/**
 * Many screens call fetch() directly with the access token they read earlier. Tokens expire after
 * 20 minutes, so those saves silently failed with 401. This wraps window.fetch once: when a request to
 * our API that carried a Bearer token comes back 401, refresh the token and replay it a single time.
 */
export function installAuthRetry() {
  if (typeof window === 'undefined' || (window as any).__authRetryInstalled) return;
  (window as any).__authRetryInstalled = true;
  const original = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const res = await original(input, init);
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
    const hadToken = headers.get('Authorization')?.startsWith('Bearer ');
    const body = init?.body;
    const replayable = body == null || typeof body === 'string' || body instanceof FormData || body instanceof URLSearchParams;
    if (res.status !== 401 || !hadToken || !replayable || !url.startsWith(API_BASE_URL) || input instanceof Request) return res;

    const fresh = await refreshAccessToken();
    if (!fresh) return res;
    headers.set('Authorization', `Bearer ${fresh}`);
    return original(input, { ...init, headers });
  };
}

export default apiFetch;
