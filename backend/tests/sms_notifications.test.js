const http = require('http');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let mongoServer;
let app;
let server;
let port;

function request(method, reqPath, data = null, token = null, extraHeaders = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(`http://127.0.0.1:${port}${reqPath}`);
    const options = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: {
        'Content-Type': 'application/json',
        ...extraHeaders,
      },
    };
    if (token) options.headers['Authorization'] = `Bearer ${token}`;

    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(body), headers: res.headers });
        } catch (e) {
          resolve({ status: res.statusCode, body, headers: res.headers });
        }
      });
    });
    req.on('error', reject);
    if (data) req.write(JSON.stringify(data));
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
  console.log(`✅ [${passedCount}] ${message}`);
}

async function runTests() {
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  process.env.MONGODB_URI = uri;
  process.env.JWT_SECRET = 'test_sms_secret_key_2026';
  process.env.NODE_ENV = 'test';
  process.env.VERCEL = '1'; // prevent auto-cron during test boot
  process.env.APP_TIMEZONE = 'Asia/Kolkata';

  await mongoose.connect(uri);

  app = require('../src/server');
  const User = require('../src/models/User');
  const RecurringPayment = require('../src/models/RecurringPayment');
  const Budget = require('../src/models/Budget');
  const Transaction = require('../src/models/Transaction');
  const SmsNotificationLog = require('../src/models/SmsNotificationLog');
  const { setSmsDispatcher, resetSmsDispatcher } = require('../src/services/smsService');
  const {
    checkAndSendRecurringNotifications,
    retryFailedSmsNotifications,
    computeNextDueDate,
  } = require('../src/services/notificationService');

  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      port = server.address().port;
      resolve();
    });
  });

  const dispatchedSms = [];
  let dispatcherBehavior = 'success';
  let transientFailCount = 0;

  setSmsDispatcher(async ({ to, message, notificationType }) => {
    if (dispatcherBehavior === 'always_fail') {
      return { success: false, retryable: true, errorMessage: 'Upstream gateway 503' };
    }
    if (dispatcherBehavior === 'transient_once' && transientFailCount < 1) {
      transientFailCount++;
      return { success: false, retryable: true, errorMessage: 'Transient timeout' };
    }
    dispatchedSms.push({ to, message, notificationType });
    return { success: true, provider: 'MockGateway', providerMessageId: `sid_${dispatchedSms.length}` };
  });

  try {
    console.log('\n🧪 Running Automated SMS Notification Test Suite (All 16+ Scenarios)...\n');

    // Helper to create user & get token via OTP flow
    async function registerOtpUser(phone, name) {
      const sRes = await request('POST', '/api/auth/send-otp', { phoneNumber: phone });
      assert(sRes.status === 200, `OTP generated for ${name}`);
      const vRes = await request('POST', '/api/auth/verify-otp', { phoneNumber: phone, otp: sRes.body.otp });
      assert(vRes.status === 200 && vRes.body.token, `OTP verified for ${name}`);
      await request('PUT', '/api/profile', { name }, vRes.body.token);
      return { user: vRes.body.user, token: vRes.body.token, phone };
    }

    const head = await registerOtpUser('9876543210', 'HeadRaj');
    const memberA = await registerOtpUser('9876543211', 'MemberA');
    const memberB = await registerOtpUser('9876543212', 'MemberB');

    // Link Head & MemberA/MemberB into same family via invitation flow
    const createFam = await request('POST', '/api/workspaces/family', { name: 'Sharma Family' }, head.token);
    const familyId = createFam.body.workspace._id;

    const invA = await request(
      'POST',
      `/api/workspaces/family/${familyId}/invitations`,
      { fullName: 'MemberA', mobileNumber: '9876543211', relationship: 'Spouse' },
      head.token
    );
    await request('POST', `/api/workspaces/invitations/${invA.body.invitation._id}/accept`, {}, memberA.token);

    const invB = await request(
      'POST',
      `/api/workspaces/family/${familyId}/invitations`,
      { fullName: 'MemberB', mobileNumber: '9876543212', relationship: 'Son' },
      head.token
    );
    await request('POST', `/api/workspaces/invitations/${invB.body.invitation._id}/accept`, {}, memberB.token);

    // Fixed reference date: 2026-12-12 10:00 IST (04:30 UTC)
    const refNow = new Date('2026-12-12T04:30:00.000Z');

    // ---------------------------------------------------------
    // SCENARIOS 1-5: RECURRING PAYMENT SCHEDULER & STATUSES
    // ---------------------------------------------------------
    // 1. Due in 3 days (15-Dec-2026) -> Owner MemberA
    const rec3Days = await RecurringPayment.create({
      user: memberA.user._id,
      familyId,
      title: 'Home Loan',
      paymentType: 'Home Loan',
      dueDate: new Date('2026-12-15T06:00:00.000Z'),
      nextDueDate: new Date('2026-12-15T06:00:00.000Z'),
      recurrenceType: 'Monthly',
      amount: 15000,
      status: 'Active',
    });

    // 2. Due today (12-Dec-2026) -> Owner Head
    const recToday = await RecurringPayment.create({
      user: head.user._id,
      familyId,
      title: 'Car EMI',
      paymentType: 'EMI',
      dueDate: new Date('2026-12-12T06:00:00.000Z'),
      nextDueDate: new Date('2026-12-12T06:00:00.000Z'),
      recurrenceType: 'Monthly',
      amount: 8500,
      status: 'Active',
    });

    // 3. Due in 4 days (16-Dec-2026) -> NO SMS
    await RecurringPayment.create({
      user: memberA.user._id,
      familyId,
      title: 'Broadband 4Days',
      paymentType: 'Subscription',
      dueDate: new Date('2026-12-16T06:00:00.000Z'),
      nextDueDate: new Date('2026-12-16T06:00:00.000Z'),
      recurrenceType: 'Monthly',
      amount: 999,
      status: 'Active',
    });

    // 4. Cancelled recurring payment due in 3 days -> NO SMS
    await RecurringPayment.create({
      user: memberA.user._id,
      familyId,
      title: 'Cancelled Gym',
      paymentType: 'Subscription',
      dueDate: new Date('2026-12-15T06:00:00.000Z'),
      nextDueDate: new Date('2026-12-15T06:00:00.000Z'),
      recurrenceType: 'Monthly',
      amount: 2000,
      status: 'Cancelled',
    });

    // 5. Inactive (Paused) recurring payment due today -> NO SMS
    await RecurringPayment.create({
      user: memberB.user._id,
      familyId,
      title: 'Paused Magazine',
      paymentType: 'Subscription',
      dueDate: new Date('2026-12-12T06:00:00.000Z'),
      nextDueDate: new Date('2026-12-12T06:00:00.000Z'),
      recurrenceType: 'Monthly',
      amount: 500,
      status: 'Paused',
    });

    dispatchedSms.length = 0;
    const recRun1 = await checkAndSendRecurringNotifications(null, { now: refNow, retryDelayMs: 1 });
    assert(recRun1.success && recRun1.smsSent === 2, 'Scenarios 1-5: Exactly 2 recurring SMS dispatched (3-days-before & due-today)');

    const smsToA = dispatchedSms.find((s) => s.to === '+919876543211');
    const smsToHead = dispatchedSms.find((s) => s.to === '+919876543210');

    assert(
      smsToA &&
        smsToA.notificationType === 'recurring_payment_3_days_before' &&
        smsToA.message.includes('Home Loan') &&
        smsToA.message.includes('15,000') &&
        smsToA.message.includes('15-Dec-2026'),
      'Scenario 1: 3-day-before SMS sent to MemberA with exact amount & 15-Dec-2026 due date'
    );
    assert(
      smsToHead &&
        smsToHead.notificationType === 'recurring_payment_due_today' &&
        smsToHead.message.includes('Car EMI') &&
        smsToHead.message.includes('due today'),
      'Scenario 2: Due-today SMS sent to Head for Head’s own Car EMI'
    );
    assert(
      dispatchedSms.every((s) => !s.message.includes('Broadband 4Days') && !s.message.includes('Cancelled Gym') && !s.message.includes('Paused Magazine')),
      'Scenarios 3, 4, 5: No SMS sent for 4-days-away, Cancelled, or Paused payments'
    );

    // Scenario 16 (Privacy): Head does NOT receive SMS for MemberA's Home Loan
    const headLogsForA = await SmsNotificationLog.countDocuments({
      userId: head.user._id,
      referenceId: rec3Days._id,
    });
    assert(headLogsForA === 0, 'Scenario 16: Head of Family does not receive SMS for MemberA recurring payment');

    // Scenario 10: Running same scheduler twice prevents duplicate SMS
    dispatchedSms.length = 0;
    const recRun2 = await checkAndSendRecurringNotifications(null, { now: refNow, retryDelayMs: 1 });
    assert(recRun2.smsSent === 0 && dispatchedSms.length === 0, 'Scenario 10: Duplicate scheduler execution sends zero duplicate SMS');

    // ---------------------------------------------------------
    // SCENARIOS 6, 7, 8, 9, 14, 15, 16: BUDGET THRESHOLDS & ISOLATION
    // ---------------------------------------------------------
    // Create Shopping Monthly Budget (Rs. 10,000) for MemberA in Dec 2026
    const bgtResA = await request(
      'POST',
      '/api/planning/budgets',
      { category: 'Shopping', amount: 10000, period: 'monthly', month: 12, year: 2026 },
      memberA.token
    );
    assert(bgtResA.status === 201, 'MemberA monthly Shopping budget Rs. 10,000 created');
    const bgtAId = bgtResA.body.budget._id;

    // 6. Add Rs. 10,000 Shopping expense in Dec 2026 -> reaches exactly 100% -> budget_reached SMS
    dispatchedSms.length = 0;
    const tx10k = await request(
      'POST',
      '/api/transactions',
      { type: 'debit', amount: 10000, category: 'Shopping', title: 'Winter Shopping', date: '2026-12-10T10:00:00.000Z' },
      memberA.token
    );
    assert(tx10k.status === 201, 'Expense of Rs. 10,000 created');
    assert(
      dispatchedSms.length === 1 &&
        dispatchedSms[0].to === '+919876543211' &&
        dispatchedSms[0].notificationType === 'budget_reached' &&
        dispatchedSms[0].message.includes('100%') &&
        dispatchedSms[0].message.includes('10,000'),
      'Scenario 6: Exact 100% budget_reached SMS sent ONLY to MemberA'
    );

    // Confirm Head of Family received 0 SMS for MemberA's budget
    const headBudgetSmsCount = await SmsNotificationLog.countDocuments({
      userId: head.user._id,
      referenceId: bgtAId,
    });
    assert(headBudgetSmsCount === 0, 'Scenario 16: Head of Family received zero SMS for MemberA budget');

    // 7. Add Rs. 500 Shopping expense -> reaches 105% (Rs. 10,500) -> budget_exceeded SMS
    dispatchedSms.length = 0;
    const tx500 = await request(
      'POST',
      '/api/transactions',
      { type: 'debit', amount: 500, category: 'Shopping', title: 'Extra Shirt', date: '2026-12-11T10:00:00.000Z' },
      memberA.token
    );
    assert(tx500.status === 201, 'Expense pushing total to 105% (Rs. 10,500) created');
    assert(
      dispatchedSms.length === 1 &&
        dispatchedSms[0].notificationType === 'budget_exceeded' &&
        dispatchedSms[0].message.includes('exceeded') &&
        dispatchedSms[0].message.includes('10,500'),
      'Scenario 7: Budget exceeded (>100%) SMS sent at 105%'
    );

    // 8. Add Rs. 4,500 concurrent/repeated Shopping expenses -> reaches 150% (Rs. 15,000) -> NO duplicate exceeded SMS
    dispatchedSms.length = 0;
    await Promise.all([
      request(
        'POST',
        '/api/transactions',
        { type: 'debit', amount: 2500, category: 'Shopping', title: 'Shoes', date: '2026-12-11T11:00:00.000Z' },
        memberA.token
      ),
      request(
        'POST',
        '/api/transactions',
        { type: 'debit', amount: 2000, category: 'Shopping', title: 'Watch', date: '2026-12-11T11:05:00.000Z' },
        memberA.token
      ),
    ]);
    assert(dispatchedSms.length === 0, 'Scenario 8: Reaching 150% concurrently does NOT send duplicate budget_exceeded SMS');

    // 9. Edit & Delete expense -> budget calculation recalculates dynamically without sending duplicate SMS
    dispatchedSms.length = 0;
    const editRes = await request(
      'PUT',
      `/api/transactions/${tx10k.body.transaction._id}`,
      { amount: 4000 },
      memberA.token
    );
    assert(editRes.status === 200, 'Expense edited from 10,000 down to 4,000');
    const delRes = await request('DELETE', `/api/transactions/${tx500.body.transaction._id}`, null, memberA.token);
    assert(delRes.status === 200, 'Expense Rs. 500 deleted');

    const bgtCheck = await request('GET', '/api/planning/budgets?month=12&year=2026', null, memberA.token);
    const updatedShopBgt = (bgtCheck.body.budgets || []).find((b) => String(b._id) === String(bgtAId));
    assert(updatedShopBgt && updatedShopBgt.spent === 8500 && updatedShopBgt.remaining === 1500, 'Scenario 9: Budget recalculates to spent Rs. 8,500 & remaining Rs. 1,500 after edit/delete');
    assert(dispatchedSms.length === 0, 'Scenario 9: No spurious SMS sent on reduction below threshold');

    // 14. MemberB has separate Dining budget -> SMS goes to MemberB (+919876543212), not MemberA or Head
    dispatchedSms.length = 0;
    await request(
      'POST',
      '/api/planning/budgets',
      { category: 'Food & Dining', amount: 3000, period: 'monthly', month: 12, year: 2026 },
      memberB.token
    );
    await request(
      'POST',
      '/api/transactions',
      { type: 'debit', amount: 3000, category: 'Food & Dining', title: 'Dinner', date: '2026-12-12T10:00:00.000Z' },
      memberB.token
    );
    assert(
      dispatchedSms.length === 1 && dispatchedSms[0].to === '+919876543212' && dispatchedSms[0].notificationType === 'budget_reached',
      'Scenario 14: Budget SMS routed strictly to MemberB own verified mobile number'
    );

    // 15. Monthly budget reset -> Jan 2027 budget receives fresh SMS cleanly
    dispatchedSms.length = 0;
    await request(
      'POST',
      '/api/planning/budgets',
      { category: 'Shopping', amount: 10000, period: 'monthly', month: 1, year: 2027 },
      memberA.token
    );
    await request(
      'POST',
      '/api/transactions',
      { type: 'debit', amount: 10000, category: 'Shopping', title: 'Jan Shopping', date: '2027-01-05T10:00:00.000Z' },
      memberA.token
    );
    assert(
      dispatchedSms.length === 1 && dispatchedSms[0].to === '+919876543211' && dispatchedSms[0].notificationType === 'budget_reached',
      'Scenario 15: Next month budget period (Jan 2027) receives fresh 100% SMS notification'
    );

    // ---------------------------------------------------------
    // SCENARIOS 11 & 12: PREFERENCES DISABLED & UNVERIFIED MOBILE
    // ---------------------------------------------------------
    // 11. Disable SMS notifications via API
    const prefRes = await request(
      'PUT',
      '/api/profile/sms-preferences',
      { enabled: false },
      memberA.token
    );
    assert(prefRes.status === 200 && prefRes.body.smsPreferences.enabled === false, 'User disabled SMS notifications via API');

    dispatchedSms.length = 0;
    await request(
      'POST',
      '/api/planning/budgets',
      { category: 'Entertainment', amount: 1000, period: 'monthly', month: 12, year: 2026 },
      memberA.token
    );
    await request(
      'POST',
      '/api/transactions',
      { type: 'debit', amount: 1000, category: 'Entertainment', title: 'Movie', date: '2026-12-12T10:00:00.000Z' },
      memberA.token
    );
    assert(dispatchedSms.length === 0, 'Scenario 11: No SMS sent when user disables SMS notifications');

    // Re-enable for remaining tests
    await request('PUT', '/api/profile/sms-preferences', { enabled: true }, memberA.token);

    // 12. Unverified mobile number -> do NOT send SMS
    const unverifiedUser = await User.create({
      phoneNumber: '9876543299',
      name: 'UnverifiedUser',
      isPhoneVerified: false,
      phoneVerifiedAt: null,
      isOnboarded: true,
    });
    await RecurringPayment.create({
      user: unverifiedUser._id,
      title: 'Unverified Bill',
      paymentType: 'Electricity',
      dueDate: new Date('2026-12-12T06:00:00.000Z'),
      nextDueDate: new Date('2026-12-12T06:00:00.000Z'),
      recurrenceType: 'Monthly',
      amount: 1200,
      status: 'Active',
    });
    dispatchedSms.length = 0;
    await checkAndSendRecurringNotifications(unverifiedUser._id, { now: refNow, retryDelayMs: 1 });
    assert(dispatchedSms.length === 0, 'Scenario 12: SMS blocked for unverified mobile number');

    // ---------------------------------------------------------
    // SCENARIO 13: PROVIDER FAILURE, LOGGING & SAFE RETRY
    // ---------------------------------------------------------
    // 13a. Transient failure recovers on automatic retry within sendTransactionalSms
    dispatcherBehavior = 'transient_once';
    transientFailCount = 0;
    dispatchedSms.length = 0;
    await request(
      'POST',
      '/api/planning/budgets',
      { category: 'Utilities', amount: 2000, period: 'daily', dateKey: '2026-12-12' },
      memberA.token
    );
    await request(
      'POST',
      '/api/transactions',
      { type: 'debit', amount: 2000, category: 'Utilities', title: 'Water', date: '2026-12-12T08:00:00.000Z' },
      memberA.token
    );
    assert(
      dispatchedSms.length === 1 && dispatchedSms[0].notificationType === 'budget_reached',
      'Scenario 13a: Transient SMS failure automatically recovered on retry & sent once'
    );

    // 13b. Exhausted failure logs `status: failed`, then `retryFailedSmsNotifications()` recovers without creating duplicates
    dispatcherBehavior = 'always_fail';
    dispatchedSms.length = 0;
    const failRec = await RecurringPayment.create({
      user: memberB.user._id,
      familyId,
      title: 'Rent',
      paymentType: 'Rent',
      dueDate: new Date('2026-12-12T06:00:00.000Z'),
      nextDueDate: new Date('2026-12-12T06:00:00.000Z'),
      recurrenceType: 'Monthly',
      amount: 20000,
      status: 'Active',
    });
    await checkAndSendRecurringNotifications(memberB.user._id, { now: refNow, retryDelayMs: 1 });
    const failedLog = await SmsNotificationLog.findOne({ referenceId: failRec._id });
    assert(
      failedLog && failedLog.status === 'failed' && failedLog.attempts >= 3 && failedLog.failedAt,
      'Scenario 13b: Provider failure persisted as status="failed" with attempt count and failedAt'
    );

    // Recover gateway and run safe retry job
    dispatcherBehavior = 'success';
    dispatchedSms.length = 0;
    const retryRes = await retryFailedSmsNotifications({ retryDelayMs: 1 });
    assert(retryRes.succeeded >= 1 && dispatchedSms.length === 1, 'Scenario 13b: Failed SMS retried cleanly once gateway recovered');
    const logCountForRent = await SmsNotificationLog.countDocuments({ referenceId: failRec._id });
    const updatedRentLog = await SmsNotificationLog.findOne({ referenceId: failRec._id });
    assert(
      logCountForRent === 1 && updatedRentLog.status === 'sent' && updatedRentLog.providerMessageId,
      'Scenario 13b: Retry updated existing log doc (no duplicate rows) and recorded providerMessageId'
    );

    // ---------------------------------------------------------
    // BONUS CHECKS: MONTH-END / LEAP-YEAR DATES & SMS LOG API
    // ---------------------------------------------------------
    const leapFeb = computeNextDueDate(new Date(2024, 0, 31, 10, 0, 0), 'Monthly');
    assert(leapFeb.getFullYear() === 2024 && leapFeb.getMonth() === 1 && leapFeb.getDate() === 29, 'Leap year Jan 31 + Monthly -> Feb 29 2024');
    const nonLeapFeb = computeNextDueDate(new Date(2025, 0, 31, 10, 0, 0), 'Monthly');
    assert(nonLeapFeb.getFullYear() === 2025 && nonLeapFeb.getMonth() === 1 && nonLeapFeb.getDate() === 28, 'Non-leap year Jan 31 + Monthly -> Feb 28 2025');
    const leapYearly = computeNextDueDate(new Date(2024, 1, 29, 10, 0, 0), 'Yearly');
    assert(leapYearly.getFullYear() === 2025 && leapYearly.getMonth() === 1 && leapYearly.getDate() === 28, 'Leap Feb 29 + Yearly -> Feb 28 2025');

    // MemberA can read own SMS logs, Head cannot see MemberA's SMS logs via API
    const logsA = await request('GET', '/api/notifications/sms-logs', null, memberA.token);
    const logsHead = await request('GET', '/api/notifications/sms-logs', null, head.token);
    assert(logsA.status === 200 && logsA.body.logs.length > 0, 'GET /api/notifications/sms-logs returns MemberA own logs');
    assert(
      logsHead.status === 200 &&
        logsHead.body.logs.every((l) => l.phoneNumber === '+919876543210'),
      'Privacy: Head SMS log endpoint returns only Head phone logs'
    );

    // Secured Cron endpoint check
    process.env.CRON_SECRET = 'super_cron_secret_123';
    const unauthCron = await request('GET', '/api/notifications/cron/recurring');
    assert(unauthCron.status === 401, 'Cron endpoint rejects unauthorized request when CRON_SECRET is set');
    const authCron = await request('GET', '/api/notifications/cron/recurring', null, 'super_cron_secret_123');
    assert(authCron.status === 200 && authCron.body.success === true, 'Cron endpoint succeeds with valid CRON_SECRET');

    console.log(`\n🎉 ALL ${passedCount} AUTOMATED SMS NOTIFICATION ASSERTIONS PASSED WITH ZERO ERRORS!\n`);
  } finally {
    resetSmsDispatcher();
    if (server) server.close();
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  }
}

runTests().catch((err) => {
  console.error('❌ Test suite failed:', err);
  process.exit(1);
});

