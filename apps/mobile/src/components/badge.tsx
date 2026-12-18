import React from 'react';
import { View } from 'react-native';
import { colors, radius, spacing } from '@/theme';
import { ThemedText } from './themed-text';

const tones = {
  neutral: { bg: colors.bgSubtle, border: colors.borderDefault, text: colors.textSecondary },
  green: { bg: colors.green50, border: colors.green100, text: colors.green700 },
  amber: { bg: colors.amber50, border: '#FDE68A', text: '#B45309' },
  danger: { bg: colors.danger50, border: '#FECACA', text: colors.danger600 },
} as const;

export function Badge({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: keyof typeof tones;
}) {
  const palette = tones[tone];
  return (
    <View
      style={{
        backgroundColor: palette.bg,
        borderColor: palette.border,
        borderWidth: 1,
        borderRadius: radius.full,
        paddingHorizontal: spacing.sm + 2,
        paddingVertical: 2,
        alignSelf: 'flex-start',
      }}
    >
      <ThemedText variant="micro" style={{ color: palette.text, fontWeight: '600' }}>
        {label}
      </ThemedText>
    </View>
  );
}
