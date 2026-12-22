/**
 * NoSQL-injection guard. Replaces `express-mongo-sanitize`, which is unmaintained and
 * breaks on Express 5 (req.query became a read-only getter).
 * Strips keys that start with "$" or contain "." from req.body and req.params in place.
 */
function clean(value) {
  if (Array.isArray(value)) return value.forEach(clean);
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      if (key.startsWith('$') || key.includes('.')) delete value[key];
      else clean(value[key]);
    }
  }
}

export function mongoSanitize() {
  return (req, _res, next) => {
    clean(req.body);
    clean(req.params);
    // req.query is a getter in Express 5: sanitise the parsed object it returns
    clean(req.query);
    next();
  };
}
