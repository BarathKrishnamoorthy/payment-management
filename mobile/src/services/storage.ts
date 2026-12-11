import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LangCode } from '../i18n/translations';

const KEY_TOKEN = 'erm_access_token';
const KEY_REFRESH = 'erm_refresh_token';
const KEY_USER = 'erm_user_profile';
const KEY_QUEUE = 'erm_offline_queue_v1';
const KEY_LANG = 'erm_lang';
const KEY_THEME = 'erm_theme';
const KEY_API_URL = 'erm_api_url';

export interface OfflineTxnItem {
  clientTxnId: string;
  type: 'credit' | 'debit';
  amount: number;
  category: string;
  title?: string;
  reason?: string;
  paymentMethod?: string;
  accountId?: string;
  date: string;
  queuedAt: string;
}

export const MobileStorage = {
  saveAuth: async (token: string, refreshToken: string | null, user: any) => {
    await SecureStore.setItemAsync(KEY_TOKEN, token);
    if (refreshToken) {
      await SecureStore.setItemAsync(KEY_REFRESH, refreshToken);
    }
    await AsyncStorage.setItem(KEY_USER, JSON.stringify(user || null));
  },

  getAuth: async (): Promise<{ token: string | null; refreshToken: string | null; user: any | null }> => {
    try {
      const [token, refreshToken, rawUser] = await Promise.all([
        SecureStore.getItemAsync(KEY_TOKEN),
        SecureStore.getItemAsync(KEY_REFRESH),
        AsyncStorage.getItem(KEY_USER),
      ]);
      return {
        token,
        refreshToken,
        user: rawUser ? JSON.parse(rawUser) : null,
      };
    } catch {
      return { token: null, refreshToken: null, user: null };
    }
  },

  saveUser: async (user: any) => {
    await AsyncStorage.setItem(KEY_USER, JSON.stringify(user || null));
  },

  clearAuth: async () => {
    await Promise.all([
      SecureStore.deleteItemAsync(KEY_TOKEN).catch(() => {}),
      SecureStore.deleteItemAsync(KEY_REFRESH).catch(() => {}),
      AsyncStorage.removeItem(KEY_USER).catch(() => {}),
      AsyncStorage.removeItem(KEY_QUEUE).catch(() => {}),
    ]);
  },

  getOfflineQueue: async (): Promise<OfflineTxnItem[]> => {
    try {
      const raw = await AsyncStorage.getItem(KEY_QUEUE);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  enqueueTxn: async (txn: Omit<OfflineTxnItem, 'clientTxnId' | 'queuedAt'>): Promise<OfflineTxnItem[]> => {
    const current = await MobileStorage.getOfflineQueue();
    const item: OfflineTxnItem = {
      ...txn,
      clientTxnId: `mob-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      queuedAt: new Date().toISOString(),
    };
    const next = [...current, item];
    await AsyncStorage.setItem(KEY_QUEUE, JSON.stringify(next));
    return next;
  },

  saveOfflineQueue: async (items: OfflineTxnItem[]) => {
    await AsyncStorage.setItem(KEY_QUEUE, JSON.stringify(items));
  },

  savePreferences: async (prefs: { language?: LangCode; theme?: 'light' | 'dark' }) => {
    if (prefs.language) await AsyncStorage.setItem(KEY_LANG, prefs.language);
    if (prefs.theme) await AsyncStorage.setItem(KEY_THEME, prefs.theme);
  },

  getPreferences: async (): Promise<{ language: LangCode; theme: 'light' | 'dark' }> => {
    try {
      const [lang, theme] = await Promise.all([
        AsyncStorage.getItem(KEY_LANG),
        AsyncStorage.getItem(KEY_THEME),
      ]);
      const validLang: LangCode = ['en', 'ta', 'hi', 'te', 'kn', 'ml'].includes(lang || '')
        ? (lang as LangCode)
        : 'en';
      const validTheme: 'light' | 'dark' = theme === 'dark' ? 'dark' : 'light';
      return { language: validLang, theme: validTheme };
    } catch {
      return { language: 'en', theme: 'light' };
    }
  },

  saveApiUrl: async (url: string) => {
    await AsyncStorage.setItem(KEY_API_URL, url);
  },

  getApiUrl: async (): Promise<string | null> => {
    return AsyncStorage.getItem(KEY_API_URL);
  },
};
