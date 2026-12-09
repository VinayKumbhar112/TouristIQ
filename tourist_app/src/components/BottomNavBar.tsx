import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from '../i18n';
import { useAppStore } from '../store/useAppStore';
import { useAppTheme } from '../theme/ThemeContext';
import { RADII } from '../theme/tokens';

export function BottomNavBar() {
  const pathname = usePathname();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useAppTheme();
  const { t } = useTranslation();
  const unreadAlertsCount = useAppStore(
    (s) => s.alerts.filter((a) => !a.acknowledged).length
  );

  const items = [
    { label: t.nav.home, route: '/home', icon: 'home' as const, outline: 'home-outline' as const },
    { label: t.nav.map, route: '/map', icon: 'map' as const, outline: 'map-outline' as const },
    {
      label: t.nav.alerts,
      route: '/alerts',
      icon: 'notifications' as const,
      outline: 'notifications-outline' as const,
      badge: unreadAlertsCount,
    },
    {
      label: t.nav.checkIn,
      route: '/check-in',
      icon: 'checkmark-circle' as const,
      outline: 'checkmark-circle-outline' as const,
    },
    { label: t.nav.profile, route: '/profile', icon: 'person' as const, outline: 'person-outline' as const },
  ];

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          paddingBottom: Math.max(insets.bottom, 8),
        },
        Platform.OS === 'web' && !isDark
          ? ({ boxShadow: '0 -2px 10px rgba(15, 23, 42, 0.04)' } as ViewStyle)
          : null,
      ]}
    >
      {items.map((item) => {
        const active = pathname.startsWith(item.route);
        const color = active ? colors.forestPrimary : colors.textSecondary;
        return (
          <Pressable
            key={item.route}
            onPress={() => router.replace(item.route as never)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={item.label}
            style={styles.tab}
          >
            <View
              style={[
                styles.iconPill,
                active && { backgroundColor: colors.forestSoft },
              ]}
            >
              <Ionicons name={active ? item.icon : item.outline} size={21} color={color} />
              {item.badge != null && item.badge > 0 && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>
                    {item.badge > 9 ? '9+' : item.badge}
                  </Text>
                </View>
              )}
            </View>
            <Text style={[styles.label, { color, fontWeight: active ? '800' : '600' }]}>
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: 6,
    paddingHorizontal: 6,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
    gap: 3,
  },
  iconPill: {
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: RADII.full,
    position: 'relative',
  },
  label: {
    fontSize: 11.5,
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: 4,
    backgroundColor: '#DC2626',
    borderRadius: 10,
    minWidth: 17,
    height: 17,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
});
