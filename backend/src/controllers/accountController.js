const mongoose = require('mongoose');
const Account = require('../models/Account');
const Transaction = require('../models/Transaction');
const fallbackStore = require('../utils/fallbackStore');
const { toPaise, fromPaise, subtractAmounts, addAmounts } = require('../utils/money');
const { withDbTransaction, atomicAdjustAccountBalance } = require('../utils/dbTransaction');
const { appCache } = require('../utils/cache');

const isDbReady = () => mongoose.connection.readyState === 1;

// Get all accounts for current user/workspace with income/expense summaries
const getAccounts = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';
    const workspaceId = req.query.workspaceId || 'personal';

    if (!isDbReady()) {
      const accounts = fallbackStore.getAccounts(userId, workspaceId);
      return res.status(200).json({ success: true, accounts, isDbConnected: false });
    }

    let accounts = await Account.find({ user: userId, status: 'active' }).sort({ isDefault: -1, createdAt: -1 }).lean();

    // Auto-create default Cash account if customer has none
    if (accounts.length === 0) {
      const defaultCash = await Account.create({
        user: userId,
        workspaceId,
        accountName: 'Cash Wallet',
        accountType: 'cash',
        openingBalance: 0,
        currentBalance: 0,
        isDefault: true,
      });
      accounts = [defaultCash];
    }

    // Aggregate account-wise income & expense
    const accIds = accounts.map((a) => a._id);
    const agg = await Transaction.aggregate([
      {
        $match: {
          user: new mongoose.Types.ObjectId(String(userId)),
          accountId: { $in: accIds },
          type: { $in: ['credit', 'debit'] },
        },
      },
      {
        $group: {
          _id: { accountId: '$accountId', type: '$type' },
          totalPaise: { $sum: '$amountPaise' },
          totalAmount: { $sum: '$amount' },
          count: { $sum: 1 },
        },
      },
    ]);

    const statsByAcc = {};
    agg.forEach((row) => {
      const k = String(row._id.accountId);
      if (!statsByAcc[k]) statsByAcc[k] = { totalIncome: 0, totalExpenses: 0, transactionCount: 0 };
      const amt = row.totalPaise > 0 ? fromPaise(row.totalPaise) : fromPaise(toPaise(row.totalAmount));
      if (row._id.type === 'credit') statsByAcc[k].totalIncome = addAmounts(statsByAcc[k].totalIncome, amt);
      if (row._id.type === 'debit') statsByAcc[k].totalExpenses = addAmounts(statsByAcc[k].totalExpenses, amt);
      statsByAcc[k].transactionCount += row.count || 0;
    });

    const enriched = accounts.map((acc) => {
      const s = statsByAcc[String(acc._id)] || { totalIncome: 0, totalExpenses: 0, transactionCount: 0 };
      const plain = typeof acc.toObject === 'function' ? acc.toObject() : acc;
      return {
        ...plain,
        totalIncome: s.totalIncome,
        totalExpenses: s.totalExpenses,
        transactionCount: s.transactionCount,
      };
    });

    res.status(200).json({ success: true, accounts: enriched, isDbConnected: true });
  } catch (err) {
    console.error('[Account] getAccounts error:', err);
    res.status(500).json({ success: false, message: 'Server error retrieving accounts.' });
  }
};

// Create a new account / wallet
const createAccount = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';
    const { accountName, accountType, bankName, accountNumber, openingBalance, isDefault, workspaceId } = req.body;

    if (!accountName || !accountName.trim()) {
      return res.status(400).json({ success: false, message: 'Account name is required.' });
    }

    const opBal = fromPaise(toPaise(openingBalance || 0));
    if (opBal < 0) {
      return res.status(400).json({ success: false, message: 'Opening balance cannot be negative.' });
    }

    const normalizedType = accountType ? String(accountType).toLowerCase() : 'savings';

    if (!isDbReady()) {
      const acc = fallbackStore.createAccount({
        user: userId,
        workspaceId: workspaceId || 'personal',
        accountName: accountName.trim(),
        accountType: normalizedType,
        bankName: bankName ? bankName.trim() : '',
        accountNumber: accountNumber ? accountNumber.trim() : '',
        accountNumberLast4: accountNumber ? accountNumber.trim().slice(-4) : '',
        openingBalance: opBal,
        currentBalance: opBal,
        isDefault: Boolean(isDefault),
      });
      return res.status(201).json({ success: true, account: acc, isDbConnected: false });
    }

    if (isDefault) {
      await Account.updateMany({ user: userId }, { isDefault: false });
    }

    const account = await Account.create({
      user: userId,
      workspaceId: workspaceId || 'personal',
      accountName: accountName.trim(),
      accountType: normalizedType,
      bankName: bankName ? bankName.trim() : '',
      accountNumber: accountNumber ? accountNumber.trim() : '',
      accountNumberLast4: accountNumber ? accountNumber.trim().slice(-4) : '',
      openingBalance: opBal,
      currentBalance: opBal,
      isDefault: Boolean(isDefault),
    });

    res.status(201).json({ success: true, account, isDbConnected: true });
  } catch (err) {
    console.error('[Account] createAccount error:', err);
    res.status(500).json({ success: false, message: 'Server error creating account.' });
  }
};

// Update account
const updateAccount = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';
    const { id } = req.params;
    const { accountName, accountType, bankName, accountNumber, isDefault } = req.body;

    if (!isDbReady()) {
      const updated = fallbackStore.updateAccount(id, userId, req.body);
      return res.status(200).json({ success: true, account: updated, isDbConnected: false });
    }

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid account ID.' });
    }

    if (isDefault) {
      await Account.updateMany({ user: userId, _id: { $ne: id } }, { isDefault: false });
    }

    const account = await Account.findOneAndUpdate(
      { _id: id, user: userId, status: 'active' },
      {
        ...(accountName ? { accountName: accountName.trim() } : {}),
        ...(accountType ? { accountType: String(accountType).toLowerCase() } : {}),
        ...(bankName !== undefined ? { bankName: bankName.trim() } : {}),
        ...(accountNumber !== undefined
          ? { accountNumber: accountNumber.trim(), accountNumberLast4: accountNumber.trim().slice(-4) }
          : {}),
        ...(isDefault !== undefined ? { isDefault: Boolean(isDefault) } : {}),
      },
      { new: true }
    );

    if (!account) return res.status(404).json({ success: false, message: 'Account not found.' });

    res.status(200).json({ success: true, account, isDbConnected: true });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error updating account.' });
  }
};

// GET Account History & Income/Expense/Transfer Breakdown
const getAccountHistory = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';
    const { id } = req.params;

    if (!isDbReady()) {
      return res.status(200).json({
        success: true,
        account: null,
        summary: { totalIncome: 0, totalExpenses: 0, transfersCount: 0 },
        transactions: [],
        isDbConnected: false,
      });
    }

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid account ID.' });
    }

    const account = await Account.findOne({ _id: id, user: userId });
    if (!account) {
      return res.status(404).json({ success: false, message: 'Account not found.' });
    }

    const transactions = await Transaction.find({
      user: userId,
      $or: [{ accountId: account._id }, { toAccountId: account._id }],
    })
      .sort({ date: -1, createdAt: -1 })
      .limit(100);

    let totalIncomePaise = 0;
    let totalExpensesPaise = 0;
    let transfersCount = 0;

    transactions.forEach((tx) => {
      const p = tx.amountPaise || toPaise(tx.amount);
      if (tx.type === 'credit' && String(tx.accountId) === String(account._id)) {
        totalIncomePaise += p;
      } else if (tx.type === 'debit' && String(tx.accountId) === String(account._id)) {
        totalExpensesPaise += p;
      } else if (tx.type === 'transfer') {
        transfersCount++;
      }
    });

    res.status(200).json({
      success: true,
      account,
      summary: {
        totalIncome: fromPaise(totalIncomePaise),
        totalExpenses: fromPaise(totalExpensesPaise),
        transfersCount,
      },
      transactions,
      isDbConnected: true,
    });
  } catch (err) {
    console.error('[Account] history error:', err);
    res.status(500).json({ success: false, message: 'Failed to retrieve account history.' });
  }
};

// Transfer between accounts (Excluded from Income & Expenses)
const transferBetweenAccounts = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';
    const { fromAccountId, toAccountId, amount, date, notes } = req.body;

    const transferPaise = toPaise(amount);
    const transferAmount = fromPaise(transferPaise);
    if (!fromAccountId || !toAccountId || !transferAmount || transferAmount <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Source account, destination account, and a positive amount are required.',
      });
    }

    if (String(fromAccountId) === String(toAccountId)) {
      return res.status(400).json({
        success: false,
        message: 'Source and destination accounts must be different.',
      });
    }

    const transferGroupId = `TRF-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const txDate = date ? new Date(date) : new Date();

    if (!isDbReady()) {
      const result = fallbackStore.transferBetweenAccounts(userId, {
        fromAccountId,
        toAccountId,
        amount: transferAmount,
        date: txDate.toISOString(),
        notes: notes || '',
        transferGroupId,
      });
      return res.status(200).json({
        success: true,
        message: `Successfully transferred ₹${transferAmount.toLocaleString('en-IN')}!`,
        ...result,
        isDbConnected: false,
      });
    }

    const result = await withDbTransaction(async (session) => {
      const fromAccExists = await Account.findOne({ _id: fromAccountId, user: userId, status: 'active' }).session(session);
      const toAccExists = await Account.findOne({ _id: toAccountId, user: userId, status: 'active' }).session(session);

      if (!fromAccExists || !toAccExists) {
        const notFoundErr = new Error('Source or destination account not found.');
        notFoundErr.statusCode = 404;
        throw notFoundErr;
      }

      // Atomic conditional debit prevents race condition / negative overdraft under concurrent transfers
      const updatedFrom = await atomicAdjustAccountBalance({
        accountId: fromAccountId,
        userId,
        deltaPaise: -transferPaise,
        requireSufficientBalance: true,
        session,
      });

      if (!updatedFrom) {
        const balPaise = toPaise(fromAccExists.currentBalance || 0);
        const lowErr = new Error(
          `Insufficient balance in ${fromAccExists.accountName}. Available: ₹${fromPaise(balPaise).toLocaleString('en-IN')}.`
        );
        lowErr.statusCode = 400;
        throw lowErr;
      }

      const updatedTo = await atomicAdjustAccountBalance({
        accountId: toAccountId,
        userId,
        deltaPaise: transferPaise,
        requireSufficientBalance: false,
        session,
      });

      await Transaction.create(
        [
          {
            user: userId,
            accountId: fromAccExists._id,
            toAccountId: toAccExists._id,
            type: 'transfer',
            transferGroupId,
            amount: transferAmount,
            amountPaise: transferPaise,
            date: txDate,
            category: 'Transfer',
            title: `Transfer to ${toAccExists.accountName}`,
            reason: notes || `Transfer to ${toAccExists.accountName}`,
            source: 'transfer',
          },
          {
            user: userId,
            accountId: toAccExists._id,
            toAccountId: fromAccExists._id,
            type: 'transfer',
            transferGroupId,
            amount: transferAmount,
            amountPaise: transferPaise,
            date: txDate,
            category: 'Transfer',
            title: `Transfer from ${fromAccExists.accountName}`,
            reason: notes || `Transfer from ${fromAccExists.accountName}`,
            source: 'transfer',
          },
        ],
        session ? { session } : undefined
      );

      return { fromAcc: updatedFrom, toAcc: updatedTo };
    });

    appCache.invalidateUser(userId);

    res.status(200).json({
      success: true,
      message: `Successfully transferred ₹${transferAmount.toLocaleString('en-IN')} from ${result.fromAcc.accountName} to ${result.toAcc.accountName}!`,
      transferGroupId,
      fromAccount: result.fromAcc,
      toAccount: result.toAcc,
      isDbConnected: true,
    });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    console.error('[Account] transfer error:', err);
    res.status(500).json({ success: false, message: 'Server error processing transfer.' });
  }
};

// Archive / Delete account subject to transaction history & balance rules
const archiveAccount = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';
    const { id } = req.params;
    const force = req.query.force === 'true';

    if (!isDbReady()) {
      const ok = fallbackStore.archiveAccount(id, userId);
      return res.status(200).json({ success: ok, message: 'Account archived.' });
    }

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid account ID.' });
    }

    const account = await Account.findOne({ _id: id, user: userId, status: 'active' });
    if (!account) {
      return res.status(404).json({ success: false, message: 'Account not found.' });
    }

    const activeCount = await Account.countDocuments({ user: userId, status: 'active' });
    if (activeCount <= 1) {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete your only remaining active account.',
      });
    }

    const balancePaise = toPaise(account.currentBalance || 0);
    if (balancePaise !== 0 && !force) {
      return res.status(400).json({
        success: false,
        message: `Account still has a balance of ₹${fromPaise(balancePaise).toLocaleString('en-IN')}. Please transfer funds out before removing.`,
      });
    }

    account.status = 'archived';
    const wasDefault = account.isDefault;
    account.isDefault = false;
    await account.save();

    if (wasDefault) {
      const replacement = await Account.findOne({ user: userId, status: 'active' }).sort({ createdAt: 1 });
      if (replacement) {
        replacement.isDefault = true;
        await replacement.save();
      }
    }

    res.status(200).json({ success: true, message: 'Account archived successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error archiving account.' });
  }
};

module.exports = {
  getAccounts,
  createAccount,
  updateAccount,
  getAccountHistory,
  transferBetweenAccounts,
  archiveAccount,
};
