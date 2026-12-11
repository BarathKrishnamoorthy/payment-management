import React, { createContext, useContext, useState, useEffect } from 'react';
import { api } from '../services/api';

const ThemeContext = createContext(null);

export const ThemeProvider = ({ children }) => {
  const [theme, setThemeState] = useState(() => {
    const saved = localStorage.getItem('erm_theme');
    return ['light', 'dark', 'system'].includes(saved) ? saved : 'light';
  });

  const resolveDark = (mode) => {
    if (mode === 'dark') return true;
    if (mode === 'light') return false;
    return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  };

  const isDark = resolveDark(theme);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [isDark]);

  const setTheme = async (nextTheme, syncBackend = true) => {
    const valid = ['light', 'dark', 'system'].includes(nextTheme) ? nextTheme : 'light';
    setThemeState(valid);
    localStorage.setItem('erm_theme', valid);
    if (syncBackend && localStorage.getItem('rb_token')) {
      api.updatePreferences({ themePreference: valid }).catch(() => {});
    }
  };

  const toggleDarkMode = () => setTheme(isDark ? 'light' : 'dark');

  return (
    <ThemeContext.Provider value={{ theme, isDark, setTheme, toggleDarkMode }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return ctx;
};
