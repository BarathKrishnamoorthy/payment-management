const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const {
  getWorkspaces,
  createFamilyWorkspace,
  updateFamilyWorkspace,
  leaveFamilyWorkspace,
  getFamilyDetails,
  inviteMember,
  updateMember,
  updateMemberStatus,
  respondToInvitation,
  removeMember,
  getFamilySummary,
  getMemberPayments,
  addMemberPayment,
} = require('../controllers/workspaceController');
const {
  sendInvitation,
  getFamilyInvitations,
  getMyInvitations,
  acceptInvitation,
  rejectInvitation,
  resendInvitation,
  cancelInvitation,
} = require('../controllers/invitationController');

router.use(protect);

router.get('/', getWorkspaces);
router.post('/family', createFamilyWorkspace);

// Recipient invitation routes
router.get('/invitations/my', getMyInvitations);
router.post('/invitations/:invitationId/accept', acceptInvitation);
router.post('/invitations/:invitationId/reject', rejectInvitation);

// Family details, editing, leaving & dashboard summary
router.get('/family/:workspaceId', getFamilyDetails);
router.put('/family/:workspaceId', updateFamilyWorkspace);
router.post('/family/:workspaceId/leave', leaveFamilyWorkspace);
router.get('/family/:workspaceId/summary', getFamilySummary);
router.get('/family/:workspaceId/dashboard', getFamilySummary);
router.get('/:workspaceId/summary', getFamilySummary);

// Family invitation management (Head of Family)
router.get('/family/:workspaceId/invitations', getFamilyInvitations);
router.post('/family/:workspaceId/invitations', sendInvitation);
router.post('/family/:workspaceId/invitations/:invitationId/resend', resendInvitation);
router.post('/family/:workspaceId/invitations/:invitationId/cancel', cancelInvitation);
router.delete('/family/:workspaceId/invitations/:invitationId', cancelInvitation);

// Legacy /members POST now routes through invitation workflow (never adds directly)
router.post('/family/:workspaceId/members', inviteMember);
router.post('/:workspaceId/members', inviteMember);

router.put('/family/:workspaceId/members/:memberId', updateMember);
router.put('/:workspaceId/members/:memberId', updateMember);

router.patch('/family/:workspaceId/members/:memberId/status', updateMemberStatus);
router.post('/family/:workspaceId/invitation/respond', respondToInvitation);

router.delete('/family/:workspaceId/members/:memberId', removeMember);
router.delete('/:workspaceId/members/:memberId', removeMember);

// Member payments (read-only for Head of Family; write only for self)
router.get('/family/:workspaceId/members/:memberId/payments', getMemberPayments);
router.get('/:workspaceId/members/:memberId/payments', getMemberPayments);

router.post('/family/:workspaceId/members/:memberId/payments', addMemberPayment);
router.post('/:workspaceId/members/:memberId/payments', addMemberPayment);

module.exports = router;
