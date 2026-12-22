import { verifyToken } from '../utils/auth.js';
import logger from '../utils/logger.js';

/** Reads "Authorization: Bearer <jwt>" and returns the verified payload, or throws. */
export function readAccessToken(req) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) throw Object.assign(new Error('No token provided'), { code: 'NO_TOKEN' });
  const payload = verifyToken(token);
  // Refresh tokens are signed with the same secret; they must never work as access tokens.
  if (payload.tokenId) throw new Error('Refresh token used as access token');
  return payload;
}

export function authenticateJWT(req, res, next) {
  try {
    req.user = readAccessToken(req);
    return next();
  } catch (err) {
    if (err.code === 'NO_TOKEN') return res.status(401).json({ error: 'No token provided' });
    logger.warn('auth', 'JWT verification failed', { error: err?.message || String(err) });
    return res.status(401).json({ error: 'Invalid token' });
  }
}

/** Attaches req.user when a valid token is sent, but lets anonymous requests through. */
export function optionalAuth(req, _res, next) {
  try { req.user = readAccessToken(req); } catch { /* anonymous */ }
  next();
}

export function requireAdmin(req, res, next) {
  if (!req.user?.isAdmin) return res.status(403).json({ error: 'Forbidden' });
  next();
}
