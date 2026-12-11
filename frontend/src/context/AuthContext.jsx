import React, { createContext, useContext, useState, useEffect } from 'react';
import { api } from '../services/api';
import { useTheme } from './ThemeContext';
import { useLanguage } from './LanguageContext';

const AuthContext = createContext(null);

const checkCustomerOnboarded = () => true;

export const AuthProvider = ({ children }) => {
  const { setTheme } = useTheme();
  const { setLanguage } = useLanguage();
  const [user, setUser] = useState(() => {
    try {
      const stored = localStorage.getItem('rb_user');
      if (!stored) return null;
      const parsed = JSON.parse(stored);
      if (parsed) {
        parsed.isOnboarded = checkCustomerOnboarded(parsed);
      }
      return parsed;
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState(() => localStorage.getItem('rb_token') || null);
  const [loading, setLoading] = useState(true);

  const syncUserPreferences = (u) => {
    if (!u) return;
    if (u.themePreference) setTheme(u.themePreference, false);
    if (u.language) setLanguage(u.language, false);
  };

  // Initialize and verify session on load from backend
  useEffect(() => {
    const initAuth = async () => {
      const storedToken = localStorage.getItem('rb_token');
      const storedRefresh = localStorage.getItem('rb_refresh_token');
      const storedUser = localStorage.getItem('rb_user');

      if (storedToken) {
        try {
          const res = await api.getMe();
          if (res && res.success && res.user) {
            const rawUser = res.user;
            const isOnboarded = checkCustomerOnboarded(rawUser);

            const mergedUser = {
              ...rawUser,
              isOnboarded,
              tutorialStatus: rawUser.tutorialStatus || {},
            };

            setUser(mergedUser);
            localStorage.setItem('rb_user', JSON.stringify(mergedUser));
            syncUserPreferences(rawUser);
          } else if (!storedUser) {
            logout();
          }
        } catch (err) {
          if (storedRefresh) {
            try {
              const refreshed = await api.refreshSession(storedRefresh);
              if (refreshed?.success && refreshed?.token) {
                localStorage.setItem('rb_token', refreshed.token);
                if (refreshed.refreshToken) {
                  localStorage.setItem('rb_refresh_token', refreshed.refreshToken);
                }
                setToken(refreshed.token);
                const me = await api.getMe();
                if (me?.success && me?.user) {
                  const merged = { ...me.user, isOnboarded: checkCustomerOnboarded(me.user), tutorialStatus: me.user.tutorialStatus || {} };
                  setUser(merged);
                  localStorage.setItem('rb_user', JSON.stringify(merged));
                  syncUserPreferences(me.user);
                  setLoading(false);
                  return;
                }
              }
            } catch {
              logout();
              setLoading(false);
              return;
            }
          }
          console.warn('[AuthContext] Session verification warning (maintaining local session):', err.message);
          if (!storedUser) {
            logout();
          }
        }
      }
      setLoading(false);
    };

    initAuth();

    const handleUnauthorized = () => logout();
    window.addEventListener('rb_unauthorized', handleUnauthorized);
    return () => window.removeEventListener('rb_unauthorized', handleUnauthorized);
  }, []);

  const login = (authToken, userData, refreshToken = null) => {
    setToken(authToken);
    const mergedUser = {
      ...userData,
      isOnboarded: true,
      tutorialStatus: userData?.tutorialStatus || {},
    };

    setUser(mergedUser);
    localStorage.setItem('rb_token', authToken);
    if (refreshToken) {
      localStorage.setItem('rb_refresh_token', refreshToken);
    }
    localStorage.setItem('rb_user', JSON.stringify(mergedUser));
    syncUserPreferences(userData);
  };

  const logout = () => {
    const refreshToken = localStorage.getItem('rb_refresh_token');
    if (localStorage.getItem('rb_token')) {
      api.logoutSession(refreshToken).catch(() => {});
    }
    setToken(null);
    setUser(null);
    localStorage.removeItem('rb_token');
    localStorage.removeItem('rb_refresh_token');
    localStorage.removeItem('rb_user');
    localStorage.removeItem('erm_offline_txn_queue');
  };

  const completeOnboarding = async (data) => {
    const res = await api.completeOnboarding(data);
    const resolvedName = res.user?.name && res.user.name !== 'Customer' ? res.user.name : (data.name?.trim() || res.user?.name);
    if (res.success && res.user) {
      const updatedUser = {
        ...res.user,
        name: resolvedName,
        isOnboarded: true,
      };
      setUser(updatedUser);
      localStorage.setItem('rb_user', JSON.stringify(updatedUser));
    }
    return res;
  };

  const updateProfile = async (data) => {
    const res = await api.updateProfile(data);
    const resolvedName = res.user?.name && res.user.name !== 'Customer' ? res.user.name : (data.name?.trim() || res.user?.name);
    if (res.success && res.user) {
      const updatedUser = {
        ...res.user,
        name: resolvedName,
        isOnboarded: checkCustomerOnboarded({ ...res.user, name: resolvedName }),
      };
      setUser(updatedUser);
      localStorage.setItem('rb_user', JSON.stringify(updatedUser));
    }
    return res;
  };

  const setModuleTutorialDone = async (module) => {
    try {
      const uid = user?._id || user?.id || '';
      if (uid) {
        localStorage.setItem(`rb_tut_${module}_${uid}`, 'done');
      }

      setUser((prev) => {
        if (!prev) return prev;
        const updated = {
          ...prev,
          tutorialStatus: {
            ...(prev.tutorialStatus || {}),
            [module]: true,
          },
        };
        localStorage.setItem('rb_user', JSON.stringify(updated));
        return updated;
      });

      await api.updateTutorialStatus(module, true);
    } catch (e) {
      console.warn('Tutorial update sync error:', e);
    }
  };

  const resetAllTutorials = async (targetModule) => {
    try {
      const uid = user?._id || user?.id || '';
      if (uid) {
        if (targetModule) {
          localStorage.removeItem(`rb_tut_${targetModule}_${uid}`);
        } else {
          ['dashboard', 'transactions', 'recurring', 'reports', 'accounts', 'family', 'planning', 'loans'].forEach((m) => {
            localStorage.removeItem(`rb_tut_${m}_${uid}`);
          });
        }
      }

      setUser((prev) => {
        if (!prev) return prev;
        const current = { ...(prev.tutorialStatus || {}) };
        if (targetModule) {
          current[targetModule] = false;
        } else {
          Object.keys(current).forEach((k) => {
            current[k] = false;
          });
        }
        const updated = { ...prev, tutorialStatus: current };
        localStorage.setItem('rb_user', JSON.stringify(updated));
        return updated;
      });

      await api.resetTutorialStatus(targetModule);
    } catch (e) {
      console.warn('Tutorial reset error:', e);
    }
  };

  const isOnboarded = checkCustomerOnboarded(user);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        isAuthenticated: !!token && !!user,
        isOnboarded,
        login,
        logout,
        completeOnboarding,
        updateProfile,
        setModuleTutorialDone,
        resetAllTutorials,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
