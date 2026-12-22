import express from 'express';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import dotenv from 'dotenv';
import { OAuth2Client } from 'google-auth-library';
import User from '../models/User.js';
import { signToken, hashPassword, comparePassword, verifyToken, generateAuthTokens, verifyRefreshToken } from '../utils/auth.js';
import { sendWelcomeEmail, sendPasswordResetEmail, sendPasswordResetConfirmationEmail } from '../utils/emailTemplates.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import logger from '../utils/logger.js';

const router = express.Router();

// The storefront (Vercel) and API (Render) are different sites in production, so the refresh cookie
// must be SameSite=None; Secure or browsers never send it and every page reload logs the user out.
const refreshCookieOptions = () => {
  const prod = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: prod,
    sameSite: prod ? 'none' : 'lax',
    maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
  };
};

// After a refresh token is rotated the previous one stays valid briefly, so two requests that refresh
// at the same moment (two tabs, React StrictMode, a retry) do not invalidate each other.
const ROTATION_GRACE_MS = 60 * 1000;
const googleClient = new OAuth2Client();

// --- Validation Schemas ---
const registerSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  name: z.string().trim().optional(),
});

const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

const googleAuthSchema = z.object({
  credential: z.string().min(1, 'Google credential token is required'),
});

const forgotPasswordSchema = z.object({
  email: z.string().email('Invalid email address'),
});

const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Token is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

router.post('/google', validate(googleAuthSchema), asyncHandler(async (req, res) => {
  const { credential } = req.body;

  let clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    dotenv.config();
    clientId = process.env.GOOGLE_CLIENT_ID;
  }

  if (!clientId) {
    logger.error('auth', 'Google Client ID is not configured on server (GOOGLE_CLIENT_ID missing in env)');
    return res.status(500).json({ error: 'Google authentication is not configured on the server. Please set GOOGLE_CLIENT_ID in server environment variables.' });
  }

  let ticket;
  try {
    ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: clientId,
    });
  } catch (err) {
    logger.error('auth', 'Failed to verify Google ID token', { error: err.message });
    return res.status(401).json({ error: 'Invalid or expired Google token' });
  }

  const payload = ticket.getPayload();
  if (!payload || !payload.email) {
    return res.status(400).json({ error: 'Google account does not contain a verified email address' });
  }

  const { sub: googleId, email, name, picture } = payload;
  const normalizedEmail = email.toLowerCase();

  let user = await User.findOne({ email: normalizedEmail });

  if (user) {
    // Existing user: Link Google ID and update avatar/name if missing
    let updated = false;
    if (!user.googleId) {
      user.googleId = googleId;
      user.isGoogleAuth = true;
      updated = true;
    }
    if (!user.name && name) {
      user.name = name;
      updated = true;
    }
    if (!user.avatar && picture) {
      user.avatar = picture;
      user.profilePicture = picture;
      updated = true;
    }
    if (updated) {
      await user.save();
    }
  } else {
    // New user registered via Google
    user = new User({
      email: normalizedEmail,
      name: name || normalizedEmail.split('@')[0],
      avatar: picture || null,
      profilePicture: picture || null,
      googleId,
      isGoogleAuth: true,
    });
    await user.save();

    // Send welcome email (fire-and-forget)
    try {
      await sendWelcomeEmail(normalizedEmail, user.name || 'Valued Customer');
      logger.info('auth', 'Welcome email sent to Google OAuth user', { email: normalizedEmail });
    } catch (emailError) {
      logger.warn('auth', 'Welcome email failed for Google OAuth user', { error: emailError.message });
    }
  }

  const isAdmin = user.isAdmin || false;
  // Generate access + refresh tokens
  const { accessToken, refreshToken, tokenId } = generateAuthTokens(String(user._id), {
    accessExpires: '20m',
    refreshExpires: '30d',
    isAdmin,
  });

  // Persist refresh token id on user for rotation/revocation
  user.refreshTokens = user.refreshTokens || [];
  user.refreshTokens.push({ tokenId, createdAt: new Date() });
  await user.save();

  // Set HttpOnly secure cookie for refresh token
  res.cookie('refreshToken', refreshToken, refreshCookieOptions());

  logger.info('auth', 'User logged in via Google OAuth', { email: user.email, userId: user._id });
  return res.json({
    accessToken,
    email: user.email,
    userId: user._id,
    name: user.name,
    avatar: user.avatar || user.profilePicture,
    isAdmin,
  });
}));

router.post('/register', validate(registerSchema), asyncHandler(async (req, res) => {
  const { email, password, name } = req.body;

  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) return res.status(409).json({ error: 'Email already in use' });

  const userData = { email: email.toLowerCase(), password };
  if (name) userData.name = name;

  const user = new User(userData);
  await user.save();

  // Send welcome email (fire-and-forget)
  try {
    const userName = user.name || name || 'Valued Customer';
    await sendWelcomeEmail(email.toLowerCase(), userName);
    logger.info('auth', 'Welcome email sent', { email: email.toLowerCase() });
  } catch (emailError) {
    logger.warn('auth', 'Welcome email failed', { error: emailError.message });
  }

  return res.status(201).json({ message: 'Registered successfully' });
}));

router.post('/login', validate(loginSchema), asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email: email.toLowerCase() });
  if (!user) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  const isAdmin = user.isAdmin || false;
  // Generate access + refresh tokens
  const { accessToken, refreshToken, tokenId } = generateAuthTokens(String(user._id), { accessExpires: '20m', refreshExpires: '30d', isAdmin });

  // Persist refresh token id on user for rotation/revocation
  user.refreshTokens = user.refreshTokens || [];
  user.refreshTokens.push({ tokenId, createdAt: new Date() });
  await user.save();

  // Set HttpOnly secure cookie for refresh token
  res.cookie('refreshToken', refreshToken, refreshCookieOptions());

  logger.info('auth', 'User logged in', { email: user.email });
  return res.json({ accessToken, email: user.email, userId: user._id, isAdmin });
}));

// Check if email exists (for testing) - DISABLED FOR SECURITY
/*
router.get('/check-email/:email', async (req, res) => {
  try {
    const { email } = req.params;
    const existing = await User.findOne({ email: email.toLowerCase() });
    return res.json({ exists: !!existing, email: email.toLowerCase() });
  } catch (err) {
    return res.status(500).json({ error: 'Server error' });
  }
});
*/

// Delete user (for testing only) - DISABLED FOR SECURITY
/*
router.delete('/delete-test-user/:email', async (req, res) => {
  try {
    const { email } = req.params;
    const result = await User.deleteOne({ email: email.toLowerCase() });
    return res.json({
      deleted: result.deletedCount > 0,
      email: email.toLowerCase(),
      count: result.deletedCount
    });
  } catch (err) {
    return res.status(500).json({ error: 'Server error' });
  }
});
*/

router.get('/me', asyncHandler(async (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader) return res.status(401).json({ error: 'No token' });

  const token = authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token provided' });

  const payload = verifyToken(token);
  const user = await User.findById(payload.userId).lean();
  if (!user) return res.status(404).json({ error: 'User not found' });

  return res.json({ email: user.email, userId: user._id, address: user.address || [], preferences: {} });
}));

// Refresh endpoint — rotates refresh token and issues new access token
router.post('/refresh', asyncHandler(async (req, res) => {
  const { refreshToken } = req.cookies || {};
  if (!refreshToken) return res.status(401).json({ error: 'No refresh token' });

  let payload;
  try {
    payload = verifyRefreshToken(refreshToken);
  } catch (err) {
    return res.status(401).json({ error: 'Invalid refresh token' });
  }

  const { userId, tokenId } = payload;
  const user = await User.findById(userId);
  if (!user) return res.status(401).json({ error: 'Invalid refresh token user' });

  // Check tokenId exists on user and was not rotated away longer than the grace period ago
  const found = (user.refreshTokens || []).find(rt => rt.tokenId === tokenId);
  if (!found) return res.status(401).json({ error: 'Refresh token not recognized' });
  if (found.rotatedAt && Date.now() - new Date(found.rotatedAt).getTime() > ROTATION_GRACE_MS) {
    return res.status(401).json({ error: 'Refresh token not recognized' });
  }

  // Rotate: issue a new tokenId, mark the old one as rotated (valid for the grace period only)
  const { accessToken, refreshToken: newRefreshToken, tokenId: newTokenId } = generateAuthTokens(String(user._id), { accessExpires: '20m', refreshExpires: '30d', isAdmin: user.isAdmin });

  const now = new Date();
  const staleBefore = new Date(now.getTime() - ROTATION_GRACE_MS);
  // Atomic updates to prevent VersionError during concurrent requests
  await User.updateOne(
    { _id: user._id, 'refreshTokens.tokenId': tokenId, 'refreshTokens.rotatedAt': { $exists: false } },
    { $set: { 'refreshTokens.$.rotatedAt': now } },
  );
  await User.updateOne({ _id: user._id }, { $pull: { refreshTokens: { rotatedAt: { $lt: staleBefore } } } });
  await User.updateOne({ _id: user._id }, { $push: { refreshTokens: { tokenId: newTokenId, createdAt: now } } });

  // Set new cookie
  res.cookie('refreshToken', newRefreshToken, refreshCookieOptions());

  return res.json({ accessToken, userId: user._id, email: user.email, isAdmin: user.isAdmin });
}));

// Logout endpoint: clear refresh token cookie and remove tokenId from DB if present
router.post('/logout', asyncHandler(async (req, res) => {
  const { refreshToken } = req.cookies || {};
  if (refreshToken) {
    try {
      const payload = verifyRefreshToken(refreshToken);
      const { userId, tokenId } = payload;
      const user = await User.findById(userId);
      if (user) {
        user.refreshTokens = (user.refreshTokens || []).filter(rt => rt.tokenId !== tokenId);
        await user.save();
      }
    } catch (e) {
      // ignore
    }
  }

  // Clear cookie
  res.clearCookie('refreshToken', { ...refreshCookieOptions(), maxAge: undefined });
  return res.json({ ok: true, message: 'Logged out successfully' });
}));

// Forgot password endpoint
router.post('/forgot-password', validate(forgotPasswordSchema), asyncHandler(async (req, res) => {
  const { email } = req.body;

  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ error: 'Database unavailable. Please try again later or contact support.' });
  }

  const user = await User.findOne({ email: email.toLowerCase() }).maxTimeMS(10000);

  if (!user) {
    // For security, don't reveal if email exists or not
    return res.json({ ok: true, message: 'If an account with that email exists, a password reset link has been sent.' });
  }

  const resetToken = crypto.randomBytes(32).toString('hex');
  const hashedToken = crypto.createHash('sha256').update(resetToken).digest('hex');

  user.passwordResetToken = hashedToken;
  user.passwordResetExpires = Date.now() + 60 * 60 * 1000; // 1 hour
  await user.save();

  try {
    await sendPasswordResetEmail(user.email, resetToken, user.name);
    logger.info('auth', 'Password reset email sent', { userId: user._id });
  } catch (emailError) {
    logger.warn('auth', 'Password reset email failed', { error: emailError.message });
  }

  return res.json({ ok: true, message: 'If an account with that email exists, a password reset link has been sent.' });
}));

// Reset password endpoint
router.post('/reset-password', validate(resetPasswordSchema), asyncHandler(async (req, res) => {
  const { token, password } = req.body;

  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ error: 'Database unavailable. Please try again later or contact support.' });
  }

  const hashedToken = crypto.createHash('sha256').update(token).digest('hex');

  const user = await User.findOne({
    passwordResetToken: hashedToken,
    passwordResetExpires: { $gt: Date.now() }
  }).maxTimeMS(10000);

  if (!user) {
    return res.status(400).json({ error: 'Invalid or expired reset token' });
  }

  user.password = password;
  user.passwordResetToken = undefined;
  user.passwordResetExpires = undefined;
  user.passwordChangedAt = new Date();
  await user.save();

  logger.info('auth', 'Password successfully reset', { userId: user._id });

  try {
    await sendPasswordResetConfirmationEmail(user.email, user.name);
  } catch (emailError) {
    logger.warn('auth', 'Password reset confirmation email failed', { error: emailError.message });
  }

  return res.json({ ok: true, message: 'Password has been successfully reset. You can now log in with your new password.' });
}));

export default router;
