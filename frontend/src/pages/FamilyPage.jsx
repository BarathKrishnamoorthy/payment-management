import React, { useState, useEffect } from 'react';
import {
  Users,
  UserPlus,
  Trash2,
  Edit3,
  Eye,
  PlusCircle,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  TrendingUp,
  TrendingDown,
  Crown,
  HeartHandshake,
  Mail,
  Calendar,
  CreditCard,
  RotateCcw,
  ChevronRight,
  Lock,
  Wallet,
  Target,
  UserCheck,
  UserX,
  BarChart3,
  Clock,
  AlertTriangle,
  ShieldCheck,
  Send,
  RefreshCw,
  Ban
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend
} from 'recharts';
import confetti from 'canvas-confetti';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { ModuleTour } from '../components/walkthrough/ModuleTour';

export const FamilyPage = () => {
  const { user, setModuleTutorialDone } = useAuth();
  const [familyWorkspaces, setFamilyWorkspaces] = useState([]);
  const [familyWorkspace, setFamilyWorkspace] = useState(null);
  const [pendingInvitations, setPendingInvitations] = useState([]);
  const [familyInvitations, setFamilyInvitations] = useState([]);
  const [invitationCounts, setInvitationCounts] = useState({ pending: 0, accepted: 0, rejected: 0, expired: 0, cancelled: 0 });
  const [invitationFilter, setInvitationFilter] = useState('pending'); // 'pending' | 'accepted' | 'rejected' | 'expired' | 'cancelled'
  const [selectedInvitationDetail, setSelectedInvitationDetail] = useState(null);
  const [familySummary, setFamilySummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [pageError, setPageError] = useState('');
  const [pageSuccess, setPageSuccess] = useState('');

  // Edit Family Name & Privacy Settings
  const [showEditFamilyModal, setShowEditFamilyModal] = useState(false);
  const [editFamilyName, setEditFamilyName] = useState('');
  const [updatingFamily, setUpdatingFamily] = useState(false);
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [privacySettings, setPrivacySettings] = useState({
    shareIncomeWithFamily: user?.privacySettings?.shareIncomeWithFamily !== false,
    shareExpensesWithFamily: user?.privacySettings?.shareExpensesWithFamily !== false,
    shareBudgetsWithFamily: user?.privacySettings?.shareBudgetsWithFamily !== false,
    shareRecurringWithFamily: user?.privacySettings?.shareRecurringWithFamily !== false,
  });

  // Dashboard filters (Head of Family)
  const [timeframe, setTimeframe] = useState('all'); // 'all' | 'today' | 'week' | 'month' | 'last_month' | 'year' | 'custom'
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedFilterMember, setSelectedFilterMember] = useState('all');
  const [activeView, setActiveView] = useState('dashboard'); // 'dashboard' | 'members' | 'invitations'

  // Tour state
  const [showTour, setShowTour] = useState(false);

  // Create Family Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [familyName, setFamilyName] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  // Invite Family Member Modal (Invitation-only)
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [memberName, setMemberName] = useState('');
  const [memberPhone, setMemberPhone] = useState('');
  const [memberRelationship, setMemberRelationship] = useState('Spouse');
  const [memberEmail, setMemberEmail] = useState('');
  const [inviteMessage, setInviteMessage] = useState('');
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [inviteSuccess, setInviteSuccess] = useState('');

  // Edit Member Modal
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingMember, setEditingMember] = useState(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRelationship, setEditRelationship] = useState('Spouse');
  const [editEmail, setEditEmail] = useState('');
  const [editStatus, setEditStatus] = useState('active');
  const [editProfileImage, setEditProfileImage] = useState('');
  const [editBudget, setEditBudget] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [updating, setUpdating] = useState(false);
  const [editError, setEditError] = useState('');
  const [editSuccess, setEditSuccess] = useState('');

  // Confirmation Dialog State
  const [confirmDialog, setConfirmDialog] = useState(null); // { title, message, confirmLabel, variant, onConfirm }
  const [actionLoading, setActionLoading] = useState(false);

  // View Member Details Modal (Read-only for other members)
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [selectedMember, setSelectedMember] = useState(null);
  const [memberPayments, setMemberPayments] = useState([]);
  const [memberRecurring, setMemberRecurring] = useState([]);
  const [memberBudgets, setMemberBudgets] = useState([]);
  const [memberTotalPaid, setMemberTotalPaid] = useState(0);
  const [memberTotalIncome, setMemberTotalIncome] = useState(0);
  const [memberIsReadOnly, setMemberIsReadOnly] = useState(true);
  const [loadingDetails, setLoadingDetails] = useState(false);

  // Add Self Payment Modal (only when viewing own profile)
  const [showAddPaymentModal, setShowAddPaymentModal] = useState(false);
  const [paymentTargetMember, setPaymentTargetMember] = useState(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentType, setPaymentType] = useState('debit');
  const [paymentCategory, setPaymentCategory] = useState('Household');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().split('T')[0]);
  const [paymentReason, setPaymentReason] = useState('');
  const [paymentRef, setPaymentRef] = useState('');
  const [savingPayment, setSavingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [paymentSuccess, setPaymentSuccess] = useState('');

  const isHeadOfFamily = Boolean(
    familyWorkspace &&
    (familyWorkspace.isHeadOfFamily ||
      familyWorkspace.myRole === 'head_of_family' ||
      familyWorkspace.myRole === 'owner' ||
      String(familyWorkspace.owner) === String(user?._id || user?.id))
  );

  const tourSteps = [
    {
      targetId: 'fam-header',
      targetName: 'Family Financial Management',
      title: 'Role-Based Family Finance',
      description: 'The Head of Family monitors all members’ income, expenses, budgets, and recurring dues in read-only mode, while each member manages their own records.',
      placement: 'bottom',
    },
    {
      targetId: 'fam-members-section',
      targetName: 'Family Members Directory',
      title: 'Members & Roles',
      description: 'Manage family members, roles, statuses (Active / Inactive / Pending), and view member-wise summaries.',
      placement: 'top',
    },
  ];

  const formatCurrency = (num) => '₹' + Number(num || 0).toLocaleString('en-IN');

  const fetchSummaryForWorkspace = async (ws, tf = timeframe, sDate = startDate, eDate = endDate, memId = selectedFilterMember) => {
    if (!ws) return;
    const isHead =
      ws.isHeadOfFamily ||
      ws.myRole === 'head_of_family' ||
      ws.myRole === 'owner' ||
      String(ws.owner) === String(user?._id || user?.id);

    if (!isHead) {
      setFamilySummary(null);
      return;
    }

    try {
      setSummaryLoading(true);
      const params = { timeframe: tf };
      if (tf === 'custom') {
        if (sDate) params.startDate = sDate;
        if (eDate) params.endDate = eDate;
      }
      if (memId && memId !== 'all') {
        params.memberId = memId;
      }
      const [sumRes, invRes] = await Promise.all([
        api.getFamilySummary(ws._id, params),
        api.getFamilyInvitations(ws._id).catch(() => null),
      ]);
      if (sumRes && sumRes.success) {
        setFamilySummary(sumRes);
      }
      if (invRes && invRes.success) {
        setFamilyInvitations(invRes.invitations || []);
        setInvitationCounts(invRes.counts || { pending: 0, accepted: 0, rejected: 0, expired: 0, cancelled: 0 });
      }
    } catch (err) {
      console.error('Error fetching family summary:', err);
    } finally {
      setSummaryLoading(false);
    }
  };

  const fetchWorkspacesAndSummary = async (preferredFamilyId = null) => {
    try {
      setLoading(true);
      const res = await api.getWorkspaces();
      if (res && res.success) {
        const fams = (res.workspaces || []).filter((w) => w.type === 'family');
        setFamilyWorkspaces(fams);
        setPendingInvitations(res.pendingInvitations || []);

        const targetId = preferredFamilyId || familyWorkspace?._id;
        const selected = (targetId && fams.find((f) => String(f._id) === String(targetId))) || fams[0] || null;
        setFamilyWorkspace(selected);

        if (selected) {
          await fetchSummaryForWorkspace(selected);
        } else {
          setFamilySummary(null);
        }
      } else {
        setPageError(res?.message || 'Unable to load family data.');
      }
    } catch (err) {
      console.error('Error fetching family data:', err);
      setPageError(err.message || 'Unable to load family workspace.');
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateFamily = async (e) => {
    e.preventDefault();
    if (!editFamilyName.trim() || !familyWorkspace) return;
    setUpdatingFamily(true);
    setPageError('');
    try {
      await api.updateFamilyWorkspace(familyWorkspace._id, { name: editFamilyName.trim() });
      setShowEditFamilyModal(false);
      setPageSuccess('Family group name updated.');
      setTimeout(() => setPageSuccess(''), 3500);
      fetchWorkspacesAndSummary(familyWorkspace._id);
    } catch (err) {
      setPageError(err.message || 'Failed to update family group.');
    } finally {
      setUpdatingFamily(false);
    }
  };

  const handleLeaveFamily = async () => {
    if (!familyWorkspace) return;
    if (!window.confirm(`Leave "${familyWorkspace.name}"? You will no longer share records with this family group.`)) return;
    setPageError('');
    try {
      await api.leaveFamilyWorkspace(familyWorkspace._id);
      setPageSuccess(`You left ${familyWorkspace.name}.`);
      setTimeout(() => setPageSuccess(''), 3500);
      setFamilyWorkspace(null);
      fetchWorkspacesAndSummary();
    } catch (err) {
      setPageError(err.message || 'Failed to leave family group.');
    }
  };

  const handleTogglePrivacy = async (field) => {
    const next = { ...privacySettings, [field]: !privacySettings[field] };
    setPrivacySettings(next);
    setSavingPrivacy(true);
    try {
      await api.updatePreferences({ privacySettings: next });
      if (familyWorkspace && isHeadOfFamily) {
        fetchSummaryForWorkspace(familyWorkspace);
      }
    } catch (err) {
      setPageError(err.message || 'Failed to save privacy settings.');
    } finally {
      setSavingPrivacy(false);
    }
  };

  useEffect(() => {
    fetchWorkspacesAndSummary();
  }, []);

  useEffect(() => {
    if (familyWorkspace && isHeadOfFamily) {
      if (timeframe === 'custom' && !startDate && !endDate) return;
      fetchSummaryForWorkspace(familyWorkspace, timeframe, startDate, endDate, selectedFilterMember);
    }
  }, [timeframe, startDate, endDate, selectedFilterMember]);

  // First-time tutorial walkthrough check
  useEffect(() => {
    const rawId = user?._id || user?.id || '';
    const isDoneLocally = rawId && localStorage.getItem(`rb_tut_family_${rawId}`) === 'done';
    const isDoneServer = Boolean(user?.tutorialStatus?.family);

    if (user && !isDoneLocally && !isDoneServer && !loading) {
      const t = setTimeout(() => setShowTour(true), 400);
      return () => clearTimeout(t);
    }
  }, [user?.tutorialStatus?.family, loading]);

  const handleFinishTour = () => {
    setShowTour(false);
    const rawId = user?._id || user?.id || '';
    if (rawId) localStorage.setItem(`rb_tut_family_${rawId}`, 'done');
    setModuleTutorialDone('family');
  };

  const handleCreateFamily = async (e) => {
    e.preventDefault();
    setCreateError('');
    if (!familyName.trim()) {
      setCreateError('Please enter a family group name.');
      return;
    }

    try {
      setCreating(true);
      const res = await api.createFamilyWorkspace({
        name: familyName.trim(),
        ownerName: user?.name && user.name !== 'Customer' ? user.name : undefined,
        ownerPhone: user?.phoneNumber || undefined,
      });
      if (res && res.success) {
        setShowCreateModal(false);
        setFamilyName('');
        await fetchWorkspacesAndSummary(res.workspace?._id);
        try { confetti({ particleCount: 60, spread: 70, origin: { y: 0.6 } }); } catch (err) {}
      }
    } catch (err) {
      setCreateError(err.message || 'Failed to create family group.');
    } finally {
      setCreating(false);
    }
  };

  const handleAcceptInvitation = async (inv) => {
    try {
      setLoading(true);
      await api.acceptFamilyInvitation(inv.invitationId || inv._id);
      await fetchWorkspacesAndSummary(inv.familyId);
      try { confetti({ particleCount: 50, spread: 70, origin: { y: 0.6 } }); } catch (err) {}
    } catch (err) {
      alert(err.message || 'Failed to accept invitation.');
    } finally {
      setLoading(false);
    }
  };

  const handleRejectInvitation = (inv) => {
    setConfirmDialog({
      title: 'Reject Family Invitation',
      message: `Are you sure you want to reject the invitation to join "${inv.familyName}" from ${inv.invitedByName || 'Head of Family'}? You will not become a member of this family.`,
      confirmLabel: 'Reject Invitation',
      variant: 'rose',
      onConfirm: async () => {
        try {
          setActionLoading(true);
          await api.rejectFamilyInvitation(inv.invitationId || inv._id);
          setConfirmDialog(null);
          await fetchWorkspacesAndSummary();
        } catch (err) {
          alert(err.message || 'Failed to reject invitation.');
        } finally {
          setActionLoading(false);
        }
      },
    });
  };

  const handleResendInvitation = async (inv) => {
    try {
      await api.resendFamilyInvitation(familyWorkspace._id, inv._id);
      await fetchSummaryForWorkspace(familyWorkspace);
    } catch (err) {
      alert(err.message || 'Failed to resend invitation.');
    }
  };

  const handleCancelInvitation = (inv) => {
    setConfirmDialog({
      title: 'Cancel Pending Invitation',
      message: `Cancel the pending invitation sent to ${inv.recipientName || inv.recipientMobile || inv.recipientEmail}? The recipient will no longer be able to accept it.`,
      confirmLabel: 'Cancel Invitation',
      variant: 'rose',
      onConfirm: async () => {
        try {
          setActionLoading(true);
          await api.cancelFamilyInvitation(familyWorkspace._id, inv._id);
          setConfirmDialog(null);
          await fetchSummaryForWorkspace(familyWorkspace);
        } catch (err) {
          alert(err.message || 'Failed to cancel invitation.');
        } finally {
          setActionLoading(false);
        }
      },
    });
  };

  const handleInviteMember = async (e) => {
    e.preventDefault();
    setInviteError('');
    setInviteSuccess('');

    const rawPhone = memberPhone.trim();
    const rawEmail = memberEmail.trim();

    if (!rawPhone && !rawEmail) {
      setInviteError('Please enter a registered email address or 10-digit mobile number.');
      return;
    }

    let cleanPhone = '';
    if (rawPhone) {
      cleanPhone = rawPhone.replace(/[^0-9]/g, '').slice(-10);
      if (cleanPhone.length !== 10) {
        setInviteError('Please provide a valid 10-digit mobile number.');
        return;
      }
    }

    if (rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      setInviteError('Please provide a valid email address.');
      return;
    }

    try {
      setInviting(true);
      const res = await api.sendFamilyInvitation(familyWorkspace._id, {
        fullName: memberName.trim(),
        recipientEmail: rawEmail,
        recipientMobile: cleanPhone,
        relationship: memberRelationship,
        message: inviteMessage.trim(),
      });

      if (res && res.success) {
        setInviteSuccess(res.message || 'Invitation sent! They will join once they accept.');
        setMemberName('');
        setMemberPhone('');
        setMemberEmail('');
        setInviteMessage('');
        setTimeout(() => {
          setShowInviteModal(false);
          setInviteSuccess('');
        }, 1200);
        await fetchWorkspacesAndSummary(familyWorkspace._id);
        setActiveView('invitations');
        setInvitationFilter('pending');
      }
    } catch (err) {
      setInviteError(err.message || 'Failed to send invitation.');
    } finally {
      setInviting(false);
    }
  };

  const handleOpenEdit = (m) => {
    setEditingMember(m);
    setEditName(m.fullName || m.name || '');
    setEditPhone((m.mobileNumber || m.phoneNumber || '').slice(-10));
    setEditRelationship(m.relationship || 'Spouse');
    setEditEmail(m.email || '');
    setEditStatus(m.status || 'active');
    setEditProfileImage(m.profileImage || '');
    setEditBudget(m.monthlyBudget ? String(m.monthlyBudget) : '');
    setEditNotes(m.notes || '');
    setEditError('');
    setEditSuccess('');
    setShowEditModal(true);
  };

  const handleUpdateMember = async (e) => {
    e.preventDefault();
    setEditError('');
    setEditSuccess('');

    if (!editName.trim()) {
      setEditError('Member name is required.');
      return;
    }

    const cleanPhone = editPhone.replace(/[^0-9]/g, '').slice(-10);
    if (cleanPhone.length !== 10) {
      setEditError('Please enter a valid 10-digit mobile number.');
      return;
    }

    if (editEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(editEmail.trim())) {
      setEditError('Please provide a valid email address.');
      return;
    }

    try {
      setUpdating(true);
      const res = await api.updateFamilyMember(familyWorkspace._id, editingMember._id, {
        fullName: editName.trim(),
        name: editName.trim(),
        mobileNumber: cleanPhone,
        phoneNumber: cleanPhone,
        relationship: editRelationship,
        email: editEmail.trim(),
        status: editingMember.role === 'head_of_family' ? 'active' : editStatus,
        profileImage: editProfileImage.trim(),
        monthlyBudget: Number(editBudget) || 0,
        notes: editNotes.trim(),
      });

      if (res && res.success) {
        setEditSuccess('Member details updated successfully!');
        setTimeout(() => {
          setShowEditModal(false);
          setEditSuccess('');
        }, 900);
        await fetchWorkspacesAndSummary(familyWorkspace._id);
      }
    } catch (err) {
      setEditError(err.message || 'Failed to update member.');
    } finally {
      setUpdating(false);
    }
  };

  const handleToggleMemberStatus = (member) => {
    const nextStatus = member.status === 'active' ? 'inactive' : 'active';
    setConfirmDialog({
      title: nextStatus === 'inactive' ? 'Deactivate Family Member' : 'Reactivate Family Member',
      message:
        nextStatus === 'inactive'
          ? `Deactivating ${member.fullName || member.name} will revoke their active family access while preserving all their historical financial records.`
          : `Reactivate ${member.fullName || member.name} to restore active family membership?`,
      confirmLabel: nextStatus === 'inactive' ? 'Deactivate Member' : 'Reactivate Member',
      variant: nextStatus === 'inactive' ? 'amber' : 'emerald',
      onConfirm: async () => {
        try {
          setActionLoading(true);
          await api.updateFamilyMemberStatus(familyWorkspace._id, member._id, nextStatus);
          setConfirmDialog(null);
          await fetchWorkspacesAndSummary(familyWorkspace._id);
        } catch (err) {
          alert(err.message || 'Failed to update status.');
        } finally {
          setActionLoading(false);
        }
      },
    });
  };

  const handleRemoveMember = (member) => {
    setConfirmDialog({
      title: 'Remove Family Member',
      message: `Are you sure you want to remove ${member.fullName || member.name} from ${familyWorkspace.name}? Their historical transactions and budgets will remain safely preserved for family audit history.`,
      confirmLabel: 'Remove Member',
      variant: 'rose',
      onConfirm: async () => {
        try {
          setActionLoading(true);
          await api.removeFamilyMember(familyWorkspace._id, member._id);
          setConfirmDialog(null);
          await fetchWorkspacesAndSummary(familyWorkspace._id);
        } catch (err) {
          alert(err.message || 'Failed to remove member.');
        } finally {
          setActionLoading(false);
        }
      },
    });
  };

  const handleOpenDetails = async (m) => {
    const isSelf =
      String(m.userId || m.user || '') === String(user?._id || user?.id) ||
      (m.mobileNumber && user?.phoneNumber && m.mobileNumber.slice(-10) === user.phoneNumber.slice(-10));

    if (!isHeadOfFamily && !isSelf) {
      return; // Normal members cannot view other members' financial details
    }

    setSelectedMember(m);
    setMemberIsReadOnly(!isSelf);
    setShowDetailsModal(true);
    setLoadingDetails(true);
    try {
      const res = await api.getFamilyMemberPayments(familyWorkspace._id, m._id);
      if (res && res.success) {
        setMemberPayments(res.payments || []);
        setMemberRecurring(res.recurring || []);
        setMemberBudgets(res.budgets || []);
        setMemberTotalPaid(res.totalPaid || 0);
        setMemberTotalIncome(res.totalContributed || 0);
        setMemberIsReadOnly(res.isReadOnly !== undefined ? res.isReadOnly : !isSelf);
      }
    } catch (err) {
      console.error('Error fetching member details:', err);
    } finally {
      setLoadingDetails(false);
    }
  };

  const handleOpenAddPayment = (m) => {
    setPaymentTargetMember(m);
    setPaymentAmount('');
    setPaymentType('debit');
    setPaymentCategory('Household');
    setPaymentDate(new Date().toISOString().split('T')[0]);
    setPaymentReason('');
    setPaymentRef('');
    setPaymentError('');
    setPaymentSuccess('');
    setShowAddPaymentModal(true);
  };

  const handleSaveMemberPayment = async (e) => {
    e.preventDefault();
    setPaymentError('');
    setPaymentSuccess('');

    const numAmount = Number(paymentAmount);
    if (!numAmount || numAmount <= 0) {
      setPaymentError('Please enter a valid positive payment amount.');
      return;
    }

    try {
      setSavingPayment(true);
      const res = await api.addFamilyMemberPayment(familyWorkspace._id, paymentTargetMember._id, {
        amount: numAmount,
        type: paymentType,
        category: paymentCategory,
        date: paymentDate,
        reason: paymentReason.trim(),
        referenceNumber: paymentRef.trim(),
      });

      if (res && res.success) {
        setPaymentSuccess(res.message || 'Payment recorded!');
        setTimeout(() => {
          setShowAddPaymentModal(false);
          setPaymentSuccess('');
        }, 1000);

        await fetchWorkspacesAndSummary(familyWorkspace._id);
        if (showDetailsModal && selectedMember && String(selectedMember._id) === String(paymentTargetMember._id)) {
          const detailRes = await api.getFamilyMemberPayments(familyWorkspace._id, paymentTargetMember._id);
          if (detailRes && detailRes.success) {
            setMemberPayments(detailRes.payments || []);
            setMemberTotalPaid(detailRes.totalPaid || 0);
            setMemberTotalIncome(detailRes.totalContributed || 0);
          }
        }
        try { confetti({ particleCount: 40, spread: 50, origin: { y: 0.6 } }); } catch (err) {}
      }
    } catch (err) {
      setPaymentError(err.message || 'Failed to record payment.');
    } finally {
      setSavingPayment(false);
    }
  };

  const cards = familySummary?.cards || {
    totalFamilyIncome: familySummary?.totalContributions || 0,
    totalFamilyExpenses: familySummary?.totalSharedExpense || 0,
    totalRecurringPayments: 0,
    totalFamilyBudget: 0,
    remainingBudget: 0,
    totalFamilyMembers: (familyWorkspace?.members || []).filter((m) => m.status === 'active').length,
  };

  const memberBreakdown = familySummary?.memberBreakdown || [];
  const charts = familySummary?.charts || {};

  return (
    <div className="space-y-6 pb-12">
      <ModuleTour
        isOpen={showTour}
        onClose={handleFinishTour}
        onFinish={handleFinishTour}
        steps={tourSteps}
        moduleName="family"
      />

      {/* Header */}
      <div id="fam-header" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-1.5 h-8 bg-brand-600 rounded-full mt-1 shrink-0" />
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                Family Financial Management
              </h1>
              {familyWorkspace && (
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                    isHeadOfFamily
                      ? 'bg-amber-100 text-amber-800 border border-amber-200'
                      : 'bg-purple-100 text-brand-700 border border-purple-200'
                  }`}
                >
                  {isHeadOfFamily ? <Crown className="w-3 h-3" /> : <ShieldCheck className="w-3 h-3" />}
                  {isHeadOfFamily ? 'Head of Family' : 'Family Member'}
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
              {isHeadOfFamily
                ? 'Complete family financial monitoring with read-only oversight across all members'
                : 'View your family group directory and manage your personal financial records'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {familyWorkspaces.length > 1 && (
            <select
              value={familyWorkspace?._id || ''}
              onChange={(e) => {
                const chosen = familyWorkspaces.find((w) => String(w._id) === e.target.value);
                setFamilyWorkspace(chosen || null);
                if (chosen) fetchSummaryForWorkspace(chosen);
              }}
              className="px-3 py-2 rounded-xl border border-purple-200 bg-white text-xs font-bold text-slate-800"
            >
              {familyWorkspaces.map((fw) => (
                <option key={fw._id} value={fw._id}>{fw.name}</option>
              ))}
            </select>
          )}

          <button
            onClick={() => setShowTour(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-brand-200 bg-white hover:bg-brand-50 text-slate-700 text-xs font-bold shadow-sm transition-all"
          >
            <Sparkles className="w-3.5 h-3.5 text-brand-600" />
            <span>Tour</span>
          </button>

          {(!familyWorkspace || isHeadOfFamily) && (
            <button
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-brand-200 bg-white hover:bg-brand-50 text-brand-700 font-bold text-xs transition-all"
            >
              <Users className="w-3.5 h-3.5" />
              <span>{familyWorkspace ? 'New Family' : 'Create Family'}</span>
            </button>
          )}

          {familyWorkspace && isHeadOfFamily && (
            <button
              onClick={() => {
                setInviteError('');
                setInviteSuccess('');
                setShowInviteModal(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs transition-all shadow-purple-md"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Invite Family Member</span>
            </button>
          )}
        </div>
      </div>

      {pageError && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-between text-xs text-rose-700">
          <span className="flex items-center gap-2 font-semibold"><AlertCircle className="w-4 h-4 shrink-0" /> {pageError}</span>
          <button onClick={() => setPageError('')} className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 font-bold">Dismiss</button>
        </div>
      )}

      {pageSuccess && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-xs font-bold text-emerald-700">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{pageSuccess}</span>
        </div>
      )}

      {/* Pending Family Invitations Received (with Accept & Reject + Details) */}
      {pendingInvitations.length > 0 && (
        <div className="space-y-3">
          {pendingInvitations.map((inv) => (
            <div
              key={inv.invitationId || inv._id}
              className="p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-amber-50 via-purple-50 to-white border border-amber-200 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <HeartHandshake className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-xs sm:text-sm font-extrabold text-slate-900">
                      Family Invitation Received: {inv.familyName}
                    </p>
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black uppercase">
                      Pending
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    Invited by <span className="font-bold text-slate-800">{inv.invitedByName || 'Head of Family'}</span> •
                    Relationship: <span className="font-bold text-brand-700">{inv.relationship}</span> •
                    Sent {inv.createdAt ? new Date(inv.createdAt).toLocaleDateString('en-IN') : ''}
                  </p>
                  {inv.message && (
                    <p className="text-[11px] text-slate-500 italic mt-1">“{inv.message}”</p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  onClick={() => handleRejectInvitation(inv)}
                  className="px-3.5 py-2 rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-xs font-bold flex items-center gap-1.5"
                >
                  <UserX className="w-3.5 h-3.5" />
                  <span>Reject Invitation</span>
                </button>
                <button
                  onClick={() => handleAcceptInvitation(inv)}
                  className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-sm flex items-center gap-1.5"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Accept Invitation</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {loading ? (
        <div className="py-16 text-center">
          <div className="w-10 h-10 border-3 border-brand-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-xs font-medium text-slate-500">Loading family workspace...</p>
        </div>
      ) : !familyWorkspace ? (
        /* Empty State: Create Family Group */
        <div className="bg-white rounded-3xl border border-purple-100 p-8 sm:p-12 text-center shadow-2xs max-w-2xl mx-auto">
          <div className="w-16 h-16 rounded-3xl bg-purple-100 text-brand-700 flex items-center justify-center mx-auto mb-4 shadow-purple-sm">
            <HeartHandshake className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-black text-slate-900">Create Your Family Financial Workspace</h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-2 mb-6 max-w-md mx-auto leading-relaxed">
            Become the Head of Family to monitor household income, expenses, budgets, and recurring commitments across all family members with full transparency.
          </p>
          <button
            id="fam-create-btn"
            onClick={() => setShowCreateModal(true)}
            className="px-6 py-3 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs sm:text-sm transition-all shadow-purple-md inline-flex items-center gap-2"
          >
            <Users className="w-4 h-4" />
            <span>Create Family Group</span>
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Family Banner */}
          <div className="p-6 rounded-3xl bg-gradient-to-r from-brand-900 via-brand-800 to-purple-950 text-white shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 backdrop-blur text-brand-200 text-xs font-bold mb-2">
                <Crown className="w-3.5 h-3.5 text-amber-400" />
                <span>{isHeadOfFamily ? 'Head of Family Oversight' : 'Family Member Workspace'}</span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-2xl sm:text-3xl font-black text-white">{familyWorkspace.name}</h2>
                {isHeadOfFamily ? (
                  <button
                    onClick={() => { setEditFamilyName(familyWorkspace.name); setShowEditFamilyModal(true); }}
                    className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
                    title="Rename Family Group"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button
                    onClick={handleLeaveFamily}
                    className="px-3 py-1 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-300/30 text-rose-100 text-[11px] font-bold transition-colors"
                  >
                    Leave Family
                  </button>
                )}
              </div>
              <p className="text-xs text-brand-300 mt-1">
                {(familyWorkspace.members || []).filter((m) => m.status === 'active').length} Active Member(s) •{' '}
                {isHeadOfFamily
                  ? 'Read-only monitoring enabled for other members’ financial records'
                  : 'Your financial records remain private to you and your Head of Family (read-only)'}
              </p>
            </div>

            {isHeadOfFamily && (
              <div className="flex flex-wrap items-center gap-1.5 bg-white/10 p-1.5 rounded-2xl border border-white/15 self-start md:self-center">
                <button
                  onClick={() => setActiveView('dashboard')}
                  className={`px-3 py-2 rounded-xl text-xs font-bold transition-all ${
                    activeView === 'dashboard' ? 'bg-white text-brand-900 shadow-sm' : 'text-white/80 hover:text-white'
                  }`}
                >
                  Family Dashboard
                </button>
                <button
                  onClick={() => setActiveView('members')}
                  className={`px-3 py-2 rounded-xl text-xs font-bold transition-all ${
                    activeView === 'members' ? 'bg-white text-brand-900 shadow-sm' : 'text-white/80 hover:text-white'
                  }`}
                >
                  Active Members ({(familyWorkspace.members || []).filter((m) => m.status === 'active').length})
                </button>
                <button
                  onClick={() => setActiveView('invitations')}
                  className={`px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                    activeView === 'invitations' ? 'bg-white text-brand-900 shadow-sm' : 'text-white/80 hover:text-white'
                  }`}
                >
                  <span>Invitations</span>
                  {invitationCounts.pending > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-900 text-[10px] font-black">
                      {invitationCounts.pending}
                    </span>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* ============================================================== */}
          {/* HEAD OF FAMILY DASHBOARD                                       */}
          {/* ============================================================== */}
          {isHeadOfFamily && activeView === 'dashboard' && (
            <div className="space-y-6">
              {/* Dashboard Filter Bar */}
              <div className="p-4 rounded-3xl bg-white border border-purple-100 shadow-2xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">Period:</span>
                    {[
                      { id: 'all', label: 'All Time' },
                      { id: 'today', label: 'Today' },
                      { id: 'week', label: 'This Week' },
                      { id: 'month', label: 'This Month' },
                      { id: 'last_month', label: 'Last Month' },
                      { id: 'year', label: 'This Year' },
                      { id: 'custom', label: 'Custom Range' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        onClick={() => setTimeframe(f.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                          timeframe === f.id
                            ? 'bg-brand-600 text-white shadow-sm'
                            : 'bg-purple-50 text-slate-600 hover:bg-purple-100'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  {/* Member Filter */}
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-slate-400 uppercase">Member:</span>
                    <select
                      value={selectedFilterMember}
                      onChange={(e) => setSelectedFilterMember(e.target.value)}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white"
                    >
                      <option value="all">All Family Members</option>
                      {(familyWorkspace.members || []).map((m) => (
                        <option key={m._id} value={m._id}>
                          {m.fullName || m.name} ({m.status})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {timeframe === 'custom' && (
                  <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 text-xs">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-brand-600" />
                      <span className="text-slate-500">From:</span>
                      <input
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-500">To:</span>
                      <input
                        type="date"
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* 6 Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
                <div className="p-4 rounded-2xl bg-white border border-emerald-100 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                      Total Family Income
                    </span>
                    <TrendingUp className="w-4 h-4 text-emerald-500" />
                  </div>
                  <p className="text-xl font-black text-emerald-600 mt-2">
                    {summaryLoading ? '...' : formatCurrency(cards.totalFamilyIncome)}
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-white border border-rose-100 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                      Total Family Expenses
                    </span>
                    <TrendingDown className="w-4 h-4 text-rose-500" />
                  </div>
                  <p className="text-xl font-black text-rose-600 mt-2">
                    {summaryLoading ? '...' : formatCurrency(cards.totalFamilyExpenses)}
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-white border border-purple-100 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                      Recurring Payments
                    </span>
                    <RotateCcw className="w-4 h-4 text-brand-600" />
                  </div>
                  <p className="text-xl font-black text-brand-700 mt-2">
                    {summaryLoading ? '...' : formatCurrency(cards.totalRecurringPayments)}
                  </p>
                  <span className="text-[10px] text-slate-400">
                    {charts?.recurringSummary?.activeCount || 0} active schedule(s)
                  </span>
                </div>

                <div className="p-4 rounded-2xl bg-white border border-purple-100 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                      Total Family Budget
                    </span>
                    <Target className="w-4 h-4 text-brand-600" />
                  </div>
                  <p className="text-xl font-black text-slate-900 mt-2">
                    {summaryLoading ? '...' : formatCurrency(cards.totalFamilyBudget)}
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-white border border-purple-100 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                      Remaining Budget
                    </span>
                    <Wallet className="w-4 h-4 text-emerald-600" />
                  </div>
                  <p className="text-xl font-black text-emerald-700 mt-2">
                    {summaryLoading ? '...' : formatCurrency(cards.remainingBudget)}
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-white border border-purple-100 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                      Family Members
                    </span>
                    <Users className="w-4 h-4 text-brand-600" />
                  </div>
                  <p className="text-xl font-black text-brand-700 mt-2">
                    {cards.totalFamilyMembers} Active
                  </p>
                  <span className="text-[10px] text-slate-400">
                    {cards.inactiveMembersCount || 0} inactive • {cards.pendingMembersCount || 0} pending
                  </span>
                </div>
              </div>

              {/* Member-wise Financial Summary Table */}
              <div className="bg-white rounded-3xl border border-purple-100 p-6 shadow-2xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                      <span>Member-Wise Financial Summary</span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">
                        <Lock className="w-3 h-3" /> Read-Only Oversight
                      </span>
                    </h3>
                    <p className="text-xs text-slate-500">Live figures aggregated from actual member database records</p>
                  </div>
                </div>

                {/* Mobile Responsive Cards (< md) */}
                <div className="md:hidden space-y-3">
                  {memberBreakdown.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-400">No member records found for the selected filter.</p>
                  ) : (
                    memberBreakdown.map((mb) => {
                      const matchedMemberObj = (familyWorkspace.members || []).find(
                        (m) => String(m._id) === String(mb.memberId)
                      );
                      return (
                        <div key={String(mb.memberId || mb.name)} className="p-4 rounded-2xl border border-purple-100 bg-purple-50/20 space-y-2.5 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-bold text-slate-900">{mb.name}</p>
                              <p className="text-[11px] text-brand-700 font-semibold">
                                {mb.role === 'head_of_family' ? 'Head of Family' : 'Family Member'} • {mb.relationship}
                              </p>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                mb.status === 'active'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : mb.status === 'inactive'
                                  ? 'bg-slate-200 text-slate-600'
                                  : 'bg-amber-100 text-amber-700'
                              }`}
                            >
                              {mb.status}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-purple-100/60">
                            <div>
                              <span className="text-[10px] text-slate-400 block">Income</span>
                              <span className="font-bold text-emerald-600">{formatCurrency(mb.income)}</span>
                            </div>
                            <div>
                              <span className="text-[10px] text-slate-400 block">Expenses</span>
                              <span className="font-bold text-rose-600">{formatCurrency(mb.expenses)}</span>
                            </div>
                            <div>
                              <span className="text-[10px] text-slate-400 block">Budget</span>
                              <span className="font-bold text-slate-800">{formatCurrency(mb.budget)}</span>
                            </div>
                            <div>
                              <span className="text-[10px] text-slate-400 block">Recurring</span>
                              <span className="font-bold text-brand-700">{formatCurrency(mb.recurringTotal)}</span>
                            </div>
                          </div>
                          {matchedMemberObj && (
                            <button
                              onClick={() => handleOpenDetails(matchedMemberObj)}
                              className="w-full py-2 rounded-xl bg-white border border-purple-200 text-brand-700 font-bold flex items-center justify-center gap-1"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>View Member Financials</span>
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Desktop Table (md+) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-purple-50/70 border-b border-purple-100 text-[11px] font-bold text-brand-900 uppercase tracking-wider">
                        <th className="py-3 px-4">Member</th>
                        <th className="py-3 px-4">Role / Relation</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Income</th>
                        <th className="py-3 px-4 text-right">Expenses</th>
                        <th className="py-3 px-4 text-right">Budget</th>
                        <th className="py-3 px-4 text-right">Recurring</th>
                        <th className="py-3 px-4 text-center">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {memberBreakdown.length === 0 ? (
                        <tr>
                          <td colSpan="8" className="py-8 text-center text-slate-400">
                            No member records found for the selected filter.
                          </td>
                        </tr>
                      ) : (
                        memberBreakdown.map((mb) => {
                          const matchedMemberObj = (familyWorkspace.members || []).find(
                            (m) => String(m._id) === String(mb.memberId)
                          );
                          return (
                            <tr key={String(mb.memberId || mb.name)} className="hover:bg-purple-50/30 transition-colors">
                              <td className="py-3.5 px-4 font-bold text-slate-900">{mb.name}</td>
                              <td className="py-3.5 px-4">
                                <span className="text-[11px] font-semibold text-brand-700">
                                  {mb.role === 'head_of_family' ? 'Head of Family' : 'Family Member'}
                                </span>
                                <span className="block text-[10px] text-slate-400">{mb.relationship}</span>
                              </td>
                              <td className="py-3.5 px-4">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                    mb.status === 'active'
                                      ? 'bg-emerald-100 text-emerald-700'
                                      : mb.status === 'inactive'
                                      ? 'bg-slate-200 text-slate-600'
                                      : mb.status === 'pending'
                                      ? 'bg-amber-100 text-amber-700'
                                      : 'bg-rose-100 text-rose-700'
                                  }`}
                                >
                                  {mb.status}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 text-right font-bold text-emerald-600">
                                {formatCurrency(mb.income)}
                              </td>
                              <td className="py-3.5 px-4 text-right font-bold text-rose-600">
                                {formatCurrency(mb.expenses)}
                              </td>
                              <td className="py-3.5 px-4 text-right font-bold text-slate-800">
                                {formatCurrency(mb.budget)}
                              </td>
                              <td className="py-3.5 px-4 text-right font-semibold text-brand-700">
                                {formatCurrency(mb.recurringTotal)}
                              </td>
                              <td className="py-3.5 px-4 text-center">
                                {matchedMemberObj ? (
                                  <button
                                    onClick={() => handleOpenDetails(matchedMemberObj)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 text-brand-700 text-[11px] font-bold"
                                  >
                                    <Eye className="w-3 h-3" />
                                    <span>View</span>
                                  </button>
                                ) : (
                                  <span className="text-[10px] text-slate-400">Historical</span>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Charts Grid (6 Analytics) */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* 1. Monthly Financial Trends / Income vs Expense */}
                <div className="p-6 rounded-3xl bg-white border border-purple-100 shadow-2xs">
                  <h3 className="text-sm font-extrabold text-slate-900">Family Income vs Expense Trend</h3>
                  <p className="text-xs text-slate-400 mb-4">6-month family cashflow trajectory</p>
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={charts.incomeVsExpense || []}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                        <XAxis dataKey="label" fontSize={11} stroke="#94A3B8" />
                        <YAxis fontSize={11} stroke="#94A3B8" tickFormatter={(v) => `₹${v >= 1000 ? Math.round(v / 1000) + 'k' : v}`} />
                        <Tooltip formatter={(v) => formatCurrency(v)} />
                        <Legend />
                        <Line type="monotone" dataKey="income" name="Income" stroke="#10B981" strokeWidth={2.5} />
                        <Line type="monotone" dataKey="expense" name="Expenses" stroke="#7C3AED" strokeWidth={2.5} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* 2. Member-wise Expense Comparison */}
                <div className="p-6 rounded-3xl bg-white border border-purple-100 shadow-2xs">
                  <h3 className="text-sm font-extrabold text-slate-900">Member-Wise Expense Comparison</h3>
                  <p className="text-xs text-slate-400 mb-4">Spending distribution across family members</p>
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={charts.memberExpenseComparison || []}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                        <XAxis dataKey="name" fontSize={11} stroke="#94A3B8" />
                        <YAxis fontSize={11} stroke="#94A3B8" tickFormatter={(v) => `₹${v >= 1000 ? Math.round(v / 1000) + 'k' : v}`} />
                        <Tooltip formatter={(v) => formatCurrency(v)} />
                        <Bar dataKey="expenses" name="Expenses" fill="#F43F5E" radius={[8, 8, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* 3. Member-wise Income Comparison */}
                <div className="p-6 rounded-3xl bg-white border border-purple-100 shadow-2xs">
                  <h3 className="text-sm font-extrabold text-slate-900">Member-Wise Income Comparison</h3>
                  <p className="text-xs text-slate-400 mb-4">Recorded income inflows by family member</p>
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={charts.memberIncomeComparison || []}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                        <XAxis dataKey="name" fontSize={11} stroke="#94A3B8" />
                        <YAxis fontSize={11} stroke="#94A3B8" tickFormatter={(v) => `₹${v >= 1000 ? Math.round(v / 1000) + 'k' : v}`} />
                        <Tooltip formatter={(v) => formatCurrency(v)} />
                        <Bar dataKey="income" name="Income" fill="#10B981" radius={[8, 8, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* 4. Budget Utilization Chart */}
                <div className="p-6 rounded-3xl bg-white border border-purple-100 shadow-2xs">
                  <h3 className="text-sm font-extrabold text-slate-900">Member Budget Utilization</h3>
                  <p className="text-xs text-slate-400 mb-4">Individual member budgets (read-only overview)</p>
                  {(!charts.budgetUtilization || charts.budgetUtilization.length === 0) ? (
                    <div className="h-64 flex items-center justify-center text-xs text-slate-400">
                      No active member budgets configured for this period.
                    </div>
                  ) : (
                    <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                      {charts.budgetUtilization.map((b) => (
                        <div key={b._id} className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                          <div className="flex items-center justify-between text-xs font-bold mb-1">
                            <span className="text-slate-800">
                              {b.category} <span className="text-slate-400 font-normal">• {b.memberName}</span>
                            </span>
                            <span className={b.isOverBudget ? 'text-rose-600' : 'text-brand-700'}>
                              {formatCurrency(b.spent)} / {formatCurrency(b.amount)} ({b.percentage}%)
                            </span>
                          </div>
                          <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${b.isOverBudget ? 'bg-rose-500' : 'bg-brand-600'}`}
                              style={{ width: `${Math.min(100, b.percentage)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* 5 & 6: Category Expenses & Recurring Payment Summary */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="p-6 rounded-3xl bg-white border border-purple-100 shadow-2xs">
                  <h3 className="text-sm font-extrabold text-slate-900 mb-1">Top Family Expense Categories</h3>
                  <p className="text-xs text-slate-400 mb-4">Aggregated spending by category</p>
                  {(!charts.categoryExpenses || charts.categoryExpenses.length === 0) ? (
                    <p className="text-xs text-slate-400 py-8 text-center">No expenses recorded in this period.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {charts.categoryExpenses.slice(0, 6).map((cat) => {
                        const pct = cards.totalFamilyExpenses > 0 ? Math.round((cat.total / cards.totalFamilyExpenses) * 100) : 0;
                        return (
                          <div key={cat.category} className="space-y-1">
                            <div className="flex justify-between text-xs font-bold">
                              <span className="text-slate-700">{cat.category}</span>
                              <span className="text-slate-900">{formatCurrency(cat.total)} ({pct}%)</span>
                            </div>
                            <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                              <div className="bg-brand-600 h-full rounded-full" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="p-6 rounded-3xl bg-white border border-purple-100 shadow-2xs">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900">Family Recurring Payments Summary</h3>
                      <p className="text-xs text-slate-400">
                        {charts?.recurringSummary?.upcomingCount || 0} upcoming • {charts?.recurringSummary?.overdueCount || 0} overdue
                      </p>
                    </div>
                    <span className="text-sm font-black text-brand-700">
                      {formatCurrency(charts?.recurringSummary?.totalAmount || 0)}
                    </span>
                  </div>

                  {(!charts?.recurringSummary?.items || charts.recurringSummary.items.length === 0) ? (
                    <p className="text-xs text-slate-400 py-8 text-center">No active recurring payments across the family.</p>
                  ) : (
                    <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                      {charts.recurringSummary.items.map((r) => (
                        <div key={r._id} className="p-3 rounded-2xl bg-purple-50/40 border border-purple-100 flex items-center justify-between text-xs">
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 truncate">
                              {r.title}{' '}
                              <span className="text-[10px] font-semibold text-brand-600">({r.memberName})</span>
                            </p>
                            <p className="text-[10px] text-slate-500">
                              {r.paymentType} • {r.recurrenceType} • Due {new Date(r.nextDueDate).toLocaleDateString('en-IN')}
                            </p>
                          </div>
                          <div className="text-right shrink-0 ml-2">
                            <p className="font-black text-slate-900">{formatCurrency(r.amount)}</p>
                            {r.isOverdue && <span className="text-[10px] font-bold text-rose-600">Overdue</span>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* INVITATIONS MANAGEMENT (HEAD OF FAMILY)                        */}
          {/* ============================================================== */}
          {isHeadOfFamily && activeView === 'invitations' && (
            <div className="bg-white rounded-3xl border border-purple-100 p-4 sm:p-6 shadow-2xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">Family Invitations</h3>
                  <p className="text-xs text-slate-500">
                    Invited members become active only after accepting their invitation.
                  </p>
                </div>
                <button
                  onClick={() => {
                    setInviteError('');
                    setInviteSuccess('');
                    setShowInviteModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold self-start"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Invite Family Member</span>
                </button>
              </div>

              {/* Invitation Status Tabs */}
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { id: 'pending', label: 'Pending Invitations', desc: 'Awaiting response', count: invitationCounts.pending || 0 },
                  { id: 'accepted', label: 'Accepted', desc: 'Joined family', count: invitationCounts.accepted || 0 },
                  { id: 'rejected', label: 'Rejected Invitations', desc: 'Declined', count: invitationCounts.rejected || 0 },
                  { id: 'expired', label: 'Expired Invitations', desc: 'No longer valid', count: invitationCounts.expired || 0 },
                  { id: 'cancelled', label: 'Cancelled', desc: 'Revoked', count: invitationCounts.cancelled || 0 },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setInvitationFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                      invitationFilter === tab.id
                        ? 'bg-brand-600 text-white shadow-sm'
                        : 'bg-purple-50 text-slate-600 hover:bg-purple-100'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                        invitationFilter === tab.id ? 'bg-white/20 text-white' : 'bg-white text-brand-700'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                ))}
              </div>

              {/* Filtered Invitations List */}
              {(() => {
                const filteredInvs = familyInvitations.filter((i) => i.status === invitationFilter);
                if (filteredInvs.length === 0) {
                  return (
                    <div className="py-10 text-center bg-slate-50 rounded-2xl border border-slate-100">
                      <Mail className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                      <p className="text-xs font-bold text-slate-600">No {invitationFilter} invitations</p>
                      <p className="text-[11px] text-slate-400 mt-1">
                        {invitationFilter === 'pending'
                          ? 'Invitations awaiting recipient response will appear here.'
                          : `Invitations marked as ${invitationFilter} will appear here.`}
                      </p>
                    </div>
                  );
                }

                return (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {filteredInvs.map((inv) => (
                      <div
                        key={inv._id}
                        className="p-4 rounded-2xl border border-purple-100 bg-purple-50/20 flex flex-col justify-between gap-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold text-slate-900 truncate">
                              {inv.recipientName || inv.recipientMobile || inv.recipientEmail}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {inv.recipientMobile ? `+91 ${inv.recipientMobile}` : ''}
                              {inv.recipientMobile && inv.recipientEmail ? ' • ' : ''}
                              {inv.recipientEmail || ''}
                            </p>
                            <p className="text-[11px] text-brand-700 font-semibold mt-0.5">
                              Relationship: {inv.relationship}
                            </p>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase shrink-0 ${
                              inv.status === 'pending'
                                ? 'bg-amber-100 text-amber-800'
                                : inv.status === 'accepted'
                                ? 'bg-emerald-100 text-emerald-700'
                                : inv.status === 'rejected' || inv.status === 'cancelled'
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {inv.status}
                          </span>
                        </div>

                        <div className="text-[10px] text-slate-400 flex flex-wrap items-center justify-between gap-2">
                          <span>Sent: {new Date(inv.createdAt).toLocaleDateString('en-IN')}</span>
                          <span>Expires: {new Date(inv.expiresAt).toLocaleDateString('en-IN')}</span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-purple-100/60">
                          <button
                            onClick={() => setSelectedInvitationDetail(inv)}
                            className="px-2.5 py-1 rounded-lg bg-white border border-purple-200 text-brand-700 text-[11px] font-bold flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3" /> Details
                          </button>

                          {(inv.status === 'pending' || inv.status === 'expired') && (
                            <button
                              onClick={() => handleResendInvitation(inv)}
                              className="px-2.5 py-1 rounded-lg bg-purple-100 text-brand-800 hover:bg-purple-200 text-[11px] font-bold flex items-center gap-1"
                            >
                              <RefreshCw className="w-3 h-3" /> Resend
                            </button>
                          )}

                          {inv.status === 'pending' && (
                            <button
                              onClick={() => handleCancelInvitation(inv)}
                              className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 text-[11px] font-bold flex items-center gap-1 ml-auto"
                            >
                              <Ban className="w-3 h-3" /> Cancel
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          )}

          {/* ============================================================== */}
          {/* ACTIVE FAMILY MEMBERS DIRECTORY & MANAGEMENT                   */}
          {/* ============================================================== */}
          <div id="fam-members-section" className="bg-white rounded-3xl border border-purple-100 p-4 sm:p-6 shadow-2xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Active Family Members</h3>
                <p className="text-xs text-slate-500">
                  {isHeadOfFamily
                    ? 'Active Members – Members who accepted invitations (read-only financial oversight)'
                    : 'Active members in your family group'}
                </p>
              </div>
              {isHeadOfFamily && (
                <button
                  onClick={() => {
                    setInviteError('');
                    setInviteSuccess('');
                    setShowInviteModal(true);
                  }}
                  className="text-xs font-bold text-brand-600 hover:text-brand-800 transition-colors self-start"
                >
                  + Invite Family Member
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {(familyWorkspace.members || []).map((m) => {
                const isOwner = m.role === 'head_of_family' || m.role === 'owner';
                const isSelf =
                  String(m.userId || m.user || '') === String(user?._id || user?.id) ||
                  ((m.mobileNumber || m.phoneNumber) &&
                    user?.phoneNumber &&
                    (m.mobileNumber || m.phoneNumber).slice(-10) === user.phoneNumber.slice(-10));
                const memberDisplayName = m.fullName || m.name || 'Family Member';
                const memberInitial = (memberDisplayName.charAt(0) || 'M').toUpperCase();
                const canInspect = isHeadOfFamily || isSelf;

                return (
                  <div
                    key={m._id || m.mobileNumber}
                    onClick={() => canInspect && handleOpenDetails(m)}
                    className={`p-4 rounded-2xl border transition-all flex flex-col justify-between gap-3 ${
                      m.status === 'inactive'
                        ? 'border-slate-200 bg-slate-50/70 opacity-85'
                        : 'border-purple-100 bg-purple-50/30 hover:bg-purple-50/70 hover:border-purple-300 hover:shadow-md'
                    } ${canInspect ? 'cursor-pointer group' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        {m.profileImage ? (
                          <img
                            src={m.profileImage}
                            alt={memberDisplayName}
                            className="w-10 h-10 rounded-full object-cover border border-purple-200 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-brand-600 text-white font-extrabold text-xs flex items-center justify-center shrink-0 shadow-2xs">
                            {memberInitial}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-xs font-bold text-slate-900 truncate">
                              {memberDisplayName} {isSelf && '(You)'}
                            </p>
                            {canInspect && (
                              <ChevronRight className="w-3 h-3 text-slate-400 group-hover:text-brand-600" />
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 truncate">
                            +91 {(m.mobileNumber || m.phoneNumber || '').slice(-10)}
                          </p>
                          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                            <span className="text-[10px] text-brand-700 font-semibold">
                              {m.relationship || 'Family Member'}
                            </span>
                            <span
                              className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-full ${
                                m.status === 'active'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : m.status === 'inactive'
                                  ? 'bg-slate-200 text-slate-600'
                                  : 'bg-amber-100 text-amber-700'
                              }`}
                            >
                              {m.status || 'active'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <span
                        className={`text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full shrink-0 ${
                          isOwner ? 'bg-amber-100 text-amber-800' : 'bg-purple-100 text-brand-700'
                        }`}
                      >
                        {isOwner ? 'Head of Family' : 'Family Member'}
                      </span>
                    </div>

                    {m.email && (
                      <p className="text-[11px] text-slate-500 flex items-center gap-1.5 truncate">
                        <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="truncate">{m.email}</span>
                      </p>
                    )}

                    {/* Actions Row */}
                    <div
                      className="flex items-center justify-between pt-2 border-t border-purple-100/60 gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center gap-1.5">
                        {canInspect ? (
                          <button
                            onClick={() => handleOpenDetails(m)}
                            className="px-2.5 py-1 rounded-lg bg-white border border-purple-200 text-brand-700 hover:bg-purple-100 text-[11px] font-bold flex items-center gap-1 transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>{isSelf ? 'My Records' : 'View (Read-Only)'}</span>
                          </button>
                        ) : (
                          <span className="text-[10px] text-slate-400 flex items-center gap-1">
                            <Lock className="w-3 h-3" /> Private records
                          </span>
                        )}

                        {isSelf && m.status === 'active' && (
                          <button
                            onClick={() => handleOpenAddPayment(m)}
                            className="px-2.5 py-1 rounded-lg bg-brand-600 text-white hover:bg-brand-700 text-[11px] font-bold flex items-center gap-1 transition-colors"
                          >
                            <PlusCircle className="w-3.5 h-3.5" />
                            <span>Record</span>
                          </button>
                        )}
                      </div>

                      {isHeadOfFamily && (
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => handleOpenEdit(m)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-brand-700 hover:bg-white transition-colors"
                            title="Edit member"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>

                          {!isOwner && (
                            <>
                              <button
                                onClick={() => handleToggleMemberStatus(m)}
                                className={`p-1.5 rounded-lg transition-colors ${
                                  m.status === 'active'
                                    ? 'text-slate-400 hover:text-amber-600 hover:bg-amber-50'
                                    : 'text-emerald-600 hover:bg-emerald-50'
                                }`}
                                title={m.status === 'active' ? 'Deactivate member' : 'Reactivate member'}
                              >
                                {m.status === 'active' ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                              </button>

                              <button
                                onClick={() => handleRemoveMember(m)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                title="Remove member"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Member Privacy & Data Sharing Settings */}
          <div className="bg-white rounded-3xl border border-purple-100 p-5 sm:p-6 shadow-2xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-brand-600" />
                <h3 className="text-sm font-extrabold text-slate-900">My Family Sharing & Privacy Controls</h3>
              </div>
              {savingPrivacy && <span className="text-[11px] text-brand-600 font-bold">Saving...</span>}
            </div>
            <p className="text-xs text-slate-500">
              Control which of your personal records are visible in Head of Family summary calculations.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {[
                { key: 'shareIncomeWithFamily', label: 'Share Income Totals' },
                { key: 'shareExpensesWithFamily', label: 'Share Expense Totals' },
                { key: 'shareBudgetsWithFamily', label: 'Share Monthly Budgets' },
                { key: 'shareRecurringWithFamily', label: 'Share Recurring EMIs' },
              ].map((opt) => (
                <label key={opt.key} className="flex items-center justify-between p-3 rounded-2xl bg-purple-50/40 border border-purple-100 cursor-pointer text-xs font-bold text-slate-700">
                  <span>{opt.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(privacySettings[opt.key])}
                    onChange={() => handleTogglePrivacy(opt.key)}
                    className="w-4 h-4 text-brand-600 rounded border-slate-300"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* EDIT FAMILY NAME MODAL */}
      {showEditFamilyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-purple-100">
            <div className="flex items-center justify-between pb-3 border-b border-purple-100">
              <h3 className="text-base font-bold text-slate-900">Edit Family Group</h3>
              <button onClick={() => setShowEditFamilyModal(false)} className="text-slate-400 hover:text-slate-700 font-bold">✕</button>
            </div>
            <form onSubmit={handleUpdateFamily} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Family Group Name *</label>
                <input
                  type="text"
                  value={editFamilyName}
                  onChange={(e) => setEditFamilyName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-900 font-bold"
                  required
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowEditFamilyModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600">Cancel</button>
                <button type="submit" disabled={updatingFamily} className="px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-bold disabled:opacity-50">
                  {updatingFamily ? 'Saving...' : 'Save Name'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CREATE FAMILY MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-7 shadow-2xl border border-purple-100 relative">
            <div className="flex items-center justify-between pb-4 border-b border-purple-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-purple-100 text-brand-700 flex items-center justify-center font-bold">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Create Family Group</h3>
                  <p className="text-xs text-slate-500">You will be assigned as Head of Family</p>
                </div>
              </div>
              <button onClick={() => setShowCreateModal(false)} className="text-slate-400 hover:text-slate-700 text-lg font-bold">✕</button>
            </div>

            {createError && (
              <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{createError}</span>
              </div>
            )}

            <form onSubmit={handleCreateFamily} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Family Group Name *</label>
                <input
                  type="text"
                  placeholder="e.g. Sharma Family, Home Finances"
                  value={familyName}
                  onChange={(e) => setFamilyName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-xs text-slate-800"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs shadow-purple-sm disabled:opacity-50"
                >
                  {creating ? 'Creating...' : 'Create Family'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* INVITE FAMILY MEMBER MODAL (STRICTLY INVITATION-BASED) */}
      {showInviteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-lg w-full p-5 sm:p-7 shadow-2xl border border-purple-100 relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-purple-100">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-purple-100 text-brand-700 flex items-center justify-center font-bold shrink-0">
                  <Send className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-slate-900 truncate">Invite Family Member</h3>
                  <p className="text-xs text-slate-500 truncate">Recipient joins only after accepting the invitation</p>
                </div>
              </div>
              <button onClick={() => setShowInviteModal(false)} className="text-slate-400 hover:text-slate-700 text-lg font-bold shrink-0">✕</button>
            </div>

            {inviteError && (
              <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{inviteError}</span>
              </div>
            )}

            {inviteSuccess && (
              <div className="mt-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{inviteSuccess}</span>
              </div>
            )}

            <form onSubmit={handleInviteMember} className="space-y-4 mt-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    placeholder="e.g. Priya Sharma"
                    value={memberName}
                    onChange={(e) => setMemberName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-xs text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Relationship *</label>
                  <select
                    value={memberRelationship}
                    onChange={(e) => setMemberRelationship(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-xs text-slate-800 bg-white"
                  >
                    <option value="Father">Father</option>
                    <option value="Mother">Mother</option>
                    <option value="Son">Son</option>
                    <option value="Daughter">Daughter</option>
                    <option value="Brother">Brother</option>
                    <option value="Sister">Sister</option>
                    <option value="Spouse">Spouse</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Registered Mobile Number</label>
                  <div className="flex items-center">
                    <span className="px-3 py-2.5 rounded-l-xl bg-slate-100 border border-r-0 border-slate-200 text-xs text-slate-500 font-bold">
                      +91
                    </span>
                    <input
                      type="tel"
                      placeholder="10-digit number"
                      maxLength={10}
                      value={memberPhone}
                      onChange={(e) => setMemberPhone(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-r-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-xs text-slate-800"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Registered Email Address</label>
                  <input
                    type="email"
                    placeholder="name@example.com"
                    value={memberEmail}
                    onChange={(e) => setMemberEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-xs text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Optional Invitation Message</label>
                <textarea
                  placeholder="e.g. Join our household ledger to track shared bills and personal budgets."
                  rows={2}
                  value={inviteMessage}
                  onChange={(e) => setInviteMessage(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-xs text-slate-800"
                />
              </div>

              <div className="p-3 rounded-xl bg-purple-50 border border-purple-100 text-[11px] text-slate-600">
                Provide at least an <strong>Email Address</strong> or <strong>Mobile Number</strong>. The recipient will receive an in-app notification and must accept the invitation before joining.
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowInviteModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={inviting}
                  className="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs shadow-purple-sm disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{inviting ? 'Sending...' : 'Send Invitation'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* INVITATION DETAILS MODAL */}
      {selectedInvitationDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-purple-100 max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-purple-100">
              <h3 className="text-base font-extrabold text-slate-900">Invitation Details</h3>
              <button onClick={() => setSelectedInvitationDetail(null)} className="text-slate-400 hover:text-slate-700 font-bold">✕</button>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1.5 border-b border-slate-50">
                <span className="text-slate-400">Family:</span>
                <span className="font-bold text-slate-800">{selectedInvitationDetail.familyName || familyWorkspace?.name}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-50">
                <span className="text-slate-400">Recipient Name:</span>
                <span className="font-bold text-slate-800">{selectedInvitationDetail.recipientName || 'Not specified'}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-50">
                <span className="text-slate-400">Mobile:</span>
                <span className="font-semibold text-slate-700">{selectedInvitationDetail.recipientMobile || 'N/A'}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-50">
                <span className="text-slate-400">Email:</span>
                <span className="font-semibold text-slate-700">{selectedInvitationDetail.recipientEmail || 'N/A'}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-50">
                <span className="text-slate-400">Relationship:</span>
                <span className="font-bold text-brand-700">{selectedInvitationDetail.relationship}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-50">
                <span className="text-slate-400">Status:</span>
                <span className="font-black uppercase text-brand-700">{selectedInvitationDetail.status}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-50">
                <span className="text-slate-400">Sent At:</span>
                <span className="font-semibold text-slate-700">{new Date(selectedInvitationDetail.createdAt).toLocaleString()}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-50">
                <span className="text-slate-400">Expires At:</span>
                <span className="font-semibold text-slate-700">{new Date(selectedInvitationDetail.expiresAt).toLocaleString()}</span>
              </div>
              {selectedInvitationDetail.message && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 mt-2">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block mb-1">Message</span>
                  <p className="text-slate-700">{selectedInvitationDetail.message}</p>
                </div>
              )}
            </div>
            <div className="flex justify-end pt-2">
              <button
                onClick={() => setSelectedInvitationDetail(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700"
              >
                Close
              </button>
            </div>
          </div>

          {/* Member Privacy & Data Sharing Settings */}
          <div className="bg-white rounded-3xl border border-purple-100 p-5 sm:p-6 shadow-2xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-brand-600" />
                <h3 className="text-sm font-extrabold text-slate-900">My Family Sharing & Privacy Controls</h3>
              </div>
              {savingPrivacy && <span className="text-[11px] text-brand-600 font-bold">Saving...</span>}
            </div>
            <p className="text-xs text-slate-500">
              Control which of your personal records are visible in Head of Family summary calculations.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {[
                { key: 'shareIncomeWithFamily', label: 'Share Income Totals' },
                { key: 'shareExpensesWithFamily', label: 'Share Expense Totals' },
                { key: 'shareBudgetsWithFamily', label: 'Share Monthly Budgets' },
                { key: 'shareRecurringWithFamily', label: 'Share Recurring EMIs' },
              ].map((opt) => (
                <label key={opt.key} className="flex items-center justify-between p-3 rounded-2xl bg-purple-50/40 border border-purple-100 cursor-pointer text-xs font-bold text-slate-700">
                  <span>{opt.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(privacySettings[opt.key])}
                    onChange={() => handleTogglePrivacy(opt.key)}
                    className="w-4 h-4 text-brand-600 rounded border-slate-300"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* EDIT FAMILY NAME MODAL */}
      {showEditFamilyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-purple-100">
            <div className="flex items-center justify-between pb-3 border-b border-purple-100">
              <h3 className="text-base font-bold text-slate-900">Edit Family Group</h3>
              <button onClick={() => setShowEditFamilyModal(false)} className="text-slate-400 hover:text-slate-700 font-bold">✕</button>
            </div>
            <form onSubmit={handleUpdateFamily} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Family Group Name *</label>
                <input
                  type="text"
                  value={editFamilyName}
                  onChange={(e) => setEditFamilyName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-900 font-bold"
                  required
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowEditFamilyModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600">Cancel</button>
                <button type="submit" disabled={updatingFamily} className="px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-bold disabled:opacity-50">
                  {updatingFamily ? 'Saving...' : 'Save Name'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT MEMBER MODAL */}
      {showEditModal && editingMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-7 shadow-2xl border border-purple-100 relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-purple-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-purple-100 text-brand-700 flex items-center justify-center font-bold">
                  <Edit3 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Edit Family Member</h3>
                  <p className="text-xs text-slate-500">Update profile details & membership status</p>
                </div>
              </div>
              <button onClick={() => setShowEditModal(false)} className="text-slate-400 hover:text-slate-700 text-lg font-bold">✕</button>
            </div>

            {editError && (
              <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{editError}</span>
              </div>
            )}

            {editSuccess && (
              <div className="mt-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{editSuccess}</span>
              </div>
            )}

            <form onSubmit={handleUpdateMember} className="space-y-4 mt-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Full Name *</label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-xs text-slate-800"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Relationship</label>
                  <select
                    value={editRelationship}
                    onChange={(e) => setEditRelationship(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-xs text-slate-800 bg-white"
                  >
                    <option value="Head of Family">Head of Family</option>
                    <option value="Spouse">Spouse</option>
                    <option value="Child">Child</option>
                    <option value="Parent">Parent</option>
                    <option value="Sibling">Sibling</option>
                    <option value="Relative">Relative</option>
                    <option value="Dependent">Dependent</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Mobile Number *</label>
                  <div className="flex items-center">
                    <span className="px-3 py-2.5 rounded-l-xl bg-slate-100 border border-r-0 border-slate-200 text-xs text-slate-500 font-bold">
                      +91
                    </span>
                    <input
                      type="tel"
                      maxLength={10}
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-r-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-xs text-slate-800"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Status</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
                    disabled={editingMember.role === 'head_of_family' || editingMember.role === 'owner'}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-xs text-slate-800 bg-white disabled:bg-slate-100"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                    <option value="pending">Pending Invitation</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Email Address</label>
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-xs text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Profile Image URL</label>
                  <input
                    type="url"
                    value={editProfileImage}
                    onChange={(e) => setEditProfileImage(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-xs text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-xs text-slate-800"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updating}
                  className="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs shadow-purple-sm disabled:opacity-50"
                >
                  {updating ? 'Saving Changes...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VIEW MEMBER DETAILS MODAL (STRICTLY READ-ONLY FOR OTHER MEMBERS) */}
      {showDetailsModal && selectedMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 sm:p-7 shadow-2xl border border-purple-100 relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-purple-100">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-brand-600 text-white font-extrabold text-sm flex items-center justify-center shadow-xs">
                  {((selectedMember.fullName || selectedMember.name || 'M').charAt(0)).toUpperCase()}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-extrabold text-slate-900">
                      {selectedMember.fullName || selectedMember.name}
                    </h3>
                    <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-purple-100 text-brand-700">
                      {selectedMember.role === 'head_of_family' ? 'Head of Family' : 'Family Member'}
                    </span>
                    {memberIsReadOnly && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                        <Lock className="w-3 h-3" /> Read-Only Access
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    {selectedMember.relationship || 'Family Member'} • +91{' '}
                    {(selectedMember.mobileNumber || selectedMember.phoneNumber || '').slice(-10)}
                  </p>
                </div>
              </div>
              <button onClick={() => setShowDetailsModal(false)} className="text-slate-400 hover:text-slate-700 text-lg font-bold">✕</button>
            </div>

            {memberIsReadOnly && (
              <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex items-center gap-2">
                <Lock className="w-4 h-4 text-slate-500 shrink-0" />
                <span>
                  As Head of Family, you have <strong>read-only</strong> visibility of this member’s transactions, budgets, and recurring commitments.
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-4">
              <div className="p-3 rounded-2xl bg-emerald-50/60 border border-emerald-100 text-center">
                <span className="text-[10px] text-slate-500 block uppercase font-bold">Total Income</span>
                <span className="text-base font-black text-emerald-700">{formatCurrency(memberTotalIncome)}</span>
              </div>
              <div className="p-3 rounded-2xl bg-rose-50/60 border border-rose-100 text-center">
                <span className="text-[10px] text-slate-500 block uppercase font-bold">Total Expenses</span>
                <span className="text-base font-black text-rose-700">{formatCurrency(memberTotalPaid)}</span>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100 text-center">
                <span className="text-[10px] text-slate-500 block uppercase font-bold">Active Budgets</span>
                <span className="text-base font-black text-slate-800">{memberBudgets.length}</span>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100 text-center">
                <span className="text-[10px] text-slate-500 block uppercase font-bold">Recurring</span>
                <span className="text-base font-black text-brand-700">{memberRecurring.length}</span>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-extrabold text-slate-900">Transactions History</h4>
                {!memberIsReadOnly && (
                  <button
                    onClick={() => handleOpenAddPayment(selectedMember)}
                    className="px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors shadow-2xs"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    <span>Record My Transaction</span>
                  </button>
                )}
              </div>

              {loadingDetails ? (
                <div className="py-8 text-center">
                  <div className="w-6 h-6 border-2 border-brand-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                  <p className="text-xs text-slate-400">Loading member records...</p>
                </div>
              ) : memberPayments.length === 0 ? (
                <div className="py-8 text-center bg-slate-50 rounded-2xl border border-slate-100">
                  <CreditCard className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="text-xs font-bold text-slate-600">No financial transactions recorded yet</p>
                </div>
              ) : (
                <div className="divide-y divide-purple-50 border border-purple-100 rounded-2xl overflow-hidden bg-white max-h-72 overflow-y-auto">
                  {memberPayments.map((p) => {
                    const isDebit = p.type === 'debit';
                    const dateStr = p.date
                      ? new Date(p.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
                      : '';
                    return (
                      <div key={p._id} className="p-3.5 flex items-center justify-between gap-3 hover:bg-purple-50/30">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                                isDebit ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'
                              }`}
                            >
                              {isDebit ? 'Expense' : 'Income'}
                            </span>
                            <span className="text-xs font-bold text-slate-800 truncate">{p.category || 'General'}</span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5 truncate">{p.title || p.reason || 'Transaction'}</p>
                          <span className="text-[10px] text-slate-400">
                            {dateStr} {p.paymentMethod ? `• ${p.paymentMethod}` : ''}
                          </span>
                        </div>
                        <div className="text-right shrink-0">
                          <span className={`text-sm font-black ${isDebit ? 'text-rose-600' : 'text-emerald-600'}`}>
                            {isDebit ? '-' : '+'}
                            {formatCurrency(p.amount)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Member Privacy & Data Sharing Settings */}
          <div className="bg-white rounded-3xl border border-purple-100 p-5 sm:p-6 shadow-2xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-brand-600" />
                <h3 className="text-sm font-extrabold text-slate-900">My Family Sharing & Privacy Controls</h3>
              </div>
              {savingPrivacy && <span className="text-[11px] text-brand-600 font-bold">Saving...</span>}
            </div>
            <p className="text-xs text-slate-500">
              Control which of your personal records are visible in Head of Family summary calculations.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {[
                { key: 'shareIncomeWithFamily', label: 'Share Income Totals' },
                { key: 'shareExpensesWithFamily', label: 'Share Expense Totals' },
                { key: 'shareBudgetsWithFamily', label: 'Share Monthly Budgets' },
                { key: 'shareRecurringWithFamily', label: 'Share Recurring EMIs' },
              ].map((opt) => (
                <label key={opt.key} className="flex items-center justify-between p-3 rounded-2xl bg-purple-50/40 border border-purple-100 cursor-pointer text-xs font-bold text-slate-700">
                  <span>{opt.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(privacySettings[opt.key])}
                    onChange={() => handleTogglePrivacy(opt.key)}
                    className="w-4 h-4 text-brand-600 rounded border-slate-300"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* EDIT FAMILY NAME MODAL */}
      {showEditFamilyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-purple-100">
            <div className="flex items-center justify-between pb-3 border-b border-purple-100">
              <h3 className="text-base font-bold text-slate-900">Edit Family Group</h3>
              <button onClick={() => setShowEditFamilyModal(false)} className="text-slate-400 hover:text-slate-700 font-bold">✕</button>
            </div>
            <form onSubmit={handleUpdateFamily} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Family Group Name *</label>
                <input
                  type="text"
                  value={editFamilyName}
                  onChange={(e) => setEditFamilyName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-900 font-bold"
                  required
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowEditFamilyModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600">Cancel</button>
                <button type="submit" disabled={updatingFamily} className="px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-bold disabled:opacity-50">
                  {updatingFamily ? 'Saving...' : 'Save Name'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRMATION DIALOG */}
      {confirmDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-purple-100">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <h3 className="text-base font-extrabold text-slate-900">{confirmDialog.title}</h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed mb-5">{confirmDialog.message}</p>
            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => setConfirmDialog(null)}
                disabled={actionLoading}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={confirmDialog.onConfirm}
                disabled={actionLoading}
                className={`px-4 py-2 rounded-xl text-xs font-bold text-white shadow-sm disabled:opacity-50 ${
                  confirmDialog.variant === 'rose'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : confirmDialog.variant === 'amber'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {actionLoading ? 'Processing...' : confirmDialog.confirmLabel}
              </button>
            </div>
          </div>

          {/* Member Privacy & Data Sharing Settings */}
          <div className="bg-white rounded-3xl border border-purple-100 p-5 sm:p-6 shadow-2xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-brand-600" />
                <h3 className="text-sm font-extrabold text-slate-900">My Family Sharing & Privacy Controls</h3>
              </div>
              {savingPrivacy && <span className="text-[11px] text-brand-600 font-bold">Saving...</span>}
            </div>
            <p className="text-xs text-slate-500">
              Control which of your personal records are visible in Head of Family summary calculations.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {[
                { key: 'shareIncomeWithFamily', label: 'Share Income Totals' },
                { key: 'shareExpensesWithFamily', label: 'Share Expense Totals' },
                { key: 'shareBudgetsWithFamily', label: 'Share Monthly Budgets' },
                { key: 'shareRecurringWithFamily', label: 'Share Recurring EMIs' },
              ].map((opt) => (
                <label key={opt.key} className="flex items-center justify-between p-3 rounded-2xl bg-purple-50/40 border border-purple-100 cursor-pointer text-xs font-bold text-slate-700">
                  <span>{opt.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(privacySettings[opt.key])}
                    onChange={() => handleTogglePrivacy(opt.key)}
                    className="w-4 h-4 text-brand-600 rounded border-slate-300"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* EDIT FAMILY NAME MODAL */}
      {showEditFamilyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-purple-100">
            <div className="flex items-center justify-between pb-3 border-b border-purple-100">
              <h3 className="text-base font-bold text-slate-900">Edit Family Group</h3>
              <button onClick={() => setShowEditFamilyModal(false)} className="text-slate-400 hover:text-slate-700 font-bold">✕</button>
            </div>
            <form onSubmit={handleUpdateFamily} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Family Group Name *</label>
                <input
                  type="text"
                  value={editFamilyName}
                  onChange={(e) => setEditFamilyName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-900 font-bold"
                  required
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowEditFamilyModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600">Cancel</button>
                <button type="submit" disabled={updatingFamily} className="px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-bold disabled:opacity-50">
                  {updatingFamily ? 'Saving...' : 'Save Name'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SELF RECORD PAYMENT MODAL */}
      {showAddPaymentModal && paymentTargetMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-7 shadow-2xl border border-purple-100 relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-purple-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-purple-100 text-brand-700 flex items-center justify-center font-bold">
                  <CreditCard className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Record My Transaction</h3>
                  <p className="text-xs text-slate-500">Logged under your own family profile</p>
                </div>
              </div>
              <button onClick={() => setShowAddPaymentModal(false)} className="text-slate-400 hover:text-slate-700 text-lg font-bold">✕</button>
            </div>

            {paymentError && (
              <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{paymentError}</span>
              </div>
            )}

            {paymentSuccess && (
              <div className="mt-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{paymentSuccess}</span>
              </div>
            )}

            <form onSubmit={handleSaveMemberPayment} className="space-y-4 mt-4">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentType('debit')}
                  className={`py-2 text-xs font-bold rounded-xl border transition-all ${
                    paymentType === 'debit'
                      ? 'bg-rose-50 border-rose-300 text-rose-700'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  Expense
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentType('credit')}
                  className={`py-2 text-xs font-bold rounded-xl border transition-all ${
                    paymentType === 'credit'
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  Income
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Amount (₹) *</label>
                <input
                  type="number"
                  placeholder="e.g. 2500"
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-sm font-bold text-slate-900"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Category</label>
                  <select
                    value={paymentCategory}
                    onChange={(e) => setPaymentCategory(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 bg-white"
                  >
                    <option value="Household">Household</option>
                    <option value="Groceries">Groceries</option>
                    <option value="Utilities">Utilities & Bills</option>
                    <option value="Rent">Rent & Housing</option>
                    <option value="Education">Education</option>
                    <option value="Medical">Medical</option>
                    <option value="Salary">Salary</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs text-slate-800"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Description</label>
                <input
                  type="text"
                  placeholder="e.g. Monthly groceries"
                  value={paymentReason}
                  onChange={(e) => setPaymentReason(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAddPaymentModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPayment}
                  className="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs shadow-purple-sm disabled:opacity-50"
                >
                  {savingPayment ? 'Recording...' : 'Record Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default FamilyPage;
