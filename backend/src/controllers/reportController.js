const mongoose = require('mongoose');
const Transaction = require('../models/Transaction');
const RecurringPayment = require('../models/RecurringPayment');
const Budget = require('../models/Budget');
const SavingsGoal = require('../models/SavingsGoal');
const fallbackStore = require('../utils/fallbackStore');
const {
  resolveFamilyContext,
  getFamilyMemberMaps,
  buildFamilyRecordScopeQuery,
  getDateRangeFromFilter,
} = require('../utils/familyAuth');
const { getBudgetPeriodWindow } = require('../services/notificationService');
const { toPaise, fromPaise, addAmounts, subtractAmounts, pctOf } = require('../utils/money');
const { appCache } = require('../utils/cache');

const isOverallCategory = (cat) => ['overall', 'all', 'all categories'].includes(String(cat || '').trim().toLowerCase());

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
    let activeUserIdsForScope = [userId];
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
      activeUserIdsForScope = maps.activeUserIds;

      let targetUserId = null;
      if (memberId && memberId !== 'all') {
        const m = maps.memberById.get(String(memberId));
        if (!m) return res.status(404).json({ success: false, message: 'Family member not found.' });
        targetUserId = m.userId;
        activeUserIdsForScope = targetUserId ? [targetUserId] : [];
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

    const repCacheKey = `rep:${String(rawUserId)}:${timeframe}:${scope}:${familyId || ''}:${memberId || ''}:${category || ''}:${startDate || ''}:${endDate || ''}`;
    const { data: repPayload } = await appCache.getOrCompute(repCacheKey, 10000, async () => {
    const txQuery = clauses.length === 1 ? clauses[0] : { $and: clauses };
    const matchedTxs = await Transaction.find(txQuery).sort({ date: -1 }).lean().maxTimeMS(6000);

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
      const amt = tx.amountPaise > 0 ? fromPaise(tx.amountPaise) : fromPaise(toPaise(tx.amount));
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
        totalIncome = addAmounts(totalIncome, amt);
        incomeCount++;
        const cat = tx.category || 'General Income';
        if (!incCatMap[cat]) incCatMap[cat] = { total: 0, count: 0 };
        incCatMap[cat].total = addAmounts(incCatMap[cat].total, amt);
        incCatMap[cat].count += 1;

        monthlyMap[ymKey].income = addAmounts(monthlyMap[ymKey].income, amt);
        yearlyMap[yrKey].income = addAmounts(yearlyMap[yrKey].income, amt);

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
          entry.totalIncome = addAmounts(entry.totalIncome, amt);
          entry.count += 1;
          memberIncomeMap.set(String(mem._id), entry);
        }
      } else if (tx.type === 'debit') {
        totalExpense = addAmounts(totalExpense, amt);
        expenseCount++;
        const cat = tx.category || 'General Expense';
        if (!expCatMap[cat]) expCatMap[cat] = { total: 0, count: 0 };
        expCatMap[cat].total = addAmounts(expCatMap[cat].total, amt);
        expCatMap[cat].count += 1;

        monthlyMap[ymKey].expense = addAmounts(monthlyMap[ymKey].expense, amt);
        yearlyMap[yrKey].expense = addAmounts(yearlyMap[yrKey].expense, amt);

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
          entry.totalExpense = addAmounts(entry.totalExpense, amt);
          entry.count += 1;
          memberExpenseMap.set(String(mem._id), entry);
        }
      }
    });

    Object.values(monthlyMap).forEach((m) => {
      m.savings = subtractAmounts(m.income, m.expense);
    });
    Object.values(yearlyMap).forEach((y) => {
      y.savings = subtractAmounts(y.income, y.expense);
    });

    const netSavings = subtractAmounts(totalIncome, totalExpense);
    const savingsRate = totalIncome > 0 ? Number(((toPaise(netSavings) / toPaise(totalIncome)) * 100).toFixed(1)) : 0;

    const expenseCategories = Object.entries(expCatMap)
      .map(([cat, v]) => ({
        category: cat,
        total: v.total,
        count: v.count,
        percentage: totalExpense > 0 ? ((toPaise(v.total) / toPaise(totalExpense)) * 100).toFixed(1) : '0',
      }))
      .sort((a, b) => b.total - a.total);

    const incomeCategories = Object.entries(incCatMap)
      .map(([cat, v]) => ({
        category: cat,
        total: v.total,
        count: v.count,
        percentage: totalIncome > 0 ? ((toPaise(v.total) / toPaise(totalIncome)) * 100).toFixed(1) : '0',
      }))
      .sort((a, b) => b.total - a.total);

    const memberIncomeReport = Array.from(memberIncomeMap.values())
      .map((m) => ({
        ...m,
        percentage: totalIncome > 0 ? Number(((toPaise(m.totalIncome) / toPaise(totalIncome)) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.totalIncome - a.totalIncome);

    const memberExpenseReport = Array.from(memberExpenseMap.values())
      .map((m) => ({
        ...m,
        percentage: totalExpense > 0 ? Number(((toPaise(m.totalExpense) / toPaise(totalExpense)) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.totalExpense - a.totalExpense);

    // Recurring payment report
    const recurringDocs = await RecurringPayment.find({ ...baseQuery, status: 'Active' }).sort({ nextDueDate: 1 });
    const recurringCommitments = recurringDocs.reduce((sum, r) => addAmounts(sum, r.amount || 0), 0);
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
          memberName: mem ? mem.fullName : req.user?.name || 'You',
        };
      }),
    };

    // Budget utilization report (correctly handles Overall/All, daily, weekly, monthly, yearly)
    const now = new Date();
    const tz = req.user?.smsPreferences?.timezone || process.env.APP_TIMEZONE || 'Asia/Kolkata';
    const targetMonth = now.getMonth() + 1;
    const targetYear = now.getFullYear();
    const budgetDocs = await Budget.find({
      $and: [
        baseQuery,
        { status: 'active' },
        {
          $or: [
            { period: 'daily' },
            { period: 'weekly' },
            { period: 'monthly', month: targetMonth, year: targetYear },
            { period: 'yearly', year: targetYear },
          ],
        },
      ],
    });

    let totalBudgetAmount = 0;
    let totalBudgetSpent = 0;
    const budgetItems = [];

    for (const b of budgetDocs) {
      const win = getBudgetPeriodWindow(b, now, tz);
      if (!win.matches) continue;
      const match = {
        user: new mongoose.Types.ObjectId(String(b.user)),
        type: 'debit',
        date: { $gte: win.start, $lte: win.end },
      };
      if (!isOverallCategory(b.category)) {
        match.category = b.category;
      }
      const agg = await Transaction.aggregate([
        { $match: match },
        { $group: { _id: null, total: { $sum: '$amount' }, totalPaise: { $sum: '$amountPaise' } } },
      ]);
      const spent = agg[0] ? (agg[0].totalPaise > 0 ? fromPaise(agg[0].totalPaise) : fromPaise(toPaise(agg[0].total))) : 0;
      const bAmt = fromPaise(toPaise(b.amount));
      const rem = Math.max(0, subtractAmounts(bAmt, spent));
      const pct = pctOf(spent, bAmt, true);
      totalBudgetAmount = addAmounts(totalBudgetAmount, bAmt);
      totalBudgetSpent = addAmounts(totalBudgetSpent, spent);
      const mem = isFamilyScope ? memberByUserId.get(String(b.user)) : null;

      budgetItems.push({
        _id: b._id,
        name: b.name || `${b.category} Budget`,
        category: b.category,
        period: b.period,
        amount: bAmt,
        spent,
        remaining: rem,
        percentage: pct,
        isOverBudget: toPaise(spent) > toPaise(bAmt),
        memberName: mem ? mem.fullName : req.user?.name || 'You',
      });
    }

    // Savings Goals report
    const goalFilter = activeUserIdsForScope.length > 0
      ? { user: { $in: activeUserIdsForScope }, status: { $ne: 'archived' } }
      : { user: userId, status: { $ne: 'archived' } };
    const goalDocs = await SavingsGoal.find(goalFilter).sort({ createdAt: -1 }).lean().maxTimeMS(5000);
    let totalGoalTarget = 0;
    let totalGoalSaved = 0;
    const goalItems = goalDocs.map((g) => {
      totalGoalTarget = addAmounts(totalGoalTarget, g.targetAmount || 0);
      totalGoalSaved = addAmounts(totalGoalSaved, g.currentAmount || 0);
      const mem = isFamilyScope ? memberByUserId.get(String(g.user)) : null;
      return {
        _id: g._id,
        goalName: g.goalName,
        category: g.category,
        targetAmount: g.targetAmount,
        currentAmount: g.currentAmount,
        percentage: pctOf(g.currentAmount, g.targetAmount, true),
        status: g.status,
        targetDate: g.targetDate,
        memberName: mem ? mem.fullName : req.user?.name || 'You',
      };
    });

    const trendData = Object.values(monthlyMap).sort((a, b) => a._id.localeCompare(b._id));
    const yearlyReport = Object.values(yearlyMap).sort((a, b) => a.year.localeCompare(b.year));

    return {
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
        remaining: Math.max(0, subtractAmounts(totalBudgetAmount, totalBudgetSpent)),
        utilizationPercentage: pctOf(totalBudgetSpent, totalBudgetAmount, true),
        items: budgetItems,
      },
      savingsReport: {
        totalTarget: totalGoalTarget,
        totalSaved: totalGoalSaved,
        progressPercentage: pctOf(totalGoalSaved, totalGoalTarget, true),
        activeCount: goalItems.filter((g) => g.status === 'in_progress').length,
        completedCount: goalItems.filter((g) => g.status === 'completed').length,
        items: goalItems,
      },
      trendData,
      monthlyReport: trendData,
      yearlyReport,
      recurringCommitments,
    };
    });

    res.status(200).json(repPayload);
  } catch (err) {
    console.error('[Reports] Analytics error:', err);
    res.status(500).json({ success: false, message: 'Failed to generate report analytics.' });
  }
};

module.exports = { getReportAnalytics };
