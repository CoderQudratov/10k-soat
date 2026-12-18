import React from 'react';
import { View } from 'react-native';
import { colors, radius, spacing } from '@/theme';
import { ThemedText } from './themed-text';

export function WeeklyBarChart({
  data,
  height = 140,
}: {
  data: Array<{ date: string; label: string; focusedSeconds: number }>;
  height?: number;
}) {
  const maxVal = Math.max(1, ...data.map((d) => d.focusedSeconds));

  return (
    <View style={{ gap: spacing.xs }}>
      <View
        style={{
          height,
          flexDirection: 'row',
          alignItems: 'flex-end',
          gap: spacing.sm,
          borderBottomWidth: 1,
          borderBottomColor: colors.borderSubtle,
          paddingBottom: spacing.xs,
        }}
      >
        {data.map((pt) => {
          const pct = pt.focusedSeconds > 0 ? Math.max(8, (pt.focusedSeconds / maxVal) * 100) : 5;
          const isPeak = pt.focusedSeconds > 0 && pt.focusedSeconds === maxVal;
          const barColor =
            pt.focusedSeconds === 0
              ? colors.heatmap[0]
              : isPeak
                ? colors.green700
                : pt.focusedSeconds >= maxVal * 0.6
                  ? colors.green500
                  : colors.green100;

          return (
            <View
              key={pt.date}
              style={{ flex: 1, height: '100%', justifyContent: 'flex-end', alignItems: 'center' }}
            >
              <View
                style={{
                  width: '80%',
                  maxWidth: 28,
                  height: `${pct}%`,
                  backgroundColor: barColor,
                  borderTopLeftRadius: radius.xs + 2,
                  borderTopRightRadius: radius.xs + 2,
                }}
              />
            </View>
          );
        })}
      </View>

      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        {data.map((pt, idx) => {
          const show = data.length <= 10 || idx % Math.ceil(data.length / 6) === 0;
          return (
            <View key={pt.date} style={{ flex: 1, alignItems: 'center' }}>
              <ThemedText variant="micro">{show ? pt.label : ''}</ThemedText>
            </View>
          );
        })}
      </View>
    </View>
  );
}
