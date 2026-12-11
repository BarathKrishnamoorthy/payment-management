const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const FamilyInvitation = require('../models/FamilyInvitation');
const SmsNotificationLog = require('../models/SmsNotificationLog');
const User = require('../models/User');
const {
  checkAndSendRecurringNotifications,
  retryFailedSmsNotifications,
} = require('../services/notificationService');
const fallbackStore = require('../utils/fallbackStore');
const { expireStaleInvitations } = require('./invitationController');

const getNotifications = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';

    if (mongoose.connection.readyState !== 1 || !mongoose.isValidObjectId(userId)) {
      const list = fallbackStore.getNotifications(userId);
      const unreadCount = list.filter((n) => !n.isRead).length;
      return res.status(200).json({
        success: true,
        unreadCount,
        notifications: list,
        isDbConnected: mongoose.connection.readyState === 1,
      });
    }

    await expireStaleInvitations({ invitedUserId: userId });

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
    const skip = (page - 1) * limit;

    const [notifications, total] = await Promise.all([
      Notification.find({ user: userId })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Notification.countDocuments({ user: userId }),
    ]);

    // Hydrate live invitation status onto family_invitation notifications
    const invIds = notifications
      .filter((n) => n.type === 'family_invitation' && (n.invitationId || n.relatedId))
      .map((n) => n.invitationId || n.relatedId);

    const invMap = new Map();
    if (invIds.length > 0) {
      const invs = await FamilyInvitation.find({ _id: { $in: invIds } })
        .populate('familyId', 'name')
        .populate('invitedBy', 'name');
      invs.forEach((inv) => invMap.set(String(inv._id), inv));
    }

    const hydratedNotifications = notifications.map((n) => {
      const obj = n.toObject();
      if (obj.type === 'family_invitation') {
        const key = String(obj.invitationId || obj.relatedId || '');
        const inv = invMap.get(key);
        if (inv) {
          obj.metadata = {
            ...(obj.metadata || {}),
            invitationId: String(inv._id),
            familyId: String(inv.familyId?._id || inv.familyId),
            familyName: inv.familyId?.name || obj.metadata?.familyName || '',
            invitedByName: inv.invitedBy?.name || obj.metadata?.invitedByName || 'Head of Family',
            relationship: inv.relationship || obj.metadata?.relationship || '',
            invitationDate: inv.createdAt,
            expiresAt: inv.expiresAt,
            status: inv.status,
            message: inv.message || obj.metadata?.message || '',
          };
        }
      }
      return obj;
    });

    const unreadCount = await Notification.countDocuments({ user: userId, isRead: false });

    res.status(200).json({
      success: true,
      unreadCount,
      notifications: hydratedNotifications,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
      isDbConnected: true,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to retrieve notifications: ' + err.message });
  }
};

const markAsRead = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';
    if (mongoose.connection.readyState !== 1 || !mongoose.isValidObjectId(req.params.id) || !mongoose.isValidObjectId(userId)) {
      const updated = fallbackStore.markNotificationRead(req.params.id, userId);
      return res.status(200).json({ success: true, notification: updated, isDbConnected: false });
    }

    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, user: userId },
      { isRead: true },
      { new: true }
    );
    if (!notification) {
      return res.status(404).json({ success: false, message: 'Notification not found.' });
    }
    res.status(200).json({ success: true, notification });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to mark notification as read.' });
  }
};

const markAllAsRead = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';
    if (mongoose.connection.readyState !== 1 || !mongoose.isValidObjectId(userId)) {
      fallbackStore.markAllNotificationsRead(userId);
      return res.status(200).json({ success: true, message: 'All notifications marked as read.' });
    }

    await Notification.updateMany({ user: userId, isRead: false }, { isRead: true });
    res.status(200).json({ success: true, message: 'All notifications marked as read.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to mark all as read.' });
  }
};

const registerPushToken = async (req, res) => {
  try {
    const { pushToken } = req.body;
    if (!pushToken) {
      return res.status(400).json({ success: false, message: 'pushToken is required.' });
    }

    const userId = req.user ? req.user._id : 'demo-user-id';
    if (mongoose.connection.readyState === 1 && mongoose.isValidObjectId(userId)) {
      await User.findByIdAndUpdate(userId, { pushToken });
    }

    res.status(200).json({ success: true, message: 'Push notification token registered.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to register push token.' });
  }
};

const triggerCheckDuePayments = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : null;
    const result = await checkAndSendRecurringNotifications(userId);
    res.status(200).json(result);
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to check due payments.' });
  }
};

const getSmsNotificationLogs = async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1 || !mongoose.isValidObjectId(req.user?._id)) {
      return res.status(200).json({ success: true, logs: [], isDbConnected: false });
    }

    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const logs = await SmsNotificationLog.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(limit)
      .select('notificationType occurrenceDate phoneNumber message status provider providerMessageId attempts sentAt failedAt errorMessage createdAt');

    res.status(200).json({
      success: true,
      logs,
      isDbConnected: true,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to load SMS notification history.' });
  }
};

/**
 * Automated Cron endpoint invoked by Vercel Cron (`GET`) or external scheduler (`POST`).
 * Secured via CRON_SECRET bearer token or Vercel's `x-vercel-cron` header in production.
 */
const runAutomatedSmsCron = async (req, res) => {
  try {
    const cronSecret = process.env.CRON_SECRET?.trim();
    const authHeader = req.headers.authorization || '';
    const isVercelCronHeader = Boolean(req.headers['x-vercel-cron']);

    if (cronSecret) {
      if (authHeader !== `Bearer ${cronSecret}` && !isVercelCronHeader) {
        return res.status(401).json({ success: false, message: 'Unauthorized cron invocation.' });
      }
    } else if (process.env.NODE_ENV === 'production' && !isVercelCronHeader && req.headers['x-cron-key'] !== process.env.JWT_SECRET) {
      return res.status(401).json({ success: false, message: 'Unauthorized cron invocation.' });
    }

    const recurringResult = await checkAndSendRecurringNotifications(null);
    const retryResult = await retryFailedSmsNotifications();

    res.status(200).json({
      success: true,
      recurring: recurringResult,
      retries: retryResult,
      executedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[Cron] Automated SMS cron error:', err);
    res.status(500).json({ success: false, message: 'Cron execution failed.' });
  }
};

const deleteNotification = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';
    if (mongoose.connection.readyState !== 1 || !mongoose.isValidObjectId(req.params.id) || !mongoose.isValidObjectId(userId)) {
      return res.status(200).json({ success: true, message: 'Notification deleted.' });
    }

    const deleted = await Notification.findOneAndDelete({ _id: req.params.id, user: userId });
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Notification not found.' });
    }
    res.status(200).json({ success: true, message: 'Notification deleted.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to delete notification.' });
  }
};

const clearNotifications = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';
    const scope = req.query.scope === 'all' ? 'all' : 'read';
    if (mongoose.connection.readyState !== 1 || !mongoose.isValidObjectId(userId)) {
      return res.status(200).json({ success: true, message: 'Notifications cleared.' });
    }

    const filter = scope === 'all' ? { user: userId } : { user: userId, isRead: true };
    const result = await Notification.deleteMany(filter);
    res.status(200).json({ success: true, deletedCount: result.deletedCount || 0, message: 'Notifications cleared.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to clear notifications.' });
  }
};

module.exports = {
  getNotifications,
  markAsRead,
  markAllAsRead,
  deleteNotification,
  clearNotifications,
  registerPushToken,
  triggerCheckDuePayments,
  getSmsNotificationLogs,
  runAutomatedSmsCron,
};
