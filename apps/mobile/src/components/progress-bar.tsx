import React from 'react';
import { View } from 'react-native';
import { colors, radius } from '@/theme';

export function ProgressBar({
  percent,
  color = colors.green500,
  height = 6,
}: {
  percent: number;
  color?: string;
  height?: number;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped) }}
      style={{
        width: '100%',
        height,
        borderRadius: radius.full,
        backgroundColor: colors.bgHover,
        overflow: 'hidden',
      }}
    >
      <View
        style={{
          width: `${clamped}%`,
          height: '100%',
          borderRadius: radius.full,
          backgroundColor: color,
        }}
      />
    </View>
  );
}
