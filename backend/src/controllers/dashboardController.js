const mongoose = require('mongoose');
const Transaction = require('../models/Transaction');
const RecurringPayment = require('../models/RecurringPayment');
const Notification = require('../models/Notification');
const Budget = require('../models/Budget');
const SavingsGoal = require('../models/SavingsGoal');
const fallbackStore = require('../utils/fallbackStore');
const { resolveFamilyContext } = require('../utils/familyAuth');
const { getDatePartsInTimezone, getBudgetPeriodWindow } = require('../services/notificationService');
const { toPaise, fromPaise, addAmounts, subtractAmounts, pctOf } = require('../utils/money');
const { appCache } = require('../utils/cache');

const getDashboardSummary = async (req, res) => {
  try {
    const rawUserId = req.user ? req.user._id : 'demo-user-id';
    const userId = mongoose.Types.ObjectId.isValid(rawUserId) ? new mongoose.Types.ObjectId(rawUserId) : rawUserId;
    const timeframe = ['weekly', 'monthly', 'yearly'].includes(req.query.timeframe)
      ? req.query.timeframe
      : 'monthly';

    if (mongoose.connection.readyState !== 1) {
      const fbData = fallbackStore.getDashboardData(rawUserId);
      return res.status(200).json({
        ...fbData,
        isDbConnected: false,
      });
    }

    const cacheKey = `dash:${String(rawUserId)}:${timeframe}`;
    const { data: payload } = await appCache.getOrCompute(cacheKey, 10000, async () => {
    // 1. Total Income, Total Expenses, Balance (minor-unit paise precision)
    const summaryAgg = await Transaction.aggregate([
      { $match: { user: userId, type: { $in: ['credit', 'debit'] } } },
      {
        $group: {
          _id: '$type',
          total: { $sum: '$amount' },
          totalPaise: { $sum: '$amountPaise' },
          count: { $sum: 1 },
        },
      },
    ]);

    let totalIncome = 0;
    let totalExpenses = 0;
    summaryAgg.forEach((item) => {
      const val = item.totalPaise > 0 ? fromPaise(item.totalPaise) : fromPaise(toPaise(item.total));
      if (item._id === 'credit') totalIncome = val;
      if (item._id === 'debit') totalExpenses = val;
    });

    const netBalance = subtractAmounts(totalIncome, totalExpenses);

    // 2. Current Period & Current Month Income vs. Expense
    const now = new Date();
    const tz = req.user?.smsPreferences?.timezone || process.env.APP_TIMEZONE || 'Asia/Kolkata';
    const todayParts = getDatePartsInTimezone(now, tz);

    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

    let periodStart = startOfMonth;
    if (timeframe === 'weekly') {
      periodStart = new Date(now.getTime() - 6 * 86400000);
      periodStart.setHours(0, 0, 0, 0);
    } else if (timeframe === 'yearly') {
      periodStart = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
    }

    const [thisMonthAgg, periodAgg] = await Promise.all([
      Transaction.aggregate([
        {
          $match: {
            user: userId,
            type: { $in: ['credit', 'debit'] },
            date: { $gte: startOfMonth, $lte: endOfMonth },
          },
        },
        {
          $group: {
            _id: '$type',
            total: { $sum: '$amount' },
            totalPaise: { $sum: '$amountPaise' },
          },
        },
      ]),
      Transaction.aggregate([
        {
          $match: {
            user: userId,
            type: { $in: ['credit', 'debit'] },
            date: { $gte: periodStart, $lte: endOfMonth },
          },
        },
        {
          $group: {
            _id: '$type',
            total: { $sum: '$amount' },
            totalPaise: { $sum: '$amountPaise' },
          },
        },
      ]),
    ]);

    let thisMonthIncome = 0;
    let thisMonthExpense = 0;
    thisMonthAgg.forEach((item) => {
      const val = item.totalPaise > 0 ? fromPaise(item.totalPaise) : fromPaise(toPaise(item.total));
      if (item._id === 'credit') thisMonthIncome = val;
      if (item._id === 'debit') thisMonthExpense = val;
    });

    let periodIncome = 0;
    let periodExpense = 0;
    periodAgg.forEach((item) => {
      const val = item.totalPaise > 0 ? fromPaise(item.totalPaise) : fromPaise(toPaise(item.total));
      if (item._id === 'credit') periodIncome = val;
      if (item._id === 'debit') periodExpense = val;
    });

    // 3. Trend Chart Data (Weekly: last 7 days | Monthly: last 6 months | Yearly: last 5 years)
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    let chartData = [];

    if (timeframe === 'weekly') {
      const sevenDaysAgo = new Date(now.getTime() - 6 * 86400000);
      sevenDaysAgo.setHours(0, 0, 0, 0);
      const dailyTxs = await Transaction.find({
        user: userId,
        type: { $in: ['credit', 'debit'] },
        date: { $gte: sevenDaysAgo, $lte: endOfMonth },
      }).select('type amount amountPaise date');

      const dayMap = {};
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now.getTime() - i * 86400000);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        dayMap[key] = {
          label: `${d.getDate()} ${monthNames[d.getMonth()]}`,
          income: 0,
          expense: 0,
        };
      }
      dailyTxs.forEach((t) => {
        const d = new Date(t.date);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        if (dayMap[key]) {
          const amt = t.amountPaise > 0 ? fromPaise(t.amountPaise) : fromPaise(toPaise(t.amount));
          if (t.type === 'credit') dayMap[key].income = addAmounts(dayMap[key].income, amt);
          else dayMap[key].expense = addAmounts(dayMap[key].expense, amt);
        }
      });
      chartData = Object.values(dayMap);
    } else if (timeframe === 'yearly') {
      const fourYearsAgo = new Date(now.getFullYear() - 4, 0, 1, 0, 0, 0, 0);
      const yrAgg = await Transaction.aggregate([
        {
          $match: {
            user: userId,
            type: { $in: ['credit', 'debit'] },
            date: { $gte: fourYearsAgo, $lte: endOfMonth },
          },
        },
        {
          $group: {
            _id: { year: { $year: '$date' }, type: '$type' },
            total: { $sum: '$amount' },
            totalPaise: { $sum: '$amountPaise' },
          },
        },
      ]);
      const yrMap = {};
      for (let i = 4; i >= 0; i--) {
        const y = now.getFullYear() - i;
        yrMap[y] = { label: String(y), income: 0, expense: 0 };
      }
      yrAgg.forEach((row) => {
        const y = row._id.year;
        if (yrMap[y]) {
          const val = row.totalPaise > 0 ? fromPaise(row.totalPaise) : fromPaise(toPaise(row.total));
          if (row._id.type === 'credit') yrMap[y].income = val;
          else yrMap[y].expense = val;
        }
      });
      chartData = Object.values(yrMap);
    } else {
      const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);
      const monthlyAgg = await Transaction.aggregate([
        {
          $match: {
            user: userId,
            type: { $in: ['credit', 'debit'] },
            date: { $gte: sixMonthsAgo, $lte: endOfMonth },
          },
        },
        {
          $group: {
            _id: { year: { $year: '$date' }, month: { $month: '$date' }, type: '$type' },
            total: { $sum: '$amount' },
            totalPaise: { $sum: '$amountPaise' },
          },
        },
        { $sort: { '_id.year': 1, '_id.month': 1 } },
      ]);

      const monthlyMap = {};
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = `${d.getFullYear()}-${d.getMonth() + 1}`;
        monthlyMap[key] = {
          label: `${monthNames[d.getMonth()]} ${d.getFullYear()}`,
          income: 0,
          expense: 0,
        };
      }
      monthlyAgg.forEach((m) => {
        const key = `${m._id.year}-${m._id.month}`;
        if (monthlyMap[key]) {
          const val = m.totalPaise > 0 ? fromPaise(m.totalPaise) : fromPaise(toPaise(m.total));
          if (m._id.type === 'credit') monthlyMap[key].income = val;
          if (m._id.type === 'debit') monthlyMap[key].expense = val;
        }
      });
      chartData = Object.values(monthlyMap);
    }

    // 4. Category breakdown for expenses (matching selected timeframe or overall)
    const categoryAgg = await Transaction.aggregate([
      {
        $match: {
          user: userId,
          type: 'debit',
          date: { $gte: periodStart, $lte: endOfMonth },
        },
      },
      {
        $group: {
          _id: '$category',
          total: { $sum: '$amount' },
          totalPaise: { $sum: '$amountPaise' },
          count: { $sum: 1 },
        },
      },
      { $sort: { total: -1 } },
      { $limit: 6 },
    ]);
    const normalizedCategories = categoryAgg.map((c) => ({
      _id: c._id,
      total: c.totalPaise > 0 ? fromPaise(c.totalPaise) : fromPaise(toPaise(c.total)),
      count: c.count,
    }));

    // 5. Upcoming & Overdue Recurring Payments
    const recurringDues = await RecurringPayment.find({
      user: userId,
      status: 'Active',
    }).sort({ nextDueDate: 1 });

    const allMappedPayments = recurringDues.map((item) => {
      const rawDate = item.nextDueDate || item.dueDate;
      const dueParts = getDatePartsInTimezone(rawDate, tz);
      const diffDays = Math.round((dueParts.utcMidnightMs - todayParts.utcMidnightMs) / 86400000);

      return {
        _id: item._id,
        title: item.title,
        paymentType: item.paymentType,
        recurrenceType: item.recurrenceType,
        amount: item.amount,
        nextDueDate: item.nextDueDate || item.dueDate,
        dueDate: item.dueDate,
        reason: item.reason,
        autoCreateDebit: item.autoCreateDebit,
        lastPaidDate: item.lastPaidDate,
        paymentHistory: item.paymentHistory,
        diffDays,
        isOverdue: diffDays < 0,
        isDueToday: diffDays === 0,
        isDueSoon: diffDays <= 3 && diffDays >= 0,
      };
    });

    const upcomingPayments = allMappedPayments.filter((p) => p.diffDays <= 3);
    const dueToday = allMappedPayments.filter((p) => p.isDueToday);
    const pendingPayments = allMappedPayments.filter((p) => p.diffDays <= 0);

    // 6. Personal Monthly Budget Summary
    const targetMonth = now.getMonth() + 1;
    const targetYear = now.getFullYear();
    const activeBudgets = await Budget.find({
      user: userId,
      status: 'active',
      $or: [
        { period: 'monthly', month: targetMonth, year: targetYear },
        { period: 'weekly' },
        { period: 'daily' },
        { period: 'yearly', year: targetYear },
      ],
    });

    let monthlyBudgetTotal = 0;
    let monthlyBudgetSpent = 0;
    const overallCatSet = new Set(['overall', 'all', 'all categories']);

    for (const b of activeBudgets) {
      const win = getBudgetPeriodWindow(b, now, tz);
      if (!win.matches) continue;
      monthlyBudgetTotal = addAmounts(monthlyBudgetTotal, b.amount);
      const match = {
        user: userId,
        type: 'debit',
        date: { $gte: win.start, $lte: win.end },
      };
      if (!overallCatSet.has(String(b.category).trim().toLowerCase())) {
        match.category = b.category;
      }
      const bAgg = await Transaction.aggregate([
        { $match: match },
        { $group: { _id: null, total: { $sum: '$amount' }, totalPaise: { $sum: '$amountPaise' } } },
      ]);
      const bSpent = bAgg[0]
        ? (bAgg[0].totalPaise > 0 ? fromPaise(bAgg[0].totalPaise) : fromPaise(toPaise(bAgg[0].total)))
        : 0;
      monthlyBudgetSpent = addAmounts(monthlyBudgetSpent, bSpent);
    }

    const budgetSummary = {
      totalBudget: monthlyBudgetTotal,
      totalSpent: monthlyBudgetSpent,
      remaining: Math.max(0, subtractAmounts(monthlyBudgetTotal, monthlyBudgetSpent)),
      utilizationPercentage: pctOf(monthlyBudgetSpent, monthlyBudgetTotal, false),
      budgetsCount: activeBudgets.length,
    };

    // 7. Personal Savings Goals Summary
    const activeGoals = await SavingsGoal.find({ user: userId, status: { $ne: 'archived' } }).lean().maxTimeMS(5000);
    let totalGoalSaved = 0;
    let totalGoalTarget = 0;
    activeGoals.forEach((g) => {
      totalGoalSaved = addAmounts(totalGoalSaved, g.currentAmount || 0);
      totalGoalTarget = addAmounts(totalGoalTarget, g.targetAmount || 0);
    });
    const savingsGoalsSummary = {
      totalSaved: totalGoalSaved,
      totalTarget: totalGoalTarget,
      activeCount: activeGoals.filter((g) => g.status === 'in_progress').length,
      completedCount: activeGoals.filter((g) => g.status === 'completed').length,
      progressPercentage: pctOf(totalGoalSaved, totalGoalTarget, true),
    };

    // 8. Recent Transactions (last 6)
    const recentTransactions = await Transaction.find({ user: userId, type: { $in: ['credit', 'debit'] } })
      .sort({ date: -1, createdAt: -1 })
      .limit(6)
      .lean()
      .maxTimeMS(5000);

    // 9. Unread notifications count
    const unreadNotifications = await Notification.countDocuments({ user: userId, isRead: false });

    // 10. Family Role Context
    const famCtx = await resolveFamilyContext(req.user);

    return {
      success: true,
      timeframe,
      summary: {
        totalIncome,
        totalExpenses,
        netBalance,
        thisMonthIncome,
        thisMonthExpense,
        thisMonthSavings: subtractAmounts(thisMonthIncome, thisMonthExpense),
        periodIncome,
        periodExpense,
        periodSavings: subtractAmounts(periodIncome, periodExpense),
        totalSavings: totalGoalSaved > 0 ? totalGoalSaved : Math.max(0, subtractAmounts(thisMonthIncome, thisMonthExpense)),
        monthlyBudget: budgetSummary.totalBudget,
        budgetSpent: budgetSummary.totalSpent,
        budgetUtilization: budgetSummary.utilizationPercentage,
      },
      budgetSummary,
      savingsGoalsSummary,
      chartData,
      categoryExpenses: normalizedCategories,
      upcomingPayments,
      pendingPayments,
      allUpcomingPayments: allMappedPayments,
      activeSchedulesCount: recurringDues.length,
      dueWithin3DaysCount: upcomingPayments.length,
      pendingPaymentsCount: pendingPayments.length,
      hiddenSchedulesCount: allMappedPayments.filter((p) => p.diffDays > 3).length,
      dueToday,
      recentTransactions,
      unreadNotifications,
      familyContext: famCtx.workspace
        ? {
            hasFamily: true,
            familyId: famCtx.workspace._id,
            familyName: famCtx.workspace.name,
            role: famCtx.role,
            isHeadOfFamily: famCtx.isHead,
          }
        : { hasFamily: false, isHeadOfFamily: false },
    };
    });

    res.status(200).json(payload);
  } catch (err) {
    console.error('[Dashboard] Summary error:', err);
    const userId = req.user ? req.user._id : 'demo-user-id';
    const fbData = fallbackStore.getDashboardData(userId);
    res.status(200).json({
      ...fbData,
      isDbConnected: false,
    });
  }
};

module.exports = { getDashboardSummary };
