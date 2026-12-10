const crypto = require('crypto');
const mongoose = require('mongoose');
const FamilyInvitation = require('../models/FamilyInvitation');
const FamilyMember = require('../models/FamilyMember');
const Workspace = require('../models/Workspace');
const User = require('../models/User');
const Notification = require('../models/Notification');
const {
  cleanPhoneNumber,
  isValidMobile,
  isValidEmail,
  resolveFamilyContext,
  createFamilyNotification,
} = require('../utils/familyAuth');

const isDbReady = () => mongoose.connection.readyState === 1;
const DEFAULT_EXPIRY_DAYS = Number(process.env.INVITATION_EXPIRY_DAYS) || 7;

const generateInvitationToken = () => crypto.randomBytes(32).toString('hex');

const sanitizeInvitation = (inv, extra = {}) => {
  const obj = inv.toObject ? inv.toObject() : { ...inv };
  delete obj.invitationToken;
  const familyPop = obj.familyId && typeof obj.familyId === 'object' && obj.familyId.name ? obj.familyId : null;
  const inviterPop = obj.invitedBy && typeof obj.invitedBy === 'object' && obj.invitedBy.name !== undefined ? obj.invitedBy : null;

  return {
    _id: obj._id,
    id: obj._id,
    familyId: familyPop ? familyPop._id : obj.familyId,
    familyName: extra.familyName || (familyPop ? familyPop.name : ''),
    invitedBy: inviterPop ? inviterPop._id : obj.invitedBy,
    invitedByName: extra.invitedByName || (inviterPop ? inviterPop.name || 'Head of Family' : 'Head of Family'),
    invitedUserId: obj.invitedUserId || null,
    recipientName: obj.recipientName || '',
    recipientEmail: obj.recipientEmail || '',
    recipientMobile: obj.recipientMobile || '',
    relationship: obj.relationship || 'Other',
    message: obj.message || '',
    status: obj.status,
    expiresAt: obj.expiresAt,
    acceptedAt: obj.acceptedAt || null,
    rejectedAt: obj.rejectedAt || null,
    cancelledAt: obj.cancelledAt || null,
    resendCount: obj.resendCount || 0,
    lastSentAt: obj.lastSentAt || obj.createdAt,
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt,
  };
};

const expireStaleInvitations = async (filter = {}) => {
  if (!isDbReady()) return;
  const now = new Date();
  const expiredDocs = await FamilyInvitation.find({
    ...filter,
    status: 'pending',
    expiresAt: { $lte: now },
  }).select('_id');

  if (expiredDocs.length > 0) {
    const ids = expiredDocs.map((d) => d._id);
    await FamilyInvitation.updateMany({ _id: { $in: ids } }, { $set: { status: 'expired' } });
    await Notification.updateMany(
      { invitationId: { $in: ids }, type: 'family_invitation' },
      { $set: { 'metadata.status': 'expired' } }
    );
  }
};

const isInvitationRecipient = (inv, user) => {
  const userId = String(user._id || '');
  const cleanPhone = cleanPhoneNumber(user.phoneNumber);
  const userEmail = user.email ? String(user.email).trim().toLowerCase() : '';

  if (inv.invitedUserId && String(inv.invitedUserId) === userId) return true;
  if (cleanPhone && inv.recipientMobile && inv.recipientMobile === cleanPhone) return true;
  if (userEmail && inv.recipientEmail && inv.recipientEmail.toLowerCase() === userEmail) return true;
  return false;
};

const sendInvitationNotification = async ({ inv, family, headUser }) => {
  if (!inv.invitedUserId) return null;
  const headName = headUser?.name && headUser.name !== 'Customer' ? headUser.name : 'Head of Family';

  return createFamilyNotification({
    userId: inv.invitedUserId,
    familyId: family._id,
    invitationId: inv._id,
    relatedId: inv._id,
    title: 'Family Invitation Received',
    message: `You have received an invitation to join ${family.name} from ${headName}.`,
    type: 'family_invitation',
    metadata: {
      invitationId: String(inv._id),
      familyId: String(family._id),
      familyName: family.name,
      invitedByName: headName,
      relationship: inv.relationship,
      invitationDate: inv.createdAt || new Date(),
      expiresAt: inv.expiresAt,
      status: 'pending',
      message: inv.message || '',
    },
  });
};

// POST /api/workspaces/family/:workspaceId/invitations (and /members)
const sendInvitation = async (req, res) => {
  try {
    if (!isDbReady()) {
      return res.status(503).json({ success: false, message: 'Database connection required for family invitations.' });
    }

    const workspaceId = req.params.workspaceId || req.body.familyId;
    const {
      fullName,
      recipientName,
      name,
      email,
      recipientEmail,
      mobileNumber,
      phoneNumber,
      recipientMobile,
      relationship = 'Other',
      message = '',
      expiresInHours,
    } = req.body;

    const ctx = await resolveFamilyContext(req.user, workspaceId);
    if (!ctx.authorized) {
      return res.status(ctx.status).json({ success: false, message: ctx.message });
    }
    if (!ctx.workspace) {
      return res.status(404).json({ success: false, message: 'Family workspace not found.' });
    }
    if (!ctx.isHead) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Only the Head of Family can send family invitations.',
      });
    }

    const rawPhone = recipientMobile || mobileNumber || phoneNumber || '';
    const rawEmail = (recipientEmail || email || '').trim().toLowerCase();
    const cleanName = (fullName || recipientName || name || '').trim();

    if (!rawPhone && !rawEmail) {
      return res.status(400).json({
        success: false,
        message: 'Please provide the recipient’s registered email address or 10-digit mobile number.',
      });
    }

    let cleanMobile = '';
    if (rawPhone) {
      if (!isValidMobile(rawPhone)) {
        return res.status(400).json({ success: false, message: 'Please provide a valid 10-digit mobile number.' });
      }
      cleanMobile = cleanPhoneNumber(rawPhone);
    }

    if (rawEmail && !isValidEmail(rawEmail)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address.' });
    }

    // Prevent self-invitation
    const myPhone = cleanPhoneNumber(req.user.phoneNumber);
    const myEmail = req.user.email ? req.user.email.trim().toLowerCase() : '';
    if ((cleanMobile && cleanMobile === myPhone) || (rawEmail && myEmail && rawEmail === myEmail)) {
      return res.status(400).json({ success: false, message: 'You cannot send an invitation to yourself.' });
    }

    // Find recipient User if already registered
    const userSearchClauses = [];
    if (cleanMobile) userSearchClauses.push({ phoneNumber: cleanMobile });
    if (rawEmail) userSearchClauses.push({ email: rawEmail });
    const matchedUser = await User.findOne({ $or: userSearchClauses }).select('_id name phoneNumber email');

    // Check if already an active member of this family
    const memberCheckClauses = [];
    if (matchedUser) memberCheckClauses.push({ userId: matchedUser._id });
    if (cleanMobile) memberCheckClauses.push({ mobileNumber: cleanMobile });
    if (rawEmail) memberCheckClauses.push({ email: rawEmail });

    const existingActiveMember = await FamilyMember.findOne({
      familyId: ctx.workspace._id,
      status: 'active',
      $or: memberCheckClauses,
    });
    if (existingActiveMember) {
      return res.status(400).json({
        success: false,
        message: 'This person is already an active member of this family.',
      });
    }

    // Expire stale invitations before checking duplicates
    await expireStaleInvitations({ familyId: ctx.workspace._id });

    // Prevent duplicate pending invitation for same family & recipient
    const dupInvClauses = [];
    if (cleanMobile) dupInvClauses.push({ recipientMobile: cleanMobile });
    if (rawEmail) dupInvClauses.push({ recipientEmail: rawEmail });
    if (matchedUser) dupInvClauses.push({ invitedUserId: matchedUser._id });

    const existingPending = await FamilyInvitation.findOne({
      familyId: ctx.workspace._id,
      status: 'pending',
      $or: dupInvClauses,
    });

    if (existingPending) {
      return res.status(400).json({
        success: false,
        message: 'A pending invitation already exists for this recipient. You can resend or cancel it instead.',
      });
    }

    const expiryMs = expiresInHours !== undefined
      ? Number(expiresInHours) * 3600 * 1000
      : DEFAULT_EXPIRY_DAYS * 24 * 3600 * 1000;
    const expiresAt = new Date(Date.now() + expiryMs);

    const invitation = await FamilyInvitation.create({
      familyId: ctx.workspace._id,
      invitedBy: req.user._id,
      invitedUserId: matchedUser ? matchedUser._id : null,
      recipientName: cleanName || matchedUser?.name || '',
      recipientEmail: rawEmail || (matchedUser?.email ? matchedUser.email.toLowerCase() : ''),
      recipientMobile: cleanMobile || (matchedUser?.phoneNumber ? cleanPhoneNumber(matchedUser.phoneNumber) : ''),
      relationship: relationship ? relationship.trim() : 'Other',
      message: message ? message.trim() : '',
      invitationToken: generateInvitationToken(),
      status: 'pending',
      expiresAt,
      lastSentAt: new Date(),
    });

    await sendInvitationNotification({
      inv: invitation,
      family: ctx.workspace,
      headUser: req.user,
    });

    const headName = req.user.name || 'Head of Family';
    res.status(201).json({
      success: true,
      message: matchedUser
        ? `Invitation sent to ${cleanName || matchedUser.name || cleanMobile || rawEmail}. They will appear as an active member once they accept.`
        : `Invitation created for ${cleanName || cleanMobile || rawEmail}. It will appear in their notifications when they register and log in.`,
      invitation: sanitizeInvitation(invitation, {
        familyName: ctx.workspace.name,
        invitedByName: headName,
      }),
    });
  } catch (err) {
    console.error('[Invitation] sendInvitation error:', err);
    res.status(500).json({ success: false, message: 'Failed to send invitation: ' + err.message });
  }
};

// GET /api/workspaces/family/:workspaceId/invitations (Head of Family only)
const getFamilyInvitations = async (req, res) => {
  try {
    if (!isDbReady()) {
      return res.status(200).json({ success: true, invitations: [], counts: {} });
    }

    const { workspaceId } = req.params;
    const ctx = await resolveFamilyContext(req.user, workspaceId);
    if (!ctx.authorized) {
      return res.status(ctx.status).json({ success: false, message: ctx.message });
    }
    if (!ctx.isHead) {
      return res.status(403).json({ success: false, message: 'Only Head of Family can manage family invitations.' });
    }

    await expireStaleInvitations({ familyId: ctx.workspace._id });

    const { status } = req.query;
    const query = { familyId: ctx.workspace._id };
    if (status && ['pending', 'accepted', 'rejected', 'expired', 'cancelled'].includes(status)) {
      query.status = status;
    }

    const docs = await FamilyInvitation.find(query)
      .populate('invitedBy', 'name phoneNumber')
      .sort({ createdAt: -1 });

    const invitations = docs.map((d) => sanitizeInvitation(d, { familyName: ctx.workspace.name }));

    const allDocs = status ? await FamilyInvitation.find({ familyId: ctx.workspace._id }).select('status') : docs;
    const counts = {
      pending: allDocs.filter((i) => i.status === 'pending').length,
      accepted: allDocs.filter((i) => i.status === 'accepted').length,
      rejected: allDocs.filter((i) => i.status === 'rejected').length,
      expired: allDocs.filter((i) => i.status === 'expired').length,
      cancelled: allDocs.filter((i) => i.status === 'cancelled').length,
    };

    res.status(200).json({ success: true, invitations, counts });
  } catch (err) {
    console.error('[Invitation] getFamilyInvitations error:', err);
    res.status(500).json({ success: false, message: 'Failed to fetch family invitations.' });
  }
};

// GET /api/workspaces/invitations/my
const getMyInvitations = async (req, res) => {
  try {
    if (!isDbReady()) {
      return res.status(200).json({ success: true, invitations: [] });
    }

    const cleanPhone = cleanPhoneNumber(req.user.phoneNumber);
    const cleanEmail = req.user.email ? String(req.user.email).trim().toLowerCase() : '';

    const matchClauses = [{ invitedUserId: req.user._id }];
    if (cleanPhone) matchClauses.push({ recipientMobile: cleanPhone });
    if (cleanEmail) matchClauses.push({ recipientEmail: cleanEmail });

    await expireStaleInvitations({ $or: matchClauses });

    const docs = await FamilyInvitation.find({ $or: matchClauses })
      .populate('familyId', 'name')
      .populate('invitedBy', 'name phoneNumber')
      .sort({ createdAt: -1 });

    const invitations = docs.map((d) => sanitizeInvitation(d));
    res.status(200).json({ success: true, invitations });
  } catch (err) {
    console.error('[Invitation] getMyInvitations error:', err);
    res.status(500).json({ success: false, message: 'Failed to fetch your invitations.' });
  }
};

// POST /api/workspaces/invitations/:invitationId/accept
const acceptInvitation = async (req, res) => {
  try {
    if (!isDbReady()) {
      return res.status(503).json({ success: false, message: 'Database connection required.' });
    }

    const { invitationId } = req.params;
    if (!mongoose.isValidObjectId(invitationId)) {
      return res.status(400).json({ success: false, message: 'Invalid invitation ID.' });
    }

    const inv = await FamilyInvitation.findById(invitationId);
    if (!inv) {
      return res.status(404).json({ success: false, message: 'Invitation not found.' });
    }

    if (!isInvitationRecipient(inv, req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You are not authorized to accept another user’s invitation.',
      });
    }

    if (inv.status === 'cancelled') {
      return res.status(400).json({ success: false, message: 'This invitation has been cancelled and can no longer be accepted.' });
    }
    if (inv.status === 'rejected') {
      return res.status(400).json({ success: false, message: 'This invitation was previously rejected.' });
    }
    if (inv.status === 'accepted') {
      return res.status(400).json({ success: false, message: 'This invitation has already been accepted.' });
    }
    if (inv.status === 'expired' || new Date() > new Date(inv.expiresAt)) {
      inv.status = 'expired';
      await inv.save();
      await Notification.updateMany(
        { invitationId: inv._id, type: 'family_invitation' },
        { $set: { 'metadata.status': 'expired' } }
      );
      return res.status(400).json({ success: false, message: 'This invitation has expired.' });
    }

    const family = await Workspace.findOne({ _id: inv.familyId, type: 'family', status: 'active' });
    if (!family) {
      return res.status(404).json({ success: false, message: 'Family group no longer exists.' });
    }

    const cleanPhone = cleanPhoneNumber(req.user.phoneNumber) || inv.recipientMobile || String(req.user._id).slice(-10);
    const memberEmail = (req.user.email || inv.recipientEmail || '').trim().toLowerCase();
    const memberName = (req.user.name && req.user.name !== 'Customer' ? req.user.name : inv.recipientName) || 'Family Member';

    // Check if already an active member
    const alreadyActive = await FamilyMember.findOne({
      familyId: family._id,
      status: 'active',
      $or: [
        { userId: req.user._id },
        ...(cleanPhone ? [{ mobileNumber: cleanPhone }] : []),
      ],
    });
    if (alreadyActive) {
      return res.status(400).json({ success: false, message: 'You are already an active member of this family.' });
    }

    // Create or reactivate FamilyMember with Normal Family Member role
    let member = await FamilyMember.findOne({
      familyId: family._id,
      $or: [
        { userId: req.user._id },
        ...(cleanPhone ? [{ mobileNumber: cleanPhone }] : []),
      ],
    });

    if (member) {
      member.userId = req.user._id;
      member.fullName = memberName;
      member.email = memberEmail;
      member.mobileNumber = cleanPhone;
      member.relationship = inv.relationship || 'Family Member';
      member.profileImage = req.user.avatar || member.profileImage || '';
      member.role = 'family_member'; // Always Normal Family Member upon invitation acceptance
      member.status = 'active';
      member.joinedAt = new Date();
      member.deactivatedAt = null;
      await member.save();
    } else {
      member = await FamilyMember.create({
        familyId: family._id,
        userId: req.user._id,
        fullName: memberName,
        email: memberEmail,
        mobileNumber: cleanPhone,
        relationship: inv.relationship || 'Family Member',
        profileImage: req.user.avatar || '',
        role: 'family_member',
        status: 'active',
        invitedBy: inv.invitedBy,
        joinedAt: new Date(),
      });
    }

    // Sync to Workspace.members
    const existingSub = family.members.id(member._id) || family.members.find((m) => String(m._id) === String(member._id));
    if (existingSub) {
      existingSub.user = req.user._id;
      existingSub.name = member.fullName;
      existingSub.phoneNumber = member.mobileNumber;
      existingSub.email = member.email;
      existingSub.relationship = member.relationship;
      existingSub.role = 'family_member';
      existingSub.status = 'active';
      existingSub.joinedAt = member.joinedAt;
    } else {
      family.members.push({
        _id: member._id,
        user: req.user._id,
        phoneNumber: member.mobileNumber,
        name: member.fullName,
        email: member.email,
        profileImage: member.profileImage,
        relationship: member.relationship,
        role: 'family_member',
        status: 'active',
        invitedBy: inv.invitedBy,
        joinedAt: member.joinedAt,
      });
    }
    await family.save();

    // Update invitation
    inv.status = 'accepted';
    inv.acceptedAt = new Date();
    inv.invitedUserId = req.user._id;
    await inv.save();

    // Update recipient's notification metadata & mark read
    await Notification.updateMany(
      { invitationId: inv._id, type: 'family_invitation' },
      { $set: { isRead: true, 'metadata.status': 'accepted' } }
    );

    // Notify Head of Family
    await createFamilyNotification({
      userId: family.owner,
      familyId: family._id,
      invitationId: inv._id,
      relatedId: member._id,
      title: 'Family Invitation Accepted',
      message: `${member.fullName} accepted your invitation to join ${family.name}.`,
      type: 'family_invitation_accepted',
      metadata: {
        invitationId: String(inv._id),
        familyId: String(family._id),
        familyName: family.name,
        memberName: member.fullName,
        relationship: member.relationship,
        status: 'accepted',
      },
    });

    res.status(200).json({
      success: true,
      message: `You have joined ${family.name} as a Family Member!`,
      invitation: sanitizeInvitation(inv, { familyName: family.name }),
      member,
    });
  } catch (err) {
    console.error('[Invitation] acceptInvitation error:', err);
    res.status(500).json({ success: false, message: 'Failed to accept invitation: ' + err.message });
  }
};

// POST /api/workspaces/invitations/:invitationId/reject
const rejectInvitation = async (req, res) => {
  try {
    if (!isDbReady()) {
      return res.status(503).json({ success: false, message: 'Database connection required.' });
    }

    const { invitationId } = req.params;
    if (!mongoose.isValidObjectId(invitationId)) {
      return res.status(400).json({ success: false, message: 'Invalid invitation ID.' });
    }

    const inv = await FamilyInvitation.findById(invitationId);
    if (!inv) {
      return res.status(404).json({ success: false, message: 'Invitation not found.' });
    }

    if (!isInvitationRecipient(inv, req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You are not authorized to reject another user’s invitation.',
      });
    }

    if (inv.status === 'cancelled') {
      return res.status(400).json({ success: false, message: 'This invitation has already been cancelled.' });
    }
    if (inv.status === 'accepted') {
      return res.status(400).json({ success: false, message: 'This invitation has already been accepted.' });
    }
    if (inv.status === 'rejected') {
      return res.status(400).json({ success: false, message: 'This invitation was already rejected.' });
    }
    if (inv.status === 'expired' || new Date() > new Date(inv.expiresAt)) {
      inv.status = 'expired';
      await inv.save();
      return res.status(400).json({ success: false, message: 'This invitation has expired.' });
    }

    const family = await Workspace.findById(inv.familyId).select('name owner');
    inv.status = 'rejected';
    inv.rejectedAt = new Date();
    inv.invitedUserId = req.user._id;
    await inv.save();

    await Notification.updateMany(
      { invitationId: inv._id, type: 'family_invitation' },
      { $set: { isRead: true, 'metadata.status': 'rejected' } }
    );

    if (family) {
      const displayName =
        (req.user.name && req.user.name !== 'Customer' ? req.user.name : inv.recipientName) ||
        inv.recipientMobile ||
        inv.recipientEmail ||
        'Recipient';
      await createFamilyNotification({
        userId: family.owner,
        familyId: family._id,
        invitationId: inv._id,
        relatedId: inv._id,
        title: 'Family Invitation Rejected',
        message: `${displayName} rejected your invitation to join ${family.name}.`,
        type: 'family_invitation_rejected',
        metadata: {
          invitationId: String(inv._id),
          familyId: String(family._id),
          familyName: family.name,
          recipientName: displayName,
          relationship: inv.relationship,
          status: 'rejected',
        },
      });
    }

    res.status(200).json({
      success: true,
      message: 'Family invitation rejected.',
      invitation: sanitizeInvitation(inv, { familyName: family?.name || '' }),
    });
  } catch (err) {
    console.error('[Invitation] rejectInvitation error:', err);
    res.status(500).json({ success: false, message: 'Failed to reject invitation: ' + err.message });
  }
};

// POST /api/workspaces/family/:workspaceId/invitations/:invitationId/resend (Head of Family only)
const resendInvitation = async (req, res) => {
  try {
    if (!isDbReady()) {
      return res.status(503).json({ success: false, message: 'Database connection required.' });
    }

    const { workspaceId, invitationId } = req.params;
    const ctx = await resolveFamilyContext(req.user, workspaceId);
    if (!ctx.authorized) {
      return res.status(ctx.status).json({ success: false, message: ctx.message });
    }
    if (!ctx.isHead) {
      return res.status(403).json({ success: false, message: 'Only Head of Family can resend invitations.' });
    }

    if (!mongoose.isValidObjectId(invitationId)) {
      return res.status(400).json({ success: false, message: 'Invalid invitation ID.' });
    }

    const inv = await FamilyInvitation.findOne({ _id: invitationId, familyId: ctx.workspace._id });
    if (!inv) {
      return res.status(404).json({ success: false, message: 'Invitation not found in this family.' });
    }

    if (inv.status === 'accepted') {
      return res.status(400).json({ success: false, message: 'Cannot resend an already accepted invitation.' });
    }
    if (inv.status === 'cancelled') {
      return res.status(400).json({ success: false, message: 'Cannot resend a cancelled invitation.' });
    }

    inv.invitationToken = generateInvitationToken();
    inv.status = 'pending';
    inv.expiresAt = new Date(Date.now() + DEFAULT_EXPIRY_DAYS * 24 * 3600 * 1000);
    inv.resendCount = (inv.resendCount || 0) + 1;
    inv.lastSentAt = new Date();
    await inv.save();

    if (inv.invitedUserId) {
      await Notification.updateMany(
        { invitationId: inv._id, type: 'family_invitation' },
        { $set: { isRead: false, 'metadata.status': 'pending', 'metadata.expiresAt': inv.expiresAt } }
      );
      const existingNotif = await Notification.findOne({ user: inv.invitedUserId, invitationId: inv._id, type: 'family_invitation' });
      if (!existingNotif) {
        await sendInvitationNotification({ inv, family: ctx.workspace, headUser: req.user });
      }
    }

    res.status(200).json({
      success: true,
      message: 'Invitation resent successfully.',
      invitation: sanitizeInvitation(inv, {
        familyName: ctx.workspace.name,
        invitedByName: req.user.name || 'Head of Family',
      }),
    });
  } catch (err) {
    console.error('[Invitation] resendInvitation error:', err);
    res.status(500).json({ success: false, message: 'Failed to resend invitation.' });
  }
};

// POST /api/workspaces/family/:workspaceId/invitations/:invitationId/cancel (Head of Family only)
const cancelInvitation = async (req, res) => {
  try {
    if (!isDbReady()) {
      return res.status(503).json({ success: false, message: 'Database connection required.' });
    }

    const { workspaceId, invitationId } = req.params;
    const ctx = await resolveFamilyContext(req.user, workspaceId);
    if (!ctx.authorized) {
      return res.status(ctx.status).json({ success: false, message: ctx.message });
    }
    if (!ctx.isHead) {
      return res.status(403).json({ success: false, message: 'Only Head of Family can cancel invitations.' });
    }

    if (!mongoose.isValidObjectId(invitationId)) {
      return res.status(400).json({ success: false, message: 'Invalid invitation ID.' });
    }

    const inv = await FamilyInvitation.findOne({ _id: invitationId, familyId: ctx.workspace._id });
    if (!inv) {
      return res.status(404).json({ success: false, message: 'Invitation not found in this family.' });
    }

    if (inv.status !== 'pending') {
      return res.status(400).json({ success: false, message: `Only pending invitations can be cancelled (current status: ${inv.status}).` });
    }

    inv.status = 'cancelled';
    inv.cancelledAt = new Date();
    await inv.save();

    await Notification.updateMany(
      { invitationId: inv._id, type: 'family_invitation' },
      { $set: { isRead: true, 'metadata.status': 'cancelled' } }
    );

    res.status(200).json({
      success: true,
      message: 'Invitation cancelled.',
      invitation: sanitizeInvitation(inv, { familyName: ctx.workspace.name }),
    });
  } catch (err) {
    console.error('[Invitation] cancelInvitation error:', err);
    res.status(500).json({ success: false, message: 'Failed to cancel invitation.' });
  }
};

module.exports = {
  sendInvitation,
  getFamilyInvitations,
  getMyInvitations,
  acceptInvitation,
  rejectInvitation,
  resendInvitation,
  cancelInvitation,
  expireStaleInvitations,
  sanitizeInvitation,
};

