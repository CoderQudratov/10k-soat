import React from 'react';
import { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { JOURNEY_MILESTONES } from '@10k-soat/design-tokens';
import { colors, spacing } from '@/theme';
import { ThemedText } from './themed-text';

export function JourneyStepper({ totalHours }: { totalHours: number }) {
  return (
    <View style={{ gap: spacing.md }}>
      {JOURNEY_MILESTONES.map((m, idx) => {
        const reached = totalHours >= m.hours;
        const isNext =
          !reached && (idx === 0 || totalHours >= JOURNEY_MILESTONES[idx - 1]!.hours);
        return (
          <View
            key={m.hours}
            style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}
          >
            <View
              style={{
                width: 24,
                height: 24,
                borderRadius: 12,
                borderWidth: 2,
                borderColor: reached || isNext ? colors.green500 : colors.borderStrong,
                backgroundColor: reached
                  ? colors.green500
                  : isNext
                    ? colors.green50
                    : colors.bgSurface,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {reached ? <Ionicons name="checkmark" size={14} color={colors.textOnAccent} /> : null}
            </View>
            <View style={{ flex: 1 }}>
              <ThemedText variant="bodyMedium" style={{ fontVariant: ['tabular-nums'] }}>
                {m.hours.toLocaleString()}h — {m.label}
              </ThemedText>
            </View>
            <ThemedText
              variant="caption"
              style={{ color: reached ? colors.green700 : colors.textMuted }}
            >
              {reached ? 'Reached' : isNext ? 'Next' : 'Locked'}
            </ThemedText>
          </View>
        );
      })}
    </View>
  );
}
