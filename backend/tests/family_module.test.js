const http = require('http');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let mongoServer;
let app;
let server;
let port;

function request(method, reqPath, data = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(`http://127.0.0.1:${port}${reqPath}`);
    const options = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: {
        'Content-Type': 'application/json',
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
  console.log(`  ✓ ${message}`);
}

async function loginPhone(phoneNumber, name, email = '') {
  const sendRes = await request('POST', '/api/auth/send-otp', { phoneNumber });
  assert(sendRes.status === 200 && sendRes.body.success, `OTP sent for ${phoneNumber}`);
  const verRes = await request('POST', '/api/auth/verify-otp', {
    phoneNumber,
    otp: sendRes.body.otp || '123456',
  });
  assert(verRes.status === 200 && verRes.body.token, `Verified OTP for ${phoneNumber}`);
  const token = verRes.body.token;
  await request('POST', '/api/onboarding/complete', { name, bankName: 'HDFC', accountNumber: '1234' }, token);
  if (email) {
    await request('PUT', '/api/profile', { email }, token);
  }
  return { token, userId: verRes.body.user._id };
}

async function runTests() {
  console.log('\n=======================================================================');
  console.log(' ERM - INVITATION WORKFLOW & FAMILY OVERSIGHT COMPREHENSIVE TEST SUITE');
  console.log('=======================================================================\n');

  mongoServer = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongoServer.getUri();
  process.env.JWT_SECRET = 'test_secret_key_erm_2026';
  process.env.VERCEL = '1';

  app = require('../src/server');
  const { connectDB } = require('../src/config/db');
  await connectDB();

  await new Promise((resolve) => {
    server = app.listen(0, () => {
      port = server.address().port;
      console.log(`[Test Server] Listening on port ${port}`);
      resolve();
    });
  });

  const FamilyMember = require('../src/models/FamilyMember');
  const FamilyInvitation = require('../src/models/FamilyInvitation');
  const User = require('../src/models/User');
  await FamilyMember.syncIndexes();
  await FamilyInvitation.syncIndexes();

  // =========================================================================
  // SETUP USERS
  // =========================================================================
  console.log('\n--- Setup: Registering Users ---');
  const headA = await loginPhone('9100000001', 'Head A (Arjun)', 'arjun@familya.com');
  const memA1 = await loginPhone('9100000002', 'Member A1 (Priya)', 'priya@familya.com');
  const memA2 = await loginPhone('9100000003', 'Member A2 (Rohan)');
  const rejecter = await loginPhone('9100000005', 'Rejecter (Karan)');
  const headB = await loginPhone('9200000001', 'Head B (Vikram)');
  const memB1 = await loginPhone('9200000002', 'Member B1 (Sneha)');

  // =========================================================================
  // INVITATION WORKFLOW TESTS (SCENARIOS 1 - 15)
  // =========================================================================
  console.log('\n--- Invitation Workflow Tests ---');

  const createFamA = await request('POST', '/api/workspaces/family', { name: 'Family A Household' }, headA.token);
  assert(createFamA.status === 201 && createFamA.body.success, 'Head A created Family A');
  const familyAId = createFamA.body.workspace._id;

  // 1. Head A sends invitation to Member A1 (NOT added directly!)
  const invA1Res = await request('POST', `/api/workspaces/family/${familyAId}/invitations`, {
    fullName: 'Priya A',
    recipientMobile: '9100000002',
    recipientEmail: 'priya@familya.com',
    relationship: 'Spouse',
    message: 'Welcome to our family ledger',
  }, headA.token);
  assert(invA1Res.status === 201 && invA1Res.body.invitation.status === 'pending', '1. Head A sent invitation (status=pending)');
  assert(!invA1Res.body.invitation.invitationToken, 'Security: invitationToken is NOT exposed in API response');
  const invA1Id = invA1Res.body.invitation._id;

  // Verify legacy POST /members also routes to invitation (never adds directly)
  const legacyInvA2Res = await request('POST', `/api/workspaces/family/${familyAId}/members`, {
    fullName: 'Rohan A',
    mobileNumber: '9100000003',
    relationship: 'Son',
  }, headA.token);
  assert(legacyInvA2Res.status === 201 && legacyInvA2Res.body.invitation.status === 'pending', 'Legacy /members route creates pending invitation (never adds directly)');
  const invA2Id = legacyInvA2Res.body.invitation._id;

  // 2. Duplicate pending invitation is prevented
  const dupInvRes = await request('POST', `/api/workspaces/family/${familyAId}/invitations`, {
    fullName: 'Priya Dup',
    recipientMobile: '9100000002',
    relationship: 'Spouse',
  }, headA.token);
  assert(dupInvRes.status === 400, '10. Duplicate pending invitation prevented (400)');

  // 3. Pending invitation does NOT appear as active member
  const famDetailsBeforeAccept = await request('GET', `/api/workspaces/family/${familyAId}`, null, headA.token);
  assert(
    famDetailsBeforeAccept.status === 200 && famDetailsBeforeAccept.body.members.length === 1,
    '3. Pending invitations do NOT appear as active members (only Head A present)'
  );

  // 4. Invitation delivered to intended user via Notifications & My Invitations
  const a1Notifs = await request('GET', '/api/notifications', null, memA1.token);
  const a1InvNotif = a1Notifs.body.notifications.find((n) => n.type === 'family_invitation' && String(n.metadata?.invitationId) === String(invA1Id));
  assert(Boolean(a1InvNotif) && a1InvNotif.title === 'Family Invitation Received', '2. Invited member received "Family Invitation Received" notification');
  assert(a1InvNotif.metadata.status === 'pending' && a1InvNotif.metadata.familyName === 'Family A Household', 'Notification includes live pending status & family details');

  // 5. Another user CANNOT accept Member A1's invitation
  const stealInvRes = await request('POST', `/api/workspaces/invitations/${invA1Id}/accept`, {}, rejecter.token);
  assert(stealInvRes.status === 403, '12. Another user REJECTED (403) accepting someone else’s invitation');

  // 6. Member A1 accepts invitation -> becomes active Normal Family Member -> Head A notified
  const acceptA1 = await request('POST', `/api/workspaces/invitations/${invA1Id}/accept`, {}, memA1.token);
  assert(acceptA1.status === 200 && acceptA1.body.member.role === 'family_member' && acceptA1.body.member.status === 'active', '4/7. Invited user accepted -> assigned Normal Family Member (active)');

  const famDetailsAfterAccept = await request('GET', `/api/workspaces/family/${familyAId}`, null, headA.token);
  const activePriya = famDetailsAfterAccept.body.members.find((m) => String(m.userId) === String(memA1.userId));
  assert(Boolean(activePriya) && activePriya.relationship === 'Spouse', '5. Accepted member appears in active Family Member listing with saved relationship');

  const headNotifsAfterAccept = await request('GET', '/api/notifications', null, headA.token);
  assert(headNotifsAfterAccept.body.notifications.some((n) => n.type === 'family_invitation_accepted'), '6. Head of Family received acceptance notification');

  // Cannot invite already-active member
  const invActiveDup = await request('POST', `/api/workspaces/family/${familyAId}/invitations`, {
    recipientMobile: '9100000002',
    relationship: 'Spouse',
  }, headA.token);
  assert(invActiveDup.status === 400, 'Inviting already active member rejected (400)');

  // Accept Member A2 too
  const acceptA2 = await request('POST', `/api/workspaces/invitations/${invA2Id}/accept`, {}, memA2.token);
  assert(acceptA2.status === 200, 'Member A2 accepted invitation');

  // 7. Reject invitation workflow & Head notification
  const invRejRes = await request('POST', `/api/workspaces/family/${familyAId}/invitations`, {
    fullName: 'Karan',
    recipientMobile: '9100000005',
    relationship: 'Brother',
  }, headA.token);
  const invRejId = invRejRes.body.invitation._id;
  const rejAction = await request('POST', `/api/workspaces/invitations/${invRejId}/reject`, {}, rejecter.token);
  assert(rejAction.status === 200 && rejAction.body.invitation.status === 'rejected', '7. Invited user rejected invitation');

  const famAfterReject = await request('GET', `/api/workspaces/family/${familyAId}`, null, headA.token);
  assert(!famAfterReject.body.members.some((m) => String(m.userId) === String(rejecter.userId)), 'Rejected user did NOT become a family member');

  const headNotifsAfterReject = await request('GET', '/api/notifications', null, headA.token);
  assert(headNotifsAfterReject.body.notifications.some((n) => n.type === 'family_invitation_rejected'), '8. Head of Family received rejection notification');

  // 8. Expired invitation cannot be accepted -> Resend revives it
  const invExpRes = await request('POST', `/api/workspaces/family/${familyAId}/invitations`, {
    fullName: 'Expired Guest',
    recipientMobile: '9100000006',
    relationship: 'Other',
    expiresInHours: -1, // already expired
  }, headA.token);
  const invExpId = invExpRes.body.invitation._id;
  const lateUser = await loginPhone('9100000006', 'Expired Guest');
  const acceptExp = await request('POST', `/api/workspaces/invitations/${invExpId}/accept`, {}, lateUser.token);
  assert(acceptExp.status === 400, '9. Expired invitation CANNOT be accepted (400)');

  const resendExp = await request('POST', `/api/workspaces/family/${familyAId}/invitations/${invExpId}/resend`, {}, headA.token);
  assert(resendExp.status === 200 && resendExp.body.invitation.status === 'pending', 'Head A resent expired invitation -> revived to pending');

  // 9. Cancel invitation -> cannot be accepted
  const cancelRes = await request('POST', `/api/workspaces/family/${familyAId}/invitations/${invExpId}/cancel`, {}, headA.token);
  assert(cancelRes.status === 200 && cancelRes.body.invitation.status === 'cancelled', 'Head A cancelled pending invitation');
  const acceptCancelled = await request('POST', `/api/workspaces/invitations/${invExpId}/accept`, {}, lateUser.token);
  assert(acceptCancelled.status === 400, '11. Cancelled invitation CANNOT be accepted (400)');

  // 10. Pre-registration invitation auto-links on subsequent OTP registration
  const preRegInv = await request('POST', `/api/workspaces/family/${familyAId}/invitations`, {
    fullName: 'Future User',
    recipientMobile: '9100000007',
    relationship: 'Mother',
  }, headA.token);
  assert(preRegInv.status === 201 && preRegInv.body.invitation.invitedUserId === null, 'Pre-registration invitation created with invitedUserId=null');

  const futureUser = await loginPhone('9100000007', 'Future Mother');
  const futureMyInvs = await request('GET', '/api/workspaces/invitations/my', null, futureUser.token);
  assert(futureMyInvs.body.invitations.some((i) => String(i._id) === String(preRegInv.body.invitation._id)), '14. Newly registered user automatically linked to pending invitation');
  const futureNotifs = await request('GET', '/api/notifications', null, futureUser.token);
  assert(futureNotifs.body.notifications.some((n) => n.type === 'family_invitation'), 'Newly registered user received invitation notification upon login');

  // =========================================================================
  // FINANCIAL VISIBILITY, READ-ONLY ENFORCEMENT & ISOLATION TESTS
  // =========================================================================
  console.log('\n--- Financial Oversight, Read-Only & Isolation Tests ---');

  const a1Inc = await request('POST', '/api/transactions', {
    type: 'credit',
    amount: 60000,
    category: 'Salary',
    title: 'Priya Salary',
    paymentMethod: 'Bank Transfer',
  }, memA1.token);
  const a1IncId = a1Inc.body.transaction._id;

  const a1Exp = await request('POST', '/api/transactions', {
    type: 'debit',
    amount: 8000,
    category: 'Food & Dining',
    title: 'Priya Groceries',
  }, memA1.token);
  const a1ExpId = a1Exp.body.transaction._id;

  const a1Rec = await request('POST', '/api/recurring', {
    title: 'Priya Insurance',
    paymentType: 'Insurance',
    recurrenceType: 'Weekly',
    dueDate: new Date(Date.now() + 2 * 86400000).toISOString().split('T')[0],
    amount: 2500,
  }, memA1.token);
  const a1RecId = a1Rec.body.recurring._id;

  const a1Bgt = await request('POST', '/api/planning/budgets', {
    name: 'Priya Dining Limit',
    category: 'Food & Dining',
    amount: 15000,
    period: 'monthly',
  }, memA1.token);
  const a1BgtId = a1Bgt.body.budget._id;

  await request('POST', '/api/transactions', { type: 'debit', amount: 3000, category: 'Education', title: 'Rohan Books' }, memA2.token);
  await request('POST', '/api/transactions', { type: 'credit', amount: 100000, category: 'Salary', title: 'Arjun Salary' }, headA.token);
  await request('POST', '/api/transactions', { type: 'debit', amount: 20000, category: 'Rent', title: 'House Rent' }, headA.token);
  await request('POST', '/api/recurring', { title: 'Home Loan', paymentType: 'Home Loan', recurrenceType: 'Monthly', dueDate: new Date().toISOString().split('T')[0], amount: 25000 }, headA.token);
  await request('POST', '/api/planning/budgets', { category: 'Rent', amount: 25000, period: 'monthly' }, headA.token);

  const famDashA = await request('GET', `/api/workspaces/family/${familyAId}/summary?timeframe=month`, null, headA.token);
  assert(famDashA.status === 200 && famDashA.body.cards.totalFamilyIncome === 160000, 'Head A dashboard totalFamilyIncome === 160,000');
  assert(famDashA.body.cards.totalFamilyExpenses === 31000, 'Head A dashboard totalFamilyExpenses === 31,000');
  assert(famDashA.body.cards.totalFamilyMembers === 3, 'Head A dashboard shows 3 active members (Head + A1 + A2; pending/rejected excluded)');

  // Head A Read-Only Restrictions
  assert((await request('PUT', `/api/transactions/${a1IncId}`, { amount: 99999 }, headA.token)).status === 403, 'Head A REJECTED (403) editing Member A1 income');
  assert((await request('DELETE', `/api/transactions/${a1ExpId}`, null, headA.token)).status === 403, 'Head A REJECTED (403) deleting Member A1 expense');
  assert((await request('PUT', `/api/recurring/${a1RecId}`, { amount: 999 }, headA.token)).status === 403, 'Head A REJECTED (403) modifying Member A1 recurring');
  assert((await request('POST', `/api/recurring/${a1RecId}/pay`, {}, headA.token)).status === 403, 'Head A REJECTED (403) paying Member A1 recurring');
  assert((await request('PUT', `/api/planning/budgets/${a1BgtId}`, { amount: 99999 }, headA.token)).status === 403, 'Head A REJECTED (403) modifying Member A1 budget');
  assert((await request('DELETE', `/api/planning/budgets/${a1BgtId}`, null, headA.token)).status === 403, 'Head A REJECTED (403) deleting Member A1 budget');

  // Normal Member Privacy & Restrictions
  assert((await request('GET', `/api/workspaces/family/${familyAId}/summary`, null, memA1.token)).status === 403, 'Normal Member A1 REJECTED (403) accessing Family Dashboard');
  assert((await request('GET', `/api/transactions?scope=family&familyId=${familyAId}`, null, memA1.token)).status === 403, 'Normal Member A1 REJECTED (403) accessing all family transactions');
  assert((await request('GET', `/api/reports/family?familyId=${familyAId}`, null, memA1.token)).status === 403, 'Normal Member A1 REJECTED (403) accessing consolidated family reports');
  assert((await request('POST', `/api/workspaces/family/${familyAId}/invitations`, { recipientMobile: '9199999999', relationship: 'Other' }, memA1.token)).status === 403, 'Normal Member A1 REJECTED (403) sending invitations');

  // Family Isolation (Family B)
  const createFamB = await request('POST', '/api/workspaces/family', { name: 'Family B' }, headB.token);
  const familyBId = createFamB.body.workspace._id;
  const invB1 = await request('POST', `/api/workspaces/family/${familyBId}/invitations`, { recipientMobile: '9200000002', relationship: 'Spouse' }, headB.token);
  await request('POST', `/api/workspaces/invitations/${invB1.body.invitation._id}/accept`, {}, memB1.token);

  assert((await request('GET', `/api/workspaces/family/${familyBId}/summary`, null, headA.token)).status === 403, 'Cross-family access REJECTED (403)');
  assert((await request('GET', `/api/workspaces/family/${familyBId}/invitations`, null, headA.token)).status === 403, 'Cross-family invitations access REJECTED (403)');

  // Deactivate & Remove Member preserve historical records
  const priyaMemId = activePriya._id;
  await request('PATCH', `/api/workspaces/family/${familyAId}/members/${priyaMemId}/status`, { status: 'inactive' }, headA.token);
  const dashAfterDeact = await request('GET', `/api/workspaces/family/${familyAId}/summary?timeframe=month`, null, headA.token);
  assert(dashAfterDeact.body.cards.totalFamilyIncome === 160000 && dashAfterDeact.body.cards.totalFamilyMembers === 2, 'Deactivated member history preserved & active count decremented');

  // Deleted user token check
  await User.deleteOne({ _id: memA2.userId });
  assert((await request('GET', '/api/transactions', null, memA2.token)).status === 401, 'Deleted user token REJECTED (401)');

  console.log('\n=======================================================================');
  console.log(` ALL ${passedCount} INVITATION & FAMILY MODULE ASSERTIONS PASSED WITH ZERO ERRORS!`);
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
