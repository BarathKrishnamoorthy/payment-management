const LIVE_BACKEND_URL = 'https://backend-nine-zeta-zy9fgdrzlm.vercel.app/api';

const getBaseUrl = () => {
  if (import.meta.env.VITE_API_URL) return import.meta.env.VITE_API_URL;
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host.includes('vercel.app') || (host !== 'localhost' && host !== '127.0.0.1')) {
      return LIVE_BACKEND_URL;
    }
  }
  return '/api';
};

const BASE_URL = getBaseUrl();

const getAuthHeaders = () => {
  const token = localStorage.getItem('rb_token');
  return token ? { Authorization: `Bearer ${token}` } : {};
};

const handleResponse = async (res) => {
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('text/html')) {
    console.warn('[API] Received HTML response instead of JSON from:', res.url);
    throw new Error('Backend returned HTML instead of JSON. Please check backend connection.');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) {
      // Guard against accidental logout: only clear session on core auth verification failure,
      // never on background polling (notifications, status checks)
      const isCoreAuthCheck = res.url.includes('/auth/me');
      const isBackgroundCall = res.url.includes('/notifications') || res.url.includes('/tutorial-status');
      if (isCoreAuthCheck && !isBackgroundCall && !localStorage.getItem('rb_refresh_token')) {
        localStorage.removeItem('rb_token');
        localStorage.removeItem('rb_user');
        window.dispatchEvent(new Event('rb_unauthorized'));
      }
    }
    throw new Error(data.message || `Request failed with status ${res.status}`);
  }
  return data;
};

export const api = {
  // Auth
  sendOtp: async (phoneNumber) => {
    const res = await fetch(`${BASE_URL}/auth/send-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ phoneNumber }),
    });
    return handleResponse(res);
  },

  verifyOtp: async (phoneNumber, otp) => {
    const res = await fetch(`${BASE_URL}/auth/verify-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ phoneNumber, otp }),
    });
    return handleResponse(res);
  },

  firebaseLogin: async (data) => {
    const res = await fetch(`${BASE_URL}/auth/firebase-login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  getMe: async () => {
    const res = await fetch(`${BASE_URL}/auth/me`, {
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  // Onboarding
  completeOnboarding: async (data) => {
    const res = await fetch(`${BASE_URL}/onboarding/complete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  // Profile
  getProfile: async () => {
    const res = await fetch(`${BASE_URL}/profile`, {
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  updateProfile: async (data) => {
    const res = await fetch(`${BASE_URL}/profile`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  updateTutorialStatus: async (module, completed = true) => {
    const res = await fetch(`${BASE_URL}/profile/tutorial-status`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify({ module, completed }),
    });
    return handleResponse(res);
  },

  resetTutorialStatus: async (module = null) => {
    const res = await fetch(`${BASE_URL}/profile/reset-tutorial`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify({ module }),
    });
    return handleResponse(res);
  },

  // Transactions
  getTransactions: async (params = {}) => {
    const query = new URLSearchParams(params).toString();
    const res = await fetch(`${BASE_URL}/transactions?${query}`, {
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  createTransaction: async (formData) => {
    const res = await fetch(`${BASE_URL}/transactions`, {
      method: 'POST',
      headers: { ...getAuthHeaders() },
      body: formData, // FormData handles its own boundary
    });
    return handleResponse(res);
  },

  updateTransaction: async (id, formData) => {
    const res = await fetch(`${BASE_URL}/transactions/${id}`, {
      method: 'PUT',
      headers: { ...getAuthHeaders() },
      body: formData,
    });
    return handleResponse(res);
  },

  deleteTransaction: async (id) => {
    const res = await fetch(`${BASE_URL}/transactions/${id}`, {
      method: 'DELETE',
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  exportTransactions: async (params = {}) => {
    const query = new URLSearchParams(params).toString();
    const res = await fetch(`${BASE_URL}/transactions/export?${query}`, {
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  importBankStatement: async (formData) => {
    const res = await fetch(`${BASE_URL}/transactions/import-statement`, {
      method: 'POST',
      headers: { ...getAuthHeaders() },
      body: formData,
    });
    return handleResponse(res);
  },

  // Recurring Payments
  getRecurringPayments: async (params = {}) => {
    const query = new URLSearchParams(params).toString();
    const res = await fetch(`${BASE_URL}/recurring?${query}`, {
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  createRecurringPayment: async (data) => {
    const res = await fetch(`${BASE_URL}/recurring`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  updateRecurringPayment: async (id, data) => {
    const res = await fetch(`${BASE_URL}/recurring/${id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  deleteRecurringPayment: async (id) => {
    const res = await fetch(`${BASE_URL}/recurring/${id}`, {
      method: 'DELETE',
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  markAsPaid: async (id, payload = {}) => {
    const res = await fetch(`${BASE_URL}/recurring/${id}/pay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(payload),
    });
    return handleResponse(res);
  },

  // Dashboard Summary (supports weekly / monthly / yearly)
  getDashboardSummary: async (params = {}) => {
    const query = new URLSearchParams(params).toString();
    const res = await fetch(`${BASE_URL}/dashboard/summary${query ? `?${query}` : ''}`, {
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  // Reports
  getReportAnalytics: async (params = {}) => {
    const query = new URLSearchParams(params).toString();
    const res = await fetch(`${BASE_URL}/reports/analytics?${query}`, {
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  getFamilyReportAnalytics: async (params = {}) => {
    const query = new URLSearchParams({ ...params, scope: 'family' }).toString();
    const res = await fetch(`${BASE_URL}/reports/family?${query}`, {
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  // Notifications
  getNotifications: async () => {
    const res = await fetch(`${BASE_URL}/notifications`, {
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  markNotificationAsRead: async (id) => {
    const res = await fetch(`${BASE_URL}/notifications/${id}/read`, {
      method: 'PUT',
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  markAllNotificationsAsRead: async () => {
    const res = await fetch(`${BASE_URL}/notifications/mark-all-read`, {
      method: 'POST',
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  triggerCheckDues: async () => {
    const res = await fetch(`${BASE_URL}/notifications/check-dues`, {
      method: 'POST',
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  // Accounts & Wallets
  getAccounts: async (params = {}) => {
    const query = new URLSearchParams(params).toString();
    const res = await fetch(`${BASE_URL}/accounts?${query}`, {
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  createAccount: async (data) => {
    const res = await fetch(`${BASE_URL}/accounts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  updateAccount: async (id, data) => {
    const res = await fetch(`${BASE_URL}/accounts/${id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  transferBetweenAccounts: async (data) => {
    const res = await fetch(`${BASE_URL}/accounts/transfer`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  archiveAccount: async (id) => {
    const res = await fetch(`${BASE_URL}/accounts/${id}`, {
      method: 'DELETE',
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  // Workspaces & Family Management
  getWorkspaces: async () => {
    const res = await fetch(`${BASE_URL}/workspaces`, {
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  createFamilyWorkspace: async (data) => {
    const res = await fetch(`${BASE_URL}/workspaces/family`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  getFamilyDetails: async (workspaceId) => {
    const res = await fetch(`${BASE_URL}/workspaces/family/${workspaceId}`, {
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  getFamilySummary: async (workspaceId, params = {}) => {
    const query = new URLSearchParams(params).toString();
    const qs = query ? `?${query}` : '';
    const res = await fetch(`${BASE_URL}/workspaces/family/${workspaceId}/summary${qs}`, {
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  updateFamilyMemberStatus: async (workspaceId, memberId, status) => {
    const res = await fetch(`${BASE_URL}/workspaces/family/${workspaceId}/members/${memberId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify({ status }),
    });
    return handleResponse(res);
  },

  respondToFamilyInvitation: async (workspaceId, action) => {
    const res = await fetch(`${BASE_URL}/workspaces/family/${workspaceId}/invitation/respond`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify({ action }),
    });
    return handleResponse(res);
  },

  inviteFamilyMember: async (workspaceId, data) => {
    const res = await fetch(`${BASE_URL}/workspaces/family/${workspaceId}/invitations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  sendFamilyInvitation: async (workspaceId, data) => {
    const res = await fetch(`${BASE_URL}/workspaces/family/${workspaceId}/invitations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  getFamilyInvitations: async (workspaceId, status = '') => {
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    const res = await fetch(`${BASE_URL}/workspaces/family/${workspaceId}/invitations${qs}`, {
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  getMyInvitations: async () => {
    const res = await fetch(`${BASE_URL}/workspaces/invitations/my`, {
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  acceptFamilyInvitation: async (invitationId) => {
    const res = await fetch(`${BASE_URL}/workspaces/invitations/${invitationId}/accept`, {
      method: 'POST',
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  rejectFamilyInvitation: async (invitationId) => {
    const res = await fetch(`${BASE_URL}/workspaces/invitations/${invitationId}/reject`, {
      method: 'POST',
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  resendFamilyInvitation: async (workspaceId, invitationId) => {
    const res = await fetch(`${BASE_URL}/workspaces/family/${workspaceId}/invitations/${invitationId}/resend`, {
      method: 'POST',
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  cancelFamilyInvitation: async (workspaceId, invitationId) => {
    const res = await fetch(`${BASE_URL}/workspaces/family/${workspaceId}/invitations/${invitationId}/cancel`, {
      method: 'POST',
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  updateFamilyMember: async (workspaceId, memberId, data) => {
    const res = await fetch(`${BASE_URL}/workspaces/family/${workspaceId}/members/${memberId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  getFamilyMemberPayments: async (workspaceId, memberId) => {
    const res = await fetch(`${BASE_URL}/workspaces/family/${workspaceId}/members/${memberId}/payments`, {
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  addFamilyMemberPayment: async (workspaceId, memberId, data) => {
    const res = await fetch(`${BASE_URL}/workspaces/family/${workspaceId}/members/${memberId}/payments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  removeFamilyMember: async (workspaceId, memberId) => {
    const res = await fetch(`${BASE_URL}/workspaces/family/${workspaceId}/members/${memberId}`, {
      method: 'DELETE',
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  // Planning: Budgets & Savings Goals
  getBudgets: async (params = {}) => {
    const query = new URLSearchParams(params).toString();
    const res = await fetch(`${BASE_URL}/planning/budgets?${query}`, {
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  createBudget: async (data) => {
    const res = await fetch(`${BASE_URL}/planning/budgets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  updateBudget: async (id, data) => {
    const res = await fetch(`${BASE_URL}/planning/budgets/${id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  deleteBudget: async (id) => {
    const res = await fetch(`${BASE_URL}/planning/budgets/${id}`, {
      method: 'DELETE',
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  getSavingsGoals: async (params = {}) => {
    const query = new URLSearchParams(params).toString();
    const res = await fetch(`${BASE_URL}/planning/savings-goals?${query}`, {
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  createSavingsGoal: async (data) => {
    const res = await fetch(`${BASE_URL}/planning/savings-goals`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  addGoalContribution: async (id, data) => {
    const res = await fetch(`${BASE_URL}/planning/savings-goals/${id}/contributions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  deleteSavingsGoal: async (id) => {
    const res = await fetch(`${BASE_URL}/planning/savings-goals/${id}`, {
      method: 'DELETE',
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  // Loans: Borrowing & Lending
  getLoans: async (params = {}) => {
    const query = new URLSearchParams(params).toString();
    const res = await fetch(`${BASE_URL}/loans?${query}`, {
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  createLoan: async (data) => {
    const res = await fetch(`${BASE_URL}/loans`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  addLoanRepayment: async (id, data) => {
    const res = await fetch(`${BASE_URL}/loans/${id}/repayments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  deleteLoan: async (id) => {
    const res = await fetch(`${BASE_URL}/loans/${id}`, {
      method: 'DELETE',
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  // SMS Notification Preferences & Logs
  getSmsPreferences: async () => {
    const res = await fetch(`${BASE_URL}/profile/sms-preferences`, {
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  updateSmsPreferences: async (data) => {
    const res = await fetch(`${BASE_URL}/profile/sms-preferences`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  getSmsNotificationLogs: async (limit = 15) => {
    const res = await fetch(`${BASE_URL}/notifications/sms-logs?limit=${limit}`, {
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  // Receipt / Upload Authenticated URL Helper
  getReceiptUrl: (attachmentUrl) => {
    if (!attachmentUrl) return '';
    if (attachmentUrl.startsWith('http://') || attachmentUrl.startsWith('https://')) return attachmentUrl;
    const token = localStorage.getItem('rb_token');
    const originBase = BASE_URL.replace(/\/api$/, '');
    const sep = attachmentUrl.includes('?') ? '&' : '?';
    return token ? `${originBase}${attachmentUrl}${sep}token=${encodeURIComponent(token)}` : `${originBase}${attachmentUrl}`;
  },

  // Categories & Offline Sync
  getCategories: async () => {
    const res = await fetch(`${BASE_URL}/transactions/categories`, {
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  addCustomCategory: async (type, name) => {
    const res = await fetch(`${BASE_URL}/transactions/categories`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify({ type, name }),
    });
    return handleResponse(res);
  },

  syncOfflineTransactions: async (transactions) => {
    const res = await fetch(`${BASE_URL}/transactions/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify({ transactions }),
    });
    return handleResponse(res);
  },

  exportTransactionsFile: async (params = {}, format = 'xlsx') => {
    const query = new URLSearchParams({ ...params, format }).toString();
    const res = await fetch(`${BASE_URL}/transactions/export?${query}`, {
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) throw new Error('Export failed.');
    return res.blob();
  },

  // Recurring Status (Pause / Resume)
  updateRecurringStatus: async (id, status) => {
    const res = await fetch(`${BASE_URL}/recurring/${id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify({ status }),
    });
    return handleResponse(res);
  },

  // Accounts History
  getAccountHistory: async (id) => {
    const res = await fetch(`${BASE_URL}/accounts/${id}/history`, {
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  // Family Edit & Leave
  updateFamilyWorkspace: async (workspaceId, data) => {
    const res = await fetch(`${BASE_URL}/workspaces/family/${workspaceId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  leaveFamilyWorkspace: async (workspaceId) => {
    const res = await fetch(`${BASE_URL}/workspaces/family/${workspaceId}/leave`, {
      method: 'POST',
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  // Savings Goals Edit
  updateSavingsGoal: async (id, data) => {
    const res = await fetch(`${BASE_URL}/planning/savings-goals/${id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  // Notifications Delete & Clear
  deleteNotification: async (id) => {
    const res = await fetch(`${BASE_URL}/notifications/${id}`, {
      method: 'DELETE',
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  clearNotifications: async (scope = 'read') => {
    const res = await fetch(`${BASE_URL}/notifications?scope=${scope}`, {
      method: 'DELETE',
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  // Preferences, Security Sessions, Account Deletion
  updatePreferences: async (data) => {
    const res = await fetch(`${BASE_URL}/profile/preferences`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  getSessions: async () => {
    const res = await fetch(`${BASE_URL}/auth/sessions`, {
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  revokeSession: async (sessionId) => {
    const res = await fetch(`${BASE_URL}/auth/sessions/${sessionId}`, {
      method: 'DELETE',
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  refreshSession: async (refreshToken) => {
    const res = await fetch(`${BASE_URL}/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refreshToken }),
    });
    return handleResponse(res);
  },

  logoutSession: async (refreshToken = null) => {
    const res = await fetch(`${BASE_URL}/auth/logout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(refreshToken ? { refreshToken } : {}),
    });
    return handleResponse(res);
  },

  logoutAll: async () => {
    const res = await fetch(`${BASE_URL}/auth/logout-all`, {
      method: 'POST',
      headers: { ...getAuthHeaders() },
    });
    return handleResponse(res);
  },

  deleteAccount: async (confirmText = 'DELETE') => {
    const res = await fetch(`${BASE_URL}/profile/account`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify({ confirmText }),
    });
    return handleResponse(res);
  },

  // AI Financial Assistant
  queryAssistant: async (question) => {
    const res = await fetch(`${BASE_URL}/assistant/query`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify({ question }),
    });
    return handleResponse(res);
  },
};

