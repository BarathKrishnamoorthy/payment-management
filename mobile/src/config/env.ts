import { Platform } from 'react-native';

export const DEFAULT_LIVE_API_URL =
  process.env.EXPO_PUBLIC_API_URL || 'https://backend-nine-zeta-zy9fgdrzlm.vercel.app/api';

export const PRIVACY_POLICY_URL =
  'https://frontend-phi-henna-0nw5qh5hd3.vercel.app/privacy-policy';

export const ACCOUNT_DELETION_URL =
  'https://frontend-phi-henna-0nw5qh5hd3.vercel.app/delete-account';

export const IS_DEV_MODE = typeof __DEV__ !== 'undefined' ? __DEV__ : process.env.EXPO_PUBLIC_APP_ENV !== 'production';

// Dev-only fallback hosts; never exposed in release UI
export const LOCAL_WIFI_API_URL = IS_DEV_MODE ? 'http://192.168.0.106:5000/api' : DEFAULT_LIVE_API_URL;
export const EMULATOR_API_URL = IS_DEV_MODE
  ? Platform.OS === 'android'
    ? 'http://10.0.2.2:5000/api'
    : 'http://localhost:5000/api'
  : DEFAULT_LIVE_API_URL;
