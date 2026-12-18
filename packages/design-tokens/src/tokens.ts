/**
 * 10K SOAT Design Tokens — Derived strictly from the 10K SOAT visual reference:
 * Pure white cards (#FFFFFF), crisp cool canvas (#F7F8FA), 1px hairline borders (#E5E8EB),
 * botanical green mastery accents (#4F9A66 / #2D6A43), and GitHub-style activity heatmap scale.
 */

export const colors = {
  // Surfaces & Backgrounds
  bgCanvas: '#F7F8FA',
  bgSurface: '#FFFFFF',
  bgSubtle: '#F3F5F7',
  bgHover: '#ECEFF3',

  // Hairline Borders & Dividers
  borderDefault: '#E5E8EB',
  borderSubtle: '#EEF1F4',
  borderStrong: '#D0D7DE',

  // Typography Colors
  textPrimary: '#161B22',
  textSecondary: '#57606A',
  textMuted: '#8B949E',
  textOnAccent: '#FFFFFF',

  // Brand & Mastery Green Scale
  green50: '#EAF5ED',
  green100: '#C8E6CE',
  green300: '#7BC38F',
  green500: '#4F9A66',
  green600: '#3D8252',
  green700: '#2D6A43',

  // Semantic Accents
  amber50: '#FEF3C7',
  amber500: '#F59E0B',
  amber600: '#D97706',
  danger50: '#FEF2F2',
  danger500: '#EF4444',
  danger600: '#DC2626',

  // GitHub-Style 5-Level Activity Heatmap Scale (0 = inactive -> 4 = peak)
  heatmap: ['#EBEDF0', '#C8E6CE', '#7BC38F', '#4F9A66', '#2D6A43'] as const,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  base: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radius = {
  xs: 4,
  sm: 8,
  md: 12,
  card: 14,
  lg: 16,
  full: 9999,
} as const;

export const typography = {
  display: { fontSize: 32, lineHeight: 38, fontWeight: '700' as const },
  h1: { fontSize: 24, lineHeight: 30, fontWeight: '700' as const },
  h2: { fontSize: 18, lineHeight: 24, fontWeight: '600' as const },
  h3: { fontSize: 16, lineHeight: 22, fontWeight: '600' as const },
  body: { fontSize: 14, lineHeight: 20, fontWeight: '400' as const },
  bodyMedium: { fontSize: 14, lineHeight: 20, fontWeight: '500' as const },
  subhead: { fontSize: 13, lineHeight: 18, fontWeight: '400' as const },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '500' as const },
  micro: { fontSize: 11, lineHeight: 14, fontWeight: '500' as const },
} as const;

export const shadows = {
  card: '0 1px 2px rgba(16, 24, 40, 0.04)',
  raised: '0 4px 12px rgba(16, 24, 40, 0.08)',
  overlay: '0 12px 32px rgba(16, 24, 40, 0.14)',
} as const;

export const JOURNEY_MILESTONES = [
  { hours: 100, label: 'Building habit' },
  { hours: 500, label: 'Dedicated learner' },
  { hours: 1000, label: 'Serious practitioner' },
  { hours: 2500, label: 'Advanced' },
  { hours: 5000, label: 'Expert' },
  { hours: 10000, label: 'Mastery' },
] as const;

export const SKILL_COLOR_SWATCHES = [
  '#4F9A66',
  '#2D6A43',
  '#0EA5E9',
  '#6366F1',
  '#D97706',
  '#E11D48',
] as const;
