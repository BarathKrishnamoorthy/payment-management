const mongoose = require('mongoose');
const Workspace = require('../models/Workspace');
const FamilyMember = require('../models/FamilyMember');
const FamilyInvitation = require('../models/FamilyInvitation');
const Transaction = require('../models/Transaction');
const RecurringPayment = require('../models/RecurringPayment');
const Budget = require('../models/Budget');
const User = require('../models/User');
const fallbackStore = require('../utils/fallbackStore');
const { sendInvitation, expireStaleInvitations, sanitizeInvitation } = require('./invitationController');
const {
  normalizeRole,
  isHeadRole,
  cleanPhoneNumber,
  isValidMobile,
  isValidEmail,
  normalizeStatus,
  syncWorkspaceToFamilyMembers,
  linkUserToFamiliesOnLogin,
  resolveFamilyContext,
  getFamilyMemberMaps,
  buildFamilyRecordScopeQuery,
  getDateRangeFromFilter,
  createFamilyNotification,
} = require('../utils/familyAuth');

const isDbReady = () => mongoose.connection.readyState === 1;

const formatMemberPayload = (fm) => ({
  _id: fm._id,
  memberId: fm._id,
  familyId: fm.familyId,
  userId: fm.userId || null,
  user: fm.userId || null,
  fullName: fm.fullName,
  name: fm.fullName,
  email: fm.email || '',
  mobileNumber: fm.mobileNumber,
  phoneNumber: fm.mobileNumber,
  relationship: fm.relationship || 'Family Member',
  profileImage: fm.profileImage || '',
  role: fm.role,
  roleLabel: fm.role === 'head_of_family' ? 'Head of Family' : 'Family Member',
  status: fm.status,
  monthlyBudget: Number(fm.monthlyBudget) || 0,
  notes: fm.notes || '',
  joinedAt: fm.joinedAt,
  deactivatedAt: fm.deactivatedAt || null,
  createdAt: fm.createdAt,
  updatedAt: fm.updatedAt,
});

// Get all workspaces (Personal + Families) & pending invitations
const getWorkspaces = async (req, res) => {
  try {
    const userId = req.user ? req.user._id : 'demo-user-id';
    const phone = cleanPhoneNumber(req.user?.phoneNumber || '');

    if (!isDbReady()) {
      const list = fallbackStore.getWorkspaces(userId, phone);
      return res.status(200).json({ success: true, workspaces: list, pendingInvitations: [], isDbConnected: false });
    }

    await linkUserToFamiliesOnLogin(req.user);

    // Find workspaces where user is owner or active/pending member
    const candidateWorkspaces = await Workspace.find({
      $or: [
        { owner: userId },
        { 'members.user': userId },
        ...(phone ? [{ 'members.phoneNumber': phone }] : []),
      ],
      status: 'active',
    });

    const formattedWorkspaces = [];
    const pendingInvitations = [];

    for (const ws of candidateWorkspaces) {
      if (ws.type === 'personal') {
        if (String(ws.owner) === String(userId)) {
          formattedWorkspaces.push(ws);
        }
        continue;
      }

      const members = await syncWorkspaceToFamilyMembers(ws);
      const myMembership = members.find(
        (m) => String(m.userId || '') === String(userId) || (phone && m.mobileNumber === phone)
      );

      if (!myMembership) continue;
      if (myMembership.status === 'removed' || myMembership.status === 'inactive') {
        continue; // Inactive/removed members cannot access active family workspace
      }

      if (myMembership.status === 'pending') {
        pendingInvitations.push({
          familyId: ws._id,
          familyName: ws.name,
          memberId: myMembership._id,
          relationship: myMembership.relationship,
          role: myMembership.role,
          invitedAt: myMembership.createdAt,
        });
        continue;
      }

      const isHead = myMembership.role === 'head_of_family';
      const visibleMembers = members
        .filter((m) => m.status !== 'removed')
        .map((m) => {
          const formatted = formatMemberPayload(m);
          if (!isHead && String(m.userId || '') !== String(userId)) {
            // Do not expose private financial budgets/notes to normal members
            delete formatted.monthlyBudget;
            delete formatted.notes;
          }
          return formatted;
        });

      const wsObj = ws.toObject();
      wsObj.members = visibleMembers;
      wsObj.myRole = myMembership.role;
      wsObj.myMemberId = myMembership._id;
      wsObj.isHeadOfFamily = isHead;
      formattedWorkspaces.push(wsObj);
    }

    // Fetch pending FamilyInvitation records addressed to this user
    const cleanEmail = req.user?.email ? String(req.user.email).trim().toLowerCase() : '';
    const invClauses = [{ invitedUserId: userId }];
    if (phone) invClauses.push({ recipientMobile: phone });
    if (cleanEmail) invClauses.push({ recipientEmail: cleanEmail });

    await expireStaleInvitations({ $or: invClauses });
    const myPendingInvDocs = await FamilyInvitation.find({
      status: 'pending',
      $or: invClauses,
    })
      .populate('familyId', 'name')
      .populate('invitedBy', 'name phoneNumber')
      .sort({ createdAt: -1 });

    myPendingInvDocs.forEach((inv) => {
      const sanitized = sanitizeInvitation(inv);
      pendingInvitations.push({
        ...sanitized,
        invitationId: sanitized._id,
        isInvitationRecord: true,
      });
    });

    // Ensure user always has a Personal Workspace
    let personalWs = formattedWorkspaces.find((w) => w.type === 'personal');
    if (!personalWs) {
      personalWs = await Workspace.create({
        name: 'Personal Workspace',
        type: 'personal',
        owner: userId,
        members: [{
          user: userId,
          phoneNumber: phone || String(userId).slice(-10),
          name: req.user?.name || 'Owner',
          role: 'head_of_family',
          status: 'active',
        }],
      });
      formattedWorkspaces.unshift(personalWs);
    }

    res.status(200).json({
      success: true,
      workspaces: formattedWorkspaces,
      pendingInvitations,
      isDbConnected: true,
    });
  } catch (err) {
    console.error('[Workspace] getWorkspaces error:', err);
    res.status(500).json({ success: false, message: 'Server error retrieving workspaces.' });
  }
};

// Create a new Family Workspace
const createFamilyWorkspace = async (req, res) => {
  try {
    const userId = req.user._id;
    const { name } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Family group name is required.' });
    }

    const phone = cleanPhoneNumber(req.user?.phoneNumber || req.body.ownerPhone || '') || String(userId).slice(-10);
    let ownerName = req.body.ownerName || req.user?.name;
    if (!ownerName || ownerName === 'Customer') {
      ownerName = req.user?.name && req.user.name !== 'Customer' ? req.user.name : 'Head of Family';
    }

    if (!isDbReady()) {
      const ws = fallbackStore.createFamilyWorkspace(userId, {
        name: name.trim(),
        ownerPhone: phone,
        ownerName,
      });
      return res.status(201).json({ success: true, workspace: ws, isDbConnected: false });
    }

    const ws = await Workspace.create({
      name: name.trim(),
      type: 'family',
      owner: userId,
      members: [],
    });

    let headMember;
    try {
      headMember = await FamilyMember.create({
        familyId: ws._id,
        userId,
        fullName: ownerName.trim(),
        email: req.user?.email || '',
        mobileNumber: phone,
        relationship: 'Head of Family',
        profileImage: req.user?.avatar || '',
        role: 'head_of_family',
        status: 'active',
        invitedBy: userId,
      });

      ws.members.push({
        _id: headMember._id,
        user: userId,
        phoneNumber: phone,
        name: headMember.fullName,
        email: headMember.email,
        role: 'head_of_family',
        relationship: 'Head of Family',
        status: 'active',
      });
      await ws.save();
    } catch (innerErr) {
      await Workspace.deleteOne({ _id: ws._id }).catch(() => {});
      throw innerErr;
    }

    const wsObj = ws.toObject();
    wsObj.members = [formatMemberPayload(headMember)];
    wsObj.myRole = 'head_of_family';
    wsObj.isHeadOfFamily = true;

    res.status(201).json({ success: true, workspace: wsObj, isDbConnected: true });
  } catch (err) {
    console.error('[Workspace] createFamily error:', err);
    res.status(500).json({ success: false, message: 'Error creating family group.' });
  }
};

// Get single family details & member list
const getFamilyDetails = async (req, res) => {
  try {
    const { workspaceId } = req.params;
    if (!isDbReady()) {
      return res.status(200).json({ success: true, ...fallbackStore.getFamilySummary(workspaceId), isDbConnected: false });
    }

    const ctx = await resolveFamilyContext(req.user, workspaceId);
    if (!ctx.authorized) {
      return res.status(ctx.status).json({ success: false, message: ctx.message });
    }

    const members = ctx.members
      .filter((m) => m.status !== 'removed')
      .map((m) => {
        const formatted = formatMemberPayload(m);
        if (!ctx.isHead && String(m.userId || '') !== String(req.user._id)) {
          delete formatted.monthlyBudget;
          delete formatted.notes;
          delete formatted.email;
          if (formatted.phoneNumber) {
            const d = String(formatted.phoneNumber).slice(-4);
            formatted.phoneNumber = `******${d}`;
          }
        }
        return formatted;
      });

    res.status(200).json({
      success: true,
      family: {
        _id: ctx.workspace._id,
        name: ctx.workspace.name,
        currency: ctx.workspace.currency,
        owner: ctx.workspace.owner,
        status: ctx.workspace.status,
        createdAt: ctx.workspace.createdAt,
      },
      myRole: ctx.role,
      isHeadOfFamily: ctx.isHead,
      members,
    });
  } catch (err) {
    console.error('[Workspace] getFamilyDetails error:', err);
    res.status(500).json({ success: false, message: 'Error retrieving family details.' });
  }
};

// Edit Family Group Name / Currency (Head of Family ONLY)
const updateFamilyWorkspace = async (req, res) => {
  try {
    if (!isDbReady()) {
      return res.status(503).json({ success: false, message: 'Database connection required.' });
    }
    const { workspaceId } = req.params;
    const { name, currency } = req.body;
    const ctx = await resolveFamilyContext(req.user, workspaceId);
    if (!ctx.authorized) return res.status(ctx.status).json({ success: false, message: ctx.message });
    if (!ctx.isHead) return res.status(403).json({ success: false, message: 'Only Head of Family can edit family details.' });

    if (name && name.trim()) ctx.workspace.name = name.trim();
    if (currency && currency.trim()) ctx.workspace.currency = currency.trim().toUpperCase();
    await ctx.workspace.save();

    return res.status(200).json({
      success: true,
      message: 'Family group details updated.',
      workspace: ctx.workspace,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to update family details.' });
  }
};

// Leave Family Group (Normal Family Member ONLY)
const leaveFamilyWorkspace = async (req, res) => {
  try {
    if (!isDbReady()) {
      return res.status(503).json({ success: false, message: 'Database connection required.' });
    }
    const { workspaceId } = req.params;
    const ctx = await resolveFamilyContext(req.user, workspaceId);
    if (!ctx.authorized) return res.status(ctx.status).json({ success: false, message: ctx.message });
    if (ctx.isHead) {
      return res.status(400).json({
        success: false,
        message: 'Head of Family cannot leave the family group directly. Remove members or delete the group instead.',
      });
    }

    const member = ctx.member;
    if (!member) return res.status(404).json({ success: false, message: 'Membership not found.' });

    member.status = 'removed';
    member.deactivatedAt = new Date();
    await member.save();

    const sub = ctx.workspace.members.find(
      (m) => String(m._id) === String(member._id) || String(m.user || '') === String(req.user._id)
    );
    if (sub) {
      sub.status = 'removed';
      sub.deactivatedAt = new Date();
      await ctx.workspace.save();
    }

    await createFamilyNotification({
      userId: ctx.workspace.owner,
      familyId: ctx.workspace._id,
      relatedId: member._id,
      title: 'Family Member Left',
      message: `${member.fullName} has left ${ctx.workspace.name}.`,
      type: 'family_activity',
    });

    return res.status(200).json({
      success: true,
      message: `You have left ${ctx.workspace.name}.`,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to leave family group.' });
  }
};

// Invite a Member to Family Workspace (Strictly Invitation-Based; never adds directly)
const inviteMember = async (req, res) => {
  return sendInvitation(req, res);
};

// Update an existing Family Member (Head of Family ONLY)
const updateMember = async (req, res) => {
  try {
    const userId = req.user._id;
    const { workspaceId, memberId } = req.params;
    const { name, fullName, phoneNumber, mobileNumber, role, relationship, email, monthlyBudget, notes, status, profileImage } = req.body;

    const resolvedName = (fullName || name || '').trim();
    if (!resolvedName) {
      return res.status(400).json({ success: false, message: 'Member name is required.' });
    }

    if (email !== undefined && !isValidEmail(email)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address.' });
    }

    if (!isDbReady()) {
      const ws = fallbackStore.updateMember(workspaceId, memberId, userId, req.body);
      if (!ws) return res.status(404).json({ success: false, message: 'Member or workspace not found.' });
      return res.status(200).json({ success: true, message: 'Member details updated successfully!', workspace: ws });
    }

    const ctx = await resolveFamilyContext(req.user, workspaceId);
    if (!ctx.authorized) {
      return res.status(ctx.status).json({ success: false, message: ctx.message });
    }
    if (!ctx.isHead) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Only the Head of Family can update family member details or roles.',
      });
    }

    const member = await FamilyMember.findOne({
      _id: memberId,
      familyId: ctx.workspace._id,
      status: { $ne: 'removed' },
    });
    if (!member) {
      return res.status(404).json({ success: false, message: 'Member not found in this family.' });
    }

    const rawPhone = mobileNumber || phoneNumber;
    if (rawPhone !== undefined && rawPhone !== '') {
      if (!isValidMobile(rawPhone)) {
        return res.status(400).json({ success: false, message: 'Please provide a valid 10-digit mobile number.' });
      }
      const cleanPhone = cleanPhoneNumber(rawPhone);
      const duplicate = await FamilyMember.findOne({
        familyId: ctx.workspace._id,
        _id: { $ne: member._id },
        mobileNumber: cleanPhone,
        status: { $ne: 'removed' },
      });
      if (duplicate) {
        return res.status(400).json({ success: false, message: 'Another member with this mobile number already exists in the family.' });
      }
      member.mobileNumber = cleanPhone;
      const matchedUser = await User.findOne({ phoneNumber: cleanPhone }).select('_id');
      if (matchedUser) member.userId = matchedUser._id;
    }

    // Enforce single active Head of Family business rule
    if (role !== undefined) {
      const targetRole = normalizeRole(role);
      if (member.role === 'head_of_family' && targetRole !== 'head_of_family') {
        return res.status(400).json({
          success: false,
          message: 'Cannot demote the active Head of Family. Every family must have an active Head of Family.',
        });
      }
      if (member.role !== 'head_of_family' && targetRole === 'head_of_family') {
        return res.status(400).json({
          success: false,
          message: 'Duplicate Head of Family assignment is not allowed. Each family can have only one active Head of Family.',
        });
      }
    }

    if (status !== undefined) {
      const normStat = normalizeStatus(status);
      if (member.role === 'head_of_family' && normStat !== 'active') {
        return res.status(400).json({
          success: false,
          message: 'Cannot deactivate or remove the Head of Family.',
        });
      }
      member.status = normStat;
      member.deactivatedAt = normStat === 'inactive' ? new Date() : null;
    }

    member.fullName = resolvedName;
    if (relationship !== undefined) member.relationship = relationship.trim();
    if (email !== undefined) member.email = email.trim().toLowerCase();
    if (monthlyBudget !== undefined) member.monthlyBudget = Math.max(0, Number(monthlyBudget) || 0);
    if (notes !== undefined) member.notes = notes.trim();
    if (profileImage !== undefined) member.profileImage = profileImage;

    await member.save();

    // Sync to Workspace.members subdocument
    const sub = ctx.workspace.members.id(member._id) || ctx.workspace.members.find((m) => String(m._id) === String(member._id));
    if (sub) {
      sub.name = member.fullName;
      sub.phoneNumber = member.mobileNumber;
      sub.email = member.email;
      sub.relationship = member.relationship;
      sub.profileImage = member.profileImage;
      sub.role = member.role;
      sub.status = member.status;
      sub.monthlyBudget = member.monthlyBudget;
      sub.notes = member.notes;
      sub.deactivatedAt = member.deactivatedAt;
      sub.user = member.userId;
      await ctx.workspace.save();
    }

    const updatedMembers = await FamilyMember.find({ familyId: ctx.workspace._id, status: { $ne: 'removed' } });
    const wsObj = ctx.workspace.toObject();
    wsObj.members = updatedMembers.map(formatMemberPayload);

    res.status(200).json({
      success: true,
      message: 'Member details updated successfully!',
      member: formatMemberPayload(member),
      workspace: wsObj,
      isDbConnected: true,
    });
  } catch (err) {
    console.error('[Workspace] updateMember error:', err);
    res.status(500).json({ success: false, message: 'Error updating member: ' + err.message });
  }
};

// Toggle Member Status (Active <-> Inactive) while preserving historical records
const updateMemberStatus = async (req, res) => {
  try {
    const { workspaceId, memberId } = req.params;
    const { status } = req.body;

    if (!['active', 'inactive'].includes(String(status || '').toLowerCase())) {
      return res.status(400).json({ success: false, message: 'Status must be "active" or "inactive".' });
    }

    if (!isDbReady()) {
      return res.status(400).json({ success: false, message: 'Database connection required.' });
    }

    const ctx = await resolveFamilyContext(req.user, workspaceId);
    if (!ctx.authorized) {
      return res.status(ctx.status).json({ success: false, message: ctx.message });
    }
    if (!ctx.isHead) {
      return res.status(403).json({ success: false, message: 'Forbidden: Only Head of Family can change member status.' });
    }

    const member = await FamilyMember.findOne({ _id: memberId, familyId: ctx.workspace._id, status: { $ne: 'removed' } });
    if (!member) {
      return res.status(404).json({ success: false, message: 'Member not found.' });
    }

    if (member.role === 'head_of_family' && String(status).toLowerCase() === 'inactive') {
      return res.status(400).json({ success: false, message: 'Cannot deactivate the active Head of Family.' });
    }

    const nextStatus = String(status).toLowerCase();
    member.status = nextStatus;
    member.deactivatedAt = nextStatus === 'inactive' ? new Date() : null;
    await member.save();

    const sub = ctx.workspace.members.id(member._id) || ctx.workspace.members.find((m) => String(m._id) === String(member._id));
    if (sub) {
      sub.status = nextStatus;
      sub.deactivatedAt = member.deactivatedAt;
      await ctx.workspace.save();
    }

    res.status(200).json({
      success: true,
      message: `Member marked as ${nextStatus}. All historical financial records are preserved.`,
      member: formatMemberPayload(member),
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error updating member status: ' + err.message });
  }
};

// Respond to pending family invitation (Accept / Decline)
const respondToInvitation = async (req, res) => {
  try {
    const { workspaceId } = req.params;
    const { action } = req.body; // 'accept' | 'decline'
    const cleanPhone = cleanPhoneNumber(req.user?.phoneNumber || '');

    if (!['accept', 'decline'].includes(action)) {
      return res.status(400).json({ success: false, message: 'Action must be "accept" or "decline".' });
    }

    if (!isDbReady()) {
      return res.status(400).json({ success: false, message: 'Database connection required.' });
    }

    const ws = await Workspace.findOne({ _id: workspaceId, type: 'family', status: 'active' });
    if (!ws) return res.status(404).json({ success: false, message: 'Family workspace not found.' });

    const member = await FamilyMember.findOne({
      familyId: ws._id,
      status: 'pending',
      $or: [
        { userId: req.user._id },
        ...(cleanPhone ? [{ mobileNumber: cleanPhone }] : []),
      ],
    });

    if (!member) {
      return res.status(404).json({ success: false, message: 'No pending invitation found for you in this family.' });
    }

    member.userId = req.user._id;
    member.status = action === 'accept' ? 'active' : 'removed';
    if (action === 'accept') member.joinedAt = new Date();
    else member.deactivatedAt = new Date();
    await member.save();

    const sub = ws.members.id(member._id) || ws.members.find((m) => String(m._id) === String(member._id));
    if (sub) {
      sub.user = req.user._id;
      sub.status = member.status;
      if (action === 'accept') sub.joinedAt = member.joinedAt;
      await ws.save();
    }

    if (action === 'accept') {
      await createFamilyNotification({
        userId: ws.owner,
        familyId: ws._id,
        title: 'Family Invitation Accepted',
        message: `${req.user.name || member.fullName} accepted your invitation to join "${ws.name}".`,
        type: 'family_invitation_accepted',
        relatedId: member._id,
      });
    }

    res.status(200).json({
      success: true,
      message: action === 'accept' ? `You have joined ${ws.name}!` : 'Invitation declined.',
      member: formatMemberPayload(member),
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error responding to invitation: ' + err.message });
  }
};

// Remove a Member (Soft-remove in FamilyMember to preserve historical records!)
const removeMember = async (req, res) => {
  try {
    const userId = req.user._id;
    const { workspaceId, memberId } = req.params;

    if (!isDbReady()) {
      const ws = fallbackStore.removeMember(workspaceId, memberId, userId);
      return res.status(200).json({ success: true, message: 'Member removed from family.', workspace: ws });
    }

    const ctx = await resolveFamilyContext(req.user, workspaceId);
    if (!ctx.authorized) {
      return res.status(ctx.status).json({ success: false, message: ctx.message });
    }
    if (!ctx.isHead) {
      return res.status(403).json({ success: false, message: 'Only the Head of Family can remove members.' });
    }

    const memberToRemove = await FamilyMember.findOne({
      _id: memberId,
      familyId: ctx.workspace._id,
      status: { $ne: 'removed' },
    });

    if (!memberToRemove) {
      return res.status(404).json({ success: false, message: 'Member not found.' });
    }

    if (memberToRemove.role === 'head_of_family') {
      return res.status(400).json({ success: false, message: 'Cannot remove the active Head of Family.' });
    }

    // Soft-remove so historical financial transactions/budgets remain intact and attributable
    memberToRemove.status = 'removed';
    memberToRemove.deactivatedAt = new Date();
    await memberToRemove.save();

    // Remove from active Workspace.members array for backward compatibility
    ctx.workspace.members = ctx.workspace.members.filter((m) => String(m._id) !== String(memberId));
    await ctx.workspace.save();

    const activeMembers = await FamilyMember.find({ familyId: ctx.workspace._id, status: { $ne: 'removed' } });
    const wsObj = ctx.workspace.toObject();
    wsObj.members = activeMembers.map(formatMemberPayload);

    res.status(200).json({
      success: true,
      message: 'Member removed successfully. Historical financial records have been preserved.',
      workspace: wsObj,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error removing member: ' + err.message });
  }
};

// Get Member Payment History (Head of Family OR self ONLY)
const getMemberPayments = async (req, res) => {
  try {
    const { workspaceId, memberId } = req.params;

    if (!isDbReady()) {
      const result = fallbackStore.getMemberPayments(workspaceId, memberId);
      return res.status(200).json({ success: true, ...result, isDbConnected: false });
    }

    const ctx = await resolveFamilyContext(req.user, workspaceId);
    if (!ctx.authorized) {
      return res.status(ctx.status).json({ success: false, message: ctx.message });
    }

    const member = ctx.members.find((m) => String(m._id) === String(memberId));
    if (!member) {
      return res.status(404).json({ success: false, message: 'Member not found in this family.' });
    }

    const isSelf = String(member.userId || '') === String(req.user._id);
    if (!ctx.isHead && !isSelf) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Normal members cannot view other members’ private financial records.',
      });
    }

    const orConditions = [
      { workspaceId: String(workspaceId), familyMemberId: String(memberId) },
      { workspaceId: String(workspaceId), familyPayerId: member.mobileNumber },
    ];
    if (member.userId) {
      orConditions.push({
        user: member.userId,
        $or: [{ familyId: ctx.workspace._id }, { familyId: null }],
      });
    }

    const payments = await Transaction.find({
      type: { $in: ['credit', 'debit'] },
      $or: orConditions,
    }).sort({ date: -1 });

    const totalPaid = payments.filter((p) => p.type === 'debit').reduce((sum, p) => sum + p.amount, 0);
    const totalContributed = payments.filter((p) => p.type === 'credit').reduce((sum, p) => sum + p.amount, 0);

    // Fetch member recurring & budgets summary too
    let recurring = [];
    let budgets = [];
    if (member.userId) {
      recurring = await RecurringPayment.find({
        user: member.userId,
        $or: [{ familyId: ctx.workspace._id }, { familyId: null }],
      }).sort({ nextDueDate: 1 });

      const now = new Date();
      budgets = await Budget.find({
        user: member.userId,
        status: 'active',
        month: now.getMonth() + 1,
        year: now.getFullYear(),
        $or: [{ familyId: ctx.workspace._id }, { familyId: null }],
      });
    }

    res.status(200).json({
      success: true,
      member: formatMemberPayload(member),
      isReadOnly: !isSelf,
      payments: payments.map((p) => ({
        ...p.toObject(),
        isReadOnly: String(p.user) !== String(req.user._id),
      })),
      recurring,
      budgets,
      totalPaid,
      totalContributed,
      count: payments.length,
      isDbConnected: true,
    });
  } catch (err) {
    console.error('[Workspace] getMemberPayments error:', err);
    res.status(500).json({ success: false, message: 'Error fetching member payments.' });
  }
};

// Add Payment for Family Member (ONLY allowed for self; Head of Family CANNOT add for another member)
const addMemberPayment = async (req, res) => {
  try {
    const userId = req.user._id;
    const { workspaceId, memberId } = req.params;
    const { amount, type = 'debit', category = 'Family Expense', date, reason, referenceNumber, paymentMethod } = req.body;

    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Valid positive amount is required.' });
    }

    if (!isDbReady()) {
      const tx = fallbackStore.addMemberPayment(userId, workspaceId, memberId, req.body);
      return res.status(201).json({
        success: true,
        payment: tx,
        message: `Recorded ₹${numAmount} for family member!`,
        isDbConnected: false,
      });
    }

    const ctx = await resolveFamilyContext(req.user, workspaceId);
    if (!ctx.authorized) {
      return res.status(ctx.status).json({ success: false, message: ctx.message });
    }

    const member = ctx.members.find((m) => String(m._id) === String(memberId) && m.status === 'active');
    if (!member) {
      return res.status(404).json({ success: false, message: 'Active member not found in this family.' });
    }

    // Strict Read-Only Enforcement: cannot add financial records for another member
    if (String(member.userId || '') !== String(userId)) {
      return res.status(403).json({
        success: false,
        message: 'Read-only access: You cannot add income or expenses on behalf of another family member.',
      });
    }

    const transaction = await Transaction.create({
      user: userId,
      workspaceId: String(workspaceId),
      familyId: ctx.workspace._id,
      familyMemberId: String(memberId),
      familyPayerId: member.mobileNumber,
      type: type === 'credit' ? 'credit' : 'debit',
      amount: numAmount,
      category: category ? category.trim() : 'Family Expense',
      date: date ? new Date(date) : new Date(),
      title: reason ? reason.trim() : `${type === 'credit' ? 'Income' : 'Expense'} by ${member.fullName}`,
      reason: reason ? reason.trim() : `Expense for ${member.fullName}`,
      paymentMethod: paymentMethod || 'UPI',
      referenceNumber: referenceNumber ? referenceNumber.trim() : '',
      source: 'manual',
    });

    res.status(201).json({
      success: true,
      message: `Recorded ₹${numAmount} ${type === 'credit' ? 'income' : 'expense'}!`,
      payment: transaction,
      isDbConnected: true,
    });
  } catch (err) {
    console.error('[Workspace] addMemberPayment error:', err);
    res.status(500).json({ success: false, message: 'Error recording payment for member: ' + err.message });
  }
};

// Head of Family Complete Dashboard & Financial Summary
const getFamilySummary = async (req, res) => {
  try {
    const { workspaceId } = req.params;
    const { timeframe = 'all', startDate, endDate, memberId } = req.query;

    if (!isDbReady()) {
      const summary = fallbackStore.getFamilySummary(workspaceId);
      return res.status(200).json({ success: true, ...summary, isDbConnected: false });
    }

    const ctx = await resolveFamilyContext(req.user, workspaceId);
    if (!ctx.authorized) {
      return res.status(ctx.status).json({ success: false, message: ctx.message });
    }

    // Normal members cannot access family-wide private financial records of other members
    if (!ctx.isHead) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Only the Head of Family can view family-wide financial dashboards.',
      });
    }

    const { activeUserIds, memberByUserId, memberById } = getFamilyMemberMaps(ctx.members);

    let targetMemberUserId = null;
    if (memberId && memberId !== 'all') {
      const targetMem = memberById.get(String(memberId));
      if (!targetMem) {
        return res.status(404).json({ success: false, message: 'Selected family member not found.' });
      }
      targetMemberUserId = targetMem.userId || null;
    }

    const scopeQuery = buildFamilyRecordScopeQuery(ctx.workspace._id, activeUserIds, targetMemberUserId);
    const { start, end } = getDateRangeFromFilter(timeframe, startDate, endDate);

    const txQuery = {
      ...scopeQuery,
      type: { $in: ['credit', 'debit'] },
    };
    if (start || end) {
      txQuery.date = {};
      if (start) txQuery.date.$gte = start;
      if (end) txQuery.date.$lte = end;
    }

    // Load privacySettings for all active family users so shared view honors member privacy controls
    const privacyByUserId = new Map();
    if (activeUserIds.length > 0) {
      const usersPriv = await User.find({ _id: { $in: activeUserIds } }).select('privacySettings');
      usersPriv.forEach((u) => {
        privacyByUserId.set(String(u._id), u.privacySettings || {});
      });
    }
    const isSelfReq = (uid) => String(uid || '') === String(req.user._id);
    const canShare = (uid, flag) => {
      if (isSelfReq(uid)) return true;
      const p = privacyByUserId.get(String(uid));
      if (!p || p[flag] === undefined) return true;
      return Boolean(p[flag]);
    };

    const allRawTransactions = await Transaction.find(txQuery).sort({ date: -1 });
    const transactions = allRawTransactions.filter((t) => {
      if (!canShare(t.user, 'shareTransactionsWithFamily')) return false;
      if (t.type === 'credit' && !canShare(t.user, 'shareIncomeWithFamily')) return false;
      if (t.type === 'debit' && !canShare(t.user, 'shareExpensesWithFamily')) return false;
      return true;
    });

    // Recurring payments across family
    const recurringQuery = buildFamilyRecordScopeQuery(ctx.workspace._id, activeUserIds, targetMemberUserId);
    const allRecurringPayments = await RecurringPayment.find({
      ...recurringQuery,
      status: 'Active',
    }).sort({ nextDueDate: 1 });
    const recurringPayments = allRecurringPayments.filter((r) => canShare(r.user, 'shareRecurringWithFamily'));

    // Budgets across family (current month/year or filtered year)
    const now = new Date();
    const refMonth = start ? start.getMonth() + 1 : now.getMonth() + 1;
    const refYear = start ? start.getFullYear() : now.getFullYear();
    const combinedBudgetQuery = {
      $and: [
        buildFamilyRecordScopeQuery(ctx.workspace._id, activeUserIds, targetMemberUserId),
        { status: 'active' },
        {
          $or: [
            { period: 'monthly', month: refMonth, year: refYear },
            { period: 'yearly', year: refYear },
          ],
        },
      ],
    };
    const allBudgets = await Budget.find(combinedBudgetQuery);
    const budgets = allBudgets.filter((b) => canShare(b.user, 'shareBudgetsWithFamily'));

    // Initialize member summary map (include active & inactive members, plus any historical removed member present in transactions)
    const memberStatsMap = new Map();
    ctx.members
      .filter((m) => m.status !== 'removed')
      .forEach((m) => {
        memberStatsMap.set(String(m._id), {
          memberId: m._id,
          _id: m._id,
          userId: m.userId || null,
          name: m.fullName,
          phoneNumber: m.mobileNumber,
          relationship: m.relationship,
          role: m.role,
          status: m.status,
          income: 0,
          expenses: 0,
          paid: 0, // backward-compatible alias
          budget: 0,
          spent: 0,
          remainingBudget: 0,
          recurringTotal: 0,
          recurringCount: 0,
        });
      });

    const findStatsEntryForTx = (tx) => {
      if (tx.user) {
        const mem = memberByUserId.get(String(tx.user));
        if (mem && memberStatsMap.has(String(mem._id))) {
          return memberStatsMap.get(String(mem._id));
        }
        // Check historical removed member
        const histMem = ctx.members.find((m) => String(m.userId || '') === String(tx.user));
        if (histMem) {
          if (!memberStatsMap.has(String(histMem._id))) {
            memberStatsMap.set(String(histMem._id), {
              memberId: histMem._id,
              _id: histMem._id,
              userId: histMem.userId,
              name: `${histMem.fullName} (Former)`,
              phoneNumber: histMem.mobileNumber,
              relationship: histMem.relationship,
              role: histMem.role,
              status: histMem.status,
              income: 0,
              expenses: 0,
              paid: 0,
              budget: 0,
              spent: 0,
              remainingBudget: 0,
              recurringTotal: 0,
              recurringCount: 0,
            });
          }
          return memberStatsMap.get(String(histMem._id));
        }
      }
      if (tx.familyMemberId && memberStatsMap.has(String(tx.familyMemberId))) {
        return memberStatsMap.get(String(tx.familyMemberId));
      }
      return null;
    };

    let totalFamilyIncome = 0;
    let totalFamilyExpenses = 0;
    const categoryExpenseMap = {};
    const monthlyTrendMap = {};

    // Prepare 6-month trend buckets
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthlyTrendMap[key] = {
        key,
        label: `${monthNames[d.getMonth()]} ${d.getFullYear()}`,
        income: 0,
        expense: 0,
      };
    }

    // Track per-user category spending for accurate individual budget utilization
    const userCategorySpendMap = {};

    const enrichedTransactions = transactions.map((tx) => {
      const entry = findStatsEntryForTx(tx);
      const amt = Number(tx.amount) || 0;
      const uKey = String(tx.user);

      if (tx.type === 'credit') {
        totalFamilyIncome += amt;
        if (entry) entry.income += amt;
      } else if (tx.type === 'debit') {
        totalFamilyExpenses += amt;
        if (entry) {
          entry.expenses += amt;
          entry.paid += amt;
          entry.spent += amt;
        }
        const cat = tx.category || 'General Expense';
        categoryExpenseMap[cat] = (categoryExpenseMap[cat] || 0) + amt;
        if (!userCategorySpendMap[uKey]) userCategorySpendMap[uKey] = {};
        userCategorySpendMap[uKey][cat] = (userCategorySpendMap[uKey][cat] || 0) + amt;
      }

      const d = new Date(tx.date);
      const mKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (monthlyTrendMap[mKey]) {
        if (tx.type === 'credit') monthlyTrendMap[mKey].income += amt;
        if (tx.type === 'debit') monthlyTrendMap[mKey].expense += amt;
      }

      return {
        ...tx.toObject(),
        memberName: entry ? entry.name : 'Family Member',
        memberRole: entry ? entry.role : 'family_member',
        isReadOnly: String(tx.user) !== String(req.user._id),
      };
    });

    // If transactions were filtered by a short range (e.g. today), also compute 6-month trend across family regardless of short filter
    if (start || end) {
      const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);
      const trendTxs = await Transaction.find({
        ...scopeQuery,
        type: { $in: ['credit', 'debit'] },
        date: { $gte: sixMonthsAgo },
      }).select('type amount date');

      Object.values(monthlyTrendMap).forEach((b) => {
        b.income = 0;
        b.expense = 0;
      });
      trendTxs.forEach((tx) => {
        const d = new Date(tx.date);
        const mKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        if (monthlyTrendMap[mKey]) {
          if (tx.type === 'credit') monthlyTrendMap[mKey].income += Number(tx.amount) || 0;
          if (tx.type === 'debit') monthlyTrendMap[mKey].expense += Number(tx.amount) || 0;
        }
      });
    }

    // Aggregate Budgets (without combining individual limits into one rule, summing for overview KPI)
    let totalFamilyBudget = 0;
    let totalBudgetSpent = 0;
    const budgetUtilization = [];

    // Compute current month/year debit spend per user+category if timeframe wasn't current month
    const budgetStart = new Date(refYear, refMonth - 1, 1, 0, 0, 0, 0);
    const budgetEnd = new Date(refYear, refMonth, 0, 23, 59, 59, 999);
    const budgetMonthTxs = await Transaction.find({
      ...scopeQuery,
      type: 'debit',
      date: { $gte: budgetStart, $lte: budgetEnd },
    }).select('user category amount');

    const monthSpendByUserCat = {};
    const monthSpendByUserTotal = {};
    budgetMonthTxs.forEach((tx) => {
      const u = String(tx.user);
      const c = tx.category || 'General Expense';
      const amt = Number(tx.amount) || 0;
      if (!monthSpendByUserCat[u]) monthSpendByUserCat[u] = {};
      monthSpendByUserCat[u][c] = (monthSpendByUserCat[u][c] || 0) + amt;
      monthSpendByUserTotal[u] = (monthSpendByUserTotal[u] || 0) + amt;
    });

    const isOverallCat = (cat) => ['overall', 'all', 'all categories'].includes(String(cat || '').trim().toLowerCase());

    budgets.forEach((b) => {
      const mem = memberByUserId.get(String(b.user));
      const entry = mem ? memberStatsMap.get(String(mem._id)) : null;
      const bAmt = Number(b.amount) || 0;
      const uKey = String(b.user);
      const spent = isOverallCat(b.category) ? (monthSpendByUserTotal[uKey] || 0) : (monthSpendByUserCat[uKey]?.[b.category] || 0);
      const rem = Math.max(0, bAmt - spent);
      const pct = bAmt > 0 ? Math.min(100, Math.round((spent / bAmt) * 100)) : 0;

      totalFamilyBudget += bAmt;
      totalBudgetSpent += spent;

      if (entry) {
        entry.budget += bAmt;
      }

      budgetUtilization.push({
        _id: b._id,
        name: b.name || `${b.category} Budget`,
        category: b.category,
        period: b.period,
        amount: bAmt,
        spent,
        remaining: rem,
        percentage: pct,
        isOverBudget: spent > bAmt,
        memberName: mem ? mem.fullName : 'Member',
        memberId: mem ? mem._id : null,
        isReadOnly: String(b.user) !== String(req.user._id),
      });
    });

    // If a member has a configured monthlyBudget on profile and no Budget docs, reflect remainingBudget cleanly
    memberStatsMap.forEach((entry) => {
      entry.remainingBudget = Math.max(0, entry.budget - entry.expenses);
    });

    // Aggregate Recurring Payments
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let totalRecurringPayments = 0;
    let upcomingRecurringCount = 0;
    let overdueRecurringCount = 0;

    const recurringItems = recurringPayments.map((r) => {
      const mem = memberByUserId.get(String(r.user));
      const entry = mem ? memberStatsMap.get(String(mem._id)) : null;
      const amt = Number(r.amount) || 0;
      totalRecurringPayments += amt;
      if (entry) {
        entry.recurringTotal += amt;
        entry.recurringCount += 1;
      }

      const itemDue = new Date(r.nextDueDate || r.dueDate);
      const itemDay = new Date(itemDue.getFullYear(), itemDue.getMonth(), itemDue.getDate());
      const diffDays = Math.round((itemDay.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays < 0) overdueRecurringCount++;
      else if (diffDays <= 7) upcomingRecurringCount++;

      return {
        _id: r._id,
        title: r.title,
        paymentType: r.paymentType,
        recurrenceType: r.recurrenceType,
        amount: amt,
        nextDueDate: r.nextDueDate,
        status: r.status,
        diffDays,
        isOverdue: diffDays < 0,
        isDueSoon: diffDays >= 0 && diffDays <= 7,
        memberName: mem ? mem.fullName : 'Member',
        isReadOnly: String(r.user) !== String(req.user._id),
      };
    });

    const activeMembersCount = ctx.members.filter((m) => m.status === 'active').length;
    const inactiveMembersCount = ctx.members.filter((m) => m.status === 'inactive').length;
    const pendingMembersCount = ctx.members.filter((m) => m.status === 'pending').length;

    const remainingBudget = Math.max(0, totalFamilyBudget - totalBudgetSpent);
    const memberBreakdown = Array.from(memberStatsMap.values());

    res.status(200).json({
      success: true,
      workspace: {
        ...ctx.workspace.toObject(),
        members: ctx.members.filter((m) => m.status !== 'removed').map(formatMemberPayload),
      },
      cards: {
        totalFamilyIncome,
        totalFamilyExpenses,
        totalRecurringPayments,
        totalFamilyBudget,
        remainingBudget,
        totalFamilyMembers: activeMembersCount,
        inactiveMembersCount,
        pendingMembersCount,
        netFamilySavings: totalFamilyIncome - totalFamilyExpenses,
      },
      // Backward-compatible summary fields
      totalSharedExpense: totalFamilyExpenses,
      totalContributions: totalFamilyIncome,
      memberBreakdown,
      charts: {
        incomeVsExpense: Object.values(monthlyTrendMap),
        memberExpenseComparison: memberBreakdown.map((m) => ({ name: m.name, expenses: m.expenses, memberId: m.memberId })),
        memberIncomeComparison: memberBreakdown.map((m) => ({ name: m.name, income: m.income, memberId: m.memberId })),
        categoryExpenses: Object.entries(categoryExpenseMap)
          .map(([category, total]) => ({ category, total }))
          .sort((a, b) => b.total - a.total),
        budgetUtilization,
        recurringSummary: {
          totalAmount: totalRecurringPayments,
          activeCount: recurringItems.length,
          upcomingCount: upcomingRecurringCount,
          overdueCount: overdueRecurringCount,
          items: recurringItems.slice(0, 10),
        },
      },
      recentTransactions: enrichedTransactions.slice(0, 10),
      isDbConnected: true,
    });
  } catch (err) {
    console.error('[Workspace] getFamilySummary error:', err);
    res.status(500).json({ success: false, message: 'Error retrieving family summary.' });
  }
};

module.exports = {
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
};
