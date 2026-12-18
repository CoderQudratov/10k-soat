import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius, shadows, spacing } from '@/theme';

export function Card({
  children,
  padded = true,
  style,
}: {
  children: React.ReactNode;
  padded?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        {
          backgroundColor: colors.bgSurface,
          borderColor: colors.borderDefault,
          borderWidth: 1,
          borderRadius: radius.card,
          borderCurve: 'continuous',
          boxShadow: shadows.card,
          padding: padded ? spacing.base : 0,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
