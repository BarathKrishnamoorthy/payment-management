import React, { useState, useRef, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  ArrowLeftRight,
  Calendar,
  BarChart3,
  User,
  Bell,
  Search,
  ChevronDown,
  Menu,
  X,
  Landmark,
  Users,
  Target,
  Handshake,
  Layers,
  Sparkles,
  Sun,
  Moon,
  WifiOff,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useLanguage } from '../../context/LanguageContext';
import { useOffline } from '../../context/OfflineContext';

export const Navbar = ({
  unreadCount = 0,
  onOpenNotifications,
  isMobileMenuOpen,
  onToggleMobileMenu,
}) => {
  const { user } = useAuth();
  const { isDark, toggleDarkMode } = useTheme();
  const { t } = useLanguage();
  const { isOnline, pendingCount, syncing, syncNow } = useOffline();
  const navigate = useNavigate();
  const location = useLocation();

  const navItems = [
    {
      path: '/dashboard',
      label: t('nav.dashboard', 'Dashboard'),
      icon: LayoutDashboard,
      isStacked: false,
    },
    {
      path: '/transactions',
      labelTop: t('nav.transactions', 'Income & Expenses').split('&')[0]?.trim() || 'Income &',
      labelBottom: t('nav.transactions', 'Income & Expenses').split('&')[1]?.trim() || 'Expenses',
      icon: ArrowLeftRight,
      isStacked: true,
    },
    {
      path: '/recurring',
      labelTop: t('nav.recurring', 'Recurring Payments').split(' ')[0] || 'Recurring',
      labelBottom: t('nav.recurring', 'Recurring Payments').split(' ').slice(1).join(' ') || 'Payments',
      icon: Calendar,
      isStacked: true,
    },
    {
      path: '/reports',
      label: t('nav.reports', 'Reports'),
      icon: BarChart3,
      isStacked: false,
    },
    {
      path: '/profile',
      label: t('nav.profile', 'Profile'),
      icon: User,
      isStacked: false,
    },
  ];

  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const moreMenuRef = useRef(null);

  const moreItems = [
    {
      path: '/accounts',
      label: t('nav.accounts', 'Bank & Wallets'),
      desc: 'Savings, UPI, cash accounts & transfers',
      icon: Landmark,
    },
    {
      path: '/family',
      label: t('nav.family', 'Family Finance'),
      desc: 'Shared workspace, invites & privacy',
      icon: Users,
    },
    {
      path: '/planning',
      label: t('nav.planning', 'Budgets & Goals'),
      desc: 'Category limits & savings milestones',
      icon: Target,
    },
    {
      path: '/loans',
      label: t('nav.loans', 'Borrow & Lend'),
      desc: 'Loans tracker & repayment history',
      icon: Handshake,
    },
    {
      path: '/assistant',
      label: t('nav.assistant', 'AI Assistant'),
      desc: 'Private financial insights from your ledger',
      icon: Sparkles,
    },
  ];

  const isMoreActive = moreItems.some((i) => location.pathname === i.path);
  const activeMoreItem = moreItems.find((i) => location.pathname === i.path);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(event.target)) {
        setShowMoreMenu(false);
      }
    };
    const handleGlobalSearchKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        navigate('/transactions?focus=search');
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleGlobalSearchKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleGlobalSearchKey);
    };
  }, [navigate]);

  const displayName = user?.name || (user?.phoneNumber ? `User (${user.phoneNumber.slice(-4)})` : 'User');
  const displayPhone = user?.phoneNumber ? `+91 ${user.phoneNumber.slice(-10)}` : '';
  const initial = (displayName.charAt(0) || 'U').toUpperCase();

  return (
    <header
      className={`${
        isMobileMenuOpen ? 'relative z-10' : 'sticky top-0 z-40'
      } px-2.5 sm:px-4 xl:px-6 pt-3 pb-2 w-full max-w-full overflow-x-clip`}
    >
      <div className="w-full max-w-[1600px] mx-auto bg-white rounded-2xl lg:rounded-full border border-purple-100 shadow-[0_6px_25px_rgba(124,58,237,0.06)] px-3 sm:px-4 xl:px-6 py-2 flex items-center justify-between gap-2 xl:gap-3 transition-all">
        {/* Left: Brand Logo & Title */}
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 shrink">
          <button
            type="button"
            onClick={onToggleMobileMenu}
            className="lg:hidden p-1.5 rounded-xl border border-purple-100 bg-white hover:bg-purple-50 text-slate-700 transition-colors shrink-0"
            aria-label="Toggle Navigation Menu"
          >
            {isMobileMenuOpen ? (
              <X className="w-5 h-5 text-brand-700" />
            ) : (
              <Menu className="w-5 h-5 text-slate-700" />
            )}
          </button>

          <button
            type="button"
            className="flex items-center gap-2.5 cursor-pointer min-w-0 shrink text-left"
            onClick={() => navigate('/dashboard')}
          >
            <img
              src="/logo-icon.png"
              alt="My Money Notes Logo"
              className="w-10 h-10 sm:w-11 sm:h-11 xl:w-12 xl:h-12 object-contain shrink-0"
            />
            <span className="font-extrabold text-xs sm:text-sm xl:text-[15px] tracking-wide xl:tracking-wider text-[#63278D] font-sans uppercase select-none truncate">
              MY MONEY NOTES
            </span>
          </button>

          <div className="h-5 w-[1px] bg-slate-200 ml-1 mr-1 hidden 2xl:block shrink-0" />
        </div>

        {/* Center: Top Navigation Tabs */}
        <nav className="hidden lg:flex items-center gap-0.5 xl:gap-1 2xl:gap-2 min-w-0 shrink-0">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;
            return (
              <button
                key={item.path}
                onClick={() => navigate(item.path)}
                className={`flex items-center gap-1.5 xl:gap-2 px-2.5 2xl:px-3.5 py-1.5 rounded-full transition-all duration-200 text-left whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-[#6D28D9] text-white shadow-purple-sm'
                    : 'text-slate-700 hover:text-brand-700 hover:bg-purple-50/70'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-600'}`} />
                {item.isStacked ? (
                  <div className="flex flex-col text-left leading-[1.05]">
                    <span className={`text-[10px] font-bold ${isActive ? 'text-white' : 'text-slate-800'}`}>
                      {item.labelTop}
                    </span>
                    <span className={`text-[10px] font-bold ${isActive ? 'text-white' : 'text-slate-800'}`}>
                      {item.labelBottom}
                    </span>
                  </div>
                ) : (
                  <span className={`text-xs font-bold ${isActive ? 'text-white' : 'text-slate-800'}`}>
                    {item.label}
                  </span>
                )}
              </button>
            );
          })}

          {/* More Modules Dropdown */}
          <div className="relative shrink-0" ref={moreMenuRef}>
            <button
              type="button"
              onClick={() => setShowMoreMenu((prev) => !prev)}
              className={`flex items-center gap-1.5 px-2.5 2xl:px-3 py-1.5 rounded-full transition-all duration-200 text-left whitespace-nowrap ${
                isMoreActive
                  ? 'bg-[#6D28D9] text-white shadow-purple-sm'
                  : 'text-slate-700 hover:text-brand-700 hover:bg-purple-50/70'
              }`}
            >
              <Layers className={`w-4 h-4 shrink-0 ${isMoreActive ? 'text-white' : 'text-slate-600'}`} />
              <span className={`text-xs font-bold truncate max-w-[100px] 2xl:max-w-none ${isMoreActive ? 'text-white' : 'text-slate-800'}`}>
                {activeMoreItem ? activeMoreItem.label : t('nav.more', 'More')}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
                  showMoreMenu ? 'rotate-180' : ''
                } ${isMoreActive ? 'text-white' : 'text-slate-400'}`}
              />
            </button>

            {showMoreMenu && (
              <div className="absolute left-0 mt-2 w-64 bg-white rounded-2xl shadow-xl border border-purple-100 p-2 z-50 animate-fadeIn">
                <div className="px-3 py-1.5 text-[10px] font-black text-slate-400 uppercase tracking-wider border-b border-purple-50 mb-1">
                  Financial Modules
                </div>
                {moreItems.map((item) => {
                  const ItemIcon = item.icon;
                  const isItemActive = location.pathname === item.path;
                  return (
                    <button
                      key={item.path}
                      onClick={() => {
                        navigate(item.path);
                        setShowMoreMenu(false);
                      }}
                      className={`w-full flex items-start gap-2.5 px-3 py-2.5 rounded-xl text-left transition-colors ${
                        isItemActive
                          ? 'bg-purple-50 text-[#6D28D9] font-bold'
                          : 'hover:bg-purple-50/60 text-slate-700'
                      }`}
                    >
                      <div className="w-7 h-7 rounded-lg bg-purple-100/70 text-[#6D28D9] flex items-center justify-center shrink-0 mt-0.5">
                        <ItemIcon className="w-3.5 h-3.5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 leading-tight">{item.label}</p>
                        <p className="text-[10px] text-slate-500 truncate mt-0.5">{item.desc}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </nav>

        {/* Right: Sync Badge, Search, Theme Toggle, Bell, Profile */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 min-w-0">
          {(!isOnline || pendingCount > 0) && (
            <button
              type="button"
              onClick={syncNow}
              className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold border ${
                !isOnline
                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                  : 'bg-purple-50 border-purple-200 text-brand-700'
              }`}
              title={t('common.offlineBanner', 'Offline sync status')}
            >
              {!isOnline ? (
                <WifiOff className="w-3 h-3" />
              ) : (
                <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
              )}
              <span>
                {!isOnline ? 'Offline' : `${pendingCount} ${t('common.pendingSync', 'Pending')}`}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => navigate('/transactions?focus=search')}
            title={`${t('nav.searchPlaceholder', 'Search transactions')} (Ctrl + K)`}
            className="hidden md:flex items-center justify-start lg:justify-center xl:justify-start gap-2 md:w-36 lg:w-9 lg:h-9 lg:px-0 xl:w-32 xl:px-3 2xl:w-48 px-3 py-1.5 rounded-full bg-[#F8FAFC] border border-slate-200/90 text-slate-400 text-xs cursor-pointer hover:border-purple-300 transition-colors shrink-0"
          >
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="flex-1 text-[11px] text-slate-400 font-normal truncate md:inline lg:hidden xl:inline text-left">
              {t('nav.searchPlaceholder', 'Search transactions...')}
            </span>
            <kbd className="hidden 2xl:inline-block px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-medium text-slate-500 shadow-2xs shrink-0">
              Ctrl + K
            </kbd>
          </button>

          <button
            type="button"
            onClick={() => navigate('/transactions?focus=search')}
            className="md:hidden p-2 rounded-full hover:bg-purple-50 text-slate-700 transition-colors shrink-0 min-w-[38px] min-h-[38px] flex items-center justify-center"
            title={t('nav.searchPlaceholder', 'Search transactions')}
            aria-label="Search transactions"
          >
            <Search className="w-4 h-4 text-slate-700" />
          </button>

          <button
            type="button"
            onClick={toggleDarkMode}
            className="p-2 rounded-full hover:bg-purple-50 text-slate-700 transition-colors shrink-0 min-w-[38px] min-h-[38px] flex items-center justify-center"
            title={isDark ? t('common.lightMode', 'Light Mode') : t('common.darkMode', 'Dark Mode')}
            aria-label="Toggle dark mode"
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
          </button>

          <button
            type="button"
            onClick={onOpenNotifications}
            className="relative p-2 rounded-full hover:bg-purple-50 text-slate-700 transition-colors shrink-0"
            title={t('nav.notifications', 'Notifications')}
            aria-label="Open notifications"
          >
            <Bell className="w-4 h-4 text-slate-700" />
            {unreadCount > 0 ? (
              <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[9px] font-black flex items-center justify-center">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            ) : (
              <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#7C3AED]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => navigate('/profile')}
            className="flex items-center gap-2 pl-1 pr-1.5 sm:pr-2.5 py-1 rounded-full hover:bg-purple-50/80 cursor-pointer transition-colors min-w-0 max-w-[180px] shrink-0 text-left"
          >
            <div className="w-8 h-8 rounded-full bg-[#7C3AED] text-white font-bold text-xs flex items-center justify-center shadow-xs shrink-0">
              {initial}
            </div>
            <div className="text-left hidden sm:block min-w-0">
              <p className="text-xs font-bold text-slate-900 leading-tight truncate max-w-[110px]">
                {displayName}
              </p>
              {displayPhone && (
                <p className="text-[10px] text-slate-400 font-medium leading-tight mt-0.5 truncate max-w-[110px]">
                  {displayPhone}
                </p>
              )}
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden sm:block shrink-0" />
          </button>
        </div>
      </div>
    </header>
  );
};
