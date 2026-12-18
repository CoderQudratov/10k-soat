import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, radius, spacing } from '@/theme';
import { ThemedText } from './themed-text';
import { Button } from './button';

export function LoadingState({ message = 'Loading...' }: { message?: string }) {
  return (
    <View style={{ padding: spacing.xxl, alignItems: 'center', gap: spacing.sm }}>
      <ActivityIndicator color={colors.green500} />
      <ThemedText variant="subhead">{message}</ThemedText>
    </View>
  );
}

export function EmptyState({
  icon = 'layers-outline',
  title,
  description,
  actionTitle,
  onAction,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
  actionTitle?: string;
  onAction?: () => void;
}) {
  return (
    <View
      style={{
        backgroundColor: colors.bgSurface,
        borderColor: colors.borderDefault,
        borderWidth: 1,
        borderRadius: radius.card,
        borderCurve: 'continuous',
        padding: spacing.xl,
        alignItems: 'center',
        gap: spacing.sm,
      }}
    >
      <View
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          backgroundColor: colors.green50,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name={icon} size={22} color={colors.green500} />
      </View>
      <ThemedText variant="headline" style={{ textAlign: 'center' }}>
        {title}
      </ThemedText>
      <ThemedText variant="subhead" style={{ textAlign: 'center' }}>
        {description}
      </ThemedText>
      {actionTitle && onAction ? (
        <Button title={actionTitle} size="sm" onPress={onAction} style={{ marginTop: spacing.xs }} />
      ) : null}
    </View>
  );
}

export function ErrorState({
  message = 'Unable to load data.',
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <View
      style={{
        backgroundColor: colors.danger50,
        borderColor: '#FECACA',
        borderWidth: 1,
        borderRadius: radius.card,
        borderCurve: 'continuous',
        padding: spacing.lg,
        alignItems: 'center',
        gap: spacing.sm,
      }}
    >
      <Ionicons name="alert-circle-outline" size={24} color={colors.danger600} />
      <ThemedText variant="bodyMedium" selectable style={{ textAlign: 'center' }}>
        {message}
      </ThemedText>
      {onRetry ? <Button title="Try Again" variant="secondary" size="sm" onPress={onRetry} /> : null}
    </View>
  );
}
