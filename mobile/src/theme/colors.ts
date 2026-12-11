export interface ThemePalette {
  primary: string;
  primaryDark: string;
  primaryLight: string;
  primaryDeep: string;
  primarySubtle: string;
  background: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  borderLight: string;
  income: string;
  incomeBg: string;
  expense: string;
  expenseBg: string;
  dueAlert: string;
  dueAlertBg: string;
  warning: string;
  warningBg: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  textLight: string;
  white: string;
  black: string;
}

export const LightColors: ThemePalette = {
  primary: '#7C3AED',
  primaryDark: '#5B21B6',
  primaryLight: '#8B5CF6',
  primaryDeep: '#4C1D95',
  primarySubtle: '#F3E8FF',
  background: '#FAF5FF',
  surface: '#FFFFFF',
  surfaceAlt: '#F8FAFC',
  border: '#E9D5FF',
  borderLight: '#F1F5F9',
  income: '#10B981',
  incomeBg: '#ECFDF5',
  expense: '#EF4444',
  expenseBg: '#FEF2F2',
  dueAlert: '#F43F5E',
  dueAlertBg: '#FFF1F2',
  warning: '#F59E0B',
  warningBg: '#FFFBEB',
  text: '#0F172A',
  textSecondary: '#64748B',
  textMuted: '#94A3B8',
  textLight: '#FAF5FF',
  white: '#FFFFFF',
  black: '#000000',
};

export const DarkColors: ThemePalette = {
  primary: '#8B5CF6',
  primaryDark: '#6D28D9',
  primaryLight: '#A78BFA',
  primaryDeep: '#4C1D95',
  primarySubtle: '#2E1065',
  background: '#0F0A1A',
  surface: '#1A132B',
  surfaceAlt: '#241B3A',
  border: '#3B2863',
  borderLight: '#2E224A',
  income: '#34D399',
  incomeBg: '#064E3B',
  expense: '#F87171',
  expenseBg: '#7F1D1D',
  dueAlert: '#FB7185',
  dueAlertBg: '#881337',
  warning: '#FBBF24',
  warningBg: '#78350F',
  text: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  textLight: '#F3E8FF',
  white: '#FFFFFF',
  black: '#000000',
};

export const Colors = LightColors;
