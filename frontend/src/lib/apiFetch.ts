import API_BASE_URL, { API_ENDPOINTS } from '@/config/api';
import { getAccessToken, setAccessToken } from './authToken';

const resolveUrl = (input: string) => (input.startsWith('http') ? input : `${API_BASE_URL}${input}`);

// One refresh at a time, even if several requests hit 401 together
let refreshing: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const res = await fetch(API_ENDPOINTS.AUTH.REFRESH, { method: 'POST', credentials: 'include' });
        if (!res.ok) return null;
        const data = await res.json();
        if (data?.accessToken) {
          setAccessToken(data.accessToken);
          return data.accessToken as string;
        }
      } catch {
        /* network error: caller sees the original 401 */
      }
      return null;
    })().finally(() => { refreshing = null; });
  }
  return refreshing;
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

export default apiFetch;
