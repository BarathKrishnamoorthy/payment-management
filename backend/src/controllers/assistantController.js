const mongoose = require('mongoose');
const Transaction = require('../models/Transaction');
const RecurringPayment = require('../models/RecurringPayment');
const Budget = require('../models/Budget');
const SavingsGoal = require('../models/SavingsGoal');
const Account = require('../models/Account');
const { toPaise, fromPaise, addAmounts, subtractAmounts, pctOf } = require('../utils/money');
const { getDatePartsInTimezone } = require('../services/notificationService');

const isDbReady = () => mongoose.connection.readyState === 1;
const DISCLAIMER =
  'Calculated strictly from your authenticated ERM ledger records. For informational tracking only — not investment or guaranteed return advice.';

const formatRs = (amt) => `₹${Number(amt || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/**
 * POST /api/assistant/query
 * Privacy-first, user-isolated financial assistant powered by deterministic ledger aggregations.
 */
const queryAssistant = async (req, res) => {
  try {
    const rawUserId = req.user?._id;
    const question = String(req.body?.question || req.body?.query || '').trim();

    if (!question) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a question about your finances.',
      });
    }

    if (!isDbReady() || !mongoose.isValidObjectId(rawUserId)) {
      return res.status(200).json({
        success: true,
        answer: 'AI ledger analytics requires an active database connection.',
        calculations: {},
        disclaimer: DISCLAIMER,
      });
    }

    const userId = new mongoose.Types.ObjectId(String(rawUserId));
    const qLower = question.toLowerCase();
    const tz = req.user?.smsPreferences?.timezone || process.env.APP_TIMEZONE || 'Asia/Kolkata';
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
    const prevMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);

    const [thisMonthTxs, prevMonthTxs, activeRecurring, activeBudgets, activeGoals, accounts] = await Promise.all([
      Transaction.find({ user: userId, type: { $in: ['credit', 'debit'] }, date: { $gte: startOfMonth, $lte: endOfMonth } }),
      Transaction.find({ user: userId, type: { $in: ['credit', 'debit'] }, date: { $gte: prevMonthStart, $lte: prevMonthEnd } }),
      RecurringPayment.find({ user: userId, status: 'Active' }).sort({ nextDueDate: 1 }),
      Budget.find({ user: userId, status: 'active', period: 'monthly', month: now.getMonth() + 1, year: now.getFullYear() }),
      SavingsGoal.find({ user: userId, status: 'in_progress' }),
      Account.find({ user: userId, status: 'active' }),
    ]);

    const sumTxs = (list, type) =>
      list
        .filter((t) => t.type === type)
        .reduce((acc, t) => addAmounts(acc, t.amountPaise > 0 ? fromPaise(t.amountPaise) : t.amount), 0);

    const thisIncome = sumTxs(thisMonthTxs, 'credit');
    const thisExpense = sumTxs(thisMonthTxs, 'debit');
    const thisSavings = subtractAmounts(thisIncome, thisExpense);

    const prevIncome = sumTxs(prevMonthTxs, 'credit');
    const prevExpense = sumTxs(prevMonthTxs, 'debit');

    // Group categories for this month
    const catTotals = {};
    thisMonthTxs
      .filter((t) => t.type === 'debit')
      .forEach((t) => {
        const c = t.category || 'Other';
        const amt = t.amountPaise > 0 ? fromPaise(t.amountPaise) : t.amount;
        catTotals[c] = addAmounts(catTotals[c] || 0, amt);
      });

    const sortedCats = Object.entries(catTotals)
      .map(([category, total]) => ({ category, total }))
      .sort((a, b) => b.total - a.total);

    let answer = '';
    let calculations = {};

    // 1. Compare this month vs previous month
    if (qLower.includes('compare') || qLower.includes('previous month') || qLower.includes('last month')) {
      const expDiff = subtractAmounts(thisExpense, prevExpense);
      const incDiff = subtractAmounts(thisIncome, prevIncome);
      const direction = expDiff > 0 ? 'higher' : expDiff < 0 ? 'lower' : 'equal';
      answer =
        `Month-over-Month Comparison:\n` +
        `• This Month: Income ${formatRs(thisIncome)}, Expenses ${formatRs(thisExpense)}, Net Surplus ${formatRs(thisSavings)}\n` +
        `• Previous Month: Income ${formatRs(prevIncome)}, Expenses ${formatRs(prevExpense)}\n` +
        `Your spending this month is ${formatRs(Math.abs(expDiff))} ${direction} than last month (${incDiff >= 0 ? '+' : '-'}${formatRs(Math.abs(incDiff))} income change).`;
      calculations = { thisIncome, thisExpense, prevIncome, prevExpense, expenseDelta: expDiff, incomeDelta: incDiff };
    }
    // 2. Payments due next week / upcoming
    else if (qLower.includes('due') || qLower.includes('next week') || qLower.includes('upcoming') || qLower.includes('recurring')) {
      const todayParts = getDatePartsInTimezone(now, tz);
      const dueIn7Days = activeRecurring.filter((r) => {
        const dp = getDatePartsInTimezone(r.nextDueDate, tz);
        const diff = Math.round((dp.utcMidnightMs - todayParts.utcMidnightMs) / 86400000);
        return diff >= 0 && diff <= 7;
      });
      const overdue = activeRecurring.filter((r) => {
        const dp = getDatePartsInTimezone(r.nextDueDate, tz);
        return dp.utcMidnightMs < todayParts.utcMidnightMs;
      });
      const dueTotal = dueIn7Days.reduce((s, r) => addAmounts(s, r.amount), 0);
      const listStr = dueIn7Days
        .slice(0, 5)
        .map((r) => `• ${r.title} (${r.paymentType}): ${formatRs(r.amount)} on ${new Date(r.nextDueDate).toLocaleDateString('en-IN')}`)
        .join('\n');

      answer =
        `Upcoming Payments (Next 7 Days): ${dueIn7Days.length} payment(s) totaling ${formatRs(dueTotal)}` +
        (overdue.length > 0 ? ` (plus ${overdue.length} overdue schedule(s)).` : '.') +
        (listStr ? `\n${listStr}` : '\nNo recurring bills are due in the next 7 days.');
      calculations = {
        dueIn7DaysCount: dueIn7Days.length,
        dueIn7DaysTotal: dueTotal,
        overdueCount: overdue.length,
      };
    }
    // 3. Highest expense category
    else if (qLower.includes('highest') || qLower.includes('most') || qLower.includes('top category')) {
      if (sortedCats.length === 0) {
        answer = 'You have no recorded expenses for the current month yet.';
      } else {
        const top = sortedCats[0];
        const share = pctOf(top.total, thisExpense, true);
        answer =
          `Your highest expense category this month is "${top.category}" at ${formatRs(top.total)} (${share}% of your ${formatRs(thisExpense)} total monthly expenses).\n` +
          (sortedCats.length > 1 ? `Next highest: ${sortedCats[1].category} (${formatRs(sortedCats[1].total)}).` : '');
      }
      calculations = { topCategories: sortedCats.slice(0, 3), totalExpense: thisExpense };
    }
    // 4. How much money can I save / savings
    else if (qLower.includes('save') || qLower.includes('saving') || qLower.includes('surplus')) {
      const liquidTotal = accounts.reduce((s, a) => addAmounts(s, a.currentBalance || 0), 0);
      const remainingRecurringThisMonth = activeRecurring
        .filter((r) => {
          const d = new Date(r.nextDueDate);
          return d >= now && d <= endOfMonth;
        })
        .reduce((s, r) => addAmounts(s, r.amount), 0);
      const projectedSavings = subtractAmounts(thisSavings, remainingRecurringThisMonth);

      answer =
        `Based on your real ledger this month:\n` +
        `• Income so far: ${formatRs(thisIncome)}\n` +
        `• Expenses so far: ${formatRs(thisExpense)}\n` +
        `• Current Month Net Surplus: ${formatRs(thisSavings)}\n` +
        `• Remaining scheduled recurring dues this month: ${formatRs(remainingRecurringThisMonth)}\n` +
        `• Estimated Saveable Surplus after scheduled dues: ${formatRs(projectedSavings)} (Total account balance: ${formatRs(liquidTotal)}).`;
      calculations = {
        thisIncome,
        thisExpense,
        netSurplus: thisSavings,
        remainingRecurringThisMonth,
        estimatedSaveableSurplus: projectedSavings,
        liquidTotal,
        activeGoalsCount: activeGoals.length,
      };
    }
    // 5. Category-specific spending check (e.g. "how much did I spend on food", "rent", "groceries")
    else if (
      sortedCats.some((c) => qLower.includes(c.category.toLowerCase())) ||
      qLower.includes('spend on') ||
      qLower.includes('spent on')
    ) {
      const matched = sortedCats.filter(
        (c) =>
          qLower.includes(c.category.toLowerCase()) ||
          c.category
            .toLowerCase()
            .split(/[\s&]+/)
            .some((word) => word.length > 2 && qLower.includes(word))
      );

      if (matched.length > 0) {
        const matchedSum = matched.reduce((s, m) => addAmounts(s, m.total), 0);
        const breakdown = matched.map((m) => `• ${m.category}: ${formatRs(m.total)}`).join('\n');
        answer = `This month you spent ${formatRs(matchedSum)} across matching categories:\n${breakdown}`;
        calculations = { matchedCategories: matched, total: matchedSum };
      } else {
        const token = qLower.split(/on\s+/)[1]?.replace(/[?.!]/g, '').trim();
        answer = `You have ₹0 recorded under "${token || 'that category'}" this month. Total monthly spending across all categories is ${formatRs(thisExpense)}.`;
        calculations = { totalExpense: thisExpense };
      }
    }
    // 6. Default: How much did I spend this month / General summary
    else {
      const budgetTotal = activeBudgets.reduce((s, b) => addAmounts(s, b.amount), 0);
      const topLine = sortedCats[0] ? `Top category: ${sortedCats[0].category} (${formatRs(sortedCats[0].total)}).` : 'No expenses recorded yet.';
      answer =
        `Here is your current month summary:\n` +
        `• Total Spent This Month: ${formatRs(thisExpense)} across ${thisMonthTxs.filter((t) => t.type === 'debit').length} expense(s)\n` +
        `• Total Income This Month: ${formatRs(thisIncome)}\n` +
        `• Net Surplus: ${formatRs(thisSavings)}\n` +
        (budgetTotal > 0 ? `• Monthly Budget Utilization: ${pctOf(thisExpense, budgetTotal)}% of ${formatRs(budgetTotal)}\n` : '') +
        topLine;
      calculations = {
        thisIncome,
        thisExpense,
        thisSavings,
        monthlyBudgetTotal: budgetTotal,
        topCategory: sortedCats[0] || null,
      };
    }

    return res.status(200).json({
      success: true,
      question,
      answer,
      calculations,
      disclaimer: DISCLAIMER,
    });
  } catch (err) {
    console.error('[Assistant] Query error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to process your financial assistant query.',
    });
  }
};

module.exports = { queryAssistant };
