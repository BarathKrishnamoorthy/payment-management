const mongoose = require('mongoose');
const RecurringPayment = require('../models/RecurringPayment');
const Notification = require('../models/Notification');
const Budget = require('../models/Budget');
const Transaction = require('../models/Transaction');
const User = require('../models/User');
const SmsNotificationLog = require('../models/SmsNotificationLog');
const { sendTransactionalSms, normalizePhoneForSms } = require('./smsService');
const { sendPushNotification } = require('./pushService');
const { toPaise, fromPaise } = require('../utils/money');

const DEFAULT_TIMEZONE = process.env.APP_TIMEZONE || 'Asia/Kolkata';
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Extracts year, month (1-12), day (1-31), and YYYY-MM-DD in the given IANA timezone.
 */
const getDatePartsInTimezone = (dateInput = new Date(), timeZone = DEFAULT_TIMEZONE) => {
  const date = new Date(dateInput);
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const parts = formatter.formatToParts(date);
    const map = {};
    parts.forEach((p) => {
      if (p.type !== 'literal') map[p.type] = p.value;
    });
    const year = Number(map.year);
    const month = Number(map.month);
    const day = Number(map.day);
    return {
      year,
      month,
      day,
      ymd: `${map.year}-${map.month}-${map.day}`,
      utcMidnightMs: Date.UTC(year, month - 1, day),
    };
  } catch (e) {
    // Fallback to UTC if an invalid timezone string was provided
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth() + 1;
    const day = date.getUTCDate();
    const mm = String(month).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    return {
      year,
      month,
      day,
      ymd: `${year}-${mm}-${dd}`,
      utcMidnightMs: Date.UTC(year, month - 1, day),
    };
  }
};

/**
 * Computes days in a given month (1-12) handling leap years accurately.
 */
const getDaysInMonth = (year, monthOneBased) => {
  return new Date(Date.UTC(year, monthOneBased, 0)).getUTCDate();
};

/**
 * Leap-year and month-end-safe next due date calculator.
 * Preserves day-of-month where possible or clamps to end of target month (e.g. Jan 31 -> Feb 28/29).
 */
const computeNextDueDate = (fromDate, recurrenceType, customIntervalDays = 30) => {
  const src = new Date(fromDate);
  const year = src.getFullYear();
  const month = src.getMonth(); // 0-11
  const day = src.getDate();
  const hours = src.getHours();
  const mins = src.getMinutes();
  const secs = src.getSeconds();
  const ms = src.getMilliseconds();

  if (recurrenceType === 'Daily') {
    return new Date(year, month, day + 1, hours, mins, secs, ms);
  }
  if (recurrenceType === 'Weekly') {
    return new Date(year, month, day + 7, hours, mins, secs, ms);
  }
  if (recurrenceType === 'Custom') {
    const interval = Math.max(1, Number(customIntervalDays) || 30);
    return new Date(year, month, day + interval, hours, mins, secs, ms);
  }

  let monthDelta = 1;
  if (recurrenceType === 'Quarterly') monthDelta = 3;
  else if (recurrenceType === 'Half-Yearly') monthDelta = 6;
  else if (recurrenceType === 'Yearly') monthDelta = 12;

  const totalMonths = year * 12 + month + monthDelta;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = totalMonths % 12; // 0-11
  const maxDay = getDaysInMonth(targetYear, targetMonth + 1);
  const clampedDay = Math.min(day, maxDay);

  return new Date(targetYear, targetMonth, clampedDay, hours, mins, secs, ms);
};

/**
 * Atomic idempotent in-app notification + optional push helper.
 * Prevents duplicates under concurrent writes via `dedupeKey`.
 */
const createInAppNotificationSafe = async ({ userObj, payload }) => {
  if (userObj?.notificationPreferences?.inAppEnabled === false) {
    return null;
  }
  try {
    const doc = await Notification.create(payload);
    if (userObj && userObj.pushToken) {
      sendPushNotification({
        user: userObj,
        title: payload.title,
        body: payload.message,
        data: {
          type: payload.type,
          deepLink: payload.deepLink || '',
          relatedId: payload.relatedId ? String(payload.relatedId) : '',
        },
      }).catch(() => {});
    }
    return doc;
  } catch (err) {
    if (err && err.code === 11000) {
      return null; // Already created concurrently
    }
    throw err;
  }
};

const formatDisplayDate = (dateInput, timeZone = DEFAULT_TIMEZONE) => {
  const parts = getDatePartsInTimezone(dateInput, timeZone);
  const dd = String(parts.day).padStart(2, '0');
  const mon = MONTHS_SHORT[parts.month - 1] || 'Jan';
  return `${dd}-${mon}-${parts.year}`;
};

const formatRs = (amount) => Number(amount || 0).toLocaleString('en-IN');

/**
 * ISO-8601 week key + Monday..Sunday boundaries for a given date in a timezone.
 */
const getIsoWeekInfo = (dateInput, timeZone = DEFAULT_TIMEZONE) => {
  const parts = getDatePartsInTimezone(dateInput, timeZone);
  const d = new Date(parts.utcMidnightMs);
  const dayNum = d.getUTCDay() || 7; // Mon=1 .. Sun=7

  const mondayUtcMs = parts.utcMidnightMs - (dayNum - 1) * 86400000;
  const sundayUtcMs = mondayUtcMs + 6 * 86400000;

  const thursday = new Date(mondayUtcMs + 3 * 86400000);
  const isoYear = thursday.getUTCFullYear();
  const jan4 = Date.UTC(isoYear, 0, 4);
  const jan4Day = new Date(jan4).getUTCDay() || 7;
  const week1Monday = jan4 - (jan4Day - 1) * 86400000;
  const weekNum = Math.floor((mondayUtcMs - week1Monday) / (7 * 86400000)) + 1;

  return {
    weekKey: `${isoYear}-W${String(weekNum).padStart(2, '0')}`,
    start: new Date(mondayUtcMs),
    end: new Date(sundayUtcMs + 86399999),
  };
};

/**
 * Computes period window [start, end] and unique periodKey for a Budget relative to refDate.
 */
const getBudgetPeriodWindow = (budget, refDate = new Date(), timeZone = DEFAULT_TIMEZONE) => {
  const refParts = getDatePartsInTimezone(refDate, timeZone);
  const period = budget.period || 'monthly';

  if (period === 'daily') {
    if (budget.dateKey && budget.dateKey !== refParts.ymd) {
      return { matches: false };
    }
    const start = new Date(refParts.year, refParts.month - 1, refParts.day, 0, 0, 0, 0);
    const end = new Date(refParts.year, refParts.month - 1, refParts.day, 23, 59, 59, 999);
    return { matches: true, start, end, periodKey: `daily:${refParts.ymd}` };
  }

  if (period === 'weekly') {
    const refWeek = getIsoWeekInfo(refDate, timeZone);
    if (budget.dateKey) {
      const anchorWeek = getIsoWeekInfo(new Date(`${budget.dateKey}T12:00:00Z`), timeZone);
      if (anchorWeek.weekKey !== refWeek.weekKey) {
        return { matches: false };
      }
    }
    const startParts = getDatePartsInTimezone(refWeek.start, 'UTC');
    const endParts = getDatePartsInTimezone(refWeek.end, 'UTC');
    return {
      matches: true,
      start: new Date(startParts.year, startParts.month - 1, startParts.day, 0, 0, 0, 0),
      end: new Date(endParts.year, endParts.month - 1, endParts.day, 23, 59, 59, 999),
      periodKey: `weekly:${refWeek.weekKey}`,
    };
  }

  if (period === 'yearly') {
    const targetYear = Number(budget.year) || refParts.year;
    if (refParts.year !== targetYear) {
      return { matches: false };
    }
    return {
      matches: true,
      start: new Date(targetYear, 0, 1, 0, 0, 0, 0),
      end: new Date(targetYear, 11, 31, 23, 59, 59, 999),
      periodKey: `yearly:${targetYear}`,
    };
  }

  // Monthly (default)
  const targetMonth = Number(budget.month) || refParts.month;
  const targetYear = Number(budget.year) || refParts.year;
  if (refParts.month !== targetMonth || refParts.year !== targetYear) {
    return { matches: false };
  }
  const mm = String(targetMonth).padStart(2, '0');
  return {
    matches: true,
    start: new Date(targetYear, targetMonth - 1, 1, 0, 0, 0, 0),
    end: new Date(targetYear, targetMonth, 0, 23, 59, 59, 999),
    periodKey: `monthly:${targetYear}-${mm}`,
  };
};

/**
 * Checks whether SMS delivery is permitted for the given user & notification type.
 * Enforces phone verification, mobile format validity, SMS consent, and granular user preferences.
 */
const canSendSmsToUser = (user, notificationType) => {
  if (!user) return { allowed: false, reason: 'Owner user account not found.' };
  if (user.status === 'Blocked' || user.isBlocked) {
    return { allowed: false, reason: 'User account is blocked.' };
  }
  if (user.isPhoneVerified === false) {
    return { allowed: false, reason: 'Mobile number is not verified.' };
  }

  const normalized = normalizePhoneForSms(user.phoneNumber);
  if (!normalized.valid) {
    return { allowed: false, reason: normalized.error };
  }

  const prefs = user.smsPreferences || {};
  if (prefs.enabled === false) {
    return { allowed: false, reason: 'User has disabled SMS notifications.' };
  }
  if (prefs.consentAccepted === false) {
    return { allowed: false, reason: 'User has not accepted SMS notification consent.' };
  }

  if (notificationType === 'recurring_payment_3_days_before') {
    if (prefs.recurringEnabled === false || prefs.recurring3DaysBefore === false) {
      return { allowed: false, reason: 'User disabled 3-day-before recurring payment SMS reminders.' };
    }
  } else if (notificationType === 'recurring_payment_due_today') {
    if (prefs.recurringEnabled === false || prefs.recurringDueToday === false) {
      return { allowed: false, reason: 'User disabled due-today recurring payment SMS reminders.' };
    }
  } else if (notificationType === 'budget_reached') {
    if (prefs.budgetReached === false) {
      return { allowed: false, reason: 'User disabled 100% budget reached SMS alerts.' };
    }
  } else if (notificationType === 'budget_exceeded') {
    if (prefs.budgetExceeded === false) {
      return { allowed: false, reason: 'User disabled budget exceeded SMS alerts.' };
    }
  }

  return { allowed: true, normalized };
};

/**
 * Atomically reserves an SmsNotificationLog entry before dispatching so concurrent requests
 * or overlapping cron executions can never send duplicate SMS for the same occurrence.
 */
const dispatchIdempotentSms = async ({
  user,
  familyId = null,
  notificationType,
  referenceId,
  occurrenceDate,
  message,
  maxRetries = 2,
  retryDelayMs = 200,
}) => {
  const eligibility = canSendSmsToUser(user, notificationType);
  if (!eligibility.allowed) {
    return { sent: false, skipped: true, reason: eligibility.reason };
  }

  let logDoc = null;
  try {
    logDoc = await SmsNotificationLog.create({
      userId: user._id,
      familyId: familyId || null,
      notificationType,
      referenceId,
      occurrenceDate,
      phoneNumber: eligibility.normalized.e164,
      message,
      status: 'pending',
      attempts: 0,
    });
  } catch (err) {
    if (err && err.code === 11000) {
      return { sent: false, duplicatePrevented: true };
    }
    throw err;
  }

  const dispatchRes = await sendTransactionalSms({
    phoneNumber: eligibility.normalized.e164,
    message,
    notificationType,
    maxRetries,
    retryDelayMs,
  });

  if (dispatchRes.success) {
    logDoc.status = 'sent';
    logDoc.provider = dispatchRes.provider || '';
    logDoc.providerMessageId = dispatchRes.providerMessageId || '';
    logDoc.attempts = dispatchRes.attempts || 1;
    logDoc.sentAt = new Date();
    logDoc.failedAt = null;
    logDoc.errorMessage = '';
    await logDoc.save();
    return { sent: true, log: logDoc };
  }

  logDoc.status = 'failed';
  logDoc.provider = dispatchRes.provider || '';
  logDoc.attempts = dispatchRes.attempts || 1;
  logDoc.failedAt = new Date();
  logDoc.errorMessage = dispatchRes.errorMessage || 'SMS delivery failed';
  await logDoc.save();
  return { sent: false, failed: true, errorMessage: logDoc.errorMessage, log: logDoc };
};

/**
 * Checks all active recurring payments and creates in-app notifications + automated SMS reminders:
 * - Exactly 3 calendar days before nextDueDate -> recurring_payment_3_days_before SMS
 * - On the exact nextDueDate (due today) -> recurring_payment_due_today SMS
 *
 * Strict privacy & ownership: notifies ONLY payment.user (never sends to Head of Family for other members).
 */
const checkAndSendRecurringNotifications = async (userId = null, options = {}) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return { success: false, count: 0, smsSent: 0, message: 'Database not connected.' };
    }

    const { now = new Date(), retryDelayMs = 200 } = options;
    const query = { status: 'Active' };
    if (userId) {
      query.user = userId;
    }

    const recurringPayments = await RecurringPayment.find(query).populate(
      'user',
      'name phoneNumber isPhoneVerified smsPreferences notificationPreferences pushToken status isBlocked'
    );

    let createdCount = 0;
    let smsSentCount = 0;
    let smsFailedCount = 0;
    let smsSkippedCount = 0;

    for (const payment of recurringPayments) {
      const paymentUser = payment.user;
      const paymentUserId = paymentUser?._id || paymentUser;
      if (!paymentUserId || typeof paymentUser !== 'object') continue;
      if (payment.status !== 'Active') continue;

      const tz = paymentUser.smsPreferences?.timezone || DEFAULT_TIMEZONE;
      const todayParts = getDatePartsInTimezone(now, tz);
      const dueParts = getDatePartsInTimezone(payment.nextDueDate, tz);

      // Do not notify past endDate
      if (payment.endDate) {
        const endParts = getDatePartsInTimezone(payment.endDate, tz);
        if (dueParts.utcMidnightMs > endParts.utcMidnightMs) {
          continue;
        }
      }

      const diffDays = Math.round((dueParts.utcMidnightMs - todayParts.utcMidnightMs) / 86400000);
      const formattedAmt = formatRs(payment.amount);
      const formattedDue = formatDisplayDate(payment.nextDueDate, tz);
      const deepLink = `/recurring?highlight=${payment._id}`;

      if (diffDays === 0) {
        const created = await createInAppNotificationSafe({
          userObj: paymentUser,
          payload: {
            user: paymentUserId,
            familyId: payment.familyId || null,
            title: `Payment Due Today: ${payment.title}`,
            message: `Your ${payment.paymentType} payment of ₹${formattedAmt} for "${payment.title}" is due today. Please settle it to avoid late fees.`,
            type: 'due_today',
            relatedId: payment._id,
            amount: payment.amount,
            dueDate: payment.nextDueDate,
            deepLink,
            dedupeKey: `due_today:${payment._id}:${dueParts.ymd}`,
          },
        });
        if (created) createdCount++;

        const smsMsg = `Payment Reminder: Your ${payment.title} payment of Rs. ${formattedAmt} is due today. Please complete your payment on time. - My Money Notes`;
        const smsRes = await dispatchIdempotentSms({
          user: paymentUser,
          familyId: payment.familyId || null,
          notificationType: 'recurring_payment_due_today',
          referenceId: payment._id,
          occurrenceDate: dueParts.ymd,
          message: smsMsg,
          retryDelayMs,
        });
        if (smsRes.sent) smsSentCount++;
        else if (smsRes.failed) smsFailedCount++;
        else if (smsRes.skipped) smsSkippedCount++;
      } else if (diffDays === 3 || (payment.reminderDaysBefore > 0 && diffDays === payment.reminderDaysBefore)) {
        const created = await createInAppNotificationSafe({
          userObj: paymentUser,
          payload: {
            user: paymentUserId,
            familyId: payment.familyId || null,
            title: `Upcoming Payment: ${payment.title}`,
            message: `Reminder: Your ${payment.paymentType} payment of ₹${formattedAmt} is due in ${diffDays} days on ${formattedDue}.`,
            type: 'upcoming_due',
            relatedId: payment._id,
            amount: payment.amount,
            dueDate: payment.nextDueDate,
            deepLink,
            dedupeKey: `upcoming:${payment._id}:${dueParts.ymd}:d${diffDays}`,
          },
        });
        if (created) createdCount++;

        if (diffDays === 3) {
          const smsMsg = `Reminder: Your ${payment.title} payment of Rs. ${formattedAmt} is due on ${formattedDue}. Please ensure sufficient balance to make the payment. - My Money Notes`;
          const smsRes = await dispatchIdempotentSms({
            user: paymentUser,
            familyId: payment.familyId || null,
            notificationType: 'recurring_payment_3_days_before',
            referenceId: payment._id,
            occurrenceDate: dueParts.ymd,
            message: smsMsg,
            retryDelayMs,
          });
          if (smsRes.sent) smsSentCount++;
          else if (smsRes.failed) smsFailedCount++;
          else if (smsRes.skipped) smsSkippedCount++;
        }
      } else if (diffDays > 0 && diffDays < 3) {
        const created = await createInAppNotificationSafe({
          userObj: paymentUser,
          payload: {
            user: paymentUserId,
            familyId: payment.familyId || null,
            title: `Upcoming Payment: ${payment.title}`,
            message: `Reminder: Your ${payment.paymentType} payment of ₹${formattedAmt} is due in ${diffDays} day${diffDays > 1 ? 's' : ''} on ${formattedDue}.`,
            type: 'upcoming_due',
            relatedId: payment._id,
            amount: payment.amount,
            dueDate: payment.nextDueDate,
            deepLink,
            dedupeKey: `upcoming:${payment._id}:${todayParts.ymd}`,
          },
        });
        if (created) createdCount++;
      } else if (
        diffDays < 0 &&
        payment.overdueReminderEnabled !== false &&
        paymentUser.notificationPreferences?.overdueReminders !== false
      ) {
        const overdueDays = Math.abs(diffDays);
        const created = await createInAppNotificationSafe({
          userObj: paymentUser,
          payload: {
            user: paymentUserId,
            familyId: payment.familyId || null,
            title: `Overdue Payment (${overdueDays}d): ${payment.title}`,
            message: `Your ${payment.paymentType} payment of ₹${formattedAmt} was due on ${formattedDue} (${overdueDays} day${overdueDays > 1 ? 's' : ''} overdue).`,
            type: 'overdue_payment',
            relatedId: payment._id,
            amount: payment.amount,
            dueDate: payment.nextDueDate,
            deepLink,
            dedupeKey: `overdue:${payment._id}:${todayParts.ymd}`,
          },
        });
        if (created) createdCount++;
      }
    }

    console.log(
      `[NotificationService] Checked ${recurringPayments.length} recurring payments: ${createdCount} in-app, ${smsSentCount} SMS sent, ${smsFailedCount} failed, ${smsSkippedCount} skipped.`
    );
    return {
      success: true,
      checked: recurringPayments.length,
      count: createdCount,
      smsSent: smsSentCount,
      smsFailed: smsFailedCount,
      smsSkipped: smsSkippedCount,
    };
  } catch (err) {
    console.error('[NotificationService] Error checking notifications:', err);
    return { success: false, error: err.message };
  }
};

/**
 * Evaluates all active budgets belonging to `userId` impacted by an expense on `txDate`.
 * Checks eligible spending against each matching budget period (daily/weekly/monthly/yearly)
 * for both category-specific and Overall/All budgets.
 * Sends:
 *  - `budget_reached` SMS once per budget period when spent === 100% of budget
 *  - `budget_exceeded` SMS once per budget period when spent > 100% of budget
 *
 * Strict privacy & ownership: evaluates and notifies ONLY `userId` (the budget & expense owner).
 */
const evaluateBudgetSmsAlerts = async ({
  userId,
  familyId = null,
  category = null,
  txDate = new Date(),
  retryDelayMs = 200,
}) => {
  try {
    if (!userId || mongoose.connection.readyState !== 1) {
      return { success: false, evaluated: 0, smsSent: 0 };
    }

    const ownerUser = await User.findById(userId).select(
      'name phoneNumber isPhoneVerified smsPreferences notificationPreferences pushToken status isBlocked'
    );
    if (!ownerUser) {
      return { success: false, evaluated: 0, smsSent: 0 };
    }

    const tz = ownerUser.smsPreferences?.timezone || DEFAULT_TIMEZONE;
    const budgets = await Budget.find({ user: ownerUser._id, status: 'active' });
    if (!budgets.length) {
      return { success: true, evaluated: 0, smsSent: 0 };
    }

    const refDate = txDate ? new Date(txDate) : new Date();
    const isOverallCategory = (cat) => ['overall', 'all', 'all categories'].includes(String(cat || '').trim().toLowerCase());

    let evaluated = 0;
    let smsSent = 0;

    for (const budget of budgets) {
      const budgetIsOverall = isOverallCategory(budget.category);
      if (category && !budgetIsOverall && String(budget.category).toLowerCase() !== String(category).toLowerCase()) {
        continue;
      }

      const win = getBudgetPeriodWindow(budget, refDate, tz);
      if (!win.matches) continue;

      evaluated++;

      const matchQuery = {
        user: new mongoose.Types.ObjectId(String(ownerUser._id)),
        type: 'debit',
        date: { $gte: win.start, $lte: win.end },
      };
      if (!budgetIsOverall) {
        matchQuery.category = budget.category;
      }

      const agg = await Transaction.aggregate([
        { $match: matchQuery },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]);

      const spent = fromPaise(toPaise(agg[0]?.total || 0));
      const limit = fromPaise(toPaise(budget.amount || 0));
      const spentPaise = toPaise(spent);
      const limitPaise = toPaise(limit);
      if (limitPaise <= 0) {
        continue;
      }

      const pct = Math.round((spentPaise * 100) / limitPaise);
      const label = budgetIsOverall ? 'Overall' : budget.category;
      const limitStr = formatRs(limit);
      const spentStr = formatRs(spent);
      const deepLink = '/planning';
      const notifPrefs = ownerUser.notificationPreferences || {};

      // 1. Optional 50% Informational Alert (in-app)
      if (pct >= 50 && pct < 80 && notifPrefs.budget50Alert !== false) {
        await createInAppNotificationSafe({
          userObj: ownerUser,
          payload: {
            user: ownerUser._id,
            familyId: familyId || budget.familyId || null,
            title: `Budget Halfway (50%+): ${label}`,
            message: `You have used ${pct}% (₹${spentStr} of ₹${limitStr}) of your ${label} budget.`,
            type: 'budget_50_alert',
            relatedId: budget._id,
            amount: spent,
            deepLink,
            dedupeKey: `budget50:${budget._id}:${win.periodKey}`,
            metadata: { periodKey: win.periodKey, spent, limit, pct },
          },
        });
      }

      // 2. 80% Warning Alert (in-app + push)
      if (pct >= 80 && spentPaise < limitPaise && notifPrefs.budget80Alert !== false) {
        await createInAppNotificationSafe({
          userObj: ownerUser,
          payload: {
            user: ownerUser._id,
            familyId: familyId || budget.familyId || null,
            title: `Budget Warning (80%+): ${label}`,
            message: `Heads up! You have spent ${pct}% (₹${spentStr} of ₹${limitStr}) of your ${label} budget.`,
            type: 'budget_80_alert',
            relatedId: budget._id,
            amount: spent,
            deepLink,
            dedupeKey: `budget80:${budget._id}:${win.periodKey}`,
            metadata: { periodKey: win.periodKey, spent, limit, pct },
          },
        });
      }

      // 3. 100% Budget Reached
      if (spentPaise === limitPaise) {
        if (notifPrefs.budget100Alert !== false) {
          await createInAppNotificationSafe({
            userObj: ownerUser,
            payload: {
              user: ownerUser._id,
              familyId: familyId || budget.familyId || null,
              title: `Budget Limit Reached: ${label}`,
              message: `You have reached 100% of your ${label} budget of ₹${limitStr}.`,
              type: 'budget_reached',
              relatedId: budget._id,
              amount: limit,
              deepLink,
              dedupeKey: `budget100:${budget._id}:${win.periodKey}`,
              metadata: { periodKey: win.periodKey, spent, limit, pct: 100 },
            },
          });
        }

        const smsMsg = `Budget Alert: You have reached 100% of your ${label} budget of Rs. ${limitStr}. Please monitor your remaining expenses. - My Money Notes`;
        const smsRes = await dispatchIdempotentSms({
          user: ownerUser,
          familyId: familyId || budget.familyId || null,
          notificationType: 'budget_reached',
          referenceId: budget._id,
          occurrenceDate: win.periodKey,
          message: smsMsg,
          retryDelayMs,
        });
        if (smsRes.sent) smsSent++;
      } else if (spentPaise > limitPaise) {
        // 4. >100% Budget Exceeded
        await createInAppNotificationSafe({
          userObj: ownerUser,
          payload: {
            user: ownerUser._id,
            familyId: familyId || budget.familyId || null,
            title: `Budget Exceeded: ${label}`,
            message: `Your ${label} spending (₹${spentStr}) has exceeded your ${budget.period || 'monthly'} budget of ₹${limitStr}.`,
            type: 'budget_exceeded',
            relatedId: budget._id,
            amount: spent,
            deepLink,
            dedupeKey: `budgetOver:${budget._id}:${win.periodKey}`,
            metadata: { periodKey: win.periodKey, spent, limit, pct },
          },
        });

        const smsMsg = `Budget Alert: Your ${label} budget of Rs. ${limitStr} has been exceeded. Current spending is Rs. ${spentStr}. Please review your expenses. - My Money Notes`;
        const smsRes = await dispatchIdempotentSms({
          user: ownerUser,
          familyId: familyId || budget.familyId || null,
          notificationType: 'budget_exceeded',
          referenceId: budget._id,
          occurrenceDate: win.periodKey,
          message: smsMsg,
          retryDelayMs,
        });
        if (smsRes.sent) smsSent++;
      }
    }

    return { success: true, evaluated, smsSent };
  } catch (err) {
    console.error('[NotificationService] evaluateBudgetSmsAlerts error:', err);
    return { success: false, error: err.message };
  }
};

/**
 * Safely retries previously failed SMS log entries without creating duplicate records.
 */
const retryFailedSmsNotifications = async ({ maxAttempts = 5, retryDelayMs = 200 } = {}) => {
  if (mongoose.connection.readyState !== 1) {
    return { success: false, retried: 0, succeeded: 0 };
  }

  const failedLogs = await SmsNotificationLog.find({
    status: 'failed',
    attempts: { $lt: maxAttempts },
  })
    .sort({ updatedAt: 1 })
    .limit(50);

  let retried = 0;
  let succeeded = 0;

  for (const logDoc of failedLogs) {
    const user = await User.findById(logDoc.userId).select(
      'name phoneNumber isPhoneVerified smsPreferences status isBlocked'
    );
    const eligibility = canSendSmsToUser(user, logDoc.notificationType);
    if (!eligibility.allowed) {
      logDoc.status = 'skipped';
      logDoc.errorMessage = eligibility.reason;
      await logDoc.save();
      continue;
    }

    retried++;
    const dispatchRes = await sendTransactionalSms({
      phoneNumber: eligibility.normalized.e164,
      message: logDoc.message,
      notificationType: logDoc.notificationType,
      maxRetries: 1,
      retryDelayMs,
    });

    logDoc.attempts = Number(logDoc.attempts || 0) + (dispatchRes.attempts || 1);
    if (dispatchRes.success) {
      logDoc.status = 'sent';
      logDoc.provider = dispatchRes.provider || '';
      logDoc.providerMessageId = dispatchRes.providerMessageId || '';
      logDoc.sentAt = new Date();
      logDoc.failedAt = null;
      logDoc.errorMessage = '';
      succeeded++;
    } else {
      logDoc.failedAt = new Date();
      logDoc.errorMessage = dispatchRes.errorMessage || 'Retry failed';
    }
    await logDoc.save();
  }

  return { success: true, retried, succeeded };
};

module.exports = {
  checkAndSendRecurringNotifications,
  evaluateBudgetSmsAlerts,
  retryFailedSmsNotifications,
  computeNextDueDate,
  getBudgetPeriodWindow,
  getDatePartsInTimezone,
  canSendSmsToUser,
  createInAppNotificationSafe,
};
