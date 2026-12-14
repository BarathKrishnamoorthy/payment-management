process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'erm-test-secret-key-2026';

const http = require('http');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let mongoServer;
let server;
let port;

function request(method, reqPath, data = null, token = null, rawBinary = false) {
  return new Promise((resolve, reject) => {
    const url = new URL(`http://127.0.0.1:${port}${reqPath}`);
    const payload = data ? JSON.stringify(data) : null;
    const options = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: {
        'Content-Type': 'application/json',
      },
    };
    if (payload) {
      options.headers['Content-Length'] = Buffer.byteLength(payload);
    }
    if (token) options.headers['Authorization'] = `Bearer ${token}`;

    const req = http.request(options, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        if (rawBinary) {
          resolve({ status: res.statusCode, buffer: buf, headers: res.headers });
          return;
        }
        const body = buf.toString('utf8');
        try {
          resolve({ status: res.statusCode, body: JSON.parse(body), headers: res.headers });
        } catch (e) {
          resolve({ status: res.statusCode, body, headers: res.headers });
        }
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

let passedCount = 0;
function assert(condition, message) {
  if (!condition) {
    console.error(`❌ ASSERTION FAILED: ${message}`);
    throw new Error(message);
  }
  passedCount++;
  console.log(`  ✓ ${message}`);
}

async function loginUser(phoneNumber, name, email = '') {
  const sendRes = await request('POST', '/api/auth/send-otp', { phoneNumber });
  assert(sendRes.status === 200 && sendRes.body.success, `OTP sent for ${phoneNumber}`);

  const otpToUse = sendRes.body.otp || '123456';
  const verRes = await request('POST', '/api/auth/verify-otp', {
    phoneNumber,
    otp: otpToUse,
  });
  assert(verRes.status === 200 && verRes.body.token && verRes.body.refreshToken, `Verified OTP + received access & refresh tokens for ${phoneNumber}`);
  const token = verRes.body.token;
  await request('POST', '/api/onboarding/complete', { name, email, bankName: 'SBI', accountNumber: '9876' }, token);
  if (email) {
    await request('PUT', '/api/profile', { email }, token);
  }
  return {
    token,
    refreshToken: verRes.body.refreshToken,
    userId: verRes.body.user._id || verRes.body.user.id,
  };
}

async function runTests() {
  console.log('\n=======================================================================');
  console.log(' ERM COMPREHENSIVE FULL-STACK & SECURITY TEST SUITE');
  console.log('=======================================================================\n');

  mongoServer = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongoServer.getUri();
  process.env.VERCEL = '1';

  const app = require('../src/server');
  const { connectDB } = require('../src/config/db');
  await connectDB();

  await new Promise((resolve) => {
    server = app.listen(0, () => {
      port = server.address().port;
      resolve();
    });
  });

  const User = require('../src/models/User');
  const Transaction = require('../src/models/Transaction');
  const Notification = require('../src/models/Notification');
  const AdminUser = require('../src/models/AdminUser');
  await Transaction.syncIndexes();
  await Notification.syncIndexes();
  const { checkAndSendRecurringNotifications } = require('../src/services/notificationService');
  const { toPaise, fromPaise, addAmounts, subtractAmounts } = require('../src/utils/money');

  // ---------------------------------------------------------------------
  // SECTION 1: Minor-Unit Paise Precision & Security Controls
  // ---------------------------------------------------------------------
  console.log('--- 1. Money Precision, Auth Security, Sessions & Uploads ---');
  assert(addAmounts(0.1, 0.2) === 0.3, 'Minor-unit addAmounts(0.1, 0.2) === 0.3 (no IEEE-754 drift)');
  assert(subtractAmounts(1000.1, 0.05) === 1000.05, 'Minor-unit subtractAmounts(1000.10, 0.05) === 1000.05');
  assert(toPaise(19.99) === 1999 && fromPaise(1999) === 19.99, 'Paise conversions exact');

  const userA = await loginUser('9300000001', 'Arjun User A', 'arjun@test.in');
  const userB = await loginUser('9300000002', 'Meera User B', 'meera@test.in');

  // Verify dummy test OTP (123456) works for any arbitrary phone number when no SMS provider is configured
  const arbitraryPhone = '9444455555';
  const sendAnyRes = await request('POST', '/api/auth/send-otp', { phoneNumber: arbitraryPhone });
  assert(
    sendAnyRes.status === 200 && sendAnyRes.body.otp === '123456' && sendAnyRes.body.isDummyOtp === true,
    'Dummy test OTP 123456 returned for any phone number in test mode'
  );
  const badOtpRes = await request('POST', '/api/auth/verify-otp', { phoneNumber: arbitraryPhone, otp: '999999' });
  assert(badOtpRes.status === 400, 'Wrong OTP still rejected even with dummy test mode active');
  const goodDummyRes = await request('POST', '/api/auth/verify-otp', { phoneNumber: arbitraryPhone, otp: '123456' });
  assert(goodDummyRes.status === 200 && goodDummyRes.body.token, 'Dummy OTP 123456 verifies cleanly for any phone number');

  // Verify OTP stored in DB is hashed, not plaintext
  const sendHashedRes = await request('POST', '/api/auth/send-otp', { phoneNumber: '9300000009' });
  assert(sendHashedRes.status === 200, 'OTP generated for security check user');
  const secUserDoc = await User.findOne({ phoneNumber: '9300000009' });
  assert(secUserDoc && secUserDoc.otp && secUserDoc.otp !== sendHashedRes.body.otp, 'OTP is hashed in MongoDB (never plaintext)');

  // Resend cooldown (30s) blocks rapid duplicate send-otp
  const rapidResend = await request('POST', '/api/auth/send-otp', { phoneNumber: '9300000009' });
  assert(rapidResend.status === 429, '30-second OTP resend cooldown enforced (429)');

  // Invalid OTP attempts increment and lock after 5 tries
  for (let i = 0; i < 5; i++) {
    await request('POST', '/api/auth/verify-otp', { phoneNumber: '9300000009', otp: '000000' });
  }
  const lockedRes = await request('POST', '/api/auth/verify-otp', {
    phoneNumber: '9300000009',
    otp: sendHashedRes.body.otp || '123456',
  });
  assert(lockedRes.status === 429, '5 invalid OTP attempts lock verification (429)');

  // Forged Firebase login fails cleanly
  const forgedFb = await request('POST', '/api/auth/firebase-login', {
    phoneNumber: '9300000099',
    uid: 'fake-uid-no-token',
  });
  assert(forgedFb.status === 400 || forgedFb.status === 401, 'firebaseLogin REJECTS missing/unverified idToken');

  // Admin password reset token verification (reject bogus token)
  await AdminUser.create({
    name: 'Test Admin',
    email: 'admin-sec@erm.com',
    password: 'StrongPassword@999',
    role: 'superadmin',
  });
  const bogusReset = await request('POST', '/api/admin/auth/reset-password', {
    email: 'admin-sec@erm.com',
    resetToken: 'forged-token',
    newPassword: 'HackedPassword@1',
  });
  assert(bogusReset.status === 400 || bogusReset.status === 401, 'Admin reset-password REJECTS invalid reset token');

  // Protected /uploads blocks unauthenticated requests
  const uploadProbe = await request('GET', '/uploads/nonexistent.png');
  assert(uploadProbe.status === 401, 'Unauthenticated /uploads request REJECTED (401)');

  // Refresh Token Rotation & Session Management
  const refRes = await request('POST', '/api/auth/refresh', { refreshToken: userA.refreshToken });
  assert(refRes.status === 200 && refRes.body.token && refRes.body.refreshToken, 'Refresh token issues new access + rotated refresh token');
  userA.token = refRes.body.token;
  userA.refreshToken = refRes.body.refreshToken;

  const sessRes = await request('GET', '/api/auth/sessions', null, userA.token);
  assert(sessRes.status === 200 && Array.isArray(sessRes.body.sessions) && sessRes.body.sessions.length >= 1, 'Active sessions list returns current device session');

  // ---------------------------------------------------------------------
  // SECTION 2: Accounts, Transfers & Minor-Unit Balances
  // ---------------------------------------------------------------------
  console.log('\n--- 2. Multiple Accounts, Transfers & Archive Rules ---');
  const acc1Res = await request('POST', '/api/accounts', {
    accountName: 'SBI Salary',
    accountType: 'savings',
    bankName: 'SBI',
    openingBalance: 1000.1,
    isDefault: true,
  }, userA.token);
  assert(acc1Res.status === 201 && acc1Res.body.account.currentBalance === 1000.1, 'Created primary savings account with ₹1000.10');
  const acc1Id = acc1Res.body.account._id;

  const acc2Res = await request('POST', '/api/accounts', {
    accountName: 'Cash Wallet',
    accountType: 'cash',
    openingBalance: 500.2,
  }, userA.token);
  assert(acc2Res.status === 201 && acc2Res.body.account.currentBalance === 500.2, 'Created cash wallet with ₹500.20');
  const acc2Id = acc2Res.body.account._id;

  // Transfer exceeding balance blocked
  const overTrRes = await request('POST', '/api/accounts/transfer', {
    fromAccountId: acc2Id,
    toAccountId: acc1Id,
    amount: 999,
  }, userA.token);
  assert(overTrRes.status === 400, 'Transfer exceeding source balance REJECTED (400)');

  // Valid transfer updates balances without inflating income/expense
  const okTrRes = await request('POST', '/api/accounts/transfer', {
    fromAccountId: acc1Id,
    toAccountId: acc2Id,
    amount: 200.05,
    notes: 'ATM withdrawal',
  }, userA.token);
  assert(okTrRes.status === 200, 'Valid transfer succeeded');
  assert(okTrRes.body.fromAccount.currentBalance === 800.05 && okTrRes.body.toAccount.currentBalance === 700.25, 'Exact paise balance after ₹200.05 transfer');

  const dashAfterTransfer = await request('GET', '/api/dashboard/summary?timeframe=monthly', null, userA.token);
  assert(dashAfterTransfer.body.summary.totalIncome === 0 && dashAfterTransfer.body.summary.totalExpenses === 0, 'Self-transfers do NOT inflate income or expenses');

  // Simultaneous concurrent transfers competing for remaining ₹700.25 in Cash Wallet (acc2)
  const [race1, race2] = await Promise.all([
    request('POST', '/api/accounts/transfer', { fromAccountId: acc2Id, toAccountId: acc1Id, amount: 500, notes: 'Race 1' }, userA.token),
    request('POST', '/api/accounts/transfer', { fromAccountId: acc2Id, toAccountId: acc1Id, amount: 500, notes: 'Race 2' }, userA.token),
  ]);
  const raceSuccesses = [race1, race2].filter((r) => r.status === 200).length;
  const raceRejects = [race1, race2].filter((r) => r.status === 400).length;
  assert(raceSuccesses === 1 && raceRejects === 1, 'Atomic balance guard blocks simultaneous double-spend transfer (1 succeeded, 1 rejected)');
  // Transfer ₹500 back so remaining assertions match expected balances
  await request('POST', '/api/accounts/transfer', { fromAccountId: acc1Id, toAccountId: acc2Id, amount: 500, notes: 'Restore' }, userA.token);

  // Account archive guard on non-zero balance
  const delNonZero = await request('DELETE', `/api/accounts/${acc2Id}`, null, userA.token);
  assert(delNonZero.status === 400, 'Archiving non-zero balance account REJECTED (400)');

  // ---------------------------------------------------------------------
  // SECTION 3: Transactions, Idempotency Sync, Categories & Exports
  // ---------------------------------------------------------------------
  console.log('\n--- 3. Transactions, Account Balance Sync, Offline Sync & Exports ---');
  const txnInc = await request('POST', '/api/transactions', {
    type: 'credit',
    amount: 50000,
    date: new Date().toISOString(),
    category: 'Salary',
    title: 'Monthly Salary',
    paymentMethod: 'Bank Transfer',
    accountId: acc1Id,
    clientTxnId: 'idem-sal-1',
  }, userA.token);
  assert(txnInc.status === 201, 'Salary credit created on account');

  // Duplicate clientTxnId returns existing txn cleanly without double credit
  const dupIdem = await request('POST', '/api/transactions', {
    type: 'credit',
    amount: 50000,
    date: new Date().toISOString(),
    category: 'Salary',
    title: 'Monthly Salary',
    accountId: acc1Id,
    clientTxnId: 'idem-sal-1',
  }, userA.token);
  assert(dupIdem.status === 200 && dupIdem.body.duplicate === true && String(dupIdem.body.transaction._id) === String(txnInc.body.transaction._id), 'Duplicate clientTxnId deduplicated cleanly without double credit');

  // Offline batch sync endpoint
  const syncRes = await request('POST', '/api/transactions/sync', {
    transactions: [
      {
        clientTxnId: 'offline-sync-1',
        type: 'debit',
        amount: 250.5,
        date: new Date().toISOString(),
        category: 'Utilities',
        title: 'Water Bill',
        accountId: acc2Id,
      },
      {
        clientTxnId: 'idem-sal-1', // already synced -> should mark duplicate/synced without re-adding
        type: 'credit',
        amount: 50000,
        date: new Date().toISOString(),
        category: 'Salary',
      },
    ],
  }, userA.token);
  assert(syncRes.status === 200 && syncRes.body.syncedCount === 1 && syncRes.body.duplicateCount === 1, 'Offline transaction sync processed and deduplicated batch cleanly');

  const histRes = await request('GET', `/api/accounts/${acc2Id}/history`, null, userA.token);
  assert(histRes.status === 200 && histRes.body.account.currentBalance === 449.75, 'Offline debit synced & updated Cash Wallet balance exactly to ₹449.75');

  // Custom Category
  const catAdd = await request('POST', '/api/transactions/categories', { type: 'expense', name: 'Dairy & Milk' }, userA.token);
  assert(catAdd.status === 201 && catAdd.body.custom?.expense?.includes('Dairy & Milk'), 'Custom expense category persisted');

  // Excel Export
  const xlsxRes = await request('GET', '/api/transactions/export?format=xlsx', null, userA.token, true);
  assert(xlsxRes.status === 200 && xlsxRes.buffer.length > 100, 'Transactions Excel (.xlsx) export returned binary file');

  // ---------------------------------------------------------------------
  // SECTION 4: Budgets (50%/80%/100%/>100% Deduplication) & Savings Goals
  // ---------------------------------------------------------------------
  console.log('\n--- 4. Budgets Threshold Alerts & Savings Goals ---');
  const bgtRes = await request('POST', '/api/planning/budgets', {
    name: 'Monthly Food Cap',
    category: 'Food & Dining',
    amount: 1000,
    period: 'monthly',
  }, userA.token);
  assert(bgtRes.status === 201, 'Food & Dining monthly budget (₹1,000) created');

  await request('POST', '/api/transactions', {
    type: 'debit', amount: 550, date: new Date().toISOString(), category: 'Food & Dining', title: 'Dinner', clientTxnId: 'food-1',
  }, userA.token);
  let userANotifs = await Notification.find({ user: userA.userId }).lean();
  assert(userANotifs.some((n) => n.type === 'budget_50_alert'), '50% budget threshold notification triggered at 55%');

  await request('POST', '/api/transactions', {
    type: 'debit', amount: 300, date: new Date().toISOString(), category: 'Food & Dining', title: 'Groceries', clientTxnId: 'food-2',
  }, userA.token);
  userANotifs = await Notification.find({ user: userA.userId }).lean();
  assert(userANotifs.some((n) => n.type === 'budget_80_alert'), '80% budget warning notification triggered at 85%');

  await request('POST', '/api/transactions', {
    type: 'debit', amount: 150, date: new Date().toISOString(), category: 'Food & Dining', title: 'Snacks', clientTxnId: 'food-3',
  }, userA.token);
  userANotifs = await Notification.find({ user: userA.userId }).lean();
  assert(userANotifs.some((n) => n.type === 'budget_reached'), '100% budget limit reached notification triggered');

  await request('POST', '/api/transactions', {
    type: 'debit', amount: 100, date: new Date().toISOString(), category: 'Food & Dining', title: 'Coffee', clientTxnId: 'food-4',
  }, userA.token);
  await request('POST', '/api/transactions', {
    type: 'debit', amount: 10, date: new Date().toISOString(), category: 'Food & Dining', title: 'Tea', clientTxnId: 'food-5',
  }, userA.token);
  const exceededNotifs = await Notification.find({ user: userA.userId, type: 'budget_exceeded' }).lean();
  assert(exceededNotifs.length === 1, 'Budget exceeded alert emitted ONCE per budget period (no duplicates)');

  // Savings Goal + Goal Achievement Notification + Account Deduction without Expense Double-Counting
  const goalRes = await request('POST', '/api/planning/savings-goals', {
    goalName: 'Emergency Fund',
    targetAmount: 500,
    initialDeposit: 200,
    category: 'Emergency Fund',
  }, userA.token);
  assert(goalRes.status === 201, 'Savings Goal created');
  const goalId = goalRes.body.savingsGoal._id;

  const updGoal = await request('PUT', `/api/planning/savings-goals/${goalId}`, { goalName: 'Emergency Reserve' }, userA.token);
  assert(updGoal.status === 200 && updGoal.body.savingsGoal.goalName === 'Emergency Reserve', 'Savings Goal updated cleanly');

  const txnCountBeforeGoalDep = await Transaction.countDocuments({ user: userA.userId, type: 'debit' });
  const depGoal = await request('POST', `/api/planning/savings-goals/${goalId}/contributions`, {
    amount: 300,
    accountId: acc1Id,
    notes: 'Complete goal',
  }, userA.token);
  assert(depGoal.status === 200 && depGoal.body.savingsGoal.status === 'completed', 'Savings Goal reached 100% and marked completed');
  const txnCountAfterGoalDep = await Transaction.countDocuments({ user: userA.userId, type: 'debit' });
  assert(txnCountAfterGoalDep === txnCountBeforeGoalDep, 'Savings Goal contribution does NOT double-count as an expense transaction');
  const goalNotifs = await Notification.find({ user: userA.userId, type: 'goal_completed' }).lean();
  assert(goalNotifs.length === 1, 'Goal achievement notification triggered cleanly');

  // ---------------------------------------------------------------------
  // SECTION 5: Recurring Payments (Pause/Resume, Overdue, Edit Scope)
  // ---------------------------------------------------------------------
  console.log('\n--- 5. Recurring Payments (OTT, Pause/Resume, Overdue, Single-Occurrence Edit) ---');
  const yesterday = new Date(Date.now() - 86400000).toISOString();
  const recCreate = await request('POST', '/api/recurring', {
    title: 'Netflix & OTT Pack',
    paymentType: 'OTT Subscriptions',
    recurrenceType: 'Custom',
    customIntervalDays: 30,
    dueDate: yesterday,
    amount: 499,
    reminderDaysBefore: 3,
    overdueReminderEnabled: true,
  }, userA.token);
  assert(recCreate.status === 201, 'Created OTT Subscriptions recurring schedule with Custom 30d interval');
  const recId = (recCreate.body.recurring || recCreate.body.recurringPayment)._id;

  // Overdue Notification Trigger & Dedup
  await checkAndSendRecurringNotifications(userA.userId);
  await checkAndSendRecurringNotifications(userA.userId);
  const overdueNotifs = await Notification.find({ user: userA.userId, relatedId: recId, type: 'overdue_payment' }).lean();
  assert(overdueNotifs.length === 1, 'Overdue payment notification triggered and deduplicated cleanly');

  // Pause & Guard Paying Paused Schedule
  const pauseRes = await request('PATCH', `/api/recurring/${recId}/status`, { status: 'Paused' }, userA.token);
  assert(pauseRes.status === 200 && (pauseRes.body.recurring || pauseRes.body.recurringPayment).status === 'Paused', 'Recurring schedule paused');
  const payPaused = await request('POST', `/api/recurring/${recId}/pay`, { amount: 499 }, userA.token);
  assert(payPaused.status === 400, 'Paying a Paused recurring schedule REJECTED (400)');

  // Resume & Single-Occurrence Override Edit
  await request('PATCH', `/api/recurring/${recId}/status`, { status: 'Active' }, userA.token);
  const singleEdit = await request('PUT', `/api/recurring/${recId}`, {
    amount: 649,
    dueDate: yesterday,
    editScope: 'single',
  }, userA.token);
  assert(singleEdit.status === 200 && (singleEdit.body.recurring || singleEdit.body.recurringPayment).amount === 649, 'Single occurrence edit applied');

  const payRes = await request('POST', `/api/recurring/${recId}/pay`, { accountId: acc1Id }, userA.token);
  assert(payRes.status === 200, 'Resumed recurring schedule paid cleanly and rolled forward');

  // ---------------------------------------------------------------------
  // SECTION 6: Family Edit/Privacy/Leave & Modular AI Financial Assistant
  // ---------------------------------------------------------------------
  console.log('\n--- 6. Family Privacy Settings, Leave Group & AI Assistant Isolation ---');
  const famRes = await request('POST', '/api/workspaces/family', { name: 'Sharma Family' }, userA.token);
  const famId = famRes.body.workspace._id;
  const updFam = await request('PUT', `/api/workspaces/family/${famId}`, { name: 'Arjun & Meera Household' }, userA.token);
  assert(updFam.status === 200 && updFam.body.workspace.name === 'Arjun & Meera Household', 'Family workspace name updated');

  const invB = await request('POST', `/api/workspaces/family/${famId}/invitations`, {
    recipientMobile: '9300000002',
    relationship: 'Spouse',
  }, userA.token);
  await request('POST', `/api/workspaces/invitations/${invB.body.invitation._id}/accept`, {}, userB.token);

  // User B logs personal expense and disables sharing expenses with family
  await request('POST', '/api/transactions', {
    type: 'debit', amount: 900, date: new Date().toISOString(), category: 'Shopping', title: 'Private Watch', clientTxnId: 'b-priv-1',
  }, userB.token);
  await request('PUT', '/api/profile/preferences', {
    privacySettings: { shareExpensesWithFamily: false },
  }, userB.token);

  const famSum = await request('GET', `/api/workspaces/family/${famId}/summary?timeframe=month`, null, userA.token);
  const memberBRow = (famSum.body.memberBreakdown || []).find((m) => String(m.userId) === String(userB.userId));
  assert(memberBRow && memberBRow.expenses === 0, 'Family privacy setting respected: User B private expenses hidden from Family Summary');

  // Non-head leaves family
  const leaveRes = await request('POST', `/api/workspaces/family/${famId}/leave`, {}, userB.token);
  assert(leaveRes.status === 200, 'Non-head member left family group cleanly');

  // AI Assistant User Isolation Check
  const aiA = await request('POST', '/api/assistant/query', { question: 'How much did I spend this month?' }, userA.token);
  const aiB = await request('POST', '/api/assistant/query', { question: 'How much did I spend this month?' }, userB.token);
  assert(aiA.status === 200 && aiB.status === 200 && aiB.body.answer.includes('900') && !aiA.body.answer.includes('Private Watch'), 'AI Financial Assistant answers strictly from authenticated user data');

  // ---------------------------------------------------------------------
  // SECTION 7: Account Deletion & Immediate Token Invalidation
  // ---------------------------------------------------------------------
  console.log('\n--- 7. Account Deletion & Purge ---');
  const badDel = await request('DELETE', '/api/profile/account', { confirmText: 'NOPE' }, userB.token);
  assert(badDel.status === 400, 'Account deletion REJECTED without DELETE confirmation');

  const goodDel = await request('DELETE', '/api/profile/account', { confirmText: 'DELETE' }, userB.token);
  assert(goodDel.status === 200, 'User B account deleted permanently');
  const meAfterDel = await request('GET', '/api/auth/me', null, userB.token);
  assert(meAfterDel.status === 401, 'Deleted account JWT immediately invalidated (401)');

  console.log('\n=======================================================================');
  console.log(` ALL ${passedCount} COMPREHENSIVE ERM ASSERTIONS PASSED WITH ZERO ERRORS!`);
  console.log('=======================================================================\n');

  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
  server.close();
  process.exit(0);
}

runTests().catch(async (err) => {
  console.error('\n❌ TEST SUITE FAILED:', err);
  try {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
    if (server) server.close();
  } catch (e) {}
  process.exit(1);
});
