import React from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';
import { colors, radius, spacing } from '@/theme';
import { ThemedText } from './themed-text';

export function Input({
  label,
  error,
  hint,
  style,
  ...props
}: TextInputProps & {
  label?: string;
  error?: string;
  hint?: string;
}) {
  return (
    <View style={{ gap: spacing.xs + 2 }}>
      {label ? (
        <ThemedText variant="caption" style={{ color: colors.textPrimary, fontWeight: '600' }}>
          {label}
        </ThemedText>
      ) : null}
      <TextInput
        placeholderTextColor={colors.textMuted}
        style={[
          {
            backgroundColor: colors.bgSurface,
            borderColor: error ? colors.danger600 : colors.borderDefault,
            borderWidth: 1,
            borderRadius: radius.md,
            borderCurve: 'continuous',
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm + 2,
            minHeight: 42,
            fontSize: 14,
            color: colors.textPrimary,
          },
          style,
        ]}
        {...props}
      />
      {error ? (
        <ThemedText variant="caption" selectable style={{ color: colors.danger600 }}>
          {error}
        </ThemedText>
      ) : hint ? (
        <ThemedText variant="micro">{hint}</ThemedText>
      ) : null}
    </View>
  );
}
