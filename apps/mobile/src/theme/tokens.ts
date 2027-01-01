import type { ViewStyle } from 'react-native';

export const COLORS = {
  background: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceMuted: '#F1F5F9',
  border: '#E2E8F0',
  borderStrong: '#CBD5E1',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  primary: '#0F766E',
  primaryDark: '#115E59',
  primaryTint: '#CCFBF1',
  income: '#15803D',
  incomeTint: '#DCFCE7',
  expense: '#BE123C',
  expenseTint: '#FFE4E6',
  warning: '#B45309',
  warningTint: '#FEF3C7',
  danger: '#B91C1C',
  dangerTint: '#FEE2E2',
  white: '#FFFFFF',
} as const;

export const SPACING = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
} as const;

export const RADII = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

export const CARD_SHADOW: ViewStyle = {
  shadowColor: '#0F172A',
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.05,
  shadowRadius: 8,
  elevation: 2,
};

export const CHART_COLORS = [
  '#0F766E',
  '#0284C7',
  '#D97706',
  '#7C3AED',
  '#DB2777',
  '#059669',
  '#DC2626',
  '#4F46E5',
] as const;

export const LIGHT_PALETTE = {
  background: COLORS.background,
  surface: COLORS.surface,
  border: COLORS.border,
  textPrimary: COLORS.textPrimary,
  textSecondary: COLORS.textSecondary,
  accent: COLORS.primary,
  accentSurface: COLORS.primaryTint,
} as const;

export const DARK_PALETTE = {
  background: '#0B1120',
  surface: '#111827',
  border: '#1F2937',
  textPrimary: '#F8FAFC',
  textSecondary: '#94A3B8',
  accent: '#2DD4BF',
  accentSurface: '#134E4A',
} as const;
