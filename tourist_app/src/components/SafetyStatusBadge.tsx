import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from '../i18n';
import { useAppTheme } from '../theme/ThemeContext';
import { RADII, SPACING } from '../theme/tokens';
import type { RiskLevel } from '../types/models';

export function SafetyStatusBadge({ status }: { status: RiskLevel }) {
  const { colors } = useAppTheme();
  const { t } = useTranslation();

  const config: Record<
    RiskLevel,
    { bg: string; fg: string; border: string; icon: keyof typeof Ionicons.glyphMap }
  > = {
    SAFE: {
      bg: colors.safeSoft,
      fg: colors.safeGreen,
      border: colors.safeGreen,
      icon: 'shield-checkmark',
    },
    CAUTION: {
      bg: colors.cautionSoft,
      fg: colors.cautionAmber,
      border: colors.cautionAmber,
      icon: 'warning',
    },
    HIGH_RISK: {
      bg: colors.wildlifeSoft,
      fg: colors.wildlifeOrange,
      border: colors.wildlifeOrange,
      icon: 'alert-circle',
    },
    CRITICAL: {
      bg: colors.dangerSoft,
      fg: colors.dangerRed,
      border: colors.dangerRed,
      icon: 'alert',
    },
  };

  const c = config[status];

  return (
    <View
      style={[styles.badge, { backgroundColor: c.bg, borderColor: c.border }]}
      accessibilityRole="text"
      accessibilityLabel={`Safety status: ${t.safetyStatus[status]}`}
    >
      <Ionicons name={c.icon} size={22} color={c.fg} />
      <Text style={[styles.label, { color: c.fg }]}>{t.safetyStatus[status]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: 2,
    alignSelf: 'flex-start',
  },
  label: {
    fontSize: 18,
    fontWeight: '800',
  },
});
