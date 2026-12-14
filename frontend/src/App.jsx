import React, { useState, useEffect, Suspense } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { Navbar } from './components/common/Navbar';
import { Sidebar } from './components/common/Sidebar';
import { MobileBottomNav } from './components/common/MobileBottomNav';
import { NotificationDrawer } from './components/common/NotificationDrawer';
import { ModuleGuidanceModal } from './components/guidance/ModuleGuidanceModal';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { AuthPage } from './pages/AuthPage';
import { useOffline } from './context/OfflineContext';
import { useLanguage } from './context/LanguageContext';
import { AdminProtectedRoute } from './components/admin/AdminProtectedRoute';
import { api } from './services/api';

const lazyNamed = (loader, exportName) =>
  React.lazy(() => loader().then((mod) => ({ default: mod[exportName] || mod.default })));

const DashboardPage = lazyNamed(() => import('./pages/DashboardPage'), 'DashboardPage');
const TransactionsPage = lazyNamed(() => import('./pages/TransactionsPage'), 'TransactionsPage');
const RecurringPage = lazyNamed(() => import('./pages/RecurringPage'), 'RecurringPage');
const ReportsPage = lazyNamed(() => import('./pages/ReportsPage'), 'ReportsPage');
const ProfilePage = lazyNamed(() => import('./pages/ProfilePage'), 'ProfilePage');
const AccountsPage = lazyNamed(() => import('./pages/AccountsPage'), 'AccountsPage');
const FamilyPage = lazyNamed(() => import('./pages/FamilyPage'), 'FamilyPage');
const PlanningPage = lazyNamed(() => import('./pages/PlanningPage'), 'PlanningPage');
const LoansPage = lazyNamed(() => import('./pages/LoansPage'), 'LoansPage');
const AssistantPage = lazyNamed(() => import('./pages/AssistantPage'), 'AssistantPage');
const PrivacyPolicyPage = lazyNamed(() => import('./pages/PrivacyPolicyPage'), 'PrivacyPolicyPage');
const AccountDeletionPage = lazyNamed(() => import('./pages/AccountDeletionPage'), 'AccountDeletionPage');
const NotFoundPage = lazyNamed(() => import('./pages/NotFoundPage'), 'NotFoundPage');
const AdminLoginPage = lazyNamed(() => import('./pages/admin/AdminLoginPage'), 'AdminLoginPage');
const AdminDashboardPage = lazyNamed(() => import('./pages/admin/AdminDashboardPage'), 'AdminDashboardPage');
const ActiveUsersPage = lazyNamed(() => import('./pages/admin/ActiveUsersPage'), 'ActiveUsersPage');
const UserManagementPage = lazyNamed(() => import('./pages/admin/UserManagementPage'), 'UserManagementPage');
const ActivityAnalyticsPage = lazyNamed(() => import('./pages/admin/ActivityAnalyticsPage'), 'ActivityAnalyticsPage');
const PlatformAnalyticsPage = lazyNamed(() => import('./pages/admin/PlatformAnalyticsPage'), 'PlatformAnalyticsPage');
const AdminReportsPage = lazyNamed(() => import('./pages/admin/AdminReportsPage'), 'AdminReportsPage');

// Branded loading spinner
const LoadingScreen = () => (
  <div className="min-h-screen bg-brand-900 flex flex-col items-center justify-center text-white">
    <div className="w-20 h-20 rounded-3xl bg-white/95 p-1.5 flex items-center justify-center mb-4 shadow-purple-lg border border-white/30">
      <img src="/logo-icon.png" alt="My Money Notes Logo" className="w-full h-full object-contain" />
    </div>
    <p className="text-sm font-bold tracking-wider text-brand-200">
      Loading My Money Notes...
    </p>
    <p className="text-xs text-brand-400 mt-1 font-medium">
      Personal & Family Finance Ledger
    </p>
  </div>
);

// Public Route Guard (Login / Auth)
const PublicRoute = ({ children }) => {
  const { isAuthenticated, loading } = useAuth();

  if (loading) return <LoadingScreen />;
  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }
  return children;
};

// Main Authenticated Application Layout
const AppLayout = ({ children, activeModule }) => {
  const { isAuthenticated, user } = useAuth();
  const { isOnline, pendingCount, syncing, syncNow } = useOffline();
  const { t } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();

  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [showGuidance, setShowGuidance] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  // Fetch customer notifications
  const fetchNotifications = async () => {
    if (!isAuthenticated) return;
    try {
      const res = await api.getNotifications();
      if (res && res.success) {
        setNotifications(res.notifications || []);
        setUnreadCount(res.unreadCount || 0);
      }
    } catch (err) {
      console.warn('Fetch notifications error:', err);
    }
  };

  useEffect(() => {
    if (!isAuthenticated) return;
    fetchNotifications();
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden) {
        fetchNotifications();
      }
    }, 60000);
    const onVisible = () => {
      if (!document.hidden) fetchNotifications();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isAuthenticated]);

  const handleMarkRead = async (id) => {
    try {
      await api.markNotificationAsRead(id);
      fetchNotifications();
    } catch (e) {
      console.warn(e);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.markAllNotificationsAsRead();
      fetchNotifications();
    } catch (e) {
      console.warn(e);
    }
  };

  const handleDeleteNotification = async (id) => {
    try {
      await api.deleteNotification(id);
      fetchNotifications();
    } catch (e) {
      console.warn(e);
    }
  };

  const handleClearNotifications = async (scope = 'read') => {
    try {
      await api.clearNotifications(scope);
      fetchNotifications();
    } catch (e) {
      console.warn(e);
    }
  };

  const handleAcceptInvitationFromDrawer = async (invitationId) => {
    try {
      await api.acceptFamilyInvitation(invitationId);
      await fetchNotifications();
      navigate('/family');
      setShowNotifications(false);
    } catch (e) {
      alert(e.message || 'Failed to accept invitation.');
    }
  };

  const handleRejectInvitationFromDrawer = async (invitationId) => {
    try {
      await api.rejectFamilyInvitation(invitationId);
      await fetchNotifications();
    } catch (e) {
      alert(e.message || 'Failed to reject invitation.');
    }
  };

  // Close mobile sidebar on route change
  useEffect(() => {
    setIsMobileSidebarOpen(false);
  }, [location.pathname]);

  // Lock background scroll while mobile sidebar drawer is open
  useEffect(() => {
    document.body.style.overflow = isMobileSidebarOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [isMobileSidebarOpen]);

  return (
    <div className="min-h-screen bg-[#FAF7FF] flex flex-col font-sans relative overflow-x-hidden">
      {/* Decorative organic purple background glow */}
      <div className="absolute top-0 right-0 w-[500px] h-[300px] bg-gradient-to-bl from-purple-200/50 via-purple-100/25 to-transparent blur-[80px] pointer-events-none -z-0" />

      {/* Top Navbar with Mobile Hamburger Button */}
      <Navbar
        unreadCount={unreadCount}
        onOpenNotifications={() => setShowNotifications(true)}
        isMobileMenuOpen={isMobileSidebarOpen}
        onToggleMobileMenu={() => setIsMobileSidebarOpen((prev) => !prev)}
      />

      {/* Offline / Pending Sync Banner */}
      {(!isOnline || pendingCount > 0) && (
        <div className={`px-4 py-2 text-xs font-semibold flex items-center justify-between gap-3 ${!isOnline ? 'bg-amber-50 text-amber-900 border-b border-amber-200' : 'bg-purple-50 text-brand-800 border-b border-purple-200'}`}>
          <span>
            {!isOnline
              ? t('common.offlineBanner', 'Offline Mode — New transactions are saved locally and will sync automatically when online.')
              : `${pendingCount} offline transaction(s) queued for synchronization.`}
          </span>
          {isOnline && pendingCount > 0 && (
            <button
              onClick={syncNow}
              disabled={syncing}
              className="px-3 py-1 rounded-full bg-brand-600 text-white text-[11px] font-bold disabled:opacity-50"
            >
              {syncing ? 'Syncing...' : t('common.syncNow', 'Sync Now')}
            </button>
          )}
        </div>
      )}

      {/* Main Container: Sidebar + Content (no z-index trap so mobile drawer always overlays header cleanly) */}
      <div className="flex-1 flex w-full relative">
        {/* Sidebar (Desktop icon dock + Mobile responsive slide-out drawer) */}
        <Sidebar
          onOpenGuidance={() => setShowGuidance(true)}
          isMobileOpen={isMobileSidebarOpen}
          onCloseMobile={() => setIsMobileSidebarOpen(false)}
        />

        {/* Dynamic Page Canvas with Error Boundary */}
        <main className="flex-1 max-w-[1600px] w-full mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 pb-24 lg:pb-6 overflow-x-hidden">
          <ErrorBoundary>
            {children}
          </ErrorBoundary>
        </main>
      </div>

      {/* Mobile App-Style Fixed Bottom Navigation */}
      <MobileBottomNav
        isSidebarOpen={isMobileSidebarOpen}
        onOpenMenu={() => setIsMobileSidebarOpen(true)}
      />

      {/* Universal Footer */}
      <footer className="border-t border-purple-100/70 bg-white/80 backdrop-blur-sm py-4 pb-20 lg:pb-4 px-4 sm:px-8 relative z-10">
        <div className="max-w-[1600px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            <img src="/logo-icon.png" alt="My Money Notes Logo" className="w-7 h-7 object-contain" />
            <span className="font-bold text-slate-800">My Money Notes</span>
            <span className="text-purple-300">•</span>
            <span className="text-brand-600 font-semibold">Smart Personal &amp; Family Finance</span>
          </div>
          <div className="text-slate-500 font-medium">
            poweredBy <span className="font-extrabold text-brand-700">RB NextWave</span>
          </div>
        </div>
      </footer>

      {/* Notification Drawer */}
      <NotificationDrawer
        isOpen={showNotifications}
        onClose={() => setShowNotifications(false)}
        notifications={notifications}
        unreadCount={unreadCount}
        onMarkRead={handleMarkRead}
        onMarkAllRead={handleMarkAllRead}
        onDeleteNotification={handleDeleteNotification}
        onClearNotifications={handleClearNotifications}
        onNavigateToPath={(path) => navigate(path)}
        onNavigateToRecurring={() => navigate('/recurring')}
        onNavigateToFamily={() => navigate('/family')}
        onAcceptInvitation={handleAcceptInvitationFromDrawer}
        onRejectInvitation={handleRejectInvitationFromDrawer}
      />

      {/* Module "How to Use" Guidance Modal */}
      <ModuleGuidanceModal
        isOpen={showGuidance}
        onClose={() => setShowGuidance(false)}
        moduleKey={activeModule || 'dashboard'}
      />
    </div>
  );
};

// Protected Route Guard
const ProtectedRoute = ({ children, moduleKey }) => {
  const { isAuthenticated, loading } = useAuth();
  const location = useLocation();

  if (loading) return <LoadingScreen />;
  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return (
    <AppLayout activeModule={moduleKey}>
      {children}
    </AppLayout>
  );
};

export function App() {
  const navigate = useNavigate();

  return (
    <Suspense fallback={<LoadingScreen />}>
    <Routes>
      {/* 1. Public Authentication Route */}
      <Route
        path="/login"
        element={
          <PublicRoute>
            <AuthPage />
          </PublicRoute>
        }
      />

      {/* 2. Customer Onboarding Route - Redirects straight to Dashboard */}
      <Route path="/onboarding" element={<Navigate to="/dashboard" replace />} />

      {/* 3. Root redirect */}
      <Route path="/" element={<Navigate to="/dashboard" replace />} />

      {/* 4. Protected Core Pages */}
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute moduleKey="dashboard">
            <DashboardPage
              setActivePage={(path) => navigate(`/${path}`)}
              onTriggerAddTxn={(type) => navigate(`/transactions?type=${type}`)}
              onTriggerAddRecurring={() => navigate('/recurring?action=add')}
            />
          </ProtectedRoute>
        }
      />

      <Route
        path="/transactions"
        element={
          <ProtectedRoute moduleKey="transactions">
            <TransactionsPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/accounts"
        element={
          <ProtectedRoute moduleKey="accounts">
            <AccountsPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/family"
        element={
          <ProtectedRoute moduleKey="family">
            <FamilyPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/planning"
        element={
          <ProtectedRoute moduleKey="planning">
            <PlanningPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/loans"
        element={
          <ProtectedRoute moduleKey="loans">
            <LoansPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/recurring"
        element={
          <ProtectedRoute moduleKey="recurring">
            <RecurringPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/reports"
        element={
          <ProtectedRoute moduleKey="reports">
            <ReportsPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/profile"
        element={
          <ProtectedRoute moduleKey="profile">
            <ProfilePage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/assistant"
        element={
          <ProtectedRoute moduleKey="assistant">
            <AssistantPage />
          </ProtectedRoute>
        }
      />

      {/* Public Play Store Compliance Routes */}
      <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
      <Route path="/delete-account" element={<AccountDeletionPage />} />

      {/* 5. Centralized Admin Portal Routes */}
      <Route path="/admin/login" element={<AdminLoginPage />} />
      <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
      <Route
        path="/admin/dashboard"
        element={
          <AdminProtectedRoute>
            <AdminDashboardPage />
          </AdminProtectedRoute>
        }
      />
      <Route
        path="/admin/active-users"
        element={
          <AdminProtectedRoute>
            <ActiveUsersPage />
          </AdminProtectedRoute>
        }
      />
      <Route
        path="/admin/users"
        element={
          <AdminProtectedRoute>
            <UserManagementPage />
          </AdminProtectedRoute>
        }
      />
      <Route
        path="/admin/analytics"
        element={
          <AdminProtectedRoute>
            <ActivityAnalyticsPage />
          </AdminProtectedRoute>
        }
      />
      <Route
        path="/admin/platform"
        element={
          <AdminProtectedRoute>
            <PlatformAnalyticsPage />
          </AdminProtectedRoute>
        }
      />
      <Route
        path="/admin/reports"
        element={
          <AdminProtectedRoute>
            <AdminReportsPage />
          </AdminProtectedRoute>
        }
      />

      {/* 6. 404 Catch-All Page */}
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
    </Suspense>
  );
}

export default App;
