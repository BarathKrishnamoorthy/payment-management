import React, { createContext, useContext, useState, useEffect } from 'react';
import { TRANSLATIONS, SUPPORTED_LANGUAGES } from '../i18n/translations';
import { api } from '../services/api';

const LanguageContext = createContext(null);

export const LanguageProvider = ({ children }) => {
  const [language, setLanguageState] = useState(() => {
    const saved = localStorage.getItem('erm_language');
    return TRANSLATIONS[saved] ? saved : 'en';
  });

  const currentLangMeta = SUPPORTED_LANGUAGES.find((l) => l.code === language) || SUPPORTED_LANGUAGES[0];

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const setLanguage = async (langCode, syncBackend = true) => {
    const safe = TRANSLATIONS[langCode] ? langCode : 'en';
    setLanguageState(safe);
    localStorage.setItem('erm_language', safe);
    if (syncBackend && localStorage.getItem('rb_token')) {
      api.updatePreferences({ language: safe }).catch(() => {});
    }
  };

  const t = (path, fallback = '') => {
    const parts = path.split('.');
    let cur = TRANSLATIONS[language] || TRANSLATIONS.en;
    for (const p of parts) {
      cur = cur?.[p];
      if (cur === undefined) break;
    }
    if (typeof cur === 'string') return cur;

    let enCur = TRANSLATIONS.en;
    for (const p of parts) {
      enCur = enCur?.[p];
      if (enCur === undefined) break;
    }
    return typeof enCur === 'string' ? enCur : fallback || path;
  };

  const formatCurrency = (amount) => {
    const num = Number(amount || 0);
    try {
      return `₹${new Intl.NumberFormat(currentLangMeta.locale, { maximumFractionDigits: 2 }).format(num)}`;
    } catch {
      return `₹${num.toLocaleString('en-IN')}`;
    }
  };

  const formatDate = (dateInput, options = { day: '2-digit', month: 'short', year: 'numeric' }) => {
    if (!dateInput) return '';
    try {
      return new Date(dateInput).toLocaleDateString(currentLangMeta.locale, options);
    } catch {
      return new Date(dateInput).toLocaleDateString('en-IN', options);
    }
  };

  return (
    <LanguageContext.Provider
      value={{
        language,
        setLanguage,
        languages: SUPPORTED_LANGUAGES,
        locale: currentLangMeta.locale,
        t,
        formatCurrency,
        formatDate,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used inside LanguageProvider');
  }
  return ctx;
};
