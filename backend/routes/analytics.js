import express from 'express';
import rateLimit from 'express-rate-limit';
import Order from '../models/Order.js';
import User from '../models/User.js';
import { authenticateJWT, optionalAuth, requireAdmin } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import logger from '../utils/logger.js';

const router = express.Router();

// In-memory store for active users (for simple tracking)
const activeUsers = new Set();

// Rate limit tracking endpoint to prevent abuse
const trackLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 30, // 30 requests per minute per IP
  message: 'Too many tracking requests',
});

// GET /api/analytics/dashboard - Get dashboard stats
router.get('/dashboard', authenticateJWT, requireAdmin, asyncHandler(async (req, res) => {
    // Revenue = money actually received: paid orders only (unpaid/abandoned checkouts and cancellations are excluded)
    const [revenueAgg, totalOrders, totalUsers, pendingVerification] = await Promise.all([
        Order.aggregate([
            { $match: { paymentStatus: 'verified', status: { $ne: 'cancelled' } } },
            { $group: { _id: null, total: { $sum: '$total' } } },
        ]),
        Order.countDocuments(),
        User.countDocuments(),
        Order.countDocuments({ paymentStatus: 'awaiting_verification' }),
    ]);
    const totalRevenue = revenueAgg[0]?.total || 0;
    const recentOrders = await Order.find()
        .sort({ createdAt: -1 })
        .limit(5)
        .populate('userId', 'name email');
    const statusDistribution = await Order.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 } } }
    ]);

    res.json({
        totalRevenue,
        totalOrders,
        totalUsers,
        pendingVerification,
        recentOrders,
        statusDistribution
    });
}));

// POST /api/analytics/track - Track user actions and broadcast to admins
router.post('/track', trackLimiter, optionalAuth, asyncHandler(async (req, res) => {
    const { actionType, payload } = req.body || {};
    // The caller's identity comes from their token, never from the request body (it could be spoofed)
    const userId = req.user?.userId ? String(req.user.userId) : null;

    if (typeof actionType !== 'string' || !/^[a-z_]{1,40}$/.test(actionType)) {
      return res.status(400).json({ error: 'Invalid actionType' });
    }
    // Keep broadcasts small: this endpoint is public
    let safePayload = {};
    try {
      const text = JSON.stringify(payload ?? {});
      safePayload = text.length <= 1000 ? JSON.parse(text) : { truncated: true };
    } catch { safePayload = {}; }

    if (userId) {
        activeUsers.add(userId);
        setTimeout(() => activeUsers.delete(userId), 5 * 60 * 1000);
    }

    if (req.app.locals.broadcast) {
        req.app.locals.broadcast({
            type: 'user_action',
            actionType,
            payload: safePayload,
            user: userId || 'Anonymous',
            timestamp: new Date()
        });
    }

    res.json({ success: true });
}));

// GET /api/analytics/active-users - Get count of active users
router.get('/active-users', authenticateJWT, requireAdmin, asyncHandler(async (req, res) => {
    res.json({ count: activeUsers.size });
}));

export default router;
