import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { BottomNavBar } from '../../src/components/BottomNavBar';
import { InfoCard } from '../../src/components/InfoCard';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { SOSButton } from '../../src/components/SOSButton';
import { SafetyMapView } from '../../src/components/SafetyMapView';
import { categoryColor } from '../../src/components/mapShared';
import { useAppStore } from '../../src/store/useAppStore';
import { useAppTheme } from '../../src/theme/ThemeContext';
import { SPACING, TYPOGRAPHY } from '../../src/theme/tokens';
import { findNearestSafePoint, nearestPointOnRoute } from '../../src/utils/geo';

export default function SafetyMapScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();

  const activeTrip = useAppStore((s) => s.activeTrip);
  const routes = useAppStore((s) => s.routes);
  const geofences = useAppStore((s) => s.geofences);
  const currentLocation = useAppStore((s) => s.currentLocation);
  const lastKnownLocation = useAppStore((s) => s.lastKnownLocation);
  const breadcrumbs = useAppStore((s) => s.breadcrumbs);
  const isOnline = useAppStore((s) => s.isOnline);

  const displayedRoute = activeTrip?.routeSnapshot ?? routes[0] ?? null;
  const effectiveCoords = currentLocation ?? lastKnownLocation;
  const nearestRoute =
    effectiveCoords && displayedRoute
      ? nearestPointOnRoute(effectiveCoords, displayedRoute.waypoints)
      : null;
  const nearestSafe =
    effectiveCoords && displayedRoute
      ? findNearestSafePoint(effectiveCoords, displayedRoute.safePoints)
      : null;

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.headerRow}>
          <View style={styles.headerCopy}>
            <Text style={[styles.eyebrow, { color: colors.forestPrimary }]}>
              FIELD NAVIGATION
            </Text>
            <Text style={[styles.title, { color: colors.textPrimary }]}>
              Safety & Hazard Map
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
              {displayedRoute
                ? `${displayedRoute.destinationName} • Pack ${displayedRoute.offlinePackVersion}`
                : 'Trail safety overview'}
            </Text>
          </View>
          <View style={[styles.statusIcon, { backgroundColor: isOnline ? colors.forestSoft : colors.cautionSoft }]}>
            <Ionicons
              name={isOnline ? 'radio-outline' : 'cloud-offline-outline'}
              size={22}
              color={isOnline ? colors.forestPrimary : colors.cautionAmber}
            />
          </View>
        </View>

        {displayedRoute && (
          <View style={styles.statsRow}>
            <View style={[styles.stat, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.statValue, { color: colors.textPrimary }]}>
                {(displayedRoute.totalDistanceMeters / 1000).toFixed(1)} km
              </Text>
              <Text style={[styles.statLabel, { color: colors.textSecondary }]}>trail length</Text>
            </View>
            <View style={[styles.stat, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.statValue, { color: colors.textPrimary }]}>
                {displayedRoute.estimatedDurationMinutes} min
              </Text>
              <Text style={[styles.statLabel, { color: colors.textSecondary }]}>estimated</Text>
            </View>
            <View style={[styles.stat, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.statValue, { color: colors.forestPrimary }]}>
                {displayedRoute.difficulty}
              </Text>
              <Text style={[styles.statLabel, { color: colors.textSecondary }]}>difficulty</Text>
            </View>
          </View>
        )}

        <SafetyMapView
          route={displayedRoute}
          geofences={geofences}
          currentLocation={effectiveCoords}
          breadcrumbs={breadcrumbs}
          isOnline={isOnline}
          height={340}
          showReturnLine
        />

        {breadcrumbs.length > 1 ? (
          <InfoCard accentColor={colors.safetyBlue}>
            <Text style={{ color: colors.safetyBlue, fontWeight: '800', fontSize: 16 }}>
              Reverse Breadcrumb Guidance
            </Text>
            <Text style={{ color: colors.textPrimary, fontSize: 15 }}>
              Follow the dashed blue trail backward through your recorded locations to return toward the trailhead. Your latest {breadcrumbs.length} points are stored on this device and remain available offline.
            </Text>
          </InfoCard>
        ) : nearestRoute && nearestRoute.distanceMeters > 25 && (
          <InfoCard accentColor={colors.safetyBlue}>
            <Text style={{ color: colors.safetyBlue, fontWeight: '800', fontSize: 16 }}>
              Return to Safe Route Guidance
            </Text>
            <Text style={{ color: colors.textPrimary, fontSize: 15 }}>
              You are {nearestRoute.distanceMeters}m from the marked trail. Follow the dashed blue line back to ({nearestRoute.coordinate?.latitude.toFixed(5)},{' '}
              {nearestRoute.coordinate?.longitude.toFixed(5)}).
            </Text>
          </InfoCard>
        )}

        {nearestSafe && (
          <InfoCard accentColor={colors.forestPrimary}>
            <Text style={{ color: colors.forestPrimary, fontWeight: '800', fontSize: 15 }}>
              Nearest Safe Point: {nearestSafe.safePoint.name} ({nearestSafe.distanceMeters}m)
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
              {nearestSafe.safePoint.notes}
            </Text>
          </InfoCard>
        )}

        <InfoCard>
          <Text style={{ color: colors.textPrimary, fontWeight: '800', fontSize: 16 }}>
            Zone Legend
          </Text>
          <View style={styles.legendGrid}>
            {(
              [
                ['SAFE', 'Safe Checkpost / Base'],
                ['CAUTION', 'Caution / Steep Slope'],
                ['DANGER', 'Critical Cliff / Waterfall'],
                ['RESTRICTED', 'Prohibited Entry'],
                ['WILDLIFE', 'Wildlife Corridor'],
                ['TIGER_PRONE', 'Tiger-Prone Boundary'],
                ['WEATHER_HAZARD', 'Rain / Fog / Landslide'],
                ['CROWD', 'High Visitor Density'],
              ] as const
            ).map(([cat, label]) => (
              <View key={cat} style={styles.legendRow}>
                <View
                  style={[
                    styles.swatch,
                    { backgroundColor: categoryColor(cat).stroke },
                  ]}
                />
                <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>
                  {label}
                </Text>
              </View>
            ))}
          </View>
        </InfoCard>

        {!activeTrip && (
          <PrimaryButton
            label="Start Monitoring This Route"
            onPress={() => router.push('/trip/plan')}
          />
        )}
        <SOSButton compact />
      </ScrollView>

      <BottomNavBar />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { padding: SPACING.md, gap: 14, paddingBottom: 24 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerCopy: { flex: 1, gap: 3 },
  eyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 1.4 },
  title: { ...TYPOGRAPHY.hero },
  statusIcon: {
    width: 46,
    height: 46,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsRow: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, borderWidth: 1, borderRadius: 14, padding: 10, gap: 2 },
  statValue: { fontSize: 14, fontWeight: '800' },
  statLabel: { fontSize: 11, fontWeight: '600' },
  legendGrid: { gap: 6 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  swatch: { width: 14, height: 14, borderRadius: 4 },
});
