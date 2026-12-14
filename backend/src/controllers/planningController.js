const mongoose = require('mongoose');
const Budget = require('../models/Budget');
const SavingsGoal = require('../models/SavingsGoal');
const Transaction = require('../models/Transaction');
const Account = require('../models/Account');
const User = require('../models/User');
const fallbackStore = require('../utils/fallbackStore');
const {
  resolveFamilyContext,
  getActiveFamilyIdForUser,
  getFamilyMemberMaps,
  buildFamilyRecordScopeQuery,
} = require('../utils/familyAuth');
const {
  evaluateBudgetSmsAlerts,
  getBudgetPeriodWindow,
  createInAppNotificationSafe,
} = require('../services/notificationService');
const { toPaise, fromPaise, pctOf, subtractAmounts, addAmounts } = require('../utils/money');
const { withDbTransaction, atomicAdjustAccountBalance } = require('../utils/dbTransaction');
const { appCache } = require('../utils/cache');

const VALID_BUDGET_PERIODS = ['daily', 'weekly', 'monthly', 'yearly'];
const isOverallCategory = (cat) => ['overall', 'all', 'all categories'].includes(String(cat || '').trim().toLowerCase());

const isDbReady = () => mongoose.connection.readyState === 1;

// ==========================================
// 1. BUDGET CONTROLLERS
// ==========================================
const getBudgets = async (req, res) => {
  try {
    const rawUserId = req.user ? req.user._id : 'demo-user-id';
    const userId = mongoose.Types.ObjectId.isValid(rawUserId) ? new mongoose.Types.ObjectId(rawUserId) : rawUserId;
    const { workspaceId = 'personal', scope = 'personal', familyId, memberId, month, year, period } = req.query;

    if (!isDbReady()) {
      const budgets = fallbackStore.getBudgets(rawUserId, workspaceId);
      return res.status(200).json({ success: true, budgets, isDbConnected: false });
    }

    const now = new Date();
    const targetMonth = Number(month) || now.getMonth() + 1;
    const targetYear = Number(year) || now.getFullYear();

    let budgetQuery;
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
          message: 'Access denied: Only the Head of Family can view all family members’ budgets.',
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
          return res.status(200).json({
            success: true,
            scope: 'family',
            budgets: [],
            overview: { totalBudget: 0, totalSpent: 0, remaining: 0, percentage: 0 },
            memberComparison: [],
            categoryAnalysis: [],
            isDbConnected: true,
          });
        }
        targetUserId = m.userId;
      }

      const scopeFilter = buildFamilyRecordScopeQuery(ctx.workspace._id, maps.activeUserIds, targetUserId);
      const periodFilter = period && VALID_BUDGET_PERIODS.includes(period) ? { period } : {};
      budgetQuery = {
        $and: [
          scopeFilter,
          { status: 'active' },
          periodFilter,
          {
            $or: [
              { period: 'daily' },
              { period: 'weekly' },
              { period: 'monthly', month: targetMonth, year: targetYear },
              { period: 'yearly', year: targetYear },
            ],
          },
        ],
      };
    } else {
      const periodFilter = period && VALID_BUDGET_PERIODS.includes(period) ? { period } : {};
      budgetQuery = {
        user: userId,
        workspaceId,
        status: 'active',
        ...periodFilter,
        $or: [
          { period: 'daily' },
          { period: 'weekly' },
          { period: 'monthly', month: targetMonth, year: targetYear },
          { period: 'yearly', year: targetYear },
        ],
      };
    }

    const budgets = await Budget.find(budgetQuery).sort({ createdAt: -1 });

    // Calculate actual spending PER USER & CATEGORY (never mixing users' budgets or spending)
    const distinctUserIds = Array.from(new Set(budgets.map((b) => String(b.user)))).map((id) =>
      mongoose.Types.ObjectId.isValid(id) ? new mongoose.Types.ObjectId(id) : id
    );

    const startOfMonth = new Date(targetYear, targetMonth - 1, 1, 0, 0, 0, 0);
    const endOfMonth = new Date(targetYear, targetMonth, 0, 23, 59, 59, 999);
    const prevMonth = targetMonth === 1 ? 12 : targetMonth - 1;
    const prevYear = targetMonth === 1 ? targetYear - 1 : targetYear;
    const startOfPrevMonth = new Date(prevYear, prevMonth - 1, 1, 0, 0, 0, 0);
    const endOfPrevMonth = new Date(prevYear, prevMonth, 0, 23, 59, 59, 999);
    const startOfYear = new Date(targetYear, 0, 1, 0, 0, 0, 0);
    const endOfYear = new Date(targetYear, 11, 31, 23, 59, 59, 999);

    const [monthlyAgg, prevMonthlyAgg, yearlyAgg] = await Promise.all([
      distinctUserIds.length > 0
        ? Transaction.aggregate([
            {
              $match: {
                user: { $in: distinctUserIds },
                type: 'debit',
                date: { $gte: startOfMonth, $lte: endOfMonth },
              },
            },
            {
              $group: {
                _id: { user: '$user', category: '$category' },
                spentPaise: { $sum: '$amountPaise' },
                spent: { $sum: '$amount' },
              },
            },
          ])
        : [],
      distinctUserIds.length > 0
        ? Transaction.aggregate([
            {
              $match: {
                user: { $in: distinctUserIds },
                type: 'debit',
                date: { $gte: startOfPrevMonth, $lte: endOfPrevMonth },
              },
            },
            {
              $group: {
                _id: { user: '$user', category: '$category' },
                spentPaise: { $sum: '$amountPaise' },
                spent: { $sum: '$amount' },
              },
            },
          ])
        : [],
      distinctUserIds.length > 0
        ? Transaction.aggregate([
            {
              $match: {
                user: { $in: distinctUserIds },
                type: 'debit',
                date: { $gte: startOfYear, $lte: endOfYear },
              },
            },
            {
              $group: {
                _id: { user: '$user', category: '$category' },
                spentPaise: { $sum: '$amountPaise' },
                spent: { $sum: '$amount' },
              },
            },
          ])
        : [],
    ]);

    const monthlySpendMap = {};
    const monthlyUserTotalMap = {};
    monthlyAgg.forEach((item) => {
      const u = String(item._id.user);
      const val = item.spentPaise > 0 ? fromPaise(item.spentPaise) : fromPaise(toPaise(item.spent));
      monthlySpendMap[`${u}::${item._id.category}`] = val;
      monthlyUserTotalMap[u] = addAmounts(monthlyUserTotalMap[u] || 0, val);
    });

    const prevMonthlySpendMap = {};
    const prevMonthlyUserTotalMap = {};
    prevMonthlyAgg.forEach((item) => {
      const u = String(item._id.user);
      const val = item.spentPaise > 0 ? fromPaise(item.spentPaise) : fromPaise(toPaise(item.spent));
      prevMonthlySpendMap[`${u}::${item._id.category}`] = val;
      prevMonthlyUserTotalMap[u] = addAmounts(prevMonthlyUserTotalMap[u] || 0, val);
    });

    const yearlySpendMap = {};
    const yearlyUserTotalMap = {};
    yearlyAgg.forEach((item) => {
      const u = String(item._id.user);
      const val = item.spentPaise > 0 ? fromPaise(item.spentPaise) : fromPaise(toPaise(item.spent));
      yearlySpendMap[`${u}::${item._id.category}`] = val;
      yearlyUserTotalMap[u] = addAmounts(yearlyUserTotalMap[u] || 0, val);
    });

    // Compute exact window spending for daily/weekly budgets
    const windowSpendByBudgetId = new Map();
    const shortPeriodBudgets = budgets.filter((b) => b.period === 'daily' || b.period === 'weekly');
    if (shortPeriodBudgets.length > 0) {
      await Promise.all(
        shortPeriodBudgets.map(async (b) => {
          const win = getBudgetPeriodWindow(b, now);
          if (!win.matches) {
            windowSpendByBudgetId.set(String(b._id), 0);
            return;
          }
          const match = {
            user: new mongoose.Types.ObjectId(String(b.user)),
            type: 'debit',
            date: { $gte: win.start, $lte: win.end },
          };
          if (!isOverallCategory(b.category)) {
            match.category = b.category;
          }
          const resAgg = await Transaction.aggregate([
            { $match: match },
            { $group: { _id: null, total: { $sum: '$amount' } } },
          ]);
          windowSpendByBudgetId.set(String(b._id), resAgg[0]?.total || 0);
        })
      );
    }

    let totalBudget = 0;
    let totalSpent = 0;
    const memberCompMap = new Map();
    const categoryAnalysisMap = new Map();

    const enrichedBudgets = budgets.map((b) => {
      const uKey = String(b.user);
      const mapKey = `${uKey}::${b.category}`;
      let spent = 0;
      let previousSpent = 0;
      if (b.period === 'daily' || b.period === 'weekly') {
        spent = windowSpendByBudgetId.get(String(b._id)) || 0;
      } else if (b.period === 'yearly') {
        spent = isOverallCategory(b.category) ? (yearlyUserTotalMap[uKey] || 0) : (yearlySpendMap[mapKey] || 0);
      } else {
        spent = isOverallCategory(b.category) ? (monthlyUserTotalMap[uKey] || 0) : (monthlySpendMap[mapKey] || 0);
        previousSpent = isOverallCategory(b.category) ? (prevMonthlyUserTotalMap[uKey] || 0) : (prevMonthlySpendMap[mapKey] || 0);
      }
      const budgetAmt = fromPaise(toPaise(b.amount));
      const remaining = Math.max(0, subtractAmounts(budgetAmt, spent));
      const percentage = pctOf(spent, budgetAmt, true);
      const rawPercentage = pctOf(spent, budgetAmt, false);
      const isHalfReached = rawPercentage >= 50 && rawPercentage < 80;
      const isNearLimit = rawPercentage >= 80 && toPaise(spent) <= toPaise(budgetAmt);
      const isOverBudget = toPaise(spent) > toPaise(budgetAmt);
      const deltaPct = previousSpent > 0 ? Math.round(((toPaise(spent) - toPaise(previousSpent)) * 100) / toPaise(previousSpent)) : null;
      const isOwner = uKey === String(rawUserId);
      const mem = isFamilyScope ? memberByUserId.get(uKey) : null;
      const memberName = mem ? mem.fullName : (isOwner ? (req.user?.name || 'You') : 'Family Member');

      totalBudget = addAmounts(totalBudget, budgetAmt);
      totalSpent = addAmounts(totalSpent, spent);

      if (!memberCompMap.has(uKey)) {
        memberCompMap.set(uKey, {
          userId: uKey,
          memberId: mem ? mem._id : null,
          memberName,
          totalBudget: 0,
          totalSpent: 0,
          remaining: 0,
          percentage: 0,
        });
      }
      const mc = memberCompMap.get(uKey);
      mc.totalBudget += b.amount;
      mc.totalSpent += spent;
      mc.remaining = Math.max(0, mc.totalBudget - mc.totalSpent);
      mc.percentage = mc.totalBudget > 0 ? Math.min(100, Math.round((mc.totalSpent / mc.totalBudget) * 100)) : 0;

      if (!categoryAnalysisMap.has(b.category)) {
        categoryAnalysisMap.set(b.category, {
          category: b.category,
          totalBudget: 0,
          totalSpent: 0,
          remaining: 0,
          percentage: 0,
        });
      }
      const ca = categoryAnalysisMap.get(b.category);
      ca.totalBudget += b.amount;
      ca.totalSpent += spent;
      ca.remaining = Math.max(0, ca.totalBudget - ca.totalSpent);
      ca.percentage = ca.totalBudget > 0 ? Math.min(100, Math.round((ca.totalSpent / ca.totalBudget) * 100)) : 0;

      return {
        ...b.toObject(),
        name: b.name || `${b.category} Budget`,
        spent,
        previousSpent,
        deltaPct,
        remaining,
        percentage,
        rawPercentage,
        isHalfReached,
        isNearLimit,
        isOverBudget,
        memberName,
        memberRole: mem ? mem.role : undefined,
        isOwner,
        isReadOnly: !isOwner,
      };
    });

    const prevTotalSpent = enrichedBudgets.reduce((s, b) => addAmounts(s, b.previousSpent || 0), 0);

    res.status(200).json({
      success: true,
      scope: isFamilyScope ? 'family' : 'personal',
      budgets: enrichedBudgets,
      overview: {
        totalBudget,
        totalSpent,
        remaining: Math.max(0, subtractAmounts(totalBudget, totalSpent)),
        percentage: pctOf(totalSpent, totalBudget, true),
        previousSpent: prevTotalSpent,
      },
      memberComparison: Array.from(memberCompMap.values()),
      categoryAnalysis: Array.from(categoryAnalysisMap.values()),
      isDbConnected: true,
    });
  } catch (err) {
    console.error('[Planning] getBudgets error:', err);
    res.status(500).json({ success: false, message: 'Server error retrieving budgets.' });
  }
};

// CREATE Budget (OWNER ONLY)
const createBudget = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';
    const { category, name, amount, monthlyLimit, period, workspaceId, month, year, user: bodyUser, memberId } = req.body;

    if ((bodyUser && String(bodyUser) !== String(userId)) || memberId) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You cannot create budgets for another family member.',
      });
    }

    const budgetAmount = Number(amount || monthlyLimit);
    if (!category || !budgetAmount || budgetAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Category and positive budget amount are required.' });
    }

    const now = new Date();
    const targetMonth = Number(month) || now.getMonth() + 1;
    const targetYear = Number(year) || now.getFullYear();
    const budgetPeriod = VALID_BUDGET_PERIODS.includes(period) ? period : 'monthly';
    const budgetName = (name && name.trim()) ? name.trim() : `${category.trim()} Budget`;
    const dateKey = req.body.dateKey ? String(req.body.dateKey).trim() : '';

    if (!isDbReady()) {
      const budget = fallbackStore.createBudget({
        user: userId,
        workspaceId: workspaceId || 'personal',
        category: category.trim(),
        name: budgetName,
        amount: budgetAmount,
        period: budgetPeriod,
        month: targetMonth,
        year: targetYear,
      });
      return res.status(201).json({ success: true, budget, isDbConnected: false });
    }

    const familyId = await getActiveFamilyIdForUser(req.user);

    const budget = await Budget.findOneAndUpdate(
      {
        user: userId,
        workspaceId: workspaceId || 'personal',
        category: category.trim(),
        period: budgetPeriod,
        month: targetMonth,
        year: targetYear,
        ...(budgetPeriod === 'daily' || budgetPeriod === 'weekly' ? { dateKey } : {}),
      },
      {
        familyId,
        name: budgetName,
        amount: fromPaise(toPaise(budgetAmount)),
        amountPaise: toPaise(budgetAmount),
        period: budgetPeriod,
        dateKey,
        status: 'active',
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    await evaluateBudgetSmsAlerts({
      userId,
      familyId,
      category: budget.category,
      txDate: dateKey ? new Date(`${dateKey}T12:00:00Z`) : new Date(targetYear, targetMonth - 1, now.getDate()),
    });

    appCache.invalidateUser(userId);

    res.status(201).json({
      success: true,
      budget: { ...budget.toObject(), isOwner: true, isReadOnly: false },
      isDbConnected: true,
    });
  } catch (err) {
    console.error('[Planning] createBudget error:', err);
    res.status(500).json({ success: false, message: 'Server error creating budget.' });
  }
};

// UPDATE Budget (OWNER ONLY)
const updateBudget = async (req, res) => {
  try {
    const userId = req.user._id;
    const { id } = req.params;
    const { category, name, amount, period } = req.body;

    if (!isDbReady()) {
      return res.status(400).json({ success: false, message: 'Database connection required.' });
    }

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid budget ID.' });
    }

    const budget = await Budget.findById(id);
    if (!budget) {
      return res.status(404).json({ success: false, message: 'Budget not found.' });
    }

    if (String(budget.user) !== String(userId)) {
      return res.status(403).json({
        success: false,
        message: 'Read-only access: Head of Family cannot modify another member’s budget.',
      });
    }

    if (category) budget.category = category.trim();
    if (name !== undefined) budget.name = name.trim();
    if (amount !== undefined && Number(amount) > 0) budget.amount = Number(amount);
    if (period && VALID_BUDGET_PERIODS.includes(period)) budget.period = period;

    await budget.save();

    await evaluateBudgetSmsAlerts({
      userId,
      familyId: budget.familyId,
      category: budget.category,
      txDate: new Date(),
    });

    appCache.invalidateUser(userId);

    res.status(200).json({
      success: true,
      message: 'Budget updated successfully.',
      budget: { ...budget.toObject(), isOwner: true, isReadOnly: false },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error updating budget.' });
  }
};

// DELETE Budget (OWNER ONLY)
const deleteBudget = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';
    const { id } = req.params;

    if (!isDbReady()) {
      fallbackStore.deleteBudget(id, userId);
      return res.status(200).json({ success: true, message: 'Budget removed.' });
    }

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid budget ID.' });
    }

    const budget = await Budget.findById(id);
    if (!budget) {
      return res.status(404).json({ success: false, message: 'Budget not found.' });
    }

    if (String(budget.user) !== String(userId)) {
      return res.status(403).json({
        success: false,
        message: 'Read-only access: Head of Family cannot delete another member’s budget.',
      });
    }

    await Budget.deleteOne({ _id: budget._id });
    appCache.invalidateUser(userId);
    res.status(200).json({ success: true, message: 'Budget removed.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error removing budget.' });
  }
};

// ==========================================
// 2. SAVINGS GOALS CONTROLLERS
// ==========================================
const getSavingsGoals = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';
    const workspaceId = req.query.workspaceId || 'personal';

    if (!isDbReady()) {
      const goals = fallbackStore.getSavingsGoals(userId, workspaceId);
      return res.status(200).json({ success: true, savingsGoals: goals, isDbConnected: false });
    }

    const goals = await SavingsGoal.find({ user: userId, workspaceId, status: { $ne: 'archived' } }).sort({ createdAt: -1 });

    const enrichedGoals = goals.map((g) => {
      const percentage = g.targetAmount > 0 ? Math.min(100, Math.round((g.currentAmount / g.targetAmount) * 100)) : 0;
      const remainingAmount = Math.max(0, g.targetAmount - g.currentAmount);

      return {
        ...g.toObject(),
        percentage,
        remainingAmount,
      };
    });

    res.status(200).json({ success: true, savingsGoals: enrichedGoals, isDbConnected: true });
  } catch (err) {
    console.error('[Planning] getSavingsGoals error:', err);
    res.status(500).json({ success: false, message: 'Server error retrieving savings goals.' });
  }
};

const createSavingsGoal = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';
    const { goalName, name, targetAmount, initialDeposit, category, targetDate, notes, workspaceId } = req.body;

    const title = (goalName || name || '').trim();
    const target = Number(targetAmount);
    if (!title || !target || target <= 0) {
      return res.status(400).json({ success: false, message: 'Goal name and positive target amount are required.' });
    }

    const initDep = Number(initialDeposit) || 0;

    if (!isDbReady()) {
      const goal = fallbackStore.createSavingsGoal({
        user: userId,
        workspaceId: workspaceId || 'personal',
        goalName: title,
        targetAmount: target,
        currentAmount: initDep,
        category: category || 'Other',
        targetDate: targetDate || null,
        notes: notes || '',
        contributions: initDep > 0 ? [{ amount: initDep, date: new Date().toISOString(), notes: 'Initial Deposit' }] : [],
      });
      return res.status(201).json({ success: true, savingsGoal: goal, isDbConnected: false });
    }

    const goal = await SavingsGoal.create({
      user: userId,
      workspaceId: workspaceId || 'personal',
      goalName: title,
      targetAmount: target,
      currentAmount: initDep,
      category: category || 'Other',
      targetDate: targetDate ? new Date(targetDate) : undefined,
      notes: notes || '',
      contributions: initDep > 0 ? [{ amount: initDep, date: new Date(), notes: 'Initial Deposit' }] : [],
    });

    res.status(201).json({ success: true, savingsGoal: goal, isDbConnected: true });
  } catch (err) {
    console.error('[Planning] createSavingsGoal error:', err);
    res.status(500).json({ success: false, message: 'Error creating savings goal.' });
  }
};

const updateSavingsGoal = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';
    const { id } = req.params;
    const { goalName, name, targetAmount, category, targetDate, notes } = req.body;

    if (!isDbReady() || !mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Valid goal ID and database required.' });
    }

    const goal = await SavingsGoal.findOne({ _id: id, user: userId, status: { $ne: 'archived' } });
    if (!goal) {
      return res.status(404).json({ success: false, message: 'Savings goal not found.' });
    }

    const title = (goalName || name || '').trim();
    if (title) goal.goalName = title;
    if (targetAmount !== undefined && Number(targetAmount) > 0) {
      goal.targetAmount = fromPaise(toPaise(targetAmount));
    }
    if (category) goal.category = category;
    if (targetDate !== undefined) {
      goal.targetDate = targetDate ? new Date(targetDate) : null;
    }
    if (notes !== undefined) goal.notes = String(notes).trim();

    goal.status = toPaise(goal.currentAmount) >= toPaise(goal.targetAmount) ? 'completed' : 'in_progress';
    await goal.save();

    res.status(200).json({
      success: true,
      message: 'Savings goal updated successfully.',
      savingsGoal: {
        ...goal.toObject(),
        percentage: pctOf(goal.currentAmount, goal.targetAmount, true),
        remainingAmount: Math.max(0, subtractAmounts(goal.targetAmount, goal.currentAmount)),
      },
    });
  } catch (err) {
    console.error('[Planning] updateSavingsGoal error:', err);
    res.status(500).json({ success: false, message: 'Failed to update savings goal.' });
  }
};

const addGoalContribution = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';
    const { id } = req.params;
    const { amount, notes, accountId } = req.body;

    const contributionAmount = fromPaise(toPaise(amount));
    if (!contributionAmount || contributionAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Valid contribution amount is required.' });
    }

    if (!isDbReady()) {
      const updated = fallbackStore.addGoalContribution(id, userId, {
        amount: contributionAmount,
        notes: notes || 'Deposit',
        accountId,
      });
      return res.status(200).json({ success: true, savingsGoal: updated, isDbConnected: false });
    }

    const { goal, isNowCompleted, prevCompleted } = await withDbTransaction(async (session) => {
      const existingGoal = await SavingsGoal.findOne({ _id: id, user: userId, status: { $ne: 'archived' } }).session(session);
      if (!existingGoal) {
        const nf = new Error('Savings goal not found.');
        nf.statusCode = 404;
        throw nf;
      }

      let validAccountId = null;
      if (accountId && mongoose.isValidObjectId(accountId)) {
        const acc = await Account.findOne({ _id: accountId, user: userId, status: 'active' }).session(session);
        if (!acc) {
          const accNf = new Error('Source account not found.');
          accNf.statusCode = 404;
          throw accNf;
        }
        const updatedAcc = await atomicAdjustAccountBalance({
          accountId,
          userId,
          deltaPaise: -toPaise(contributionAmount),
          requireSufficientBalance: true,
          session,
        });
        if (!updatedAcc) {
          const balErr = new Error(`Insufficient balance in ${acc.accountName} for this goal deposit.`);
          balErr.statusCode = 400;
          throw balErr;
        }
        validAccountId = acc._id;
      }

      const wasCompleted = existingGoal.status === 'completed';
      const nextGoalPaise = toPaise(existingGoal.currentAmount || 0) + toPaise(contributionAmount);
      const reachedTarget = nextGoalPaise >= toPaise(existingGoal.targetAmount);

      const updatedGoal = await SavingsGoal.findOneAndUpdate(
        { _id: id, user: userId, status: { $ne: 'archived' } },
        {
          $inc: { currentAmount: contributionAmount },
          $push: {
            contributions: {
              amount: contributionAmount,
              date: new Date(),
              notes: notes || 'Contribution deposit',
              accountId: validAccountId,
            },
          },
          ...(reachedTarget ? { $set: { status: 'completed' } } : {}),
        },
        { new: true, session }
      );

      if (updatedGoal) {
        updatedGoal.currentAmount = fromPaise(toPaise(updatedGoal.currentAmount));
        await updatedGoal.save({ session });
      }

      return { goal: updatedGoal, isNowCompleted: reachedTarget, prevCompleted: wasCompleted };
    });

    appCache.invalidateUser(userId);

    if (isNowCompleted && !prevCompleted) {
      const ownerUser = await User.findById(userId).select('pushToken notificationPreferences');
      await createInAppNotificationSafe({
        userObj: ownerUser,
        payload: {
          user: userId,
          title: `Goal Achieved: ${goal.goalName}!`,
          message: `Congratulations! You reached your savings target of ₹${Number(goal.targetAmount).toLocaleString('en-IN')} for "${goal.goalName}".`,
          type: 'goal_completed',
          relatedId: goal._id,
          amount: goal.targetAmount,
          deepLink: '/planning?tab=goals',
          dedupeKey: `goal_done:${goal._id}`,
        },
      });
    }

    res.status(200).json({
      success: true,
      savingsGoal: {
        ...goal.toObject(),
        percentage: pctOf(goal.currentAmount, goal.targetAmount, true),
        remainingAmount: Math.max(0, subtractAmounts(goal.targetAmount, goal.currentAmount)),
      },
      message: `Deposited ₹${contributionAmount.toLocaleString('en-IN')}!`,
      isDbConnected: true,
    });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    console.error('[Planning] addGoalContribution error:', err);
    res.status(500).json({ success: false, message: 'Error recording contribution.' });
  }
};

const deleteSavingsGoal = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';
    const { id } = req.params;

    if (!isDbReady()) {
      fallbackStore.deleteSavingsGoal(id, userId);
      return res.status(200).json({ success: true, message: 'Savings goal archived.' });
    }

    await SavingsGoal.findOneAndUpdate({ _id: id, user: userId }, { status: 'archived' });
    appCache.invalidateUser(userId);
    res.status(200).json({ success: true, message: 'Savings goal archived.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error archiving goal.' });
  }
};

module.exports = {
  getBudgets,
  createBudget,
  updateBudget,
  deleteBudget,
  getSavingsGoals,
  createSavingsGoal,
  updateSavingsGoal,
  addGoalContribution,
  deleteSavingsGoal,
};
