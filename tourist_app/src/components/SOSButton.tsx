import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from '../i18n';
import { RADII, SPACING } from '../theme/tokens';

export function SOSButton({
  compact = false,
  style,
  onPress,
}: {
  compact?: boolean;
  style?: ViewStyle;
  onPress?: () => void;
}) {
  const router = useRouter();
  const { t } = useTranslation();

  const handlePress = () => {
    if (onPress) {
      onPress();
    } else {
      router.push('/sos');
    }
  };

  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={t.home.emergencySos}
      accessibilityHint="Opens emergency SOS confirmation with 5-second countdown"
      style={({ pressed }) => [
        styles.button,
        compact ? styles.compact : styles.full,
        Platform.OS === 'web'
          ? ({ boxShadow: '0 4px 14px rgba(220, 38, 38, 0.25)' } as ViewStyle)
          : null,
        { opacity: pressed ? 0.9 : 1 },
        style,
      ]}
    >
      <View style={styles.row}>
        <View style={styles.iconCircle}>
          <Ionicons name="warning" size={compact ? 18 : 22} color="#DC2626" />
        </View>
        <Text style={[styles.label, compact && styles.compactLabel]}>
          {t.home.emergencySos}
        </Text>
      </View>
      {!compact && (
        <Text style={styles.subtext}>Tap for 5-second countdown & emergency dispatch</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    backgroundColor: '#DC2626',
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: '#B91C1C',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    shadowColor: '#DC2626',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.24,
    shadowRadius: 8,
    elevation: 4,
  },
  full: {
    minHeight: 68,
    paddingVertical: 14,
    gap: 3,
  },
  compact: {
    minHeight: 52,
    paddingVertical: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  compactLabel: {
    fontSize: 17,
  },
  subtext: {
    color: '#FEE2E2',
    fontSize: 12.5,
    fontWeight: '600',
  },
});
