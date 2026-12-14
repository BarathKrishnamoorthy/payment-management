const mongoose = require('mongoose');
const Transaction = require('../models/Transaction');
const Account = require('../models/Account');
const User = require('../models/User');
const fallbackStore = require('../utils/fallbackStore');
const { parseStatementFile } = require('../utils/statementParser');
const {
  resolveFamilyContext,
  getActiveFamilyIdForUser,
  getFamilyMemberMaps,
  buildFamilyRecordScopeQuery,
  getDateRangeFromFilter,
} = require('../utils/familyAuth');
const { evaluateBudgetSmsAlerts } = require('../services/notificationService');
const { toPaise, fromPaise, subtractAmounts, addAmounts } = require('../utils/money');
const { escapeRegex } = require('../utils/security');
const { atomicAdjustAccountBalance } = require('../utils/dbTransaction');
const { appCache } = require('../utils/cache');
const XLSX = require('xlsx');
const fs = require('fs');
const path = require('path');

const isDbReady = () => mongoose.connection.readyState === 1;

const ALLOWED_SORT_FIELDS = ['date', 'amount', 'category', 'type', 'createdAt', 'paymentMethod'];

const DEFAULT_EXPENSE_CATEGORIES = [
  'Groceries',
  'Food & Dining',
  'Rent',
  'Electricity',
  'Internet & Mobile',
  'Fuel & Transport',
  'Health & Medical',
  'Education',
  'Shopping',
  'Entertainment & OTT',
  'EMI',
  'Insurance',
  'Travel',
  'Household',
  'Other',
];

const DEFAULT_INCOME_CATEGORIES = [
  'Salary',
  'Business',
  'Freelance',
  'Rental Income',
  'Interest & Dividend',
  'Agriculture',
  'Gift & Bonus',
  'Refund',
  'Other',
];

const checkBudgetExceededNotification = async (userId, familyId, category, txDate) => {
  await evaluateBudgetSmsAlerts({ userId, familyId, category, txDate });
};

/**
 * Adjusts an Account's balance in minor-unit paise safely (`deltaSign = +1` apply, `-1` revert).
 */
const adjustAccountBalance = async ({ accountId, userId, type, amount, deltaSign = 1 }) => {
  if (!accountId || !mongoose.isValidObjectId(accountId)) return null;
  if (!['credit', 'debit'].includes(type)) return null;

  const txnPaise = toPaise(amount);
  const effectSign = type === 'credit' ? 1 : -1;
  return atomicAdjustAccountBalance({
    accountId,
    userId,
    deltaPaise: deltaSign * effectSign * txnPaise,
    requireSufficientBalance: false,
  });
};

// CREATE Transaction (Personal / Own record only)
const createTransaction = async (req, res) => {
  try {
    const {
      type,
      amount,
      date,
      category,
      reason,
      title,
      paymentMethod,
      referenceNumber,
      notes,
      accountId,
      clientTxnId,
      allowDuplicate,
      user: bodyUser,
      targetUserId,
      memberId,
    } = req.body;

    // Security: never allow creating a transaction on behalf of another user
    if (
      (bodyUser && String(bodyUser) !== String(req.user._id)) ||
      (targetUserId && String(targetUserId) !== String(req.user._id)) ||
      memberId
    ) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You cannot create financial records on behalf of another family member.',
      });
    }

    if (!type || !['credit', 'debit'].includes(type)) {
      return res.status(400).json({ success: false, message: 'Type must be "credit" or "debit".' });
    }

    const numericAmount = fromPaise(toPaise(amount));
    if (!numericAmount || Number.isNaN(numericAmount) || numericAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Amount must be a positive number.' });
    }

    let attachmentUrl = '';
    let attachmentName = '';
    let attachmentSize = 0;

    if (req.file) {
      attachmentUrl = `/uploads/${req.file.filename}`;
      attachmentName = req.file.originalname;
      attachmentSize = req.file.size;
    }

    if (isDbReady()) {
      const resolvedCategory = category ? category.trim() : type === 'credit' ? 'Income' : 'General Expense';
      const resolvedTitle = (title || reason || resolvedCategory).trim();
      const txDate = date ? new Date(date) : new Date();
      if (Number.isNaN(txDate.getTime())) {
        return res.status(400).json({ success: false, message: 'Invalid transaction date.' });
      }

      // 1. Offline Sync / Idempotency check by clientTxnId
      if (clientTxnId && typeof clientTxnId === 'string' && clientTxnId.trim()) {
        const existingByClient = await Transaction.findOne({
          user: req.user._id,
          clientTxnId: clientTxnId.trim(),
        });
        if (existingByClient) {
          return res.status(200).json({
            success: true,
            duplicate: true,
            message: 'Transaction already synchronized.',
            transaction: { ...existingByClient.toObject(), isOwner: true, isReadOnly: false },
          });
        }
      }

      // 2. Accidental double-submit guard (same fingerprint within 10s unless allowDuplicate is true)
      if (!allowDuplicate && !clientTxnId) {
        const recentWindow = new Date(Date.now() - 10000);
        const dup = await Transaction.findOne({
          user: req.user._id,
          type,
          amountPaise: toPaise(numericAmount),
          category: resolvedCategory,
          title: resolvedTitle,
          createdAt: { $gte: recentWindow },
        });
        if (dup) {
          return res.status(409).json({
            success: false,
            duplicate: true,
            message: 'Duplicate transaction detected within 10 seconds. Please wait or verify your ledger.',
            transaction: { ...dup.toObject(), isOwner: true, isReadOnly: false },
          });
        }
      }

      // Validate accountId ownership if provided
      let validAccountId = null;
      if (accountId && mongoose.isValidObjectId(accountId)) {
        const acc = await Account.findOne({ _id: accountId, user: req.user._id, status: 'active' });
        if (!acc) {
          return res.status(404).json({ success: false, message: 'Selected account or wallet not found.' });
        }
        validAccountId = acc._id;
      }

      const familyId = await getActiveFamilyIdForUser(req.user);

      const transaction = await Transaction.create({
        user: req.user._id,
        familyId,
        type,
        amount: numericAmount,
        amountPaise: toPaise(numericAmount),
        clientTxnId: clientTxnId && String(clientTxnId).trim() ? String(clientTxnId).trim() : null,
        accountId: validAccountId,
        date: txDate,
        category: resolvedCategory,
        title: resolvedTitle,
        reason: reason ? reason.trim() : resolvedTitle,
        paymentMethod: paymentMethod ? paymentMethod.trim() : 'UPI',
        notes: notes ? notes.trim() : '',
        referenceNumber: referenceNumber ? referenceNumber.trim() : `TXN-${Date.now().toString(36).toUpperCase()}`,
        attachmentUrl,
        attachmentName,
        attachmentSize,
        source: 'manual',
      });

      if (validAccountId) {
        await adjustAccountBalance({
          accountId: validAccountId,
          userId: req.user._id,
          type,
          amount: numericAmount,
          deltaSign: 1,
        });
      }

      if (type === 'debit') {
        await checkBudgetExceededNotification(req.user._id, familyId, resolvedCategory, txDate);
      }

      appCache.invalidateUser(req.user._id);

      return res.status(201).json({
        success: true,
        message: `${type === 'credit' ? 'Income (Credit)' : 'Expense (Debit)'} recorded successfully!`,
        transaction: {
          ...transaction.toObject(),
          isOwner: true,
          isReadOnly: false,
        },
      });
    }

    // In-memory fallback
    const newTx = fallbackStore.createTransaction({
      user: req.user ? req.user._id : 'demo-user-id',
      type,
      amount: numericAmount,
      date: date || new Date().toISOString(),
      category: category ? category.trim() : type === 'credit' ? 'Income' : 'General Expense',
      reason: reason ? reason.trim() : '',
      referenceNumber: referenceNumber || `TXN-${Date.now().toString(36).toUpperCase()}`,
      attachmentUrl,
      attachmentName,
      attachmentSize,
      source: 'manual',
    });

    res.status(201).json({
      success: true,
      message: `${type === 'credit' ? 'Income (Credit)' : 'Expense (Debit)'} recorded (Session Mode)!`,
      transaction: newTx,
      isDbConnected: false,
    });
  } catch (err) {
    console.error('[Transactions] Create error:', err);
    res.status(500).json({ success: false, message: 'Failed to create transaction.' });
  }
};

// POST /api/transactions/sync — Batch Offline Queue Sync
const syncOfflineTransactions = async (req, res) => {
  try {
    const { transactions } = req.body;
    if (!Array.isArray(transactions) || transactions.length === 0) {
      return res.status(400).json({ success: false, message: 'No offline transactions provided for sync.' });
    }
    if (!isDbReady()) {
      return res.status(503).json({ success: false, message: 'Database unavailable for sync.' });
    }

    const familyId = await getActiveFamilyIdForUser(req.user);
    const synced = [];
    const duplicates = [];
    const failed = [];
    const budgetChecks = new Set();

    for (const item of transactions.slice(0, 100)) {
      try {
        const clientTxnId = item.clientTxnId ? String(item.clientTxnId).trim() : null;
        if (!clientTxnId) {
          failed.push({ item, reason: 'Missing clientTxnId for idempotent sync.' });
          continue;
        }

        const existing = await Transaction.findOne({ user: req.user._id, clientTxnId });
        if (existing) {
          duplicates.push({ clientTxnId, transactionId: existing._id });
          continue;
        }

        const numericAmount = fromPaise(toPaise(item.amount));
        if (!['credit', 'debit'].includes(item.type) || numericAmount <= 0) {
          failed.push({ clientTxnId, reason: 'Invalid transaction type or amount.' });
          continue;
        }

        const txDate = item.date ? new Date(item.date) : new Date();
        const resolvedCategory = item.category ? String(item.category).trim() : item.type === 'credit' ? 'Income' : 'General Expense';
        const resolvedTitle = String(item.title || item.reason || resolvedCategory).trim();

        let validAccountId = null;
        if (item.accountId && mongoose.isValidObjectId(item.accountId)) {
          const acc = await Account.findOne({ _id: item.accountId, user: req.user._id, status: 'active' });
          if (acc) validAccountId = acc._id;
        }

        const created = await Transaction.create({
          user: req.user._id,
          familyId,
          type: item.type,
          amount: numericAmount,
          amountPaise: toPaise(numericAmount),
          clientTxnId,
          accountId: validAccountId,
          date: txDate,
          category: resolvedCategory,
          title: resolvedTitle,
          reason: item.reason ? String(item.reason).trim() : resolvedTitle,
          paymentMethod: item.paymentMethod ? String(item.paymentMethod).trim() : 'UPI',
          notes: item.notes ? String(item.notes).trim() : '',
          referenceNumber: item.referenceNumber || `SYNC-${Date.now().toString(36).toUpperCase()}`,
          source: 'manual',
        });

        if (validAccountId) {
          await adjustAccountBalance({
            accountId: validAccountId,
            userId: req.user._id,
            type: item.type,
            amount: numericAmount,
            deltaSign: 1,
          });
        }

        if (item.type === 'debit') {
          budgetChecks.add(`${resolvedCategory}::${txDate.toISOString().slice(0, 10)}`);
        }

        synced.push(created);
      } catch (itemErr) {
        failed.push({ clientTxnId: item?.clientTxnId, reason: itemErr.message });
      }
    }

    for (const key of budgetChecks) {
      const [cat, ymd] = key.split('::');
      await evaluateBudgetSmsAlerts({
        userId: req.user._id,
        familyId,
        category: cat,
        txDate: new Date(`${ymd}T12:00:00Z`),
      });
    }

    appCache.invalidateUser(req.user._id);

    return res.status(200).json({
      success: true,
      syncedCount: synced.length,
      duplicateCount: duplicates.length,
      failedCount: failed.length,
      synced,
      duplicates,
      failed,
    });
  } catch (err) {
    console.error('[Transactions] Offline sync error:', err);
    return res.status(500).json({ success: false, message: 'Offline transaction sync failed.' });
  }
};

// GET /api/transactions/categories & POST /api/transactions/categories
const getCategories = async (req, res) => {
  try {
    let custom = { income: [], expense: [] };
    if (isDbReady() && mongoose.isValidObjectId(req.user?._id)) {
      const u = await User.findById(req.user._id).select('customCategories');
      if (u?.customCategories) {
        custom = {
          income: u.customCategories.income || [],
          expense: u.customCategories.expense || [],
        };
      }
    }
    return res.status(200).json({
      success: true,
      expense: Array.from(new Set([...DEFAULT_EXPENSE_CATEGORIES, ...custom.expense])),
      income: Array.from(new Set([...DEFAULT_INCOME_CATEGORIES, ...custom.income])),
      custom,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to retrieve categories.' });
  }
};

const addCustomCategory = async (req, res) => {
  try {
    const { type = 'expense', name } = req.body;
    const cleanName = String(name || '').trim();
    if (!cleanName || cleanName.length > 40) {
      return res.status(400).json({ success: false, message: 'Category name is required (max 40 characters).' });
    }
    if (!['income', 'expense'].includes(type)) {
      return res.status(400).json({ success: false, message: 'Category type must be "income" or "expense".' });
    }

    if (!isDbReady() || !mongoose.isValidObjectId(req.user?._id)) {
      return res.status(201).json({ success: true, name: cleanName, type });
    }

    const field = type === 'income' ? 'customCategories.income' : 'customCategories.expense';
    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      { $addToSet: { [field]: cleanName } },
      { new: true }
    ).select('customCategories');

    return res.status(201).json({
      success: true,
      message: `Custom ${type} category "${cleanName}" added.`,
      custom: updatedUser?.customCategories || { income: [], expense: [] },
      expense: Array.from(new Set([...DEFAULT_EXPENSE_CATEGORIES, ...(updatedUser?.customCategories?.expense || [])])),
      income: Array.from(new Set([...DEFAULT_INCOME_CATEGORIES, ...(updatedUser?.customCategories?.income || [])])),
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to add custom category.' });
  }
};

// GET All Transactions with search, filter, sort, pagination, and Head of Family scope
const getTransactions = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';

    if (!isDbReady()) {
      const txs = fallbackStore.getTransactions(userId, req.query);
      const totalCredit = txs.filter((t) => t.type === 'credit').reduce((s, t) => addAmounts(s, t.amount), 0);
      const totalDebit = txs.filter((t) => t.type === 'debit').reduce((s, t) => addAmounts(s, t.amount), 0);
      return res.status(200).json({
        success: true,
        transactions: txs,
        pagination: { total: txs.length, page: 1, limit: 20, totalPages: 1 },
        summary: {
          totalCredit,
          totalDebit,
          net: subtractAmounts(totalCredit, totalDebit),
          netBalance: subtractAmounts(totalCredit, totalDebit),
        },
        isDbConnected: false,
      });
    }

    const {
      type,
      category,
      paymentMethod,
      accountId,
      startDate,
      endDate,
      timeframe,
      search,
      page = 1,
      limit = 20,
      sortBy = 'date',
      sortOrder = 'desc',
      scope = 'personal',
      familyId,
      memberId,
    } = req.query;

    let query = {};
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
          message: 'Access denied: Only the Head of Family can view other family members’ records.',
        });
      }

      isFamilyScope = true;
      const maps = getFamilyMemberMaps(ctx.members);
      memberByUserId = maps.memberByUserId;

      let targetMemberUserId = null;
      if (memberId && memberId !== 'all') {
        const targetMem = maps.memberById.get(String(memberId));
        if (!targetMem) {
          return res.status(404).json({ success: false, message: 'Family member not found in your family.' });
        }
        if (!targetMem.userId) {
          query = { workspaceId: String(ctx.workspace._id), familyMemberId: String(targetMem._id) };
        } else {
          targetMemberUserId = targetMem.userId;
          query = buildFamilyRecordScopeQuery(ctx.workspace._id, maps.activeUserIds, targetMemberUserId);
        }
      } else {
        query = buildFamilyRecordScopeQuery(ctx.workspace._id, maps.activeUserIds, null);
      }
    } else {
      if (memberId && memberId !== 'all' && String(memberId) !== String(req.user._id)) {
        const ctx = await resolveFamilyContext(req.user, null);
        if (!ctx.member || String(ctx.member._id) !== String(memberId)) {
          return res.status(403).json({
            success: false,
            message: 'Access denied: You can only view your own financial records.',
          });
        }
      }
      query = { user: req.user._id };
    }

    const filterConditions = [query];

    if (type && ['credit', 'debit'].includes(type)) {
      filterConditions.push({ type });
    } else {
      filterConditions.push({ type: { $in: ['credit', 'debit'] } });
    }

    if (category && category !== 'All') {
      filterConditions.push({ category });
    }

    if (paymentMethod && paymentMethod !== 'All') {
      filterConditions.push({ paymentMethod });
    }

    if (accountId && accountId !== 'All' && mongoose.isValidObjectId(accountId)) {
      filterConditions.push({ accountId: new mongoose.Types.ObjectId(accountId) });
    }

    const { start, end } = getDateRangeFromFilter(
      timeframe || (startDate || endDate ? 'custom' : 'all'),
      startDate,
      endDate
    );
    if (start || end) {
      const dateCond = {};
      if (start) dateCond.$gte = start;
      if (end) dateCond.$lte = end;
      filterConditions.push({ date: dateCond });
    }

    if (search && search.trim()) {
      const regex = new RegExp(escapeRegex(search.trim()), 'i');
      filterConditions.push({
        $or: [{ title: regex }, { reason: regex }, { referenceNumber: regex }, { category: regex }, { paymentMethod: regex }],
      });
    }

    const finalQuery = filterConditions.length === 1 ? filterConditions[0] : { $and: filterConditions };

    const safeLimit = Math.min(200, Math.max(1, Number(limit) || 20));
    const safePage = Math.max(1, Number(page) || 1);
    const skip = (safePage - 1) * safeLimit;
    const safeSortBy = ALLOWED_SORT_FIELDS.includes(sortBy) ? sortBy : 'date';
    const sort = { [safeSortBy]: sortOrder === 'asc' ? 1 : -1, createdAt: -1 };

    const [rawTransactions, total, summaryAggregation] = await Promise.all([
      Transaction.find(finalQuery).sort(sort).skip(skip).limit(safeLimit).lean().maxTimeMS(5000),
      Transaction.countDocuments(finalQuery).maxTimeMS(5000),
      Transaction.aggregate([
        { $match: finalQuery },
        {
          $group: {
            _id: '$type',
            totalAmount: { $sum: '$amount' },
            totalPaise: { $sum: '$amountPaise' },
            count: { $sum: 1 },
          },
        },
      ]).option({ maxTimeMS: 5000 }),
    ]);

    let totalCredit = 0;
    let totalDebit = 0;
    summaryAggregation.forEach((item) => {
      const resolved = item.totalPaise > 0 ? fromPaise(item.totalPaise) : fromPaise(toPaise(item.totalAmount));
      if (item._id === 'credit') totalCredit = resolved;
      if (item._id === 'debit') totalDebit = resolved;
    });

    const transactions = rawTransactions.map((tx) => {
      const obj = typeof tx.toObject === 'function' ? tx.toObject() : tx;
      const isOwner = String(tx.user) === String(req.user._id);
      const mem = isFamilyScope ? memberByUserId.get(String(tx.user)) : null;
      return {
        ...obj,
        title: obj.title || obj.reason || obj.category,
        paymentMethod: obj.paymentMethod || 'UPI',
        memberName: mem ? mem.fullName : isOwner ? req.user.name || 'You' : 'Family Member',
        memberRole: mem ? mem.role : undefined,
        memberStatus: mem ? mem.status : undefined,
        isOwner,
        isReadOnly: !isOwner,
      };
    });

    res.status(200).json({
      success: true,
      transactions,
      scope: isFamilyScope ? 'family' : 'personal',
      pagination: {
        total,
        page: safePage,
        limit: safeLimit,
        totalPages: Math.ceil(total / safeLimit) || 1,
      },
      summary: {
        totalCredit,
        totalDebit,
        netBalance: subtractAmounts(totalCredit, totalDebit),
      },
    });
  } catch (err) {
    console.error('[Transactions] Get error:', err);
    res.status(500).json({ success: false, message: 'Failed to retrieve transactions.' });
  }
};

// GET Transaction by ID (Owner or Head of Family read-only)
const getTransactionById = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid transaction ID.' });
    }

    const transaction = await Transaction.findById(req.params.id);
    if (!transaction) {
      return res.status(404).json({ success: false, message: 'Transaction not found.' });
    }

    const isOwner = String(transaction.user) === String(req.user._id);
    if (isOwner) {
      return res.status(200).json({
        success: true,
        transaction: { ...transaction.toObject(), isOwner: true, isReadOnly: false },
      });
    }

    const ctx = await resolveFamilyContext(req.user, transaction.familyId || null);
    if (ctx.authorized && ctx.workspace && ctx.isHead) {
      const maps = getFamilyMemberMaps(ctx.members);
      const ownerMem = maps.memberByUserId.get(String(transaction.user));
      if (ownerMem || String(transaction.familyId || '') === String(ctx.workspace._id)) {
        return res.status(200).json({
          success: true,
          transaction: {
            ...transaction.toObject(),
            memberName: ownerMem ? ownerMem.fullName : 'Family Member',
            isOwner: false,
            isReadOnly: true,
          },
        });
      }
    }

    return res.status(403).json({ success: false, message: 'Access denied: You are not authorized to view this record.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to retrieve transaction.' });
  }
};

// UPDATE Transaction (OWNER ONLY)
const updateTransaction = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid transaction ID.' });
    }

    const transaction = await Transaction.findById(req.params.id);
    if (!transaction) {
      return res.status(404).json({ success: false, message: 'Transaction not found.' });
    }

    if (String(transaction.user) !== String(req.user._id)) {
      return res.status(403).json({
        success: false,
        message: 'Read-only access: You cannot edit another family member’s transaction.',
      });
    }

    const prevType = transaction.type;
    const prevAmount = transaction.amount;
    const prevAccountId = transaction.accountId;
    const prevCategory = transaction.category;
    const prevDate = transaction.date;

    const { type, amount, date, category, reason, title, paymentMethod, referenceNumber, notes, accountId } = req.body;

    if (type && ['credit', 'debit'].includes(type)) transaction.type = type;
    if (amount !== undefined && !Number.isNaN(Number(amount))) {
      const parsedAmount = fromPaise(toPaise(amount));
      if (parsedAmount <= 0) {
        return res.status(400).json({ success: false, message: 'Amount must be positive.' });
      }
      transaction.amount = parsedAmount;
      transaction.amountPaise = toPaise(parsedAmount);
    }
    if (date) transaction.date = new Date(date);
    if (category) transaction.category = category.trim();
    if (title !== undefined) transaction.title = title.trim();
    if (reason !== undefined) transaction.reason = reason.trim();
    if (paymentMethod !== undefined) transaction.paymentMethod = paymentMethod.trim();
    if (notes !== undefined) transaction.notes = notes.trim();
    if (referenceNumber !== undefined) transaction.referenceNumber = referenceNumber.trim();
    if (accountId !== undefined) {
      if (accountId && mongoose.isValidObjectId(accountId)) {
        const acc = await Account.findOne({ _id: accountId, user: req.user._id, status: 'active' });
        if (!acc) return res.status(404).json({ success: false, message: 'Selected account not found.' });
        transaction.accountId = acc._id;
      } else if (!accountId) {
        transaction.accountId = null;
      }
    }

    if (req.file) {
      if (transaction.attachmentUrl) {
        const oldPath = path.join(__dirname, '../../uploads', path.basename(transaction.attachmentUrl));
        if (fs.existsSync(oldPath)) {
          try { fs.unlinkSync(oldPath); } catch (e) {}
        }
      }
      transaction.attachmentUrl = `/uploads/${req.file.filename}`;
      transaction.attachmentName = req.file.originalname;
      transaction.attachmentSize = req.file.size;
    }

    await transaction.save();

    // Revert previous account balance effect & apply new account balance effect
    if (prevAccountId) {
      await adjustAccountBalance({
        accountId: prevAccountId,
        userId: req.user._id,
        type: prevType,
        amount: prevAmount,
        deltaSign: -1,
      });
    }
    if (transaction.accountId) {
      await adjustAccountBalance({
        accountId: transaction.accountId,
        userId: req.user._id,
        type: transaction.type,
        amount: transaction.amount,
        deltaSign: 1,
      });
    }

    if (transaction.type === 'debit' || prevType === 'debit') {
      await evaluateBudgetSmsAlerts({
        userId: req.user._id,
        familyId: transaction.familyId,
        category: transaction.category,
        txDate: transaction.date,
      });
      if (prevCategory && prevCategory !== transaction.category) {
        await evaluateBudgetSmsAlerts({
          userId: req.user._id,
          familyId: transaction.familyId,
          category: prevCategory,
          txDate: prevDate,
        });
      }
    }

    appCache.invalidateUser(req.user._id);

    res.status(200).json({
      success: true,
      message: 'Transaction updated successfully.',
      transaction: { ...transaction.toObject(), isOwner: true, isReadOnly: false },
    });
  } catch (err) {
    console.error('[Transactions] Update error:', err);
    res.status(500).json({ success: false, message: 'Failed to update transaction.' });
  }
};

// DELETE Transaction (OWNER ONLY)
const deleteTransaction = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';

    if (!isDbReady()) {
      const deleted = fallbackStore.deleteTransaction(req.params.id, userId);
      if (!deleted) {
        return res.status(404).json({ success: false, message: 'Transaction not found or unauthorized.' });
      }
      return res.status(200).json({ success: true, message: 'Transaction deleted successfully (Session Mode).' });
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid transaction ID.' });
    }

    const transaction = await Transaction.findById(req.params.id);
    if (!transaction) {
      return res.status(404).json({ success: false, message: 'Transaction not found.' });
    }

    if (String(transaction.user) !== String(req.user._id)) {
      return res.status(403).json({
        success: false,
        message: 'Read-only access: You cannot delete another family member’s transaction.',
      });
    }

    if (transaction.attachmentUrl) {
      const filePath = path.join(__dirname, '../../uploads', path.basename(transaction.attachmentUrl));
      if (fs.existsSync(filePath)) {
        try { fs.unlinkSync(filePath); } catch (e) {}
      }
    }

    if (transaction.accountId) {
      await adjustAccountBalance({
        accountId: transaction.accountId,
        userId: req.user._id,
        type: transaction.type,
        amount: transaction.amount,
        deltaSign: -1,
      });
    }

    const deletedType = transaction.type;
    const deletedCategory = transaction.category;
    const deletedFamilyId = transaction.familyId;
    const deletedDate = transaction.date;

    await Transaction.deleteOne({ _id: transaction._id });

    if (deletedType === 'debit') {
      await evaluateBudgetSmsAlerts({
        userId: req.user._id,
        familyId: deletedFamilyId,
        category: deletedCategory,
        txDate: deletedDate,
      });
    }

    appCache.invalidateUser(req.user._id);

    res.status(200).json({
      success: true,
      message: 'Transaction deleted successfully.',
    });
  } catch (err) {
    console.error('[Transactions] Delete error:', err);
    res.status(500).json({ success: false, message: 'Failed to delete transaction.' });
  }
};

// IMPORT Bank Statement (CSV or Excel) with Duplicate Row Prevention
const importBankStatement = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Please upload a bank statement file (CSV or Excel).' });
    }

    const filePath = req.file.path;
    const parsedRows = await parseStatementFile(filePath, req.file.mimetype);

    if (!parsedRows || parsedRows.length === 0) {
      return res.status(400).json({ success: false, message: 'No valid transaction records detected in the uploaded file.' });
    }

    const familyId = isDbReady() ? await getActiveFamilyIdForUser(req.user) : null;

    // Fetch existing user transactions to avoid duplicate statement imports
    const existingRows = await Transaction.find({ user: req.user._id }).select('date type amountPaise reason referenceNumber');
    const existingSignatures = new Set(
      existingRows.map((t) => {
        const ymd = t.date ? new Date(t.date).toISOString().slice(0, 10) : '';
        return `${ymd}|${t.type}|${t.amountPaise || toPaise(t.amount)}|${(t.reason || '').toLowerCase()}`;
      })
    );

    const docsToInsert = [];
    let skippedDuplicates = 0;

    for (const row of parsedRows) {
      const ymd = row.date ? new Date(row.date).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
      const amtPaise = toPaise(row.amount);
      const sig = `${ymd}|${row.type}|${amtPaise}|${String(row.reason || '').toLowerCase()}`;
      if (existingSignatures.has(sig)) {
        skippedDuplicates++;
        continue;
      }
      existingSignatures.add(sig);
      docsToInsert.push({
        type: row.type,
        amount: fromPaise(amtPaise),
        amountPaise: amtPaise,
        date: row.date || new Date(),
        category: row.category || (row.type === 'credit' ? 'Income' : 'General Expense'),
        title: row.title || row.reason || row.category || 'Bank Import',
        reason: row.reason || row.title || 'Bank Statement Entry',
        referenceNumber: row.referenceNumber || `IMP-${Date.now().toString(36).toUpperCase()}`,
        source: 'bank_import',
        user: req.user._id,
        familyId,
        paymentMethod: 'Bank Transfer',
        attachmentUrl: `/uploads/${req.file.filename}`,
        attachmentName: req.file.originalname,
        attachmentSize: req.file.size,
      });
    }

    const inserted = docsToInsert.length > 0 ? await Transaction.insertMany(docsToInsert) : [];

    // Evaluate budgets for imported debit categories/dates
    const seenBudgetKeys = new Set();
    for (const row of docsToInsert) {
      if (row.type !== 'debit') continue;
      const d = row.date ? new Date(row.date) : new Date();
      const key = `${row.category}::${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
      if (!seenBudgetKeys.has(key)) {
        seenBudgetKeys.add(key);
        await evaluateBudgetSmsAlerts({ userId: req.user._id, familyId, category: row.category, txDate: d });
      }
    }

    appCache.invalidateUser(req.user._id);

    res.status(201).json({
      success: true,
      message: `Imported ${inserted.length} transactions (${skippedDuplicates} duplicate rows skipped).`,
      count: inserted.length,
      skippedDuplicates,
      sample: inserted.slice(0, 5),
    });
  } catch (err) {
    console.error('[Transactions] Import statement error:', err);
    res.status(500).json({
      success: false,
      message: err.message || 'Failed to parse and import bank statement.',
    });
  }
};

// EXPORT Transactions (JSON, CSV, or XLSX)
const exportTransactions = async (req, res) => {
  try {
    const { startDate, endDate, type, category, paymentMethod, scope = 'personal', familyId, memberId, format = 'json' } = req.query;
    let query = { user: req.user._id };
    let memberByUserId = new Map();

    if (scope === 'family' || familyId) {
      const ctx = await resolveFamilyContext(req.user, familyId || null);
      if (!ctx.authorized) {
        return res.status(ctx.status).json({ success: false, message: ctx.message });
      }
      if (!ctx.isHead) {
        return res.status(403).json({ success: false, message: 'Only Head of Family can export family-wide records.' });
      }
      const maps = getFamilyMemberMaps(ctx.members);
      memberByUserId = maps.memberByUserId;
      let targetUserId = null;
      if (memberId && memberId !== 'all') {
        const m = maps.memberById.get(String(memberId));
        if (!m) return res.status(404).json({ success: false, message: 'Member not found.' });
        targetUserId = m.userId;
      }
      query = buildFamilyRecordScopeQuery(ctx.workspace._id, maps.activeUserIds, targetUserId);
    }

    const clauses = [query];
    if (type && ['credit', 'debit'].includes(type)) clauses.push({ type });
    if (category && category !== 'All') clauses.push({ category });
    if (paymentMethod && paymentMethod !== 'All') clauses.push({ paymentMethod });
    if (startDate || endDate) {
      const dCond = {};
      if (startDate) dCond.$gte = new Date(startDate);
      if (endDate) {
        const eDate = new Date(endDate);
        eDate.setHours(23, 59, 59, 999);
        dCond.$lte = eDate;
      }
      clauses.push({ date: dCond });
    }

    const transactions = await Transaction.find(clauses.length === 1 ? clauses[0] : { $and: clauses })
      .sort({ date: -1 })
      .limit(10000)
      .lean()
      .maxTimeMS(8000);
    const enriched = transactions.map((tx) => {
      const mem = memberByUserId.get(String(tx.user));
      const plain = typeof tx.toObject === 'function' ? tx.toObject() : tx;
      return {
        ...plain,
        memberName: mem ? mem.fullName : String(tx.user) === String(req.user._id) ? req.user.name : 'Member',
      };
    });

    if (format === 'xlsx') {
      const rows = enriched.map((t) => ({
        Date: t.date ? new Date(t.date).toISOString().slice(0, 10) : '',
        Type: t.type === 'credit' ? 'Income' : 'Expense',
        Category: t.category || '',
        Title: t.title || t.reason || '',
        Amount: Number(t.amount || 0),
        PaymentMethod: t.paymentMethod || 'UPI',
        Reference: t.referenceNumber || '',
        Notes: t.notes || '',
        Member: t.memberName || '',
      }));
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, 'Transactions');
      const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="erm-transactions.xlsx"');
      return res.status(200).send(buf);
    }

    if (format === 'csv') {
      const header = ['Date', 'Type', 'Category', 'Title', 'Amount', 'PaymentMethod', 'Reference', 'Member'];
      const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = [
        header.join(','),
        ...enriched.map((t) =>
          [
            t.date ? new Date(t.date).toISOString().slice(0, 10) : '',
            t.type === 'credit' ? 'Income' : 'Expense',
            t.category || '',
            t.title || t.reason || '',
            Number(t.amount || 0).toFixed(2),
            t.paymentMethod || 'UPI',
            t.referenceNumber || '',
            t.memberName || '',
          ]
            .map(esc)
            .join(',')
        ),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="erm-transactions.csv"');
      return res.status(200).send(lines.join('\n'));
    }

    res.status(200).json({ success: true, count: enriched.length, transactions: enriched });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to export transactions.' });
  }
};

module.exports = {
  createTransaction,
  syncOfflineTransactions,
  getCategories,
  addCustomCategory,
  getTransactions,
  getTransactionById,
  updateTransaction,
  deleteTransaction,
  importBankStatement,
  exportTransactions,
};
