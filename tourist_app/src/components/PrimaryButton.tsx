import React from 'react';
import { Platform, Pressable, StyleSheet, Text, type ViewStyle } from 'react-native';
import { useAppTheme } from '../theme/ThemeContext';
import { RADII, SPACING, TYPOGRAPHY } from '../theme/tokens';

interface PrimaryButtonProps {
  label: string;
  onPress: () => void;
  variant?: 'forest' | 'blue' | 'amber' | 'danger' | 'outline';
  disabled?: boolean;
  style?: ViewStyle;
  accessibilityHint?: string;
}

export function PrimaryButton({
  label,
  onPress,
  variant = 'forest',
  disabled = false,
  style,
  accessibilityHint,
}: PrimaryButtonProps) {
  const { colors } = useAppTheme();

  const bgMap = {
    forest: colors.forestPrimary,
    blue: colors.safetyBlue,
    amber: colors.cautionAmber,
    danger: colors.dangerRed,
    outline: colors.surface,
  };

  const fgMap = {
    forest: '#FFFFFF',
    blue: '#FFFFFF',
    amber: '#FFFFFF',
    danger: '#FFFFFF',
    outline: colors.textPrimary,
  };

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: bgMap[variant],
          borderColor: variant === 'outline' ? colors.border : bgMap[variant],
          opacity: disabled ? 0.5 : pressed ? 0.88 : 1,
        },
        Platform.OS === 'web' && variant !== 'outline'
          ? ({ boxShadow: '0 2px 6px rgba(15, 23, 42, 0.10)' } as ViewStyle)
          : null,
        style,
      ]}
    >
      <Text style={[styles.text, { color: fgMap[variant] }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    borderRadius: RADII.md,
    borderWidth: 1.5,
    paddingHorizontal: SPACING.lg,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    ...TYPOGRAPHY.button,
    textAlign: 'center',
  },
});
