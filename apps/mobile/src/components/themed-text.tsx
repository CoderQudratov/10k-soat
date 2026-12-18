import React from 'react';
import { Text, type TextProps } from 'react-native';
import { typeScale } from '@/theme';

export function ThemedText({
  variant = 'body',
  style,
  ...props
}: TextProps & { variant?: keyof typeof typeScale }) {
  return <Text style={[typeScale[variant], style]} {...props} />;
}
