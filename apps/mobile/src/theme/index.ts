import type { TextStyle } from 'react-native';
import { colors, radius, shadows, spacing } from '@10k-soat/design-tokens';

export { colors, radius, shadows, spacing };

export const typeScale = {
  display: { fontSize: 32, lineHeight: 38, fontWeight: '700', color: colors.textPrimary },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: colors.textPrimary },
  headline: { fontSize: 16, lineHeight: 22, fontWeight: '600', color: colors.textPrimary },
  body: { fontSize: 14, lineHeight: 20, fontWeight: '400', color: colors.textPrimary },
  bodyMedium: { fontSize: 14, lineHeight: 20, fontWeight: '500', color: colors.textPrimary },
  subhead: { fontSize: 13, lineHeight: 18, fontWeight: '400', color: colors.textSecondary },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '500', color: colors.textSecondary },
  micro: { fontSize: 11, lineHeight: 14, fontWeight: '500', color: colors.textMuted },
} as const satisfies Record<string, TextStyle>;

export const tabularNums: TextStyle = {
  fontVariant: ['tabular-nums'],
};
