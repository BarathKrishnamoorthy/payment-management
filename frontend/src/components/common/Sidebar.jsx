import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  ArrowLeftRight,
  RotateCcw,
  BarChart2,
  User,
  Settings,
  HelpCircle,
  X,
  LogOut,
  ChevronRight,
  Landmark,
  Users,
  Target,
  Handshake,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';

export const Sidebar = ({
  onOpenGuidance,
  isMobileOpen = false,
  onCloseMobile = () => {},
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();
  const { t } = useLanguage();

  const items = [
    { path: '/dashboard', icon: LayoutDashboard, label: t('nav.dashboard', 'Dashboard') },
    { path: '/transactions', icon: ArrowLeftRight, label: t('nav.transactions', 'Income & Expenses') },
    { path: '/accounts', icon: Landmark, label: t('nav.accounts', 'Accounts & Wallets') },
    { path: '/family', icon: Users, label: t('nav.family', 'Family Finance') },
    { path: '/planning', icon: Target, label: t('nav.planning', 'Budgets & Goals') },
    { path: '/loans', icon: Handshake, label: t('nav.loans', 'Borrow & Lend') },
    { path: '/recurring', icon: RotateCcw, label: t('nav.recurring', 'Recurring Payments') },
    { path: '/reports', icon: BarChart2, label: t('nav.reports', 'Reports') },
    { path: '/assistant', icon: Sparkles, label: t('nav.assistant', 'AI Assistant') },
    { path: '/profile', icon: User, label: t('nav.profile', 'Profile') },
  ];

  const handleNavigate = (path) => {
    navigate(path);
    onCloseMobile();
  };

  const handleLogout = () => {
    onCloseMobile();
    logout();
    navigate('/login');
  };

  const displayName = user?.name || 'User';
  const displayPhone = user?.phoneNumber ? `+91 ${user.phoneNumber.slice(-10)}` : '';

  return (
    <>
      {/* 1. DESKTOP ICON DOCK (md:flex, hidden on mobile) */}
      <aside className="hidden md:flex flex-col items-center justify-between w-16 py-6 border-r border-purple-100/80 bg-white/80 shrink-0 no-print">
        <div className="flex flex-col items-center gap-2.5 w-full px-2">
          {items.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;
            return (
              <button
                key={item.path}
                onClick={() => handleNavigate(item.path)}
                className={`w-10 h-10 rounded-2xl flex items-center justify-center transition-all duration-200 group relative ${
                  isActive
                    ? 'bg-purple-100/90 text-brand-700 shadow-2xs font-bold'
                    : 'text-slate-400 hover:text-brand-700 hover:bg-purple-50/60'
                }`}
                title={item.label}
                aria-label={item.label}
              >
                <Icon className="w-5 h-5 stroke-[2]" />
                <span className="absolute left-14 bg-slate-900 text-white text-[11px] font-semibold px-2.5 py-1 rounded-md opacity-0 pointer-events-none group-hover:opacity-100 transition-opacity whitespace-nowrap z-50 shadow-md">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col items-center gap-2">
          <button
            onClick={onOpenGuidance}
            className="w-10 h-10 rounded-2xl flex items-center justify-center text-slate-400 hover:text-brand-700 hover:bg-purple-50/60 transition-colors group relative"
            title="How to Use Guide"
            aria-label="How to Use Guide"
          >
            <HelpCircle className="w-5 h-5" />
            <span className="absolute left-14 bg-slate-900 text-white text-[11px] font-semibold px-2.5 py-1 rounded-md opacity-0 pointer-events-none group-hover:opacity-100 transition-opacity whitespace-nowrap z-50 shadow-md">
              How to Use
            </span>
          </button>

          <button
            onClick={() => handleNavigate('/profile')}
            className="w-10 h-10 rounded-2xl flex items-center justify-center text-slate-400 hover:text-brand-700 hover:bg-purple-50/60 transition-colors group relative"
            title="Settings"
            aria-label="Settings"
          >
            <Settings className="w-5 h-5" />
            <span className="absolute left-14 bg-slate-900 text-white text-[11px] font-semibold px-2.5 py-1 rounded-md opacity-0 pointer-events-none group-hover:opacity-100 transition-opacity whitespace-nowrap z-50 shadow-md">
              Settings
            </span>
          </button>
        </div>
      </aside>

      {/* 2. MOBILE / TABLET RESPONSIVE SIDEBAR DRAWER (< lg screens) */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-[80] lg:hidden overflow-hidden">
          <div
            className="fixed inset-0 bg-slate-900/55 backdrop-blur-sm transition-opacity animate-fadeIn z-[80]"
            onClick={onCloseMobile}
          />

          <div className="fixed inset-y-0 left-0 max-w-[300px] w-[85vw] bg-white shadow-2xl flex flex-col justify-between z-[90] animate-slideRight overflow-y-auto h-[100dvh] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
            <div>
              <div className="p-4 border-b border-purple-100/70 flex items-center justify-between bg-brand-50">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-white border border-brand-200 flex items-center justify-center p-1 shadow-purple-sm overflow-hidden shrink-0">
                    <img
                      src="/logo-icon.png"
                      alt="My Money Notes Logo"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900 leading-tight">
                      My Money Notes
                    </h2>
                    <p className="text-[10px] text-brand-600 font-semibold">
                      Smart Finance Ledger
                    </p>
                  </div>
                </div>

                <button
                  onClick={onCloseMobile}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                  aria-label="Close Sidebar"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-3.5 mx-3 my-3 rounded-2xl bg-purple-50/70 border border-purple-100 flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-brand-600 text-white font-extrabold text-xs flex items-center justify-center shadow-xs">
                  {(displayName.charAt(0) || 'U').toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate">{displayName}</p>
                  <p className="text-[10px] text-slate-500 truncate">{displayPhone || 'My Money Notes Member'}</p>
                </div>
              </div>

              <nav className="px-3 space-y-1">
                {items.map((item) => {
                  const Icon = item.icon;
                  const isActive = location.pathname === item.path;
                  return (
                    <button
                      key={item.path}
                      onClick={() => handleNavigate(item.path)}
                      className={`w-full flex items-center justify-between px-3.5 py-3 min-h-[44px] rounded-2xl text-xs font-bold transition-all ${
                        isActive
                          ? 'bg-brand-600 text-white shadow-purple-sm'
                          : 'text-slate-700 hover:text-brand-700 hover:bg-purple-50/80'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                        <span className="truncate">{item.label}</span>
                      </div>
                      <ChevronRight className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-white/80' : 'text-slate-400'}`} />
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="p-3 border-t border-purple-100/70 space-y-2 bg-slate-50/50">
              <button
                onClick={() => {
                  onCloseMobile();
                  onOpenGuidance();
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-slate-600 hover:text-brand-700 hover:bg-purple-50/80 transition-colors"
              >
                <HelpCircle className="w-4 h-4 text-slate-500 shrink-0" />
                <span className="truncate">How to Use Guide</span>
              </button>

              <button
                onClick={handleLogout}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 transition-colors"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>{t('nav.logout', 'Logout')}</span>
              </button>

              <div className="pt-2 text-center border-t border-purple-100/40 flex items-center justify-center gap-3 text-[10px] text-slate-400">
                <button onClick={() => handleNavigate('/privacy-policy')} className="hover:underline">
                  {t('profile.privacyPolicy', 'Privacy Policy')}
                </button>
                <span>&bull;</span>
                <span className="font-bold text-brand-700">RB NextWave</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
