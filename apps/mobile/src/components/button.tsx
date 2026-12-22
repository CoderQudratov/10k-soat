import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { colors, radius, spacing } from '@/theme';
import { ThemedText } from './themed-text';

const variants = {
  primary: {
    bg: colors.green500,
    border: colors.green500,
    text: colors.textOnAccent,
  },
  secondary: {
    bg: colors.bgSurface,
    border: colors.borderDefault,
    text: colors.textPrimary,
  },
  subtle: {
    bg: colors.bgSubtle,
    border: 'transparent',
    text: colors.textPrimary,
  },
  danger: {
    bg: colors.danger600,
    border: colors.danger600,
    text: colors.textOnAccent,
  },
} as const;

const sizes = {
  sm: { paddingVertical: spacing.xs + 2, paddingHorizontal: spacing.md, minHeight: 34 },
  md: { paddingVertical: spacing.sm + 2, paddingHorizontal: spacing.base, minHeight: 42 },
  lg: { paddingVertical: spacing.md + 2, paddingHorizontal: spacing.lg, minHeight: 48 },
} as const;

export function Button({
  title,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  haptic = true,
  onPress,
  style,
}: {
  title: string;
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  loading?: boolean;
  disabled?: boolean;
  haptic?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const palette = variants[variant];
  const isDisabled = disabled || loading;

  const handlePress = () => {
    if (haptic) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    onPress?.();
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      hitSlop={6}
      pressRetentionOffset={10}
      onPress={handlePress}
      style={({ pressed }) => [
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
          borderWidth: 1,
          borderRadius: radius.md,
          borderCurve: 'continuous',
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: spacing.sm,
          opacity: isDisabled ? 0.5 : pressed ? 0.86 : 1,
          transform: [{ scale: pressed && !isDisabled ? 0.975 : 1 }],
          ...sizes[size],
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={palette.text} />
      ) : (
        <ThemedText
          variant="bodyMedium"
          style={{ color: palette.text, fontWeight: '600' }}
        >
          {title}
        </ThemedText>
      )}
    </Pressable>
  );
}
