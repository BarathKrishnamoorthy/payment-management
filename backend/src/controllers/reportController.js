const mongoose = require('mongoose');
const Transaction = require('../models/Transaction');
const RecurringPayment = require('../models/RecurringPayment');
const Budget = require('../models/Budget');
const fallbackStore = require('../utils/fallbackStore');
const {
  resolveFamilyContext,
  getFamilyMemberMaps,
  buildFamilyRecordScopeQuery,
  getDateRangeFromFilter,
} = require('../utils/familyAuth');

const getReportAnalytics = async (req, res) => {
  try {
    const rawUserId = req.user ? req.user._id : 'demo-user-id';
    const userId = mongoose.Types.ObjectId.isValid(rawUserId) ? new mongoose.Types.ObjectId(rawUserId) : rawUserId;
    const { startDate, endDate, timeframe = 'all', scope = 'personal', familyId, memberId, category } = req.query;

    if (mongoose.connection.readyState !== 1) {
      const data = fallbackStore.getReportAnalytics(rawUserId, timeframe, startDate, endDate);
      return res.status(200).json({
        ...data,
        isDbConnected: false,
      });
    }

    let baseQuery = { user: userId };
    let memberByUserId = new Map();
    let membersList = [];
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
          message: 'Access denied: Only the Head of Family can access consolidated family financial reports.',
        });
      }

      isFamilyScope = true;
      membersList = ctx.members;
      const maps = getFamilyMemberMaps(ctx.members);
      memberByUserId = maps.memberByUserId;

      let targetUserId = null;
      if (memberId && memberId !== 'all') {
        const m = maps.memberById.get(String(memberId));
        if (!m) return res.status(404).json({ success: false, message: 'Family member not found.' });
        targetUserId = m.userId;
      }

      baseQuery = buildFamilyRecordScopeQuery(ctx.workspace._id, maps.activeUserIds, targetUserId);
    }

    const { start, end } = getDateRangeFromFilter(timeframe, startDate, endDate);
    const clauses = [baseQuery, { type: { $in: ['credit', 'debit'] } }];

    if (start || end) {
      const dateFilter = {};
      if (start) dateFilter.$gte = start;
      if (end) dateFilter.$lte = end;
      clauses.push({ date: dateFilter });
    }

    if (category && category !== 'All') {
      clauses.push({ category });
    }

    const txQuery = clauses.length === 1 ? clauses[0] : { $and: clauses };
    const matchedTxs = await Transaction.find(txQuery).sort({ date: -1 });

    let totalIncome = 0;
    let totalExpense = 0;
    let incomeCount = 0;
    let expenseCount = 0;

    const expCatMap = {};
    const incCatMap = {};
    const memberIncomeMap = new Map();
    const memberExpenseMap = new Map();
    const monthlyMap = {};
    const yearlyMap = {};

    if (isFamilyScope) {
      membersList
        .filter((m) => m.status !== 'removed')
        .forEach((m) => {
          const base = {
            memberId: m._id,
            userId: m.userId,
            name: m.fullName,
            relationship: m.relationship,
            role: m.role,
            status: m.status,
          };
          memberIncomeMap.set(String(m._id), { ...base, totalIncome: 0, count: 0, percentage: 0 });
          memberExpenseMap.set(String(m._id), { ...base, totalExpense: 0, count: 0, percentage: 0 });
        });
    }

    matchedTxs.forEach((tx) => {
      const amt = Number(tx.amount) || 0;
      const d = new Date(tx.date);
      const ymKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const yrKey = String(d.getFullYear());

      if (!monthlyMap[ymKey]) {
        monthlyMap[ymKey] = { _id: ymKey, income: 0, expense: 0, savings: 0 };
      }
      if (!yearlyMap[yrKey]) {
        yearlyMap[yrKey] = { year: yrKey, income: 0, expense: 0, savings: 0 };
      }

      const mem = isFamilyScope ? memberByUserId.get(String(tx.user)) : null;

      if (tx.type === 'credit') {
        totalIncome += amt;
        incomeCount++;
        const cat = tx.category || 'General Income';
        if (!incCatMap[cat]) incCatMap[cat] = { total: 0, count: 0 };
        incCatMap[cat].total += amt;
        incCatMap[cat].count += 1;

        monthlyMap[ymKey].income += amt;
        yearlyMap[yrKey].income += amt;

        if (isFamilyScope && mem) {
          const entry = memberIncomeMap.get(String(mem._id)) || {
            memberId: mem._id,
            userId: mem.userId,
            name: `${mem.fullName}${mem.status === 'removed' ? ' (Former)' : ''}`,
            relationship: mem.relationship,
            role: mem.role,
            status: mem.status,
            totalIncome: 0,
            count: 0,
          };
          entry.totalIncome += amt;
          entry.count += 1;
          memberIncomeMap.set(String(mem._id), entry);
        }
      } else if (tx.type === 'debit') {
        totalExpense += amt;
        expenseCount++;
        const cat = tx.category || 'General Expense';
        if (!expCatMap[cat]) expCatMap[cat] = { total: 0, count: 0 };
        expCatMap[cat].total += amt;
        expCatMap[cat].count += 1;

        monthlyMap[ymKey].expense += amt;
        yearlyMap[yrKey].expense += amt;

        if (isFamilyScope && mem) {
          const entry = memberExpenseMap.get(String(mem._id)) || {
            memberId: mem._id,
            userId: mem.userId,
            name: `${mem.fullName}${mem.status === 'removed' ? ' (Former)' : ''}`,
            relationship: mem.relationship,
            role: mem.role,
            status: mem.status,
            totalExpense: 0,
            count: 0,
          };
          entry.totalExpense += amt;
          entry.count += 1;
          memberExpenseMap.set(String(mem._id), entry);
        }
      }
    });

    Object.values(monthlyMap).forEach((m) => {
      m.savings = m.income - m.expense;
    });
    Object.values(yearlyMap).forEach((y) => {
      y.savings = y.income - y.expense;
    });

    const netSavings = totalIncome - totalExpense;
    const savingsRate = totalIncome > 0 ? Number(((netSavings / totalIncome) * 100).toFixed(1)) : 0;

    const expenseCategories = Object.entries(expCatMap)
      .map(([cat, v]) => ({
        category: cat,
        total: v.total,
        count: v.count,
        percentage: totalExpense > 0 ? ((v.total / totalExpense) * 100).toFixed(1) : '0',
      }))
      .sort((a, b) => b.total - a.total);

    const incomeCategories = Object.entries(incCatMap)
      .map(([cat, v]) => ({
        category: cat,
        total: v.total,
        count: v.count,
        percentage: totalIncome > 0 ? ((v.total / totalIncome) * 100).toFixed(1) : '0',
      }))
      .sort((a, b) => b.total - a.total);

    const memberIncomeReport = Array.from(memberIncomeMap.values())
      .map((m) => ({
        ...m,
        percentage: totalIncome > 0 ? Number(((m.totalIncome / totalIncome) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.totalIncome - a.totalIncome);

    const memberExpenseReport = Array.from(memberExpenseMap.values())
      .map((m) => ({
        ...m,
        percentage: totalExpense > 0 ? Number(((m.totalExpense / totalExpense) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.totalExpense - a.totalExpense);

    // Recurring payment report
    const recurringDocs = await RecurringPayment.find({ ...baseQuery, status: 'Active' }).sort({ nextDueDate: 1 });
    const recurringCommitments = recurringDocs.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
    const recurringReport = {
      totalAmount: recurringCommitments,
      count: recurringDocs.length,
      items: recurringDocs.map((r) => {
        const mem = isFamilyScope ? memberByUserId.get(String(r.user)) : null;
        return {
          _id: r._id,
          title: r.title,
          paymentType: r.paymentType,
          recurrenceType: r.recurrenceType,
          amount: r.amount,
          nextDueDate: r.nextDueDate,
          status: r.status,
          memberName: mem ? mem.fullName : (req.user?.name || 'You'),
        };
      }),
    };

    // Budget utilization report
    const now = new Date();
    const targetMonth = now.getMonth() + 1;
    const targetYear = now.getFullYear();
    const budgetDocs = await Budget.find({
      $and: [
        baseQuery,
        { status: 'active' },
        {
          $or: [
            { period: 'monthly', month: targetMonth, year: targetYear },
            { period: 'yearly', year: targetYear },
          ],
        },
      ],
    });

    const startOfMonth = new Date(targetYear, targetMonth - 1, 1, 0, 0, 0, 0);
    const endOfMonth = new Date(targetYear, targetMonth, 0, 23, 59, 59, 999);
    const budgetUserIds = Array.from(new Set(budgetDocs.map((b) => b.user)));
    const budgetSpendAgg = budgetUserIds.length > 0
      ? await Transaction.aggregate([
          {
            $match: {
              user: { $in: budgetUserIds },
              type: 'debit',
              date: { $gte: startOfMonth, $lte: endOfMonth },
            },
          },
          { $group: { _id: { user: '$user', category: '$category' }, spent: { $sum: '$amount' } } },
        ])
      : [];

    const bSpendMap = {};
    budgetSpendAgg.forEach((a) => {
      bSpendMap[`${String(a._id.user)}::${a._id.category}`] = a.spent;
    });

    let totalBudgetAmount = 0;
    let totalBudgetSpent = 0;
    const budgetItems = budgetDocs.map((b) => {
      const mem = isFamilyScope ? memberByUserId.get(String(b.user)) : null;
      const spent = bSpendMap[`${String(b.user)}::${b.category}`] || 0;
      const rem = Math.max(0, b.amount - spent);
      const pct = b.amount > 0 ? Math.min(100, Math.round((spent / b.amount) * 100)) : 0;
      totalBudgetAmount += b.amount;
      totalBudgetSpent += spent;
      return {
        _id: b._id,
        name: b.name || `${b.category} Budget`,
        category: b.category,
        period: b.period,
        amount: b.amount,
        spent,
        remaining: rem,
        percentage: pct,
        isOverBudget: spent > b.amount,
        memberName: mem ? mem.fullName : (req.user?.name || 'You'),
      };
    });

    const trendData = Object.values(monthlyMap).sort((a, b) => a._id.localeCompare(b._id));
    const yearlyReport = Object.values(yearlyMap).sort((a, b) => a.year.localeCompare(b.year));

    res.status(200).json({
      success: true,
      scope: isFamilyScope ? 'family' : 'personal',
      summary: {
        totalIncome,
        totalExpense,
        netSavings,
        savingsRate,
        transactionCount: incomeCount + expenseCount,
        incomeCount,
        expenseCount,
      },
      expenseCategories,
      incomeCategories,
      memberIncomeReport,
      memberExpenseReport,
      recurringReport,
      budgetReport: {
        totalBudget: totalBudgetAmount,
        totalSpent: totalBudgetSpent,
        remaining: Math.max(0, totalBudgetAmount - totalBudgetSpent),
        utilizationPercentage: totalBudgetAmount > 0 ? Math.min(100, Math.round((totalBudgetSpent / totalBudgetAmount) * 100)) : 0,
        items: budgetItems,
      },
      trendData,
      monthlyReport: trendData,
      yearlyReport,
      recurringCommitments,
    });
  } catch (err) {
    console.error('[Reports] Analytics error:', err);
    res.status(500).json({ success: false, message: 'Failed to generate report analytics.' });
  }
};

module.exports = { getReportAnalytics };
