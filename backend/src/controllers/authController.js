const mongoose = require('mongoose');
const User = require('../models/User');
const UserSession = require('../models/UserSession');
const Transaction = require('../models/Transaction');
const RecurringPayment = require('../models/RecurringPayment');
const Budget = require('../models/Budget');
const SavingsGoal = require('../models/SavingsGoal');
const Account = require('../models/Account');
const Loan = require('../models/Loan');
const Notification = require('../models/Notification');
const SmsNotificationLog = require('../models/SmsNotificationLog');
const FamilyMember = require('../models/FamilyMember');
const FamilyInvitation = require('../models/FamilyInvitation');
const Workspace = require('../models/Workspace');
const generateToken = require('../utils/generateToken');
const { generateRefreshToken } = require('../utils/generateToken');
const { sendRealOtp, verifyTwilioVerifyOtp } = require('../services/smsService');
const fallbackStore = require('../utils/fallbackStore');
const { linkUserToFamiliesOnLogin, resolveFamilyContext } = require('../utils/familyAuth');
const { hashTokenValue, verifyHashedValue, getClientIp } = require('../utils/security');

const isDbReady = () => mongoose.connection.readyState === 1;
const OTP_RESEND_COOLDOWN_MS = (Number(process.env.OTP_RESEND_COOLDOWN_SEC) || 30) * 1000;
const OTP_MAX_SENDS_PER_WINDOW = Number(process.env.OTP_MAX_SENDS_PER_WINDOW) || 5;
const OTP_WINDOW_MS = 15 * 60 * 1000;
const OTP_MAX_ATTEMPTS = Number(process.env.OTP_MAX_ATTEMPTS) || 5;
const OTP_LOCK_MS = 15 * 60 * 1000;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const DUMMY_TEST_OTP = (process.env.DUMMY_TEST_OTP || '123456').trim();

const hasConfiguredSmsProvider = () =>
  Boolean(
    (process.env.TWILIO_ACCOUNT_SID?.trim() &&
      process.env.TWILIO_AUTH_TOKEN?.trim() &&
      (process.env.TWILIO_VERIFY_SERVICE_SID?.trim() ||
        process.env.TWILIO_PHONE_NUMBER?.trim())) ||
      process.env.FAST2SMS_API_KEY?.trim() ||
      process.env.TWO_FACTOR_API_KEY?.trim() ||
      process.env.SMS_WEBHOOK_URL?.trim()
  );

const isDummyOtpEnabled = () =>
  process.env.ALLOW_DUMMY_OTP === 'true' ||
  (process.env.ALLOW_DUMMY_OTP !== 'false' &&
    process.env.ALLOW_DEMO_AUTH !== 'false' &&
    !hasConfiguredSmsProvider());

const detectPlatform = (req) => {
  const h = (req.headers['x-platform'] || '').toLowerCase();
  if (['android', 'ios', 'website'].includes(h)) return h;
  return /mobile|android|iphone|ipad/i.test(req.headers['user-agent'] || '') ? 'android' : 'website';
};

const createSessionForUser = async (req, userId) => {
  if (!isDbReady() || !mongoose.isValidObjectId(userId)) {
    return { token: generateToken(userId), refreshToken: null, sessionId: null };
  }
  const rawRefresh = generateRefreshToken();
  const session = await UserSession.create({
    user: userId,
    refreshTokenHash: hashTokenValue(rawRefresh),
    deviceName: (req.headers['x-device-name'] || '').trim() || (detectPlatform(req) === 'website' ? 'Web Browser' : 'Mobile Device'),
    platform: detectPlatform(req),
    ipAddress: getClientIp(req),
    userAgent: (req.headers['user-agent'] || '').slice(0, 250),
    isActive: true,
    expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
  });
  const token = generateToken(userId, session._id);
  return { token, refreshToken: rawRefresh, sessionId: String(session._id) };
};

const formatUserPayload = (user, famCtx) => ({
  _id: user._id,
  id: user._id,
  phoneNumber: user.phoneNumber,
  name: user.name,
  email: user.email,
  avatar: user.avatar,
  bankName: user.bankName,
  accountNumber: user.accountNumber,
  isOnboarded: Boolean(user.isOnboarded),
  isPhoneVerified: Boolean(user.isPhoneVerified),
  language: user.language || 'en',
  themePreference: user.themePreference || 'light',
  customCategories: user.customCategories || { income: [], expense: [] },
  smsPreferences: user.smsPreferences,
  notificationPreferences: user.notificationPreferences,
  privacySettings: user.privacySettings,
  tutorialStatus: user.tutorialStatus,
  familyContext: famCtx?.workspace
    ? {
        familyId: famCtx.workspace._id,
        familyName: famCtx.workspace.name,
        role: famCtx.role,
        isHeadOfFamily: famCtx.isHead,
      }
    : null,
});

// Send OTP
const sendOtp = async (req, res) => {
  try {
    const { phoneNumber } = req.body;

    if (!phoneNumber || String(phoneNumber).trim().length < 10) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid 10-digit mobile number.',
      });
    }

    const cleanPhone = String(phoneNumber).trim().replace(/[^0-9]/g, '').slice(-10);
    if (!/^\d{10}$/.test(cleanPhone)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid mobile number format. Enter 10 digits.',
      });
    }

    const allowDemo = process.env.ALLOW_DEMO_AUTH !== 'false';
    const isDemoPhone = cleanPhone === '9876543210' && allowDemo;
    const useDummyOtp = isDemoPhone || isDummyOtpEnabled();
    const otp = useDummyOtp
      ? DUMMY_TEST_OTP
      : Math.floor(100000 + Math.random() * 900000).toString();
    const otpHash = hashTokenValue(otp);
    const otpExpiry = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes
    const now = new Date();

    if (isDbReady()) {
      let user = await User.findOne({ phoneNumber: cleanPhone });
      if (user) {
        if (user.isBlocked) {
          return res.status(403).json({
            success: false,
            message: user.blockReason || 'Your account has been suspended.',
          });
        }

        // Enforce resend cooldown & window limit (skipped for demo phone in non-prod)
        if (!isDemoPhone && user.otpLastSentAt) {
          const elapsed = now.getTime() - new Date(user.otpLastSentAt).getTime();
          if (elapsed < OTP_RESEND_COOLDOWN_MS) {
            const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000);
            return res.status(429).json({
              success: false,
              message: `Please wait ${waitSec} seconds before requesting a new OTP.`,
              retryAfterSeconds: waitSec,
            });
          }
        }

        const windowStart = user.otpSendWindowStart ? new Date(user.otpSendWindowStart).getTime() : 0;
        const withinWindow = windowStart && (now.getTime() - windowStart) < OTP_WINDOW_MS;
        const nextCount = withinWindow ? (user.otpSendCount || 0) + 1 : 1;

        if (!isDemoPhone && withinWindow && nextCount > OTP_MAX_SENDS_PER_WINDOW) {
          return res.status(429).json({
            success: false,
            message: 'Too many OTP requests for this number. Please try again after 15 minutes.',
          });
        }

        user.otp = otpHash;
        user.otpExpiry = otpExpiry;
        user.otpAttempts = 0;
        user.otpLockedUntil = null;
        user.otpLastSentAt = now;
        user.otpSendCount = nextCount;
        user.otpSendWindowStart = withinWindow ? user.otpSendWindowStart : now;
        await user.save();
      } else {
        user = new User({
          phoneNumber: cleanPhone,
          otp: otpHash,
          otpExpiry,
          otpAttempts: 0,
          otpLastSentAt: now,
          otpSendCount: 1,
          otpSendWindowStart: now,
          isOnboarded: false,
          isPhoneVerified: false,
          phoneVerifiedAt: null,
        });
        await user.save();
      }
    } else {
      fallbackStore.saveOtp(cleanPhone, otp);
    }

    const smsResult = await sendRealOtp(cleanPhone, otp);

    const responsePayload = {
      success: true,
      message: smsResult.success
        ? `SMS OTP sent to +91 ${cleanPhone.slice(-10)} via ${smsResult.provider}.`
        : useDummyOtp
          ? `Test mode active: use dummy OTP ${otp} for +91 ${cleanPhone.slice(-10)}.`
          : 'OTP generated. Check your SMS inbox or configured verification channel.',
      phoneNumber: cleanPhone,
      expiresInSeconds: 600,
      resendCooldownSeconds: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
      smsDelivered: smsResult.success,
      provider: smsResult.provider || 'Dev Console',
      isDbConnected: isDbReady(),
    };

    // Expose OTP in dev/test, for demo phone, or when dummy test OTP is active and no real SMS was delivered
    if (process.env.NODE_ENV !== 'production' || isDemoPhone || (!smsResult.success && useDummyOtp)) {
      responsePayload.otp = otp;
      responsePayload.isDummyOtp = useDummyOtp;
    }

    return res.status(200).json(responsePayload);
  } catch (err) {
    console.error('[Auth] sendOtp error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to generate OTP. Please try again shortly.',
    });
  }
};

// Verify OTP
const verifyOtp = async (req, res) => {
  try {
    const { phoneNumber, otp } = req.body;

    if (!phoneNumber || !otp) {
      return res.status(400).json({
        success: false,
        message: 'Phone number and OTP are required.',
      });
    }

    const cleanPhone = String(phoneNumber).trim().replace(/[^0-9]/g, '').slice(-10);
    const inputOtp = String(otp).trim();

    if (!/^\d{10}$/.test(cleanPhone) || !/^\d{4,8}$/.test(inputOtp)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid phone number or OTP format.',
      });
    }

    const allowDemo = process.env.ALLOW_DEMO_AUTH !== 'false';
    const isDemoCred = cleanPhone === '9876543210' && inputOtp === DUMMY_TEST_OTP && allowDemo;
    const isDummyCred = isDummyOtpEnabled() && inputOtp === DUMMY_TEST_OTP;

    if (isDbReady()) {
      const user = await User.findOne({ phoneNumber: cleanPhone });
      if (!user) {
        return res.status(404).json({
          success: false,
          message: 'No user found for this mobile number. Please request a new OTP.',
        });
      }

      if (user.isBlocked) {
        return res.status(403).json({
          success: false,
          message: user.blockReason || 'Your account has been suspended.',
        });
      }

      if (user.otpLockedUntil && new Date() < new Date(user.otpLockedUntil)) {
        const waitMin = Math.ceil((new Date(user.otpLockedUntil).getTime() - Date.now()) / 60000);
        return res.status(429).json({
          success: false,
          message: `Too many invalid OTP attempts. Try again in ${waitMin} minute(s).`,
        });
      }

      // Check expiry before comparing (except explicit demo/dummy test credential)
      if (!isDemoCred && !isDummyCred && (!user.otpExpiry || new Date() > new Date(user.otpExpiry))) {
        return res.status(400).json({
          success: false,
          message: 'OTP has expired. Please request a fresh OTP.',
        });
      }

      const isTwilioApproved = await verifyTwilioVerifyOtp(cleanPhone, inputOtp);
      const isHashValid = verifyHashedValue(inputOtp, user.otp);
      const isValid = isTwilioApproved || isHashValid || isDemoCred || isDummyCred;

      if (!isValid) {
        user.otpAttempts = (user.otpAttempts || 0) + 1;
        if (user.otpAttempts >= OTP_MAX_ATTEMPTS) {
          user.otpLockedUntil = new Date(Date.now() + OTP_LOCK_MS);
        }
        await user.save();
        return res.status(400).json({
          success: false,
          message:
            user.otpAttempts >= OTP_MAX_ATTEMPTS
              ? 'Maximum invalid OTP attempts reached. Account locked for 15 minutes.'
              : 'Invalid OTP. Please check the code and try again.',
        });
      }

      user.otp = undefined;
      user.otpExpiry = undefined;
      user.otpAttempts = 0;
      user.otpLockedUntil = null;
      user.isPhoneVerified = true;
      user.phoneVerifiedAt = new Date();
      user.lastLoginAt = new Date();
      user.lastActiveAt = new Date();
      user.loginCount = (user.loginCount || 0) + 1;

      const hasCompletedProfile = Boolean(
        user.isOnboarded ||
          (user.name &&
            user.name.trim() !== '' &&
            !user.name.startsWith('Customer ') &&
            user.name !== 'Customer')
      );
      if (hasCompletedProfile && !user.isOnboarded) {
        user.isOnboarded = true;
      }

      await user.save();
      await linkUserToFamiliesOnLogin(user);
      const famCtx = await resolveFamilyContext(user);
      fallbackStore.cacheUser(user);

      const { token, refreshToken, sessionId } = await createSessionForUser(req, user._id);

      return res.status(200).json({
        success: true,
        message: 'OTP verified successfully.',
        token,
        refreshToken,
        sessionId,
        isFirstTime: !hasCompletedProfile,
        user: formatUserPayload(user, famCtx),
        isDbConnected: true,
      });
    }

    // In-memory fallback (only when MongoDB is unavailable)
    const isVerified = fallbackStore.verifyOtp(cleanPhone, inputOtp) || isDemoCred || isDummyCred;
    if (!isVerified) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired OTP. Please request a fresh code.',
      });
    }

    const user = fallbackStore.getOrCreateUser(cleanPhone);
    const hasCompletedProfile = Boolean(
      user.isOnboarded ||
        (user.name &&
          user.name.trim() !== '' &&
          !user.name.startsWith('Customer ') &&
          user.name !== 'Customer')
    );
    if (hasCompletedProfile && !user.isOnboarded) {
      user.isOnboarded = true;
      fallbackStore.updateUser(user._id, { isOnboarded: true });
    }

    const token = generateToken(user._id);

    return res.status(200).json({
      success: true,
      message: 'OTP verified successfully (Session Mode).',
      token,
      isFirstTime: !hasCompletedProfile,
      user: {
        ...user,
        _id: user._id,
        id: user._id,
        isOnboarded: hasCompletedProfile,
      },
      isDbConnected: false,
    });
  } catch (err) {
    console.error('[Auth] verifyOtp error:', err);
    return res.status(500).json({
      success: false,
      message: 'Server error during OTP verification.',
    });
  }
};

// Verify Firebase ID token via Google Identity Toolkit REST API
const verifyFirebaseIdTokenOnServer = async (idToken) => {
  const apiKey = process.env.FIREBASE_WEB_API_KEY?.trim();
  if (!apiKey) {
    return { configured: false, valid: false, reason: 'FIREBASE_WEB_API_KEY is not configured on backend.' };
  }

  const endpoint = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`;
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });
  const data = await resp.json();
  if (!resp.ok || !Array.isArray(data?.users) || data.users.length === 0) {
    return { configured: true, valid: false, reason: 'Invalid or expired Firebase ID token.' };
  }
  const fbUser = data.users[0];
  return {
    configured: true,
    valid: true,
    uid: fbUser.localId,
    phoneNumber: fbUser.phoneNumber || '',
  };
};

// Google Firebase Phone Auth Verification
const firebaseLogin = async (req, res) => {
  try {
    const { phoneNumber, idToken } = req.body;

    if (!idToken) {
      return res.status(401).json({
        success: false,
        message: 'Firebase idToken is required for authentication.',
      });
    }

    const fbCheck = await verifyFirebaseIdTokenOnServer(idToken);
    if (!fbCheck.configured) {
      return res.status(503).json({
        success: false,
        message: fbCheck.reason,
      });
    }
    if (!fbCheck.valid) {
      return res.status(401).json({
        success: false,
        message: fbCheck.reason,
      });
    }

    const verifiedPhone = String(fbCheck.phoneNumber || phoneNumber || '')
      .replace(/[^0-9]/g, '')
      .slice(-10);

    if (!/^\d{10}$/.test(verifiedPhone)) {
      return res.status(400).json({
        success: false,
        message: 'Verified Firebase token does not contain a valid 10-digit mobile number.',
      });
    }

    if (phoneNumber) {
      const requestedClean = String(phoneNumber).replace(/[^0-9]/g, '').slice(-10);
      if (requestedClean && requestedClean !== verifiedPhone) {
        return res.status(403).json({
          success: false,
          message: 'Phone number mismatch with verified Firebase token.',
        });
      }
    }

    if (isDbReady()) {
      let user = await User.findOne({ phoneNumber: verifiedPhone });

      if (!user) {
        user = new User({
          phoneNumber: verifiedPhone,
          isOnboarded: false,
          isPhoneVerified: true,
          phoneVerifiedAt: new Date(),
        });
      } else {
        if (user.isBlocked) {
          return res.status(403).json({
            success: false,
            message: user.blockReason || 'Your account has been suspended.',
          });
        }
        user.isPhoneVerified = true;
        user.phoneVerifiedAt = new Date();
      }

      user.lastLoginAt = new Date();
      user.lastActiveAt = new Date();
      user.loginCount = (user.loginCount || 0) + 1;

      const hasCompletedProfile = Boolean(
        user.isOnboarded ||
          (user.name &&
            user.name.trim() !== '' &&
            !user.name.startsWith('Customer ') &&
            user.name !== 'Customer')
      );
      if (hasCompletedProfile && !user.isOnboarded) {
        user.isOnboarded = true;
      }

      await user.save();
      await linkUserToFamiliesOnLogin(user);
      const famCtx = await resolveFamilyContext(user);
      fallbackStore.cacheUser(user);

      const { token, refreshToken, sessionId } = await createSessionForUser(req, user._id);

      return res.status(200).json({
        success: true,
        message: 'Google Firebase Phone OTP verified successfully.',
        token,
        refreshToken,
        sessionId,
        isFirstTime: !hasCompletedProfile,
        user: formatUserPayload(user, famCtx),
        isDbConnected: true,
      });
    }

    const user = fallbackStore.getOrCreateUser(verifiedPhone);
    const token = generateToken(user._id);
    return res.status(200).json({
      success: true,
      message: 'Google Firebase Phone OTP verified (Session Mode).',
      token,
      isFirstTime: !user.isOnboarded,
      user,
      isDbConnected: false,
    });
  } catch (err) {
    console.error('[Auth] firebaseLogin error:', err);
    return res.status(500).json({ success: false, message: 'Firebase authentication failed.' });
  }
};

// POST /api/auth/refresh
const refreshAccessToken = async (req, res) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      return res.status(400).json({ success: false, message: 'refreshToken is required.' });
    }
    if (!isDbReady()) {
      return res.status(503).json({ success: false, message: 'Database required for token refresh.' });
    }

    const tokenHash = hashTokenValue(refreshToken);
    const session = await UserSession.findOne({
      refreshTokenHash: tokenHash,
      isActive: true,
      expiresAt: { $gt: new Date() },
    });

    if (!session) {
      return res.status(401).json({ success: false, message: 'Invalid or expired refresh token.' });
    }

    const user = await User.findById(session.user).select('-otp -otpExpiry -otpAttempts -otpLockedUntil');
    if (!user || user.isBlocked) {
      session.isActive = false;
      session.revokedAt = new Date();
      await session.save();
      return res.status(401).json({ success: false, message: 'Account unavailable or blocked.' });
    }

    const nextRefresh = generateRefreshToken();
    session.refreshTokenHash = hashTokenValue(nextRefresh);
    session.lastUsedAt = new Date();
    session.expiresAt = new Date(Date.now() + REFRESH_TTL_MS);
    await session.save();

    const accessToken = generateToken(user._id, session._id);

    return res.status(200).json({
      success: true,
      token: accessToken,
      refreshToken: nextRefresh,
      sessionId: String(session._id),
    });
  } catch (err) {
    console.error('[Auth] refresh error:', err);
    return res.status(500).json({ success: false, message: 'Failed to refresh session.' });
  }
};

// GET /api/auth/sessions
const getSessions = async (req, res) => {
  try {
    if (!isDbReady() || !mongoose.isValidObjectId(req.user._id)) {
      return res.status(200).json({ success: true, sessions: [] });
    }
    const sessions = await UserSession.find({
      user: req.user._id,
      isActive: true,
      expiresAt: { $gt: new Date() },
    })
      .select('-refreshTokenHash')
      .sort({ lastUsedAt: -1 });

    const enriched = sessions.map((s) => ({
      ...s.toObject(),
      isCurrent: req.sessionId ? String(s._id) === String(req.sessionId) : false,
    }));

    return res.status(200).json({ success: true, sessions: enriched });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load active sessions.' });
  }
};

// DELETE /api/auth/sessions/:sessionId
const revokeSession = async (req, res) => {
  try {
    if (!isDbReady()) {
      return res.status(200).json({ success: true, message: 'Session ended.' });
    }
    const { sessionId } = req.params;
    if (!mongoose.isValidObjectId(sessionId)) {
      return res.status(400).json({ success: false, message: 'Invalid session ID.' });
    }
    const session = await UserSession.findOne({ _id: sessionId, user: req.user._id });
    if (!session) {
      return res.status(404).json({ success: false, message: 'Session not found.' });
    }
    session.isActive = false;
    session.revokedAt = new Date();
    await session.save();
    return res.status(200).json({ success: true, message: 'Device session revoked.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to revoke session.' });
  }
};

// POST /api/auth/logout
const logout = async (req, res) => {
  try {
    if (isDbReady() && req.sessionId && mongoose.isValidObjectId(req.sessionId)) {
      await UserSession.updateOne(
        { _id: req.sessionId, user: req.user._id },
        { $set: { isActive: false, revokedAt: new Date() } }
      );
    }
    return res.status(200).json({ success: true, message: 'Logged out successfully.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Logout failed.' });
  }
};

// POST /api/auth/logout-all
const logoutAll = async (req, res) => {
  try {
    if (isDbReady() && mongoose.isValidObjectId(req.user._id)) {
      await UserSession.updateMany(
        { user: req.user._id, isActive: true },
        { $set: { isActive: false, revokedAt: new Date() } }
      );
    }
    return res.status(200).json({ success: true, message: 'Logged out from all devices.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to revoke all sessions.' });
  }
};

// Get current user profile
const getMe = async (req, res) => {
  try {
    const rawId = req.user ? req.user._id : 'demo-user-id';
    const cleanPhone = (req.user?.phoneNumber || String(rawId)).replace(/[^0-9]/g, '').slice(-10);

    if (isDbReady()) {
      let user = null;
      try {
        if (mongoose.isValidObjectId(rawId)) {
          user = await User.findById(rawId).select('-otp -otpExpiry -otpAttempts -otpLockedUntil');
        } else if (cleanPhone && cleanPhone.length === 10) {
          user = await User.findOne({ phoneNumber: cleanPhone }).select('-otp -otpExpiry -otpAttempts -otpLockedUntil');
        }
      } catch (e) {
        // ignore CastError
      }

      if (user) {
        await linkUserToFamiliesOnLogin(user);
        const famCtx = await resolveFamilyContext(user);
        fallbackStore.cacheUser(user);
        const userObj = formatUserPayload(user, famCtx);
        return res.status(200).json({
          success: true,
          user: userObj,
          isDbConnected: true,
        });
      }
    }

    const fallbackUser = fallbackStore.getUserById(rawId);
    return res.status(200).json({
      success: true,
      user: fallbackUser,
      isDbConnected: false,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Server error retrieving user data.' });
  }
};

// DELETE /api/auth/account (and /api/profile/account)
const deleteAccount = async (req, res) => {
  try {
    const userId = req.user?._id;
    const { confirmText } = req.body || {};

    if (confirmText && String(confirmText).trim().toUpperCase() !== 'DELETE') {
      return res.status(400).json({
        success: false,
        message: 'Confirmation text must equal "DELETE" to permanently delete your account.',
      });
    }

    if (!isDbReady() || !mongoose.isValidObjectId(userId)) {
      return res.status(200).json({
        success: true,
        message: 'Session account data cleared.',
      });
    }

    // Check if user is Head of Family with other active members
    const ownedFamilies = await Workspace.find({ owner: userId, type: 'family', status: 'active' });
    for (const fam of ownedFamilies) {
      const otherActive = await FamilyMember.countDocuments({
        familyId: fam._id,
        userId: { $ne: userId },
        status: 'active',
      });
      if (otherActive === 0) {
        fam.status = 'archived';
        await fam.save();
        await FamilyInvitation.updateMany(
          { familyId: fam._id, status: 'pending' },
          { $set: { status: 'cancelled', cancelledAt: new Date() } }
        );
      }
    }

    // Remove user's active memberships from other families
    await FamilyMember.updateMany(
      { userId },
      { $set: { status: 'removed', deactivatedAt: new Date() } }
    );
    await Workspace.updateMany(
      { 'members.user': userId },
      { $set: { 'members.$.status': 'removed', 'members.$.deactivatedAt': new Date() } }
    );

    // Purge user-owned financial data, logs, notifications & sessions
    await Promise.all([
      Transaction.deleteMany({ user: userId }),
      RecurringPayment.deleteMany({ user: userId }),
      Budget.deleteMany({ user: userId }),
      SavingsGoal.deleteMany({ user: userId }),
      Account.deleteMany({ user: userId }),
      Loan.deleteMany({ user: userId }),
      Notification.deleteMany({ user: userId }),
      SmsNotificationLog.deleteMany({ userId }),
      UserSession.deleteMany({ user: userId }),
      FamilyInvitation.deleteMany({ invitedUserId: userId, status: 'pending' }),
    ]);

    await User.deleteOne({ _id: userId });

    return res.status(200).json({
      success: true,
      message: 'Your My Money Notes account and associated personal financial records have been permanently deleted.',
    });
  } catch (err) {
    console.error('[Auth] deleteAccount error:', err);
    return res.status(500).json({ success: false, message: 'Failed to delete account.' });
  }
};

module.exports = {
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
};
