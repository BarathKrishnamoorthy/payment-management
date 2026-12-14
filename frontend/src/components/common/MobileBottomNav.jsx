import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  ArrowLeftRight,
  Users,
  Target,
  Menu,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export const MobileBottomNav = ({
  isSidebarOpen = false,
  onOpenMenu = () => {},
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useLanguage();

  if (isSidebarOpen) return null;

  const tabs = [
    {
      path: '/dashboard',
      icon: LayoutDashboard,
      label: t('nav.dashboard', 'Home'),
    },
    {
      path: '/transactions',
      icon: ArrowLeftRight,
      label: t('nav.transactions', 'Expenses'),
    },
    {
      path: '/family',
      icon: Users,
      label: t('nav.family', 'Family'),
    },
    {
      path: '/planning',
      icon: Target,
      label: t('nav.planning', 'Budgets'),
    },
  ];

  return (
    <nav
      aria-label="Mobile Bottom Navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-purple-100 dark:border-purple-900/40 shadow-[0_-4px_20px_rgba(124,58,237,0.08)] pb-[env(safe-area-inset-bottom)] no-print"
    >
      <div className="grid grid-cols-5 items-center h-16 px-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = location.pathname === tab.path;
          return (
            <button
              key={tab.path}
              type="button"
              onClick={() => navigate(tab.path)}
              className={`flex flex-col items-center justify-center gap-1 h-full px-1 rounded-xl transition-colors ${
                isActive
                  ? 'text-[#6D28D9] dark:text-purple-400'
                  : 'text-slate-500 dark:text-slate-400 hover:text-brand-700'
              }`}
            >
              <div
                className={`p-1.5 rounded-xl transition-all ${
                  isActive ? 'bg-purple-100/90 dark:bg-purple-900/50' : ''
                }`}
              >
                <Icon className="w-5 h-5" />
              </div>
              <span className="text-[10px] font-bold leading-none truncate max-w-full">
                {tab.label}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onOpenMenu}
          className="flex flex-col items-center justify-center gap-1 h-full px-1 rounded-xl text-slate-500 dark:text-slate-400 hover:text-brand-700 transition-colors"
        >
          <div className="p-1.5 rounded-xl">
            <Menu className="w-5 h-5" />
          </div>
          <span className="text-[10px] font-bold leading-none">
            {t('common.more', 'More')}
          </span>
        </button>
      </div>
    </nav>
  );
};
