import React, { useState } from 'react';
import {
  X,
  Bell,
  Check,
  Clock,
  AlertTriangle,
  ShieldCheck,
  CheckCheck,
  Users,
  UserCheck,
  UserX,
  Trash2,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export const NotificationDrawer = ({
  isOpen,
  onClose,
  notifications = [],
  unreadCount = 0,
  onMarkRead,
  onMarkAllRead,
  onDeleteNotification,
  onClearNotifications,
  onNavigateToPath,
  onNavigateToRecurring,
  onNavigateToFamily,
  onAcceptInvitation,
  onRejectInvitation,
}) => {
  const { t, formatDate } = useLanguage();
  const [busyInvId, setBusyInvId] = useState(null);
  const [confirmReject, setConfirmReject] = useState(null);

  if (!isOpen) return null;

  const handleAccept = async (invId) => {
    if (!onAcceptInvitation || !invId) return;
    try {
      setBusyInvId(invId);
      await onAcceptInvitation(invId);
    } finally {
      setBusyInvId(null);
    }
  };

  const handleRejectConfirmed = async () => {
    if (!onRejectInvitation || !confirmReject) return;
    try {
      setBusyInvId(confirmReject.invitationId);
      await onRejectInvitation(confirmReject.invitationId);
      setConfirmReject(null);
    } finally {
      setBusyInvId(null);
    }
  };

  const navigateByAlert = (item) => {
    if (item.deepLink && onNavigateToPath) {
      onNavigateToPath(item.deepLink);
      onClose();
      return;
    }
    if ((item.type === 'due_today' || item.type === 'upcoming_due' || item.type === 'overdue_payment') && onNavigateToRecurring) {
      onNavigateToRecurring();
      onClose();
      return;
    }
    if (item.type?.startsWith('budget_') || item.type === 'goal_completed') {
      if (onNavigateToPath) onNavigateToPath('/planning');
      onClose();
      return;
    }
    if (item.type?.startsWith('family_') && onNavigateToFamily) {
      onNavigateToFamily();
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      <div
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />
      <div className="fixed inset-y-0 right-0 max-w-full flex pl-4 sm:pl-10">
        <div className="w-screen max-w-md bg-white shadow-2xl flex flex-col max-h-screen">
          {/* Header */}
          <div className="p-4 sm:p-5 bg-brand-700 text-white flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                <Bell className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-white truncate">{t('notifications.title', 'Notifications')}</h3>
                <p className="text-xs text-brand-100 truncate">
                  {unreadCount > 0 ? `${unreadCount} unread alerts` : t('notifications.empty', 'All caught up!')}
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors shrink-0"
              aria-label="Close notifications"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Subheader controls */}
          <div className="px-4 sm:px-5 py-3 bg-brand-50/60 border-b border-brand-100 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-brand-900">Alerts & Invitations</span>
            <div className="flex items-center gap-3 shrink-0">
              {unreadCount > 0 && (
                <button
                  onClick={onMarkAllRead}
                  className="text-xs font-semibold text-brand-700 hover:text-brand-900 flex items-center gap-1 hover:underline"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  {t('notifications.markAllRead', 'Mark all read')}
                </button>
              )}
              {notifications.some((n) => n.isRead) && onClearNotifications && (
                <button
                  onClick={() => onClearNotifications('read')}
                  className="text-xs font-semibold text-slate-500 hover:text-rose-600 flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t('notifications.clearRead', 'Clear read')}
                </button>
              )}
            </div>
          </div>

          {/* Rejection Confirmation Inline Banner */}
          {confirmReject && (
            <div className="mx-4 mt-3 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 space-y-2.5">
              <p className="text-xs font-bold text-rose-900">
                Reject invitation to {confirmReject.familyName}?
              </p>
              <p className="text-[11px] text-rose-700">
                You will not join this family group and the Head of Family will be notified.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  onClick={() => setConfirmReject(null)}
                  className="px-3 py-1 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-600"
                >
                  {t('common.cancel', 'Cancel')}
                </button>
                <button
                  onClick={handleRejectConfirmed}
                  disabled={busyInvId === confirmReject.invitationId}
                  className="px-3 py-1 rounded-lg bg-rose-600 text-white text-xs font-bold disabled:opacity-50"
                >
                  {busyInvId === confirmReject.invitationId ? 'Rejecting...' : 'Confirm Reject'}
                </button>
              </div>
            </div>
          )}

          {/* Notification List */}
          <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3">
            {notifications.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-center p-6 text-slate-400">
                <Bell className="w-12 h-12 text-slate-200 mb-2 stroke-[1.5]" />
                <p className="text-sm font-semibold text-slate-600">{t('notifications.empty', 'No notifications yet')}</p>
                <p className="text-xs text-slate-400 mt-1">
                  Family invitations, payment alerts, savings milestones, and budget alerts appear here.
                </p>
              </div>
            ) : (
              notifications.map((item) => {
                const isDueToday = item.type === 'due_today' || item.type === 'overdue_payment' || item.type === 'budget_exceeded';
                const isUpcoming = item.type === 'upcoming_due' || item.type === 'budget_80_alert' || item.type === 'budget_50_alert';
                const isFamilyInv = item.type === 'family_invitation';
                const isInvAccepted = item.type === 'family_invitation_accepted' || item.type === 'goal_completed';
                const isInvRejected = item.type === 'family_invitation_rejected';
                const meta = item.metadata || {};
                const invId = meta.invitationId || item.invitationId || item.relatedId;
                const invStatus = (meta.status || 'pending').toLowerCase();

                return (
                  <div
                    key={item._id}
                    className={`p-3.5 sm:p-4 rounded-2xl border transition-all ${
                      !item.isRead
                        ? isDueToday || isInvRejected
                          ? 'bg-rose-50/70 border-rose-200 shadow-sm'
                          : isFamilyInv
                          ? 'bg-purple-50/80 border-purple-200 shadow-sm'
                          : 'bg-brand-50/60 border-brand-200 shadow-sm'
                        : 'bg-white border-slate-100 opacity-90'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                          isDueToday || isInvRejected
                            ? 'bg-rose-100 text-rose-600'
                            : isUpcoming
                            ? 'bg-amber-100 text-amber-600'
                            : isFamilyInv
                            ? 'bg-purple-100 text-brand-700'
                            : isInvAccepted
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-brand-100 text-brand-600'
                        }`}
                      >
                        {isDueToday || isInvRejected ? (
                          <AlertTriangle className="w-4 h-4" />
                        ) : isUpcoming ? (
                          <Clock className="w-4 h-4" />
                        ) : isFamilyInv ? (
                          <Users className="w-4 h-4" />
                        ) : isInvAccepted ? (
                          <UserCheck className="w-4 h-4" />
                        ) : (
                          <ShieldCheck className="w-4 h-4" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="text-xs font-bold text-slate-800 break-words">{item.title}</h4>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[10px] text-slate-400">
                              {formatDate(item.createdAt, { month: 'short', day: 'numeric' })}
                            </span>
                            {onDeleteNotification && (
                              <button
                                onClick={() => onDeleteNotification(item._id)}
                                className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                                title="Delete notification"
                                aria-label="Delete notification"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed break-words">{item.message}</p>

                        {isFamilyInv && (
                          <div className="mt-2.5 p-2.5 rounded-xl bg-white border border-purple-100 text-[11px] space-y-1">
                            {meta.familyName && (
                              <div className="flex justify-between gap-2">
                                <span className="text-slate-400">Family:</span>
                                <span className="font-bold text-slate-800 truncate">{meta.familyName}</span>
                              </div>
                            )}
                            {meta.invitedByName && (
                              <div className="flex justify-between gap-2">
                                <span className="text-slate-400">Invited By:</span>
                                <span className="font-semibold text-slate-700 truncate">{meta.invitedByName}</span>
                              </div>
                            )}
                            {meta.relationship && (
                              <div className="flex justify-between gap-2">
                                <span className="text-slate-400">Relationship:</span>
                                <span className="font-semibold text-brand-700">{meta.relationship}</span>
                              </div>
                            )}
                            <div className="flex justify-between gap-2 items-center">
                              <span className="text-slate-400">Status:</span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${
                                  invStatus === 'accepted'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : invStatus === 'rejected' || invStatus === 'cancelled'
                                    ? 'bg-rose-100 text-rose-700'
                                    : invStatus === 'expired'
                                    ? 'bg-slate-200 text-slate-600'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {invStatus}
                              </span>
                            </div>

                            {invStatus === 'pending' && invId && (
                              <div className="pt-2 flex flex-wrap items-center gap-2">
                                <button
                                  onClick={() => handleAccept(invId)}
                                  disabled={busyInvId === invId}
                                  className="flex-1 px-2.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-[11px] font-bold flex items-center justify-center gap-1 disabled:opacity-50"
                                >
                                  <UserCheck className="w-3.5 h-3.5" />
                                  <span>{busyInvId === invId ? 'Joining...' : t('notifications.accept', 'Accept')}</span>
                                </button>
                                <button
                                  onClick={() =>
                                    setConfirmReject({
                                      invitationId: invId,
                                      familyName: meta.familyName || 'this family',
                                    })
                                  }
                                  disabled={busyInvId === invId}
                                  className="flex-1 px-2.5 py-1.5 rounded-lg bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 text-[11px] font-bold flex items-center justify-center gap-1 disabled:opacity-50"
                                >
                                  <UserX className="w-3.5 h-3.5" />
                                  <span>{t('notifications.reject', 'Reject')}</span>
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                          {(item.deepLink ||
                            isDueToday ||
                            isUpcoming ||
                            item.type?.startsWith('budget_') ||
                            item.type === 'goal_completed' ||
                            item.type?.startsWith('family_')) && (
                            <button
                              onClick={() => navigateByAlert(item)}
                              className="text-xs font-semibold text-brand-700 hover:text-brand-900 underline"
                            >
                              Open Module &rarr;
                            </button>
                          )}

                          {!item.isRead && (
                            <button
                              onClick={() => onMarkRead(item._id)}
                              className="text-[11px] font-medium text-slate-500 hover:text-slate-800 ml-auto flex items-center gap-1"
                            >
                              <Check className="w-3 h-3" />
                              Dismiss
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
