import React from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { useAppTheme } from '../theme/ThemeContext';
import { RADII, SPACING } from '../theme/tokens';

export function InfoCard({
  children,
  style,
  accentColor,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
  accentColor?: string;
}) {
  const { colors, isDark } = useAppTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderLeftColor: accentColor ?? colors.border,
          borderLeftWidth: accentColor ? 4 : 1,
          shadowColor: colors.shadow,
          shadowOpacity: isDark ? 0.25 : 0.06,
        },
        Platform.OS === 'web' && !isDark
          ? ({ boxShadow: '0 2px 10px rgba(15, 23, 42, 0.05)' } as ViewStyle)
          : null,
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.md,
    gap: 10,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 8,
    elevation: 2,
  },
});
