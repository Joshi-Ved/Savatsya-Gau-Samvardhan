import express from 'express';
import { z } from 'zod';
import PushSubscription from '../models/PushSubscription.js';
import { authenticateJWT } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler, AppError } from '../middleware/errorHandler.js';
import { getPublicKey, pushToUsers } from '../utils/push.js';

const router = express.Router();

// GET /api/push/public-key - the browser needs this to subscribe
router.get('/public-key', (req, res) => {
  const key = getPublicKey();
  if (!key) return res.status(503).json({ error: 'Push notifications are not configured on the server' });
  res.json({ publicKey: key });
});

const subscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
});

router.post('/subscribe', authenticateJWT, validate(subscribeSchema), asyncHandler(async (req, res) => {
  if (!getPublicKey()) throw new AppError('Push notifications are not configured on the server', 503);
  await PushSubscription.findOneAndUpdate(
    { endpoint: req.body.endpoint },
    { userId: req.user.userId, keys: req.body.keys, userAgent: req.get('user-agent') },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  );
  res.status(201).json({ success: true });
}));

router.post('/unsubscribe', authenticateJWT, validate(z.object({ endpoint: z.string().url() })), asyncHandler(async (req, res) => {
  await PushSubscription.deleteOne({ endpoint: req.body.endpoint, userId: req.user.userId });
  res.json({ success: true });
}));

// POST /api/push/test - sends a test notification to the caller's own devices
router.post('/test', authenticateJWT, asyncHandler(async (req, res) => {
  const result = await pushToUsers([req.user.userId], { title: 'Notifications are on', body: 'You will be alerted about your orders here.', url: '/' });
  res.json(result);
}));

export default router;
