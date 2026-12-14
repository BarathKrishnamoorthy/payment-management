const mongoose = require('mongoose');
const Account = require('../models/Account');
const { toPaise, fromPaise } = require('./money');

/**
 * Executes a financial mutation inside a MongoDB ACID transaction when supported
 * (Atlas / replica set), and falls back cleanly on standalone servers (e.g. single-node
 * test runners) while keeping atomic conditional document updates.
 */
const withDbTransaction = async (fn) => {
  if (mongoose.connection.readyState !== 1) {
    return fn(null);
  }

  let session = null;
  try {
    session = await mongoose.startSession();
    session.startTransaction();
    const result = await fn(session);
    await session.commitTransaction();
    return result;
  } catch (err) {
    if (session && session.inTransaction()) {
      await session.abortTransaction().catch(() => {});
    }
    const msg = String(err?.message || '');
    const isUnsupportedTxn =
      msg.includes('Transaction numbers are only allowed on a replica set member') ||
      msg.includes('does not support transactions');
    if (isUnsupportedTxn) {
      return fn(null);
    }
    throw err;
  } finally {
    if (session) {
      await session.endSession().catch(() => {});
    }
  }
};

/**
 * Atomically adjusts Account balance in minor-unit paise without read-modify-write races.
 * When `requireSufficientBalance` is true on a negative delta, returns `null` if funds are insufficient.
 */
const atomicAdjustAccountBalance = async ({
  accountId,
  userId,
  deltaPaise,
  requireSufficientBalance = false,
  session = null,
}) => {
  if (!accountId || !mongoose.isValidObjectId(accountId)) return null;
  const intDelta = Math.trunc(Number(deltaPaise) || 0);
  if (intDelta === 0) {
    return Account.findOne({ _id: accountId, user: userId, status: 'active' }).session(session);
  }

  const filter = {
    _id: accountId,
    user: userId,
    status: 'active',
  };
  if (requireSufficientBalance && intDelta < 0) {
    filter.currentBalancePaise = { $gte: Math.abs(intDelta) };
  }

  const updated = await Account.findOneAndUpdate(
    filter,
    [
      {
        $set: {
          currentBalancePaise: {
            $add: [{ $ifNull: ['$currentBalancePaise', { $multiply: [{ $ifNull: ['$currentBalance', 0] }, 100] }] }, intDelta],
          },
        },
      },
      {
        $set: {
          currentBalance: { $divide: [{ $round: ['$currentBalancePaise', 0] }, 100] },
        },
      },
    ],
    { new: true, session }
  );

  if (updated) {
    const cleanPaise = Math.round(updated.currentBalancePaise || 0);
    updated.currentBalancePaise = cleanPaise;
    updated.currentBalance = fromPaise(cleanPaise);
  }
  return updated;
};

module.exports = {
  withDbTransaction,
  atomicAdjustAccountBalance,
  toPaise,
  fromPaise,
};
