/**
 * Estimated delivery window.
 *
 * window.from = start + (DISPATCH_DAYS_MIN + TRANSIT_DAYS_MIN) business days
 * window.to   = start + (DISPATCH_DAYS_MAX + TRANSIT_DAYS_MAX) business days
 *
 * Business days skip Sundays (the courier network is assumed to deliver Mon-Sat).
 * Tune the numbers with env vars; defaults: dispatch 1-2 days, transit 3-5 days.
 */
function intEnv(name, fallback) {
  const n = parseInt(process.env[name], 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function addBusinessDays(date, days) {
  const d = new Date(date);
  let remaining = days;
  while (remaining > 0) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0) remaining -= 1; // 0 = Sunday
  }
  return d;
}

export function computeDeliveryWindow(start = new Date()) {
  const from = addBusinessDays(start, intEnv('DISPATCH_DAYS_MIN', 1) + intEnv('TRANSIT_DAYS_MIN', 3));
  let to = addBusinessDays(start, intEnv('DISPATCH_DAYS_MAX', 2) + intEnv('TRANSIT_DAYS_MAX', 5));
  if (to < from) to = from;
  return { from, to };
}

export function formatDeliveryWindow(window) {
  if (!window?.from || !window?.to) return null;
  const fmt = (d) => new Date(d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
  return `${fmt(window.from)} – ${fmt(window.to)}`;
}
