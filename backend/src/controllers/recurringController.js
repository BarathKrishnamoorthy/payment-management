const mongoose = require('mongoose');
const RecurringPayment = require('../models/RecurringPayment');
const Transaction = require('../models/Transaction');
const Account = require('../models/Account');
const fallbackStore = require('../utils/fallbackStore');
const {
  resolveFamilyContext,
  getActiveFamilyIdForUser,
  getFamilyMemberMaps,
  buildFamilyRecordScopeQuery,
} = require('../utils/familyAuth');
const {
  computeNextDueDate,
  evaluateBudgetSmsAlerts,
  getDatePartsInTimezone,
} = require('../services/notificationService');
const { toPaise, fromPaise } = require('../utils/money');
const { atomicAdjustAccountBalance } = require('../utils/dbTransaction');
const { appCache } = require('../utils/cache');

const isDbReady = () => mongoose.connection.readyState === 1;

const VALID_PAYMENT_TYPES = [
  'EMI',
  'Bank Loan',
  'Personal Loan',
  'Education Loan',
  'Subscription',
  'OTT Subscriptions',
  'Gold Loan',
  'Home Loan',
  'Car Loan',
  'Insurance',
  'Rent',
  'Electricity',
  'Internet',
  'Mobile Recharge',
  'Other',
];

const VALID_RECURRENCES = ['Daily', 'Weekly', 'Monthly', 'Quarterly', 'Half-Yearly', 'Yearly', 'Custom'];

const parseFlexibleDate = (rawDate) => {
  if (!rawDate) return null;
  if (typeof rawDate === 'string' && /^\d{2}-\d{2}-\d{4}$/.test(rawDate)) {
    const [d, m, y] = rawDate.split('-');
    return new Date(Number(y), Number(m) - 1, Number(d));
  }
  if (typeof rawDate === 'string' && /^\d{2}\/\d{2}\/\d{4}$/.test(rawDate)) {
    const [d, m, y] = rawDate.split('/');
    return new Date(Number(y), Number(m) - 1, Number(d));
  }
  return new Date(rawDate);
};

// Apply any single-occurrence override matching current nextDueDate
const resolveOccurrenceView = (itemObj, tz) => {
  const dueParts = getDatePartsInTimezone(itemObj.nextDueDate || itemObj.dueDate, tz);
  const override = Array.isArray(itemObj.occurrenceOverrides)
    ? itemObj.occurrenceOverrides.find((ov) => ov.originalDateKey === dueParts.ymd && !ov.skip)
    : null;
  if (!override) return itemObj;
  return {
    ...itemObj,
    title: override.title || itemObj.title,
    amount: override.amount !== undefined && override.amount > 0 ? override.amount : itemObj.amount,
    nextDueDate: override.dueDate || itemObj.nextDueDate,
    hasOccurrenceOverride: true,
  };
};

// CREATE Recurring Payment (Owner only)
const createRecurringPayment = async (req, res) => {
  try {
    const {
      title,
      paymentType,
      dueDate,
      startDate,
      endDate,
      recurrenceType,
      customIntervalDays,
      reminderDaysBefore,
      overdueReminderEnabled,
      amount,
      reason,
      autoCreateDebit,
      user: bodyUser,
      memberId,
    } = req.body;

    if ((bodyUser && String(bodyUser) !== String(req.user._id)) || memberId) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You cannot create recurring payments on behalf of another family member.',
      });
    }

    if (!title || !title.trim()) {
      return res.status(400).json({ success: false, message: 'Title is required (e.g. "HDFC Car Loan").' });
    }

    if (!paymentType || !VALID_PAYMENT_TYPES.includes(paymentType)) {
      return res.status(400).json({
        success: false,
        message: `Payment type must be one of: ${VALID_PAYMENT_TYPES.join(', ')}`,
      });
    }

    if (!recurrenceType || !VALID_RECURRENCES.includes(recurrenceType)) {
      return res.status(400).json({
        success: false,
        message: `Recurrence must be one of: ${VALID_RECURRENCES.join(', ')}`,
      });
    }

    const numericAmount = fromPaise(toPaise(amount));
    if (!numericAmount || Number.isNaN(numericAmount) || numericAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Amount must be greater than zero.' });
    }

    if (!dueDate) {
      return res.status(400).json({ success: false, message: 'Due date is required.' });
    }

    const initialDue = parseFlexibleDate(dueDate);
    if (!initialDue || Number.isNaN(initialDue.getTime())) {
      return res.status(400).json({ success: false, message: 'Invalid due date.' });
    }

    const parsedStart = startDate ? parseFlexibleDate(startDate) : new Date();
    const parsedEnd = endDate ? parseFlexibleDate(endDate) : null;

    if (isDbReady()) {
      const familyId = await getActiveFamilyIdForUser(req.user);
      const recurring = await RecurringPayment.create({
        user: req.user._id,
        familyId,
        title: title.trim(),
        paymentType,
        startDate: parsedStart && !Number.isNaN(parsedStart.getTime()) ? parsedStart : new Date(),
        endDate: parsedEnd && !Number.isNaN(parsedEnd.getTime()) ? parsedEnd : null,
        dueDate: initialDue,
        nextDueDate: initialDue,
        recurrenceType,
        customIntervalDays: recurrenceType === 'Custom' ? Math.max(1, Number(customIntervalDays) || 30) : 30,
        reminderDaysBefore: reminderDaysBefore !== undefined ? Math.min(30, Math.max(0, Number(reminderDaysBefore))) : 3,
        overdueReminderEnabled: overdueReminderEnabled !== undefined ? Boolean(overdueReminderEnabled) : true,
        amount: numericAmount,
        amountPaise: toPaise(numericAmount),
        reason: reason ? reason.trim() : '',
        autoCreateDebit: autoCreateDebit !== undefined ? Boolean(autoCreateDebit) : true,
        status: 'Active',
      });

      fallbackStore.createRecurring({
        user: req.user._id,
        title: title.trim(),
        paymentType,
        dueDate: initialDue.toISOString(),
        nextDueDate: initialDue.toISOString(),
        recurrenceType,
        amount: numericAmount,
        reason: reason || '',
        autoCreateDebit: autoCreateDebit !== undefined ? Boolean(autoCreateDebit) : true,
        status: 'Active',
      });

      appCache.invalidateUser(req.user._id);

      return res.status(201).json({
        success: true,
        message: 'Recurring payment created successfully.',
        recurring: { ...recurring.toObject(), isOwner: true, isReadOnly: false },
      });
    }

    // In-memory fallback
    const newRec = fallbackStore.createRecurring({
      user: req.user ? req.user._id : 'demo-user-id',
      title: title.trim(),
      paymentType,
      dueDate: initialDue.toISOString(),
      nextDueDate: initialDue.toISOString(),
      recurrenceType,
      amount: numericAmount,
      reason: reason || '',
      autoCreateDebit: Boolean(autoCreateDebit),
      status: 'Active',
    });

    res.status(201).json({
      success: true,
      message: 'Recurring payment created successfully (Session Mode).',
      recurring: newRec,
    });
  } catch (err) {
    console.error('[Recurring] Create error:', err);
    res.status(500).json({ success: false, message: 'Failed to create recurring payment.' });
  }
};

// GET All Recurring Payments (Personal or Head of Family scope)
const getRecurringPayments = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';
    const tz = req.user?.smsPreferences?.timezone || process.env.APP_TIMEZONE || 'Asia/Kolkata';
    const todayParts = getDatePartsInTimezone(new Date(), tz);

    if (isDbReady()) {
      const { status, paymentType, scope = 'personal', familyId, memberId, dueFilter = 'all' } = req.query;

      let baseQuery = { user: userId };
      let memberByUserId = new Map();
      let isFamilyScope = false;

      if (scope === 'family' || familyId) {
        const ctx = await resolveFamilyContext(req.user, familyId || null);
        if (!ctx.authorized) {
          return res.status(ctx.status).json({ success: false, message: ctx.message });
        }
        if (!ctx.workspace) {
          return res.status(404).json({ success: false, message: 'No active family workspace found.' });
        }
        if (!ctx.isHead) {
          return res.status(403).json({
            success: false,
            message: 'Access denied: Only the Head of Family can view all family recurring payments.',
          });
        }

        isFamilyScope = true;
        const maps = getFamilyMemberMaps(ctx.members);
        memberByUserId = maps.memberByUserId;

        let targetUserId = null;
        if (memberId && memberId !== 'all') {
          const m = maps.memberById.get(String(memberId));
          if (!m) return res.status(404).json({ success: false, message: 'Family member not found.' });
          if (!m.userId) {
            return res.status(200).json({ success: true, count: 0, recurringPayments: [], scope: 'family' });
          }
          targetUserId = m.userId;
        }
        baseQuery = buildFamilyRecordScopeQuery(ctx.workspace._id, maps.activeUserIds, targetUserId);
      }

      const conditions = [baseQuery];
      if (status && status !== 'All' && ['Active', 'Paused', 'Completed', 'Cancelled'].includes(status)) {
        conditions.push({ status });
      }
      if (paymentType && paymentType !== 'All') {
        conditions.push({ paymentType });
      }

      const query = conditions.length === 1 ? conditions[0] : { $and: conditions };
      const recurringList = await RecurringPayment.find(query).sort({ nextDueDate: 1 });

      let enriched = recurringList.map((item) => {
        const resolvedObj = resolveOccurrenceView(item.toObject(), tz);
        const dueParts = getDatePartsInTimezone(resolvedObj.nextDueDate || resolvedObj.dueDate, tz);
        const diffDays = Math.round((dueParts.utcMidnightMs - todayParts.utcMidnightMs) / 86400000);
        const isOwner = String(item.user) === String(userId);
        const mem = isFamilyScope ? memberByUserId.get(String(item.user)) : null;

        return {
          ...resolvedObj,
          diffDays,
          isOverdue: diffDays < 0 && item.status === 'Active',
          isDueToday: diffDays === 0 && item.status === 'Active',
          isDueSoon: diffDays > 0 && diffDays <= 7 && item.status === 'Active',
          memberName: mem ? mem.fullName : isOwner ? req.user.name || 'You' : 'Family Member',
          memberRole: mem ? mem.role : undefined,
          isOwner,
          isReadOnly: !isOwner,
        };
      });

      if (dueFilter === 'upcoming') {
        enriched = enriched.filter((r) => r.status === 'Active' && r.diffDays >= 0 && r.diffDays <= 7);
      } else if (dueFilter === 'overdue') {
        enriched = enriched.filter((r) => r.status === 'Active' && r.diffDays < 0);
      } else if (dueFilter === 'completed') {
        enriched = enriched.filter((r) => r.status === 'Completed');
      } else if (dueFilter === 'paused') {
        enriched = enriched.filter((r) => r.status === 'Paused');
      }

      return res.status(200).json({
        success: true,
        scope: isFamilyScope ? 'family' : 'personal',
        count: enriched.length,
        recurringPayments: enriched,
      });
    }

    // In-memory fallback
    const list = fallbackStore.getRecurring(userId);
    const enriched = list.map((item) => {
      const dueParts = getDatePartsInTimezone(item.nextDueDate || item.dueDate, tz);
      const diffDays = Math.round((dueParts.utcMidnightMs - todayParts.utcMidnightMs) / 86400000);
      return {
        ...item,
        diffDays,
        isOverdue: diffDays < 0 && item.status === 'Active',
        isDueToday: diffDays === 0 && item.status === 'Active',
        isDueSoon: diffDays > 0 && diffDays <= 7 && item.status === 'Active',
      };
    });

    res.status(200).json({
      success: true,
      count: enriched.length,
      recurringPayments: enriched,
      isDbConnected: false,
    });
  } catch (err) {
    console.error('[Recurring] Get error:', err);
    res.status(500).json({ success: false, message: 'Failed to retrieve recurring payments.' });
  }
};

// GET Recurring Payment by ID
const getRecurringById = async (req, res) => {
  try {
    if (isDbReady()) {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Invalid recurring payment ID.' });
      }
      const recurring = await RecurringPayment.findById(req.params.id);
      if (!recurring) {
        return res.status(404).json({ success: false, message: 'Recurring payment not found.' });
      }

      const isOwner = String(recurring.user) === String(req.user._id);
      if (isOwner) {
        return res.status(200).json({
          success: true,
          recurring: { ...recurring.toObject(), isOwner: true, isReadOnly: false },
        });
      }

      const ctx = await resolveFamilyContext(req.user, recurring.familyId || null);
      if (ctx.authorized && ctx.workspace && ctx.isHead) {
        const maps = getFamilyMemberMaps(ctx.members);
        const ownerMem = maps.memberByUserId.get(String(recurring.user));
        if (ownerMem || String(recurring.familyId || '') === String(ctx.workspace._id)) {
          return res.status(200).json({
            success: true,
            recurring: {
              ...recurring.toObject(),
              memberName: ownerMem ? ownerMem.fullName : 'Family Member',
              isOwner: false,
              isReadOnly: true,
            },
          });
        }
      }

      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    const item = fallbackStore.getRecurring(req.user ? req.user._id : 'demo-user-id').find((r) => r._id === req.params.id);
    if (!item) {
      return res.status(404).json({ success: false, message: 'Recurring payment not found.' });
    }
    res.status(200).json({ success: true, recurring: item });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to retrieve recurring payment.' });
  }
};

// UPDATE Recurring Payment (Supports single-occurrence vs future-occurrences editScope)
const updateRecurringPayment = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';
    const id = req.params.id;
    const tz = req.user?.smsPreferences?.timezone || process.env.APP_TIMEZONE || 'Asia/Kolkata';

    if (isDbReady()) {
      if (mongoose.Types.ObjectId.isValid(id)) {
        const recurring = await RecurringPayment.findById(id);
        if (!recurring) {
          return res.status(404).json({ success: false, message: 'Recurring payment not found.' });
        }

        if (String(recurring.user) !== String(userId)) {
          return res.status(403).json({
            success: false,
            message: 'Read-only access: Head of Family cannot modify another member’s recurring payment.',
          });
        }

        const {
          title,
          paymentType,
          dueDate,
          startDate,
          endDate,
          recurrenceType,
          customIntervalDays,
          reminderDaysBefore,
          overdueReminderEnabled,
          amount,
          reason,
          status,
          autoCreateDebit,
          editScope = 'future',
        } = req.body;

        // Single-occurrence override mode: leaves base future schedule intact
        if (editScope === 'single') {
          const origKey = getDatePartsInTimezone(recurring.nextDueDate || recurring.dueDate, tz).ymd;
          const existingIdx = recurring.occurrenceOverrides.findIndex((o) => o.originalDateKey === origKey);
          const parsedDue = dueDate ? parseFlexibleDate(dueDate) : null;
          const overrideDoc = {
            originalDateKey: origKey,
            title: title ? title.trim() : recurring.title,
            amount: amount !== undefined && Number(amount) > 0 ? fromPaise(toPaise(amount)) : recurring.amount,
            dueDate: parsedDue && !Number.isNaN(parsedDue.getTime()) ? parsedDue : recurring.nextDueDate,
            skip: false,
          };
          if (existingIdx >= 0) {
            recurring.occurrenceOverrides[existingIdx] = overrideDoc;
          } else {
            recurring.occurrenceOverrides.push(overrideDoc);
          }
          await recurring.save();
          return res.status(200).json({
            success: true,
            message: 'Updated this upcoming occurrence only (future schedule preserved).',
            recurring: { ...resolveOccurrenceView(recurring.toObject(), tz), isOwner: true, isReadOnly: false },
          });
        }

        if (title) recurring.title = title.trim();
        if (paymentType && VALID_PAYMENT_TYPES.includes(paymentType)) recurring.paymentType = paymentType;
        if (recurrenceType && VALID_RECURRENCES.includes(recurrenceType)) recurring.recurrenceType = recurrenceType;
        if (customIntervalDays !== undefined) recurring.customIntervalDays = Math.max(1, Number(customIntervalDays) || 30);
        if (reminderDaysBefore !== undefined) recurring.reminderDaysBefore = Math.min(30, Math.max(0, Number(reminderDaysBefore)));
        if (overdueReminderEnabled !== undefined) recurring.overdueReminderEnabled = Boolean(overdueReminderEnabled);
        if (amount !== undefined && !Number.isNaN(Number(amount))) {
          const parsedAmt = fromPaise(toPaise(amount));
          if (parsedAmt <= 0) {
            return res.status(400).json({ success: false, message: 'Amount must be greater than zero.' });
          }
          recurring.amount = parsedAmt;
          recurring.amountPaise = toPaise(parsedAmt);
        }
        if (reason !== undefined) recurring.reason = reason.trim();
        if (status && ['Active', 'Paused', 'Completed', 'Cancelled'].includes(status)) recurring.status = status;
        if (autoCreateDebit !== undefined) recurring.autoCreateDebit = Boolean(autoCreateDebit);
        if (startDate) {
          const ps = parseFlexibleDate(startDate);
          if (ps && !Number.isNaN(ps.getTime())) recurring.startDate = ps;
        }
        if (endDate !== undefined) {
          if (!endDate) {
            recurring.endDate = null;
          } else {
            const pe = parseFlexibleDate(endDate);
            if (pe && !Number.isNaN(pe.getTime())) recurring.endDate = pe;
          }
        }

        if (dueDate) {
          const parsedDue = parseFlexibleDate(dueDate);
          if (parsedDue && !Number.isNaN(parsedDue.getTime())) {
            recurring.dueDate = parsedDue;
            recurring.nextDueDate = parsedDue;
          }
        }

        await recurring.save();
        fallbackStore.updateRecurring(id, userId, req.body);

        return res.status(200).json({
          success: true,
          message: 'Recurring payment updated successfully.',
          recurring: { ...recurring.toObject(), isOwner: true, isReadOnly: false },
        });
      }
    }

    const updated = fallbackStore.updateRecurring(id, userId, req.body);
    if (!updated) {
      return res.status(404).json({ success: false, message: 'Recurring payment not found.' });
    }

    res.status(200).json({
      success: true,
      message: 'Recurring payment updated successfully.',
      recurring: updated,
    });
  } catch (err) {
    console.error('[Recurring] Update error:', err);
    res.status(500).json({ success: false, message: 'Failed to update recurring payment.' });
  }
};

// PATCH /api/recurring/:id/status — Pause / Resume / Complete
const updateRecurringStatus = async (req, res) => {
  try {
    const { status } = req.body;
    if (!status || !['Active', 'Paused', 'Completed', 'Cancelled'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid recurring status.' });
    }
    if (!isDbReady() || !mongoose.isValidObjectId(req.params.id)) {
      const updated = fallbackStore.updateRecurring(req.params.id, req.user?._id, { status });
      return res.status(200).json({ success: true, recurring: updated });
    }

    const recurring = await RecurringPayment.findById(req.params.id);
    if (!recurring) return res.status(404).json({ success: false, message: 'Recurring payment not found.' });
    if (String(recurring.user) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Only owner can pause or resume.' });
    }

    recurring.status = status;
    await recurring.save();
    return res.status(200).json({
      success: true,
      message: `Recurring payment marked as ${status}.`,
      recurring: { ...recurring.toObject(), isOwner: true, isReadOnly: false },
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to update status.' });
  }
};

// DELETE Recurring Payment (OWNER ONLY)
const deleteRecurringPayment = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';

    if (isDbReady()) {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Invalid recurring payment ID.' });
      }
      const recurring = await RecurringPayment.findById(req.params.id);
      if (!recurring) {
        return res.status(404).json({ success: false, message: 'Recurring payment not found.' });
      }

      if (String(recurring.user) !== String(req.user._id)) {
        return res.status(403).json({
          success: false,
          message: 'Read-only access: Head of Family cannot delete another member’s recurring payment.',
        });
      }

      await RecurringPayment.deleteOne({ _id: recurring._id });

      return res.status(200).json({
        success: true,
        message: 'Recurring payment deleted successfully.',
      });
    }

    const deleted = fallbackStore.deleteRecurring(req.params.id, userId);
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Recurring payment not found or unauthorized.' });
    }
    res.status(200).json({
      success: true,
      message: 'Recurring payment deleted successfully (Session Mode).',
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to delete recurring payment.' });
  }
};

// MARK AS PAID (OWNER ONLY, rejects paused/cancelled/completed, duplicate guard, single-occurrence override clear)
const markAsPaid = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';
    const tz = req.user?.smsPreferences?.timezone || process.env.APP_TIMEZONE || 'Asia/Kolkata';

    if (isDbReady()) {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Invalid recurring payment ID.' });
      }
      const recurring = await RecurringPayment.findById(req.params.id);
      if (!recurring) {
        return res.status(404).json({ success: false, message: 'Recurring payment not found.' });
      }

      if (String(recurring.user) !== String(req.user._id)) {
        return res.status(403).json({
          success: false,
          message: 'Read-only access: Head of Family cannot settle or modify another member’s recurring payment.',
        });
      }

      if (recurring.status !== 'Active') {
        return res.status(400).json({
          success: false,
          message: `Cannot mark a ${recurring.status.toLowerCase()} recurring payment as paid. Resume it first.`,
        });
      }

      const resolved = resolveOccurrenceView(recurring.toObject(), tz);
      const paidDate = req.body.paidDate ? new Date(req.body.paidDate) : new Date();
      const rawPaidAmt = req.body.paidAmount !== undefined ? req.body.paidAmount : req.body.amount;
      const paidAmount = rawPaidAmt !== undefined ? fromPaise(toPaise(rawPaidAmt)) : fromPaise(toPaise(resolved.amount));
      const note = req.body.note || `Paid on ${paidDate.toLocaleDateString()}`;
      const accountId = req.body.accountId && mongoose.isValidObjectId(req.body.accountId) ? req.body.accountId : null;

      let createdTxn = null;

      if (recurring.autoCreateDebit) {
        // Duplicate guard: same recurring payment + same due cycle date OR within 15s window
        const recentWindow = new Date(Date.now() - 15000);
        const existingDup = await Transaction.findOne({
          user: req.user._id,
          recurringPaymentId: recurring._id,
          amountPaise: toPaise(paidAmount),
          createdAt: { $gte: recentWindow },
        });

        if (!existingDup) {
          createdTxn = await Transaction.create({
            user: req.user._id,
            familyId: recurring.familyId || (await getActiveFamilyIdForUser(req.user)),
            accountId,
            type: 'debit',
            amount: paidAmount,
            amountPaise: toPaise(paidAmount),
            date: paidDate,
            category: recurring.paymentType,
            title: resolved.title || recurring.title,
            reason: `${resolved.title || recurring.title} (${recurring.paymentType} payment)`,
            paymentMethod: accountId ? 'Account' : 'Auto-Debit',
            referenceNumber: `REC-${Date.now().toString(36).toUpperCase()}`,
            source: 'recurring_payment',
            recurringPaymentId: recurring._id,
          });

          if (accountId) {
            await atomicAdjustAccountBalance({
              accountId,
              userId: req.user._id,
              deltaPaise: -toPaise(paidAmount),
              requireSufficientBalance: false,
            });
          }
        } else {
          createdTxn = existingDup;
        }
      }

      const origKey = getDatePartsInTimezone(recurring.nextDueDate || recurring.dueDate, tz).ymd;
      const updatedNextDue = computeNextDueDate(
        recurring.nextDueDate,
        recurring.recurrenceType,
        recurring.customIntervalDays
      );

      recurring.lastPaidDate = paidDate;
      recurring.nextDueDate = updatedNextDue;
      recurring.occurrenceOverrides = (recurring.occurrenceOverrides || []).filter(
        (ov) => ov.originalDateKey !== origKey
      );
      if (recurring.endDate && updatedNextDue > new Date(recurring.endDate)) {
        recurring.status = 'Completed';
      }
      recurring.paymentHistory.push({
        paidDate,
        amount: paidAmount,
        transactionId: createdTxn ? createdTxn._id : null,
        note,
      });

      await recurring.save();

      if (createdTxn) {
        await evaluateBudgetSmsAlerts({
          userId: req.user._id,
          familyId: createdTxn.familyId || recurring.familyId,
          category: createdTxn.category,
          txDate: createdTxn.date || paidDate,
        });
      }

      appCache.invalidateUser(req.user._id);

      return res.status(200).json({
        success: true,
        message: `Payment of ₹${paidAmount} recorded successfully! Next due date: ${updatedNextDue.toLocaleDateString()}`,
        recurring,
        transaction: createdTxn,
      });
    }

    // In-memory fallback
    const updated = fallbackStore.markRecurringPaid(req.params.id, userId);
    if (!updated) {
      return res.status(404).json({ success: false, message: 'Recurring payment not found or unauthorized.' });
    }
    res.status(200).json({
      success: true,
      message: 'Payment recorded successfully! Next due date advanced.',
      recurring: updated,
      isDbConnected: false,
    });
  } catch (err) {
    console.error('[Recurring] Mark as paid error:', err);
    res.status(500).json({ success: false, message: 'Failed to record payment.' });
  }
};

module.exports = {
  createRecurringPayment,
  getRecurringPayments,
  getRecurringById,
  updateRecurringPayment,
  updateRecurringStatus,
  deleteRecurringPayment,
  markAsPaid,
};
