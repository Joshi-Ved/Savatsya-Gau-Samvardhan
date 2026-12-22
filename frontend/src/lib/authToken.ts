let accessToken: string | null = null;
const listeners = new Set<(token: string | null) => void>();

export function setAccessToken(token: string | null) {
  accessToken = token;
  listeners.forEach((fn) => fn(token));
}

export function getAccessToken() {
  return accessToken;
}

export function clearAccessToken() {
  setAccessToken(null);
}

/** Lets React state follow silent token refreshes done by apiFetch. Returns an unsubscribe function. */
export function onAccessTokenChange(fn: (token: string | null) => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
