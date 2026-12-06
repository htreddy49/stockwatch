import { useColorScheme } from 'react-native';

const light = {
  background: '#F6F7F9',
  surface: '#FFFFFF',
  surfaceAlt: '#F1F3F6',
  border: '#E3E6EB',
  text: '#0F172A',
  textMuted: '#64748B',
  primary: '#2563EB',
  primaryText: '#FFFFFF',
  up: '#15803D',
  upBg: '#DCFCE7',
  down: '#DC2626',
  downBg: '#FEE2E2',
  warn: '#B45309',
  warnBg: '#FEF3C7',
  danger: '#DC2626',
};

const dark: typeof light = {
  background: '#0B0F17',
  surface: '#151B26',
  surfaceAlt: '#1D2533',
  border: '#273142',
  text: '#F1F5F9',
  textMuted: '#94A3B8',
  primary: '#3B82F6',
  primaryText: '#FFFFFF',
  up: '#4ADE80',
  upBg: '#14532D',
  down: '#F87171',
  downBg: '#7F1D1D',
  warn: '#FBBF24',
  warnBg: '#78350F',
  danger: '#F87171',
};

export type Colors = typeof light;

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? dark : light;
}

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 };
