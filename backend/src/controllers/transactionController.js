const mongoose = require('mongoose');
const Transaction = require('../models/Transaction');
const Budget = require('../models/Budget');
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
const fs = require('fs');
const path = require('path');

const isDbReady = () => mongoose.connection.readyState === 1;

const ALLOWED_SORT_FIELDS = ['date', 'amount', 'category', 'type', 'createdAt', 'paymentMethod'];

const checkBudgetExceededNotification = async (userId, familyId, category, txDate) => {
  await evaluateBudgetSmsAlerts({ userId, familyId, category, txDate });
};

// CREATE Transaction (Personal / Own record only)
const createTransaction = async (req, res) => {
  try {
    const { type, amount, date, category, reason, title, paymentMethod, referenceNumber, notes, user: bodyUser, targetUserId, memberId } = req.body;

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

    if (!amount || isNaN(amount) || Number(amount) <= 0) {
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
      const familyId = await getActiveFamilyIdForUser(req.user);
      const resolvedCategory = category ? category.trim() : (type === 'credit' ? 'Income' : 'General Expense');
      const resolvedTitle = (title || reason || resolvedCategory).trim();
      const txDate = date ? new Date(date) : new Date();

      const transaction = await Transaction.create({
        user: req.user._id,
        familyId,
        type,
        amount: Number(amount),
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

      if (type === 'debit') {
        await checkBudgetExceededNotification(req.user._id, familyId, resolvedCategory, txDate);
      }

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
      amount: Number(amount),
      date: date || new Date().toISOString(),
      category: category ? category.trim() : (type === 'credit' ? 'Income' : 'General Expense'),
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

// GET All Transactions with search, filter, sort, pagination, and Head of Family scope
const getTransactions = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';

    if (!isDbReady()) {
      const txs = fallbackStore.getTransactions(userId, req.query);
      const totalCredit = txs.filter((t) => t.type === 'credit').reduce((s, t) => s + t.amount, 0);
      const totalDebit = txs.filter((t) => t.type === 'debit').reduce((s, t) => s + t.amount, 0);
      return res.status(200).json({
        success: true,
        transactions: txs,
        pagination: { total: txs.length, page: 1, limit: 20, totalPages: 1 },
        summary: { totalCredit, totalDebit, net: totalCredit - totalDebit, netBalance: totalCredit - totalDebit },
        isDbConnected: false,
      });
    }

    const {
      type,
      category,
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
          // Member has no linked user account yet -> match only legacy familyMemberId
          query = { workspaceId: String(ctx.workspace._id), familyMemberId: String(targetMem._id) };
        } else {
          targetMemberUserId = targetMem.userId;
          query = buildFamilyRecordScopeQuery(ctx.workspace._id, maps.activeUserIds, targetMemberUserId);
        }
      } else {
        query = buildFamilyRecordScopeQuery(ctx.workspace._id, maps.activeUserIds, null);
      }
    } else {
      // Personal scope
      if (memberId && memberId !== 'all' && String(memberId) !== String(req.user._id)) {
        // Check if user tried passing someone else's memberId in personal scope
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

    const { start, end } = getDateRangeFromFilter(timeframe || (startDate || endDate ? 'custom' : 'all'), startDate, endDate);
    if (start || end) {
      const dateCond = {};
      if (start) dateCond.$gte = start;
      if (end) dateCond.$lte = end;
      filterConditions.push({ date: dateCond });
    }

    if (search && search.trim()) {
      const regex = new RegExp(search.trim(), 'i');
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
      Transaction.find(finalQuery).sort(sort).skip(skip).limit(safeLimit),
      Transaction.countDocuments(finalQuery),
      Transaction.aggregate([
        { $match: finalQuery },
        {
          $group: {
            _id: '$type',
            totalAmount: { $sum: '$amount' },
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    let totalCredit = 0;
    let totalDebit = 0;
    summaryAggregation.forEach((item) => {
      if (item._id === 'credit') totalCredit = item.totalAmount;
      if (item._id === 'debit') totalDebit = item.totalAmount;
    });

    const transactions = rawTransactions.map((tx) => {
      const obj = tx.toObject();
      const isOwner = String(tx.user) === String(req.user._id);
      const mem = isFamilyScope ? memberByUserId.get(String(tx.user)) : null;
      return {
        ...obj,
        title: obj.title || obj.reason || obj.category,
        paymentMethod: obj.paymentMethod || 'UPI',
        memberName: mem ? mem.fullName : (isOwner ? (req.user.name || 'You') : 'Family Member'),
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
        netBalance: totalCredit - totalDebit,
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

    // Allow read-only view ONLY if requester is active Head of Family of the record's family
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

// UPDATE Transaction (OWNER ONLY - Head of Family CANNOT edit another member's records)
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
    const prevCategory = transaction.category;
    const prevDate = transaction.date;

    const { type, amount, date, category, reason, title, paymentMethod, referenceNumber, notes } = req.body;

    if (type && ['credit', 'debit'].includes(type)) transaction.type = type;
    if (amount !== undefined && !isNaN(amount)) {
      if (Number(amount) <= 0) {
        return res.status(400).json({ success: false, message: 'Amount must be positive.' });
      }
      transaction.amount = Number(amount);
    }
    if (date) transaction.date = new Date(date);
    if (category) transaction.category = category.trim();
    if (title !== undefined) transaction.title = title.trim();
    if (reason !== undefined) transaction.reason = reason.trim();
    if (paymentMethod !== undefined) transaction.paymentMethod = paymentMethod.trim();
    if (notes !== undefined) transaction.notes = notes.trim();
    if (referenceNumber !== undefined) transaction.referenceNumber = referenceNumber.trim();

    if (req.file) {
      if (transaction.attachmentUrl) {
        const oldPath = path.join(__dirname, '../../uploads', path.basename(transaction.attachmentUrl));
        if (fs.existsSync(oldPath)) {
          try { fs.unlinkSync(oldPath); } catch (e) { /* ignore */ }
        }
      }
      transaction.attachmentUrl = `/uploads/${req.file.filename}`;
      transaction.attachmentName = req.file.originalname;
      transaction.attachmentSize = req.file.size;
    }

    await transaction.save();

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

// DELETE Transaction (OWNER ONLY - Head of Family CANNOT delete another member's records)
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
        try { fs.unlinkSync(filePath); } catch (e) { /* ignore */ }
      }
    }

    await Transaction.deleteOne({ _id: transaction._id });

    res.status(200).json({
      success: true,
      message: 'Transaction deleted successfully.',
    });
  } catch (err) {
    console.error('[Transactions] Delete error:', err);
    res.status(500).json({ success: false, message: 'Failed to delete transaction.' });
  }
};

// IMPORT Bank Statement (CSV or Excel)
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

    const docsToInsert = parsedRows.map((row) => ({
      ...row,
      user: req.user._id,
      familyId,
      paymentMethod: 'Bank Transfer',
      attachmentUrl: `/uploads/${req.file.filename}`,
      attachmentName: req.file.originalname,
      attachmentSize: req.file.size,
    }));

    const inserted = await Transaction.insertMany(docsToInsert);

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

    res.status(201).json({
      success: true,
      message: `Successfully imported ${inserted.length} transactions from statement!`,
      count: inserted.length,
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

// EXPORT Transactions
const exportTransactions = async (req, res) => {
  try {
    const { startDate, endDate, type, scope = 'personal', familyId, memberId } = req.query;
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

    const transactions = await Transaction.find(clauses.length === 1 ? clauses[0] : { $and: clauses }).sort({ date: -1 });
    const enriched = transactions.map((tx) => {
      const mem = memberByUserId.get(String(tx.user));
      return {
        ...tx.toObject(),
        memberName: mem ? mem.fullName : (String(tx.user) === String(req.user._id) ? req.user.name : 'Member'),
      };
    });

    res.status(200).json({ success: true, count: enriched.length, transactions: enriched });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to export transactions.' });
  }
};

module.exports = {
  createTransaction,
  getTransactions,
  getTransactionById,
  updateTransaction,
  deleteTransaction,
  importBankStatement,
  exportTransactions,
};
