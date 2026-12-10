const mongoose = require('mongoose');
const Workspace = require('../models/Workspace');
const FamilyMember = require('../models/FamilyMember');
const FamilyInvitation = require('../models/FamilyInvitation');
const User = require('../models/User');
const Notification = require('../models/Notification');

const isDbReady = () => mongoose.connection.readyState === 1;

const normalizeRole = (role) => {
  const r = String(role || '').trim().toLowerCase();
  if (r === 'head_of_family' || r === 'head' || r === 'owner' || r === 'head of family') {
    return 'head_of_family';
  }
  return 'family_member';
};

const isHeadRole = (role) => normalizeRole(role) === 'head_of_family';

const roleDisplayLabel = (role) => (isHeadRole(role) ? 'Head of Family' : 'Family Member');

const cleanPhoneNumber = (phone) => {
  const digits = String(phone || '').replace(/[^0-9]/g, '');
  if (digits.length < 10) return '';
  return digits.slice(-10);
};

const isValidMobile = (phone) => {
  const clean = cleanPhoneNumber(phone);
  return /^\d{10}$/.test(clean);
};

const isValidEmail = (email) => {
  const trimmed = String(email || '').trim();
  if (!trimmed) return true; // optional unless required
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
};

const normalizeStatus = (status) => {
  const s = String(status || 'active').trim().toLowerCase();
  if (s === 'invited' || s === 'pending' || s === 'pending_invitation') return 'pending';
  if (s === 'inactive') return 'inactive';
  if (s === 'removed') return 'removed';
  return 'active';
};

/**
 * Syncs a Workspace (type: 'family') members array into the normalized FamilyMember collection
 * and ensures userId links are populated if matching User accounts exist.
 */
const syncWorkspaceToFamilyMembers = async (workspace) => {
  if (!workspace || workspace.type !== 'family' || !isDbReady()) return [];

  const existingDocs = await FamilyMember.find({ familyId: workspace._id });
  const docById = new Map(existingDocs.map((d) => [String(d._id), d]));
  const docByPhone = new Map(existingDocs.map((d) => [d.mobileNumber, d]));

  let wsChanged = false;
  const syncedMembers = [];

  for (const sub of workspace.members || []) {
    const cleanPhone = cleanPhoneNumber(sub.phoneNumber);
    if (!cleanPhone) continue;

    let linkedUserId = sub.user || null;
    if (!linkedUserId) {
      const matchedUser = await User.findOne({ phoneNumber: cleanPhone }).select('_id name email avatar');
      if (matchedUser) {
        linkedUserId = matchedUser._id;
        sub.user = matchedUser._id;
        wsChanged = true;
      }
    }

    const isOwnerUser = String(linkedUserId || '') === String(workspace.owner);
    const normRole = isOwnerUser ? 'head_of_family' : normalizeRole(sub.role);
    const normStatus = isOwnerUser ? 'active' : normalizeStatus(sub.status);

    let fmDoc = docById.get(String(sub._id)) || docByPhone.get(cleanPhone);
    if (!fmDoc) {
      fmDoc = await FamilyMember.create({
        _id: mongoose.isValidObjectId(sub._id) ? sub._id : undefined,
        familyId: workspace._id,
        userId: linkedUserId,
        fullName: sub.name || (isOwnerUser ? 'Head of Family' : 'Family Member'),
        email: sub.email || '',
        mobileNumber: cleanPhone,
        relationship: sub.relationship || (isOwnerUser ? 'Head of Family' : 'Family Member'),
        profileImage: sub.profileImage || '',
        role: normRole,
        status: normStatus,
        monthlyBudget: Number(sub.monthlyBudget) || 0,
        notes: sub.notes || '',
        invitedBy: sub.invitedBy || workspace.owner,
        joinedAt: sub.joinedAt || new Date(),
      });
    } else {
      let fmChanged = false;
      if (!fmDoc.userId && linkedUserId) {
        fmDoc.userId = linkedUserId;
        fmChanged = true;
      }
      if (isOwnerUser && fmDoc.role !== 'head_of_family') {
        fmDoc.role = 'head_of_family';
        fmDoc.status = 'active';
        fmChanged = true;
      }
      if (fmChanged) await fmDoc.save();
    }

    if (sub.role !== fmDoc.role || sub.status !== fmDoc.status) {
      sub.role = fmDoc.role;
      sub.status = fmDoc.status;
      wsChanged = true;
    }

    syncedMembers.push(fmDoc);
  }

  // Ensure owner is always represented as an active head_of_family
  const hasActiveHead = syncedMembers.some((m) => m.role === 'head_of_family' && m.status === 'active');
  if (!hasActiveHead && workspace.owner) {
    const ownerUser = await User.findById(workspace.owner).select('_id phoneNumber name email avatar');
    if (ownerUser) {
      const ownerPhone = cleanPhoneNumber(ownerUser.phoneNumber) || String(ownerUser._id).slice(-10);
      const fmHead = await FamilyMember.create({
        familyId: workspace._id,
        userId: ownerUser._id,
        fullName: ownerUser.name || 'Head of Family',
        email: ownerUser.email || '',
        mobileNumber: ownerPhone,
        relationship: 'Head of Family',
        profileImage: ownerUser.avatar || '',
        role: 'head_of_family',
        status: 'active',
        invitedBy: ownerUser._id,
      });
      workspace.members.unshift({
        _id: fmHead._id,
        user: ownerUser._id,
        phoneNumber: ownerPhone,
        name: fmHead.fullName,
        email: fmHead.email,
        relationship: 'Head of Family',
        role: 'head_of_family',
        status: 'active',
      });
      wsChanged = true;
      syncedMembers.unshift(fmHead);
    }
  }

  if (wsChanged) {
    await workspace.save().catch(() => {});
  }

  return syncedMembers;
};

/**
 * Links a User document (after login/registration) to any matching FamilyMember / Workspace subdocs
 * matching their mobileNumber.
 */
const linkUserToFamiliesOnLogin = async (user) => {
  if (!user || !isDbReady()) return;
  const cleanPhone = cleanPhoneNumber(user.phoneNumber);
  const cleanEmail = user.email ? String(user.email).trim().toLowerCase() : '';

  try {
    if (cleanPhone) {
      // 1. Update FamilyMember records with matching mobileNumber and missing userId
      await FamilyMember.updateMany(
        { mobileNumber: cleanPhone, $or: [{ userId: null }, { userId: { $exists: false } }] },
        {
          $set: {
            userId: user._id,
            ...(user.avatar ? { profileImage: user.avatar } : {}),
          },
        }
      );

      // 2. Sync any Workspace documents that have this phoneNumber in members without user link
      const workspaces = await Workspace.find({
        type: 'family',
        status: 'active',
        'members.phoneNumber': cleanPhone,
      });

      for (const ws of workspaces) {
        let modified = false;
        ws.members.forEach((m) => {
          if (cleanPhoneNumber(m.phoneNumber) === cleanPhone && !m.user) {
            m.user = user._id;
            modified = true;
          }
        });
        if (modified) {
          await ws.save().catch(() => {});
        }
        await syncWorkspaceToFamilyMembers(ws);
      }
    }

    // 3. Link any pending FamilyInvitation matching this user's phone or email
    const matchClauses = [];
    if (cleanPhone) matchClauses.push({ recipientMobile: cleanPhone });
    if (cleanEmail) matchClauses.push({ recipientEmail: cleanEmail });

    if (matchClauses.length > 0) {
      const pendingInvs = await FamilyInvitation.find({
        status: 'pending',
        expiresAt: { $gt: new Date() },
        $or: matchClauses,
      }).populate('familyId', 'name').populate('invitedBy', 'name phoneNumber');

      for (const inv of pendingInvs) {
        if (!inv.invitedUserId || String(inv.invitedUserId) !== String(user._id)) {
          inv.invitedUserId = user._id;
          await inv.save().catch(() => {});
        }

        const existingNotif = await Notification.findOne({
          user: user._id,
          invitationId: inv._id,
          type: 'family_invitation',
        });

        if (!existingNotif && inv.familyId) {
          const headName = inv.invitedBy?.name || 'Head of Family';
          const famName = inv.familyId?.name || 'Family Group';
          await Notification.create({
            user: user._id,
            familyId: inv.familyId._id,
            invitationId: inv._id,
            relatedId: inv._id,
            title: 'Family Invitation Received',
            message: `You have received an invitation to join ${famName} from ${headName}.`,
            type: 'family_invitation',
            metadata: {
              invitationId: String(inv._id),
              familyId: String(inv.familyId._id),
              familyName: famName,
              invitedByName: headName,
              relationship: inv.relationship,
              invitationDate: inv.createdAt,
              expiresAt: inv.expiresAt,
              status: inv.status,
              message: inv.message || '',
            },
          });
        }
      }
    }
  } catch (err) {
    console.warn('[FamilyAuth] linkUserToFamiliesOnLogin warning:', err.message);
  }
};

/**
 * Resolves the authenticated user's active family context.
 * If requestedFamilyId is provided, validates strict membership & isolation.
 */
const resolveFamilyContext = async (reqUser, requestedFamilyId = null) => {
  if (!reqUser || !reqUser._id) {
    return { authorized: false, status: 401, message: 'Authentication required.' };
  }

  const userId = reqUser._id;
  const cleanPhone = cleanPhoneNumber(reqUser.phoneNumber);

  if (!isDbReady()) {
    return { authorized: true, isDbConnected: false, workspace: null, member: null, role: null, isHead: false, members: [] };
  }

  // Ensure any pending phone links are attached
  await linkUserToFamiliesOnLogin(reqUser);

  if (requestedFamilyId) {
    if (!mongoose.isValidObjectId(requestedFamilyId)) {
      return { authorized: false, status: 400, message: 'Invalid family ID format.' };
    }

    const ws = await Workspace.findOne({ _id: requestedFamilyId, type: 'family', status: 'active' });
    if (!ws) {
      return { authorized: false, status: 404, message: 'Family workspace not found.' };
    }

    const members = await syncWorkspaceToFamilyMembers(ws);
    const activeMember = members.find(
      (m) =>
        m.status === 'active' &&
        (String(m.userId || '') === String(userId) || (cleanPhone && m.mobileNumber === cleanPhone))
    );

    if (!activeMember) {
      return {
        authorized: false,
        status: 403,
        message: 'Access denied: You are not an active member of this family.',
      };
    }

    return {
      authorized: true,
      workspace: ws,
      member: activeMember,
      role: activeMember.role,
      isHead: activeMember.role === 'head_of_family',
      members,
    };
  }

  // Auto-resolve primary active family for user (preferring head_of_family role)
  const memberships = await FamilyMember.find({
    $or: [
      { userId },
      ...(cleanPhone ? [{ mobileNumber: cleanPhone }] : []),
    ],
    status: 'active',
  }).sort({ role: 1, createdAt: 1 }); // 'family_member' vs 'head_of_family' -> pick head explicitly below

  if (memberships.length === 0) {
    // Check legacy Workspaces not yet synced
    const legacyWs = await Workspace.findOne({
      type: 'family',
      status: 'active',
      $or: [{ owner: userId }, { 'members.user': userId }, ...(cleanPhone ? [{ 'members.phoneNumber': cleanPhone }] : [])],
    });
    if (!legacyWs) {
      return { authorized: true, workspace: null, member: null, role: null, isHead: false, members: [] };
    }
    const members = await syncWorkspaceToFamilyMembers(legacyWs);
    const activeMember = members.find(
      (m) => m.status === 'active' && (String(m.userId || '') === String(userId) || (cleanPhone && m.mobileNumber === cleanPhone))
    );
    if (!activeMember) {
      return { authorized: true, workspace: null, member: null, role: null, isHead: false, members: [] };
    }
    return {
      authorized: true,
      workspace: legacyWs,
      member: activeMember,
      role: activeMember.role,
      isHead: activeMember.role === 'head_of_family',
      members,
    };
  }

  // Prefer active family where user is head_of_family
  const preferred = memberships.find((m) => m.role === 'head_of_family') || memberships[0];
  const ws = await Workspace.findOne({ _id: preferred.familyId, type: 'family', status: 'active' });
  if (!ws) {
    return { authorized: true, workspace: null, member: null, role: null, isHead: false, members: [] };
  }
  const members = await syncWorkspaceToFamilyMembers(ws);
  const activeMember = members.find((m) => String(m._id) === String(preferred._id)) || preferred;

  return {
    authorized: true,
    workspace: ws,
    member: activeMember,
    role: activeMember.role,
    isHead: activeMember.role === 'head_of_family',
    members,
  };
};

/**
 * Returns user's active family ID (or null if none). Used when creating new records.
 */
const getActiveFamilyIdForUser = async (reqUser) => {
  if (!reqUser || !reqUser._id || !isDbReady()) return null;
  const ctx = await resolveFamilyContext(reqUser, null);
  return ctx.workspace ? ctx.workspace._id : null;
};

/**
 * Builds member lookup maps and query conditions for family-scoped records.
 * Preserves historical records tagged with familyId for inactive/removed members,
 * and includes untagged (familyId: null) records belonging to current active members.
 */
const getFamilyMemberMaps = (members = []) => {
  const activeUserIds = [];
  const allNonRemovedUserIds = [];
  const memberByUserId = new Map();
  const memberById = new Map();

  for (const m of members) {
    memberById.set(String(m._id), m);
    if (m.userId) {
      const uidStr = String(m.userId);
      memberByUserId.set(uidStr, m);
      if (m.status === 'active') {
        activeUserIds.push(new mongoose.Types.ObjectId(uidStr));
      }
      if (m.status === 'active' || m.status === 'inactive') {
        allNonRemovedUserIds.push(new mongoose.Types.ObjectId(uidStr));
      }
    }
  }

  return { activeUserIds, allNonRemovedUserIds, memberByUserId, memberById };
};

const buildFamilyRecordScopeQuery = (familyId, activeUserIds = [], targetMemberUserId = null) => {
  const famObjId = new mongoose.Types.ObjectId(String(familyId));

  if (targetMemberUserId) {
    const targetObjId = mongoose.Types.ObjectId.isValid(targetMemberUserId)
      ? new mongoose.Types.ObjectId(String(targetMemberUserId))
      : targetMemberUserId;
    return {
      user: targetObjId,
      $or: [{ familyId: famObjId }, { familyId: null }],
    };
  }

  const orClauses = [{ familyId: famObjId }];
  if (activeUserIds.length > 0) {
    orClauses.push({ user: { $in: activeUserIds }, familyId: null });
  }
  return { $or: orClauses };
};

/**
 * Computes date range for dashboard/report filters.
 */
const getDateRangeFromFilter = (timeframe = 'all', startDate = null, endDate = null) => {
  const now = new Date();
  let start = null;
  let end = null;

  const tf = String(timeframe || 'all').toLowerCase();

  if (tf === 'custom' || (startDate || endDate)) {
    if (startDate) {
      start = new Date(startDate);
      start.setHours(0, 0, 0, 0);
    }
    if (endDate) {
      end = new Date(endDate);
      end.setHours(23, 59, 59, 999);
    }
    return { start, end };
  }

  if (tf === 'today') {
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  } else if (tf === 'week' || tf === 'this_week') {
    const day = now.getDay(); // 0 = Sun
    const diffToMonday = day === 0 ? 6 : day - 1;
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMonday, 0, 0, 0, 0);
    end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  } else if (tf === 'month' || tf === 'this_month') {
    start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  } else if (tf === 'last_month') {
    start = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
    end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
  } else if (tf === 'quarter' || tf === 'this_quarter') {
    const q = Math.floor(now.getMonth() / 3);
    start = new Date(now.getFullYear(), q * 3, 1, 0, 0, 0, 0);
    end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  } else if (tf === 'year' || tf === 'this_year') {
    start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
    end = new Date(now.getFullYear(), 11, 31, 23, 59, 59, 999);
  }

  return { start, end };
};

/**
 * Helper to create a family notification safely without exposing private numbers to unauthorized users.
 */
const createFamilyNotification = async ({ userId, familyId, invitationId = null, title, message, type = 'family_activity', relatedId = null, metadata = null }) => {
  if (!userId || !isDbReady()) return null;
  try {
    return await Notification.create({
      user: userId,
      familyId: familyId || null,
      invitationId: invitationId || null,
      title,
      message,
      type,
      relatedId,
      metadata,
    });
  } catch (err) {
    console.warn('[FamilyAuth] Notification create failed:', err.message);
    return null;
  }
};

module.exports = {
  normalizeRole,
  isHeadRole,
  roleDisplayLabel,
  cleanPhoneNumber,
  isValidMobile,
  isValidEmail,
  normalizeStatus,
  syncWorkspaceToFamilyMembers,
  linkUserToFamiliesOnLogin,
  resolveFamilyContext,
  getActiveFamilyIdForUser,
  getFamilyMemberMaps,
  buildFamilyRecordScopeQuery,
  getDateRangeFromFilter,
  createFamilyNotification,
};

