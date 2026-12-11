import { Platform } from 'react-native';
import { DEFAULT_LIVE_API_URL } from '../config/env';

let currentApiUrl = DEFAULT_LIVE_API_URL;
let userToken: string | null = null;
let userRefreshToken: string | null = null;
let onTokenRefreshed: ((token: string, refreshToken: string | null) => void) | null = null;
let onSessionExpired: (() => void) | null = null;

export const setAuthToken = (token: string | null, refreshToken: string | null = null) => {
  userToken = token;
  if (refreshToken !== undefined) userRefreshToken = refreshToken;
};

export const setTokenCallbacks = (
  refreshed: (token: string, refreshToken: string | null) => void,
  expired: () => void
) => {
  onTokenRefreshed = refreshed;
  onSessionExpired = expired;
};

export const setApiUrl = (url: string) => {
  currentApiUrl = url.trim().replace(/\/$/, '');
};

export const getApiUrl = () => currentApiUrl;

const getHeaders = () => {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-platform': Platform.OS === 'ios' ? 'ios' : 'android',
  };
  if (userToken) {
    headers['Authorization'] = `Bearer ${userToken}`;
  }
  return headers;
};

const apiFetch = async (path: string, options: RequestInit = {}, timeoutMs = 15000, allowRetry = true): Promise<any> => {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${currentApiUrl}${path}`, {
      ...options,
      headers: {
        ...getHeaders(),
        ...(options.headers || {}),
      },
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && allowRetry && userRefreshToken && !path.includes('/auth/refresh')) {
      try {
        const refRes = await fetch(`${currentApiUrl}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: userRefreshToken }),
        });
        const refData = await refRes.json().catch(() => ({}));
        if (refRes.ok && refData?.token) {
          userToken = refData.token;
          if (refData.refreshToken) userRefreshToken = refData.refreshToken;
          onTokenRefreshed?.(userToken!, userRefreshToken);
          return apiFetch(path, options, timeoutMs, false);
        } else if (refRes.status === 401 || refRes.status === 403) {
          onSessionExpired?.();
        }
      } catch {
        // leave network errors untouched
      }
    }
    if (!res.ok) {
      throw new Error(data.message || `Request failed (${res.status})`);
    }
    return data;
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new Error('Request timed out. Please check your internet connection.');
    }
    throw err;
  } finally {
    clearTimeout(id);
  }
};

const handleRes = async (res: Response) => {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `Request failed (${res.status})`);
  }
  return data;
};

export const MobileAPI = {
  // Auth
  sendOtp: async (phoneNumber: string) => {
    const res = await fetch(`${currentApiUrl}/auth/send-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-platform': Platform.OS === 'ios' ? 'ios' : 'android',
      },
      body: JSON.stringify({ phoneNumber }),
    });
    return handleRes(res);
  },

  verifyOtp: async (phoneNumber: string, otp: string) => {
    const res = await fetch(`${currentApiUrl}/auth/verify-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-platform': Platform.OS === 'ios' ? 'ios' : 'android',
      },
      body: JSON.stringify({ phoneNumber, otp }),
    });
    return handleRes(res);
  },

  getMe: async () => {
    const res = await fetch(`${currentApiUrl}/auth/me`, {
      headers: getHeaders(),
    });
    return handleRes(res);
  },

  // Onboarding
  completeOnboarding: async (data: { name: string; bankName?: string; accountNumber?: string }) => {
    const res = await fetch(`${currentApiUrl}/onboarding/complete`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data),
    });
    return handleRes(res);
  },

  // Profile
  getProfile: async () => {
    const res = await fetch(`${currentApiUrl}/profile`, { headers: getHeaders() });
    return handleRes(res);
  },

  updateProfile: async (data: any) => {
    const res = await fetch(`${currentApiUrl}/profile`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(data),
    });
    return handleRes(res);
  },

  updateTutorialStatus: async (module: string) => {
    const res = await fetch(`${currentApiUrl}/profile/tutorial-status`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ module, completed: true }),
    });
    return handleRes(res);
  },

  resetTutorialStatus: async () => {
    const res = await fetch(`${currentApiUrl}/profile/reset-tutorial`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({}),
    });
    return handleRes(res);
  },

  // Dashboard
  getDashboardSummary: async (timeframe: 'weekly' | 'monthly' | 'yearly' = 'monthly') => {
    return apiFetch(`/dashboard/summary?timeframe=${timeframe}`);
  },

  // Transactions
  getTransactions: async (params: Record<string, string> = {}) => {
    const query = new URLSearchParams(params).toString();
    return apiFetch(`/transactions?${query}`);
  },

  createTransaction: async (data: {
    type: 'credit' | 'debit';
    amount: number;
    date: string;
    category: string;
    title?: string;
    reason?: string;
    paymentMethod?: string;
    accountId?: string;
    clientTxnId?: string;
    referenceNumber?: string;
  }) => {
    return apiFetch('/transactions', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  updateTransaction: async (id: string, data: any) => {
    return apiFetch(`/transactions/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  syncOfflineTransactions: async (transactions: any[]) => {
    return apiFetch('/transactions/sync', {
      method: 'POST',
      body: JSON.stringify({ transactions }),
    });
  },

  getCategories: async () => {
    return apiFetch('/transactions/categories');
  },

  addCustomCategory: async (type: 'income' | 'expense', name: string) => {
    return apiFetch('/transactions/categories', {
      method: 'POST',
      body: JSON.stringify({ type, name }),
    });
  },

  deleteTransaction: async (id: string) => {
    return apiFetch(`/transactions/${id}`, { method: 'DELETE' });
  },

  // Recurring Payments
  getRecurring: async (params: Record<string, string> = {}) => {
    const query = new URLSearchParams(params).toString();
    return apiFetch(`/recurring?${query}`);
  },

  createRecurring: async (data: {
    title: string;
    paymentType: string;
    recurrenceType: string;
    customIntervalDays?: number;
    dueDate: string;
    amount: number;
    reason?: string;
  }) => {
    return apiFetch('/recurring', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  updateRecurring: async (id: string, data: any) => {
    return apiFetch(`/recurring/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  updateRecurringStatus: async (id: string, status: 'Active' | 'Paused') => {
    return apiFetch(`/recurring/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  markAsPaid: async (id: string) => {
    return apiFetch(`/recurring/${id}/pay`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  deleteRecurring: async (id: string) => {
    return apiFetch(`/recurring/${id}`, { method: 'DELETE' });
  },

  // Reports
  getReports: async (timeframe: string = 'all') => {
    const res = await fetch(`${currentApiUrl}/reports/analytics?timeframe=${timeframe}`, {
      headers: getHeaders(),
    });
    return handleRes(res);
  },

  // Notifications
  getNotifications: async () => {
    const res = await fetch(`${currentApiUrl}/notifications`, { headers: getHeaders() });
    return handleRes(res);
  },

  markNotificationRead: async (id: string) => {
    const res = await fetch(`${currentApiUrl}/notifications/${id}/read`, {
      method: 'PUT',
      headers: getHeaders(),
    });
    return handleRes(res);
  },

  markAllNotificationsRead: async () => {
    const res = await fetch(`${currentApiUrl}/notifications/mark-all-read`, {
      method: 'POST',
      headers: getHeaders(),
    });
    return handleRes(res);
  },

  registerPushToken: async (pushToken: string) => {
    const res = await fetch(`${currentApiUrl}/notifications/register-token`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ pushToken }),
    });
    return handleRes(res);
  },

  // Bank Accounts & Wallets
  getAccounts: async () => {
    const res = await fetch(`${currentApiUrl}/accounts`, { headers: getHeaders() });
    return handleRes(res);
  },

  createAccount: async (data: {
    accountName: string;
    accountType: string;
    bankName?: string;
    accountNumber?: string;
    openingBalance?: number;
    isDefault?: boolean;
  }) => {
    const res = await fetch(`${currentApiUrl}/accounts`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data),
    });
    return handleRes(res);
  },

  transferBetweenAccounts: async (data: {
    fromAccountId: string;
    toAccountId: string;
    amount: number;
    notes?: string;
  }) => {
    const res = await fetch(`${currentApiUrl}/accounts/transfer`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data),
    });
    return handleRes(res);
  },

  updateAccount: async (id: string, data: any) => {
    return apiFetch(`/accounts/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  getAccountHistory: async (id: string) => {
    return apiFetch(`/accounts/${id}/history`);
  },

  archiveAccount: async (id: string) => {
    return apiFetch(`/accounts/${id}`, { method: 'DELETE' });
  },

  // Workspaces & Family
  getWorkspaces: async () => {
    const res = await fetch(`${currentApiUrl}/workspaces`, { headers: getHeaders() });
    return handleRes(res);
  },

  createFamilyWorkspace: async (name: string) => {
    const res = await fetch(`${currentApiUrl}/workspaces/family`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ name }),
    });
    return handleRes(res);
  },

  sendFamilyInvitation: async (
    workspaceId: string,
    data: {
      fullName?: string;
      recipientEmail?: string;
      recipientMobile?: string;
      relationship: string;
      message?: string;
    }
  ) => {
    const res = await fetch(`${currentApiUrl}/workspaces/family/${workspaceId}/invitations`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data),
    });
    return handleRes(res);
  },

  inviteFamilyMember: async (
    workspaceId: string,
    mobileNumber: string,
    _role?: string,
    name?: string,
    relationship?: string,
    email?: string
  ) => {
    const res = await fetch(`${currentApiUrl}/workspaces/family/${workspaceId}/invitations`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({
        fullName: name,
        recipientMobile: mobileNumber,
        recipientEmail: email,
        relationship: relationship || 'Other',
      }),
    });
    return handleRes(res);
  },

  getFamilyInvitations: async (workspaceId: string, status?: string) => {
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    const res = await fetch(`${currentApiUrl}/workspaces/family/${workspaceId}/invitations${qs}`, {
      headers: getHeaders(),
    });
    return handleRes(res);
  },

  getMyInvitations: async () => {
    const res = await fetch(`${currentApiUrl}/workspaces/invitations/my`, {
      headers: getHeaders(),
    });
    return handleRes(res);
  },

  acceptFamilyInvitation: async (invitationId: string) => {
    const res = await fetch(`${currentApiUrl}/workspaces/invitations/${invitationId}/accept`, {
      method: 'POST',
      headers: getHeaders(),
    });
    return handleRes(res);
  },

  rejectFamilyInvitation: async (invitationId: string) => {
    const res = await fetch(`${currentApiUrl}/workspaces/invitations/${invitationId}/reject`, {
      method: 'POST',
      headers: getHeaders(),
    });
    return handleRes(res);
  },

  resendFamilyInvitation: async (workspaceId: string, invitationId: string) => {
    const res = await fetch(`${currentApiUrl}/workspaces/family/${workspaceId}/invitations/${invitationId}/resend`, {
      method: 'POST',
      headers: getHeaders(),
    });
    return handleRes(res);
  },

  cancelFamilyInvitation: async (workspaceId: string, invitationId: string) => {
    const res = await fetch(`${currentApiUrl}/workspaces/family/${workspaceId}/invitations/${invitationId}/cancel`, {
      method: 'POST',
      headers: getHeaders(),
    });
    return handleRes(res);
  },

  updateFamilyMember: async (workspaceId: string, memberId: string, data: any) => {
    const res = await fetch(`${currentApiUrl}/workspaces/family/${workspaceId}/members/${memberId}`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(data),
    });
    return handleRes(res);
  },

  updateFamilyMemberStatus: async (workspaceId: string, memberId: string, status: 'active' | 'inactive') => {
    const res = await fetch(`${currentApiUrl}/workspaces/family/${workspaceId}/members/${memberId}/status`, {
      method: 'PATCH',
      headers: getHeaders(),
      body: JSON.stringify({ status }),
    });
    return handleRes(res);
  },

  removeFamilyMember: async (workspaceId: string, memberId: string) => {
    const res = await fetch(`${currentApiUrl}/workspaces/family/${workspaceId}/members/${memberId}`, {
      method: 'DELETE',
      headers: getHeaders(),
    });
    return handleRes(res);
  },

  getFamilyMemberPayments: async (workspaceId: string, memberId: string) => {
    const res = await fetch(`${currentApiUrl}/workspaces/family/${workspaceId}/members/${memberId}/payments`, {
      headers: getHeaders(),
    });
    return handleRes(res);
  },

  addFamilyMemberPayment: async (workspaceId: string, memberId: string, data: any) => {
    const res = await fetch(`${currentApiUrl}/workspaces/family/${workspaceId}/members/${memberId}/payments`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data),
    });
    return handleRes(res);
  },

  getFamilySummary: async (workspaceId: string, params: Record<string, string> = {}) => {
    const query = new URLSearchParams(params).toString();
    const qs = query ? `?${query}` : '';
    const res = await fetch(`${currentApiUrl}/workspaces/family/${workspaceId}/summary${qs}`, { headers: getHeaders() });
    return handleRes(res);
  },

  // Planning: Budgets & Savings Goals
  getBudgets: async (workspaceId?: string) => {
    const url = workspaceId ? `/planning/budgets?workspaceId=${workspaceId}` : `/planning/budgets`;
    return apiFetch(url);
  },

  createBudget: async (data: { category: string; monthlyLimit?: number; amount?: number; period?: string; workspaceId?: string }) => {
    return apiFetch('/planning/budgets', {
      method: 'POST',
      body: JSON.stringify({
        category: data.category,
        amount: data.amount ?? data.monthlyLimit,
        period: data.period || 'monthly',
        workspaceId: data.workspaceId,
      }),
    });
  },

  deleteBudget: async (id: string) => {
    return apiFetch(`/planning/budgets/${id}`, { method: 'DELETE' });
  },

  getSavingsGoals: async (workspaceId?: string) => {
    const url = workspaceId ? `/planning/savings-goals?workspaceId=${workspaceId}` : `/planning/savings-goals`;
    return apiFetch(url);
  },

  createSavingsGoal: async (data: {
    goalName?: string;
    name?: string;
    targetAmount: number;
    initialDeposit?: number;
    category?: string;
    targetDate?: string;
    notes?: string;
    workspaceId?: string;
  }) => {
    return apiFetch('/planning/savings-goals', {
      method: 'POST',
      body: JSON.stringify({
        ...data,
        goalName: data.goalName ?? data.name,
      }),
    });
  },

  updateSavingsGoal: async (id: string, data: any) => {
    return apiFetch(`/planning/savings-goals/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  addGoalContribution: async (goalId: string, amount: number, notes?: string, accountId?: string) => {
    return apiFetch(`/planning/savings-goals/${goalId}/contributions`, {
      method: 'POST',
      body: JSON.stringify({ amount, notes, accountId }),
    });
  },

  deleteSavingsGoal: async (id: string) => {
    return apiFetch(`/planning/savings-goals/${id}`, { method: 'DELETE' });
  },

  // Borrowing & Lending (Loans)
  getLoans: async (type?: 'borrowed' | 'lent', workspaceId?: string) => {
    const params = new URLSearchParams();
    if (type) params.append('type', type);
    if (workspaceId) params.append('workspaceId', workspaceId);
    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await fetch(`${currentApiUrl}/loans${query}`, { headers: getHeaders() });
    return handleRes(res);
  },

  createLoan: async (data: {
    personName: string;
    mobileNumber?: string;
    type: 'borrowed' | 'lent';
    principal: number;
    interestRate?: number;
    dueDate?: string;
    notes?: string;
    workspaceId?: string;
  }) => {
    const res = await fetch(`${currentApiUrl}/loans`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data),
    });
    return handleRes(res);
  },

  addLoanRepayment: async (loanId: string, data: { amount: number; notes?: string }) => {
    const res = await fetch(`${currentApiUrl}/loans/${loanId}/repay`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data),
    });
    return handleRes(res);
  },

  deleteLoan: async (loanId: string) => {
    const res = await fetch(`${currentApiUrl}/loans/${loanId}`, {
      method: 'DELETE',
      headers: getHeaders(),
    });
    return handleRes(res);
  },

  // SMS Notification Preferences & Logs
  getSmsPreferences: async () => {
    const res = await fetch(`${currentApiUrl}/profile/sms-preferences`, { headers: getHeaders() });
    return handleRes(res);
  },

  updateSmsPreferences: async (data: {
    enabled?: boolean;
    recurringEnabled?: boolean;
    recurring3DaysBefore?: boolean;
    recurringDueToday?: boolean;
    budgetReached?: boolean;
    budgetExceeded?: boolean;
    consentAccepted?: boolean;
    dndAcknowledged?: boolean;
    timezone?: string;
  }) => {
    const res = await fetch(`${currentApiUrl}/profile/sms-preferences`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(data),
    });
    return handleRes(res);
  },

  getSmsNotificationLogs: async (limit = 15) => {
    return apiFetch(`/notifications/sms-logs?limit=${limit}`);
  },

  // Notifications Cleanup & Family Management Extensions
  deleteNotification: async (id: string) => {
    return apiFetch(`/notifications/${id}`, { method: 'DELETE' });
  },

  clearNotifications: async (scope = 'read') => {
    return apiFetch(`/notifications?scope=${scope}`, { method: 'DELETE' });
  },

  updateFamilyWorkspace: async (workspaceId: string, data: { name: string }) => {
    return apiFetch(`/workspaces/family/${workspaceId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  leaveFamilyWorkspace: async (workspaceId: string) => {
    return apiFetch(`/workspaces/family/${workspaceId}/leave`, { method: 'POST', body: JSON.stringify({}) });
  },

  // Preferences, Sessions, AI Assistant & Account Deletion
  updatePreferences: async (data: any) => {
    return apiFetch('/profile/preferences', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  getSessions: async () => {
    return apiFetch('/auth/sessions');
  },

  revokeSession: async (sessionId: string) => {
    return apiFetch(`/auth/sessions/${sessionId}`, { method: 'DELETE' });
  },

  logoutSession: async (refreshToken: string | null) => {
    return apiFetch('/auth/logout', {
      method: 'POST',
      body: JSON.stringify(refreshToken ? { refreshToken } : {}),
    });
  },

  deleteAccount: async (confirmText = 'DELETE') => {
    return apiFetch('/profile/account', {
      method: 'DELETE',
      body: JSON.stringify({ confirmText }),
    });
  },

  queryAssistant: async (question: string) => {
    return apiFetch('/assistant/query', {
      method: 'POST',
      body: JSON.stringify({ question }),
    });
  },
};
