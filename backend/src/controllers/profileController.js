const mongoose = require('mongoose');
const User = require('../models/User');
const fallbackStore = require('../utils/fallbackStore');

const isDbReady = () => mongoose.connection.readyState === 1;

const findDbUser = async (userId, phone, selectFields = '') => {
  if (!isDbReady()) return null;
  const rawId = String(userId || '');
  const cleanPhone = (phone || rawId).replace(/[^0-9]/g, '').slice(-10);
  try {
    if (mongoose.isValidObjectId(rawId)) {
      return selectFields ? await User.findById(rawId).select(selectFields) : await User.findById(rawId);
    } else if (cleanPhone && cleanPhone.length === 10) {
      return selectFields ? await User.findOne({ phoneNumber: cleanPhone }).select(selectFields) : await User.findOne({ phoneNumber: cleanPhone });
    }
  } catch (e) {}
  return null;
};

const getProfile = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';

    const user = await findDbUser(userId, req.user?.phoneNumber, '-otp -otpExpiry');
    if (user) {
      fallbackStore.cacheUser(user);
      return res.status(200).json({ success: true, user, isDbConnected: true });
    }

    const fallbackUser = fallbackStore.getUserById(userId);
    res.status(200).json({ success: true, user: fallbackUser, isDbConnected: false });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch profile.' });
  }
};

const updateProfile = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';
    const { name, accountNumber, bankName, email } = req.body;

    const user = await findDbUser(userId, req.user?.phoneNumber);
    if (user) {
      if (name !== undefined) user.name = name.trim();
      if (accountNumber !== undefined) user.accountNumber = accountNumber.trim();
      if (bankName !== undefined) user.bankName = bankName.trim();
      if (email !== undefined) user.email = email.trim();

      await user.save();
      fallbackStore.cacheUser(user);

      return res.status(200).json({
        success: true,
        message: 'Profile updated successfully.',
        user: {
          id: user._id,
          phoneNumber: user.phoneNumber,
          name: user.name,
          bankName: user.bankName,
          accountNumber: user.accountNumber,
          email: user.email,
          isOnboarded: user.isOnboarded,
          tutorialStatus: user.tutorialStatus,
        },
      });
    }

    const updated = fallbackStore.updateUser(userId, {
      name: name !== undefined ? name.trim() : undefined,
      accountNumber: accountNumber !== undefined ? accountNumber.trim() : undefined,
      bankName: bankName !== undefined ? bankName.trim() : undefined,
      email: email !== undefined ? email.trim() : undefined,
    });

    res.status(200).json({
      success: true,
      message: 'Profile updated successfully (Session Mode).',
      user: updated,
      isDbConnected: false,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to update profile.' });
  }
};

const updateTutorialStatus = async (req, res) => {
  try {
    const { module: modName, completed } = req.body;
    const userId = req.user ? req.user._id : 'demo-user-id';

    const user = await findDbUser(userId, req.user?.phoneNumber);
    if (user) {
      if (!user.tutorialStatus) {
        user.tutorialStatus = {};
      }
      user.tutorialStatus[modName] = Boolean(completed);
      user.markModified('tutorialStatus');
      await user.save();
      fallbackStore.cacheUser(user);

      return res.status(200).json({
        success: true,
        message: `Tutorial for ${modName} marked as ${completed ? 'completed' : 'pending'}.`,
        tutorialStatus: user.tutorialStatus,
        isDbConnected: true,
      });
    }

    const updatedStatus = fallbackStore.updateTutorialStatus(userId, modName, completed);

    return res.status(200).json({
      success: true,
      message: `Tutorial for ${modName} marked as ${completed ? 'completed' : 'pending'}.`,
      tutorialStatus: updatedStatus,
      isDbConnected: false,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to update tutorial progress: ' + err.message });
  }
};

const resetTutorialStatus = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';
    const targetModule = req.body ? req.body.module : null;

    const user = await findDbUser(userId, req.user?.phoneNumber);
    if (user) {
      if (!user.tutorialStatus) {
        user.tutorialStatus = {};
      }
      if (targetModule) {
        user.tutorialStatus[targetModule] = false;
      } else {
        user.tutorialStatus = {
          dashboard: false,
          transactions: false,
          recurring: false,
          reports: false,
          accounts: false,
          family: false,
          planning: false,
          loans: false,
        };
      }
      user.markModified('tutorialStatus');
      await user.save();
      fallbackStore.cacheUser(user);

      return res.status(200).json({
        success: true,
        message: targetModule ? `Tutorial for ${targetModule} reset.` : 'All tutorials reset.',
        tutorialStatus: user.tutorialStatus,
        isDbConnected: true,
      });
    }

    const resetStatus = fallbackStore.resetTutorialStatus(userId, targetModule);

    return res.status(200).json({
      success: true,
      message: targetModule ? `Tutorial for ${targetModule} reset.` : 'All tutorials reset.',
      tutorialStatus: resetStatus,
      isDbConnected: false,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to reset tutorials: ' + err.message });
  }
};

const DEFAULT_SMS_PREFERENCES = {
  enabled: true,
  recurringEnabled: true,
  recurring3DaysBefore: true,
  recurringDueToday: true,
  budgetReached: true,
  budgetExceeded: true,
  consentAccepted: true,
  dndAcknowledged: false,
  timezone: 'Asia/Kolkata',
};

const getSmsPreferences = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';
    const user = await findDbUser(userId, req.user?.phoneNumber, 'phoneNumber isPhoneVerified phoneVerifiedAt smsPreferences');
    if (user) {
      return res.status(200).json({
        success: true,
        phoneNumber: user.phoneNumber,
        isPhoneVerified: user.isPhoneVerified !== false,
        phoneVerifiedAt: user.phoneVerifiedAt || null,
        smsPreferences: { ...DEFAULT_SMS_PREFERENCES, ...(user.smsPreferences?.toObject ? user.smsPreferences.toObject() : user.smsPreferences || {}) },
        isDbConnected: true,
      });
    }

    const fallbackUser = fallbackStore.getUserById(userId);
    res.status(200).json({
      success: true,
      phoneNumber: fallbackUser?.phoneNumber || '',
      isPhoneVerified: fallbackUser?.isPhoneVerified !== false,
      smsPreferences: { ...DEFAULT_SMS_PREFERENCES, ...(fallbackUser?.smsPreferences || {}) },
      isDbConnected: false,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to retrieve SMS preferences.' });
  }
};

const updateSmsPreferences = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';
    const allowedBoolKeys = [
      'enabled',
      'recurringEnabled',
      'recurring3DaysBefore',
      'recurringDueToday',
      'budgetReached',
      'budgetExceeded',
      'consentAccepted',
      'dndAcknowledged',
    ];

    const user = await findDbUser(userId, req.user?.phoneNumber);
    if (user) {
      const current = {
        ...DEFAULT_SMS_PREFERENCES,
        ...(user.smsPreferences?.toObject ? user.smsPreferences.toObject() : user.smsPreferences || {}),
      };

      allowedBoolKeys.forEach((k) => {
        if (req.body[k] !== undefined) {
          current[k] = Boolean(req.body[k]);
        }
      });

      if (typeof req.body.timezone === 'string' && req.body.timezone.trim()) {
        current.timezone = req.body.timezone.trim();
      }
      if (req.body.consentAccepted !== undefined || req.body.enabled !== undefined || req.body.dndAcknowledged !== undefined) {
        current.consentUpdatedAt = new Date();
      }

      user.smsPreferences = current;
      user.markModified('smsPreferences');
      await user.save();
      fallbackStore.cacheUser(user);

      return res.status(200).json({
        success: true,
        message: 'SMS notification preferences updated successfully.',
        phoneNumber: user.phoneNumber,
        isPhoneVerified: user.isPhoneVerified !== false,
        smsPreferences: user.smsPreferences,
        isDbConnected: true,
      });
    }

    const updated = fallbackStore.updateUser(userId, {
      smsPreferences: { ...DEFAULT_SMS_PREFERENCES, ...req.body },
    });
    res.status(200).json({
      success: true,
      message: 'SMS preferences updated (Session Mode).',
      phoneNumber: updated?.phoneNumber || '',
      isPhoneVerified: true,
      smsPreferences: updated?.smsPreferences || DEFAULT_SMS_PREFERENCES,
      isDbConnected: false,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to update SMS preferences.' });
  }
};

const VALID_LANGUAGES = ['en', 'ta', 'hi', 'te', 'kn', 'ml'];
const VALID_THEMES = ['light', 'dark', 'system'];

const updatePreferences = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';
    const { language, themePreference, notificationPreferences, privacySettings } = req.body;

    const user = await findDbUser(userId, req.user?.phoneNumber);
    if (user) {
      if (language && VALID_LANGUAGES.includes(language)) {
        user.language = language;
      }
      if (themePreference && VALID_THEMES.includes(themePreference)) {
        user.themePreference = themePreference;
      }
      if (notificationPreferences && typeof notificationPreferences === 'object') {
        const currentNotif = user.notificationPreferences?.toObject
          ? user.notificationPreferences.toObject()
          : { ...(user.notificationPreferences || {}) };
        ['inAppEnabled', 'pushEnabled', 'budget50Alert', 'budget80Alert', 'budget100Alert', 'overdueReminders'].forEach(
          (k) => {
            if (notificationPreferences[k] !== undefined) {
              currentNotif[k] = Boolean(notificationPreferences[k]);
            }
          }
        );
        user.notificationPreferences = currentNotif;
        user.markModified('notificationPreferences');
      }
      if (privacySettings && typeof privacySettings === 'object') {
        const currentPriv = user.privacySettings?.toObject
          ? user.privacySettings.toObject()
          : { ...(user.privacySettings || {}) };
        [
          'shareIncomeWithFamily',
          'shareExpensesWithFamily',
          'shareTransactionsWithFamily',
          'shareBudgetsWithFamily',
          'shareRecurringWithFamily',
          'shareSavingsWithFamily',
        ].forEach((k) => {
          if (privacySettings[k] !== undefined) {
            currentPriv[k] = Boolean(privacySettings[k]);
          }
        });
        user.privacySettings = currentPriv;
        user.markModified('privacySettings');
      }

      await user.save();
      fallbackStore.cacheUser(user);

      return res.status(200).json({
        success: true,
        message: 'Preferences updated successfully.',
        language: user.language,
        themePreference: user.themePreference,
        notificationPreferences: user.notificationPreferences,
        privacySettings: user.privacySettings,
      });
    }

    const updated = fallbackStore.updateUser(userId, {
      ...(language && VALID_LANGUAGES.includes(language) ? { language } : {}),
      ...(themePreference && VALID_THEMES.includes(themePreference) ? { themePreference } : {}),
      ...(notificationPreferences ? { notificationPreferences } : {}),
      ...(privacySettings ? { privacySettings } : {}),
    });

    return res.status(200).json({
      success: true,
      message: 'Preferences updated (Session Mode).',
      language: updated?.language || 'en',
      themePreference: updated?.themePreference || 'light',
      notificationPreferences: updated?.notificationPreferences || {},
      privacySettings: updated?.privacySettings || {},
      isDbConnected: false,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to update preferences.' });
  }
};

module.exports = {
  getProfile,
  updateProfile,
  updateTutorialStatus,
  resetTutorialStatus,
  getSmsPreferences,
  updateSmsPreferences,
  updatePreferences,
};
