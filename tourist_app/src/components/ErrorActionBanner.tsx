import React from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useAppStore } from '../store/useAppStore';
import { useAppTheme } from '../theme/ThemeContext';
import { RADII, SPACING } from '../theme/tokens';

export function ErrorActionBanner() {
  const errorAction = useAppStore((s) => s.errorAction);
  const dismissErrorAction = useAppStore((s) => s.dismissErrorAction);
  const retrySyncNow = useAppStore((s) => s.retrySyncNow);
  const { colors } = useAppTheme();
  const router = useRouter();

  if (!errorAction) return null;

  const handleAction = () => {
    switch (errorAction.actionType) {
      case 'OPEN_SETTINGS':
        if (Platform.OS !== 'web') {
          void Linking.openSettings();
        } else {
          router.push('/settings');
        }
        dismissErrorAction();
        break;
      case 'RETRY_SYNC':
        void retrySyncNow();
        dismissErrorAction();
        break;
      case 'RELOGIN':
        dismissErrorAction();
        router.push('/auth/login');
        break;
      case 'VIEW_OFFLINE':
        dismissErrorAction();
        router.push('/offline');
        break;
      default:
        dismissErrorAction();
        break;
    }
  };

  return (
    <View
      style={[
        styles.banner,
        {
          backgroundColor: colors.cautionSoft,
          borderColor: colors.cautionAmber,
        },
      ]}
      accessibilityRole="alert"
    >
      <View style={styles.headerRow}>
        <Ionicons name="alert-circle" size={20} color={colors.cautionAmber} />
        <Text style={[styles.title, { color: colors.textPrimary }]}>
          {errorAction.title}
        </Text>
      </View>
      <Text style={[styles.message, { color: colors.textSecondary }]}>
        {errorAction.message}
      </Text>
      <View style={styles.actionsRow}>
        <Pressable
          onPress={handleAction}
          accessibilityRole="button"
          style={[styles.actionBtn, { backgroundColor: colors.cautionAmber }]}
        >
          <Text style={styles.actionText}>{errorAction.actionLabel}</Text>
        </Pressable>
        <Pressable
          onPress={dismissErrorAction}
          accessibilityRole="button"
          style={styles.dismissBtn}
        >
          <Text style={[styles.dismissText, { color: colors.textSecondary }]}>
            Dismiss
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    borderWidth: 2,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 8,
    marginBottom: SPACING.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    flex: 1,
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 4,
  },
  actionBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADII.sm,
  },
  actionText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  dismissBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  dismissText: {
    fontWeight: '700',
    fontSize: 14,
  },
});
