const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const {
  sendOtp,
  verifyOtp,
  getMe,
  firebaseLogin,
  refreshAccessToken,
  getSessions,
  revokeSession,
  logout,
  logoutAll,
  deleteAccount,
} = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');

const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'test' ? 1000 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many authentication attempts from this IP. Please try again in 15 minutes.',
  },
});

router.post('/send-otp', authRateLimiter, sendOtp);
router.post('/verify-otp', authRateLimiter, verifyOtp);
router.post('/firebase-login', authRateLimiter, firebaseLogin);
router.post('/refresh', authRateLimiter, refreshAccessToken);
router.get('/me', protect, getMe);
router.get('/sessions', protect, getSessions);
router.delete('/sessions/:sessionId', protect, revokeSession);
router.post('/logout', protect, logout);
router.post('/logout-all', protect, logoutAll);
router.delete('/account', protect, deleteAccount);

module.exports = router;
