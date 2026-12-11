/**
 * Production Schema Migration Script (Idempotent & Safe)
 * - Backfills integer minor-unit `amountPaise` on Transaction, Budget, RecurringPayment
 * - Backfills `openingBalancePaise` and `currentBalancePaise` on Account
 * - Populates default preferences (`language`, `themePreference`, `notificationPreferences`, `privacySettings`) on User
 * - Ensures indexes are synchronized without dropping any data or tables.
 *
 * Usage: node src/migrations/migrateProductionSchema.js
 */
const dotenv = require('dotenv');
const path = require('path');
const mongoose = require('mongoose');

dotenv.config({ path: path.join(__dirname, '../../.env') });

const { connectDB, disconnectDB } = require('../config/db');
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const Account = require('../models/Account');
const Budget = require('../models/Budget');
const RecurringPayment = require('../models/RecurringPayment');
const Notification = require('../models/Notification');

async function runMigration() {
  console.log('[Migration] Connecting to MongoDB...');
  const ok = await connectDB();
  if (!ok) {
    throw new Error('Could not connect to MongoDB. Check MONGODB_URI.');
  }

  // 1. Backfill Transaction.amountPaise
  const txCursor = Transaction.find({ $or: [{ amountPaise: { $exists: false } }, { amountPaise: 0 }] }).cursor();
  let txUpdated = 0;
  for await (const tx of txCursor) {
    const p = Math.round(Number(tx.amount || 0) * 100);
    await Transaction.updateOne({ _id: tx._id }, { $set: { amountPaise: p } });
    txUpdated++;
  }

  // 2. Backfill Account balance paise
  const accCursor = Account.find({ currentBalancePaise: { $exists: false } }).cursor();
  let accUpdated = 0;
  for await (const acc of accCursor) {
    await Account.updateOne(
      { _id: acc._id },
      {
        $set: {
          openingBalancePaise: Math.round(Number(acc.openingBalance || 0) * 100),
          currentBalancePaise: Math.round(Number(acc.currentBalance || 0) * 100),
        },
      }
    );
    accUpdated++;
  }

  // 3. Backfill Budget.amountPaise
  const budgetCursor = Budget.find({ $or: [{ amountPaise: { $exists: false } }, { amountPaise: 0 }] }).cursor();
  let budgetUpdated = 0;
  for await (const b of budgetCursor) {
    await Budget.updateOne({ _id: b._id }, { $set: { amountPaise: Math.round(Number(b.amount || 0) * 100) } });
    budgetUpdated++;
  }

  // 4. Backfill RecurringPayment.amountPaise
  const recCursor = RecurringPayment.find({ $or: [{ amountPaise: { $exists: false } }, { amountPaise: 0 }] }).cursor();
  let recUpdated = 0;
  for await (const r of recCursor) {
    await RecurringPayment.updateOne({ _id: r._id }, { $set: { amountPaise: Math.round(Number(r.amount || 0) * 100) } });
    recUpdated++;
  }

  // 5. Backfill User default preferences where absent
  const userRes = await User.updateMany(
    { language: { $exists: false } },
    {
      $set: {
        language: 'en',
        themePreference: 'light',
        notificationPreferences: {
          inAppEnabled: true,
          pushEnabled: true,
          budget50Alert: true,
          budget80Alert: true,
          budget100Alert: true,
          overdueReminders: true,
        },
        privacySettings: {
          shareIncomeWithFamily: true,
          shareExpensesWithFamily: true,
          shareTransactionsWithFamily: true,
          shareBudgetsWithFamily: true,
          shareRecurringWithFamily: true,
          shareSavingsWithFamily: false,
        },
      },
    }
  );

  // 6. Sync schema indexes safely
  await Promise.all([
    Transaction.syncIndexes(),
    Notification.syncIndexes(),
    Budget.syncIndexes(),
    RecurringPayment.syncIndexes(),
    Account.syncIndexes(),
  ]);

  console.log('[Migration] Completed safely:', {
    txUpdated,
    accUpdated,
    budgetUpdated,
    recUpdated,
    usersUpdated: userRes.modifiedCount || 0,
  });

  await disconnectDB();
}

if (require.main === module) {
  runMigration()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[Migration] Failed:', err);
      process.exit(1);
    });
}

module.exports = { runMigration };
