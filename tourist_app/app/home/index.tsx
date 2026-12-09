import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { BottomNavBar } from '../../src/components/BottomNavBar';
import { ErrorActionBanner } from '../../src/components/ErrorActionBanner';
import { InfoCard } from '../../src/components/InfoCard';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { SOSButton } from '../../src/components/SOSButton';
import { SafetyStatusBadge } from '../../src/components/SafetyStatusBadge';
import { useTranslation } from '../../src/i18n';
import { useAppStore } from '../../src/store/useAppStore';
import { useAppTheme } from '../../src/theme/ThemeContext';
import { RADII, SPACING, TYPOGRAPHY } from '../../src/theme/tokens';

export default function HomeScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { t } = useTranslation();

  const profile = useAppStore((s) => s.profile);
  const safetyStatus = useAppStore((s) => s.safetyStatus);
  const permissionState = useAppStore((s) => s.permissionState);
  const signalStatus = useAppStore((s) => s.signalStatus);
  const batteryLevel = useAppStore((s) => s.batteryLevel);
  const activeTrip = useAppStore((s) => s.activeTrip);
  const distanceFromRouteMeters = useAppStore((s) => s.distanceFromRouteMeters);
  const currentGeofence = useAppStore((s) => s.currentGeofence);
  const hazards = useAppStore((s) => s.hazards);
  const lastSuccessfulSyncAt = useAppStore((s) => s.lastSuccessfulSyncAt);
  const submitSafeCheckIn = useAppStore((s) => s.submitSafeCheckIn);
  const lastCheckInConfirmation = useAppStore((s) => s.lastCheckInConfirmation);
  const pendingSyncItems = useAppStore((s) => s.pendingSyncItems);

  const [checkingIn, setCheckingIn] = useState(false);

  const weatherHazard = hazards.find((h) => h.category === 'WEATHER_HAZARD');

  const handleQuickSafe = async () => {
    setCheckingIn(true);
    try {
      await submitSafeCheckIn();
    } finally {
      setCheckingIn(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <ErrorActionBanner />

        {/* Clean Top Header */}
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.greeting, { color: colors.textSecondary }]}>
              Welcome back, {profile?.fullName ?? 'Explorer'}
            </Text>
            <Text style={[styles.title, { color: colors.textPrimary }]}>
              {t.home.title}
            </Text>
          </View>
          <View style={styles.headerIcons}>
            <Pressable
              onPress={() => router.push('/offline')}
              accessibilityRole="button"
              accessibilityLabel="Offline Sync Status"
              style={[styles.iconBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <Ionicons name="cloud-done-outline" size={20} color={colors.safetyBlue} />
            </Pressable>
            <Pressable
              onPress={() => router.push('/settings')}
              accessibilityRole="button"
              accessibilityLabel="Settings"
              style={[styles.iconBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <Ionicons name="settings-outline" size={20} color={colors.textPrimary} />
            </Pressable>
          </View>
        </View>

        {/* Hero Safety & Active Trip Card */}
        <InfoCard accentColor={activeTrip ? colors.safetyBlue : colors.forestPrimary}>
          <View style={styles.heroStatusRow}>
            <SafetyStatusBadge status={safetyStatus} />
            {profile?.touristId && (
              <View style={[styles.idPill, { backgroundColor: colors.surfaceElevated }]}>
                <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                  ID: {profile.touristId}
                </Text>
              </View>
            )}
          </View>

          <Text style={[styles.cardHeading, { color: colors.textPrimary }]}>
            {activeTrip ? `Active Trip: ${activeTrip.destinationName}` : t.home.noActiveTrip}
          </Text>
          {activeTrip ? (
            <View style={{ gap: 4 }}>
              <Text style={[styles.bodyText, { color: colors.textSecondary }]}>
                Trail: {activeTrip.routeSnapshot.trailName}
              </Text>
              <Text style={[styles.bodyText, { color: colors.textPrimary }]}>
                Distance from planned route: {distanceFromRouteMeters} m
              </Text>
              <Text style={[styles.bodyText, { color: colors.textPrimary }]}>
                Current area:{' '}
                {currentGeofence
                  ? `${currentGeofence.name} (${currentGeofence.category})`
                  : 'Marked open trail'}
              </Text>
            </View>
          ) : (
            <Text style={[styles.bodyText, { color: colors.textSecondary }]}>
              {t.home.locationTrackingOff}
            </Text>
          )}
        </InfoCard>

        {/* Device & Signal Grid */}
        <View style={styles.gridRow}>
          <StatusTile
            icon="navigate"
            tintBg={colors.forestSoft}
            tintColor={colors.forestPrimary}
            label="Location Access"
            value={
              permissionState.foregroundLocation === 'GRANTED'
                ? permissionState.backgroundLocation === 'GRANTED'
                  ? 'Full (All Time)'
                  : 'While In App'
                : 'Not Enabled'
            }
          />
          <StatusTile
            icon="wifi"
            tintBg={colors.safetyBlueSoft}
            tintColor={colors.safetyBlue}
            label="Mobile Signal"
            value={
              signalStatus === 'STRONG'
                ? 'Good Signal'
                : signalStatus === 'WEAK'
                ? 'Weak Signal'
                : 'Offline'
            }
          />
          <StatusTile
            icon="battery-charging"
            tintBg={colors.safeSoft}
            tintColor={colors.safeGreen}
            label="Phone Battery"
            value={
              batteryLevel != null ? `${Math.round(batteryLevel * 100)}%` : 'Ready'
            }
          />
          <StatusTile
            icon="sync"
            tintBg={colors.cautionSoft}
            tintColor={colors.cautionAmber}
            label="Last Sync"
            value={
              lastSuccessfulSyncAt
                ? new Date(lastSuccessfulSyncAt).toLocaleTimeString()
                : pendingSyncItems.length > 0
                ? `${pendingSyncItems.length} waiting`
                : 'Up to date'
            }
          />
        </View>

        {/* Weather Advisory Card */}
        {weatherHazard && (
          <InfoCard accentColor={colors.cautionAmber}>
            <View style={styles.weatherHead}>
              <View style={[styles.weatherIcon, { backgroundColor: colors.cautionSoft }]}>
                <Ionicons name="rainy" size={18} color={colors.cautionAmber} />
              </View>
              <Text style={[styles.cardHeading, { color: colors.textPrimary, flex: 1 }]}>
                {weatherHazard.title}
              </Text>
            </View>
            <Text style={[styles.bodyText, { color: colors.textSecondary }]}>
              {weatherHazard.description}
            </Text>
            <Text style={[styles.actionHint, { color: colors.cautionAmber }]}>
              Tip: {weatherHazard.recommendedAction}
            </Text>
          </InfoCard>
        )}

        {lastCheckInConfirmation && (
          <InfoCard accentColor={colors.safeGreen}>
            <Text style={{ color: colors.safeGreen, fontWeight: '700', fontSize: 15 }}>
              ✓ {lastCheckInConfirmation}
            </Text>
          </InfoCard>
        )}

        {/* Quick Actions */}
        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
          {t.home.quickActions}
        </Text>

        <View style={styles.actionsGrid}>
          {activeTrip ? (
            <PrimaryButton
              label={t.home.continueTrip}
              variant="forest"
              onPress={() => router.push('/trip/active')}
            />
          ) : (
            <PrimaryButton
              label={t.home.startTrip}
              variant="forest"
              onPress={() => router.push('/trip/plan')}
            />
          )}

          <PrimaryButton
            label={t.home.viewSafetyMap}
            variant="blue"
            onPress={() => router.push('/map')}
          />

          <View style={styles.twoCol}>
            <View style={{ flex: 1 }}>
              <PrimaryButton
                label={checkingIn ? 'Sending...' : t.home.checkInSafe}
                variant="outline"
                disabled={checkingIn}
                onPress={() => void handleQuickSafe()}
              />
            </View>
            <View style={{ flex: 1 }}>
              <PrimaryButton
                label={t.home.needGuidance}
                variant="amber"
                onPress={() => router.push('/check-in')}
              />
            </View>
          </View>

          <SOSButton />
        </View>
      </ScrollView>

      <BottomNavBar />
    </View>
  );
}

function StatusTile({
  icon,
  tintBg,
  tintColor,
  label,
  value,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  tintBg: string;
  tintColor: string;
  label: string;
  value: string;
}) {
  const { colors } = useAppTheme();
  return (
    <View
      style={[
        styles.tile,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={[styles.tileIcon, { backgroundColor: tintBg }]}>
        <Ionicons name={icon} size={17} color={tintColor} />
      </View>
      <Text style={[styles.tileLabel, { color: colors.textSecondary }]}>{label}</Text>
      <Text style={[styles.tileValue, { color: colors.textPrimary }]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: {
    padding: SPACING.md,
    paddingBottom: 30,
    gap: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerIcons: {
    flexDirection: 'row',
    gap: 8,
  },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  greeting: {
    fontSize: 14,
    fontWeight: '600',
  },
  title: {
    ...TYPOGRAPHY.hero,
  },
  heroStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  idPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.full,
  },
  gridRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  tile: {
    width: '48.5%',
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  tileIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  tileLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  tileValue: {
    fontSize: 15,
    fontWeight: '800',
  },
  cardHeading: {
    ...TYPOGRAPHY.subtitle,
  },
  bodyText: {
    ...TYPOGRAPHY.body,
  },
  weatherHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  weatherIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionHint: {
    fontSize: 14,
    fontWeight: '700',
  },
  sectionTitle: {
    ...TYPOGRAPHY.subtitle,
    marginTop: 2,
  },
  actionsGrid: {
    gap: 10,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
});
