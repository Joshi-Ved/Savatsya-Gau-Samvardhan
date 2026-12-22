import * as webpush from 'web-push';
import PushSubscription from '../models/PushSubscription.js';
import User from '../models/User.js';
import logger from './logger.js';

let configured = false;
let attempted = false;

function configure() {
  if (attempted) return configured;
  attempted = true;
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
    logger.warn('push', 'VAPID keys not set - browser push notifications are disabled. Run `npm run vapid` to generate a pair.');
    return false;
  }
  try {
    webpush.setVapidDetails(VAPID_SUBJECT || 'mailto:admin@example.com', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    configured = true;
  } catch (err) {
    logger.error('push', 'Invalid VAPID configuration', { error: err.message });
  }
  return configured;
}

export const isPushEnabled = () => configure();
export const getPublicKey = () => (configure() ? process.env.VAPID_PUBLIC_KEY : null);

/** Send a Web Push to every device of the given user ids. Never throws. */
export async function pushToUsers(userIds, payload) {
  if (!configure() || !userIds?.length) return { sent: 0, failed: 0 };
  const subs = await PushSubscription.find({ userId: { $in: userIds } });
  const body = JSON.stringify(payload);
  let sent = 0;
  let failed = 0;
  await Promise.all(subs.map(async (sub) => {
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, body, { TTL: 60 * 60 * 24 });
      sent += 1;
    } catch (err) {
      failed += 1;
      // 404/410 = the browser dropped this subscription; clean it up
      if (err.statusCode === 404 || err.statusCode === 410) await sub.deleteOne().catch(() => {});
      else logger.warn('push', 'Push delivery failed', { status: err.statusCode, error: err.message });
    }
  }));
  return { sent, failed };
}

export async function pushToAdmins(payload) {
  const admins = await User.find({ isAdmin: true }).select('_id').lean();
  return pushToUsers(admins.map((a) => a._id), payload);
}

/**
 * Optional owner alert through ntfy.sh (works on any phone with the free ntfy app, no login needed).
 * Only the order number and amount are sent - no customer details.
 */
export async function notifyOwnerNtfy({ title, message }) {
  const topic = process.env.NTFY_TOPIC;
  if (!topic) return false;
  try {
    const res = await fetch(`${process.env.NTFY_SERVER || 'https://ntfy.sh'}/${encodeURIComponent(topic)}`, {
      method: 'POST',
      headers: { Title: title, Tags: 'package' },
      body: message,
    });
    return res.ok;
  } catch (err) {
    logger.warn('push', 'ntfy delivery failed', { error: err.message });
    return false;
  }
}
