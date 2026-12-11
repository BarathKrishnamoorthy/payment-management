const User = require('../models/User');

let customPushDispatcher = null;

const setPushDispatcher = (fn) => {
  customPushDispatcher = typeof fn === 'function' ? fn : null;
};

const resetPushDispatcher = () => {
  customPushDispatcher = null;
};

const isExpoToken = (token = '') =>
  typeof token === 'string' &&
  (token.startsWith('ExponentPushToken[') || token.startsWith('ExpoPushToken['));

/**
 * Sends a push notification to a user's registered Expo or FCM pushToken.
 * Automatically clears stale/unregistered tokens on DeviceNotRegistered / NotRegistered errors.
 */
const sendPushNotification = async ({ user, title, body, data = {} }) => {
  try {
    if (!user || !user.pushToken || !String(user.pushToken).trim()) {
      return { sent: false, skipped: true, reason: 'No push token registered.' };
    }
    if (user.notificationPreferences?.pushEnabled === false) {
      return { sent: false, skipped: true, reason: 'Push notifications disabled by user.' };
    }

    const token = String(user.pushToken).trim();

    if (customPushDispatcher) {
      const res = await customPushDispatcher({ token, title, body, data, user });
      if (res?.invalidToken && user._id) {
        await User.updateOne({ _id: user._id }, { $set: { pushToken: '' } }).catch(() => {});
      }
      return res || { sent: true };
    }

    if (process.env.NODE_ENV === 'test') {
      return { sent: false, skipped: true, reason: 'Skipped external push in test mode.' };
    }

    if (isExpoToken(token)) {
      const resp = await fetch('https://exp.push.host/api/v2/push/send', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Accept-encoding': 'gzip, deflate',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: token,
          sound: 'default',
          title,
          body,
          data,
          priority: 'high',
          channelId: 'erm-alerts',
        }),
      });
      const result = await resp.json().catch(() => ({}));
      const ticket = Array.isArray(result?.data) ? result.data[0] : result?.data;
      if (ticket?.status === 'error') {
        const errCode = ticket?.details?.error;
        if (errCode === 'DeviceNotRegistered' && user._id) {
          await User.updateOne({ _id: user._id }, { $set: { pushToken: '' } }).catch(() => {});
        }
        return { sent: false, error: ticket.message || errCode, invalidToken: errCode === 'DeviceNotRegistered' };
      }
      return { sent: true, provider: 'expo', id: ticket?.id };
    }

    // Native FCM token path (requires FCM_SERVER_KEY env var)
    const fcmKey = process.env.FCM_SERVER_KEY?.trim();
    if (!fcmKey) {
      return { sent: false, skipped: true, reason: 'FCM_SERVER_KEY not configured for native FCM tokens.' };
    }

    const fcmResp = await fetch('https://fcm.googleapis.com/fcm/send', {
      method: 'POST',
      headers: {
        Authorization: `key=${fcmKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        to: token,
        notification: { title, body },
        data,
        priority: 'high',
      }),
    });
    const fcmData = await fcmResp.json().catch(() => ({}));
    const firstResult = Array.isArray(fcmData?.results) ? fcmData.results[0] : null;
    if (firstResult?.error) {
      const invalid = firstResult.error === 'NotRegistered' || firstResult.error === 'InvalidRegistration';
      if (invalid && user._id) {
        await User.updateOne({ _id: user._id }, { $set: { pushToken: '' } }).catch(() => {});
      }
      return { sent: false, error: firstResult.error, invalidToken: invalid };
    }

    return { sent: true, provider: 'fcm', id: firstResult?.message_id };
  } catch (err) {
    console.warn('[PushService] Send error:', err.message);
    return { sent: false, error: err.message };
  }
};

module.exports = {
  sendPushNotification,
  setPushDispatcher,
  resetPushDispatcher,
};
