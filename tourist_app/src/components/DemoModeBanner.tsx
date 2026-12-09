import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from '../i18n';
import { useAppStore } from '../store/useAppStore';
import { SPACING } from '../theme/tokens';

export function DemoModeBanner() {
  const isDemoMode = useAppStore((s) => s.isDemoMode);
  const { t } = useTranslation();

  if (!isDemoMode) return null;

  return (
    <View
      style={styles.container}
      accessibilityRole="text"
      accessibilityLabel={t.common.demoBanner}
    >
      <View style={styles.pill}>
        <Ionicons name="flask-outline" size={14} color="#0369A1" />
        <Text style={styles.pillText}>DEMO</Text>
      </View>
      <Text style={styles.text} numberOfLines={2}>
        {t.common.demoBanner}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#EFF6FF',
    borderBottomWidth: 1,
    borderBottomColor: '#BFDBFE',
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  pillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#0369A1',
  },
  text: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#1E3A8A',
  },
});
