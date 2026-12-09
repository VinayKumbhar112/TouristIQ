import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ErrorActionBanner } from '../../src/components/ErrorActionBanner';
import { InfoCard } from '../../src/components/InfoCard';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { SOSButton } from '../../src/components/SOSButton';
import { SafetyMapView } from '../../src/components/SafetyMapView';
import { SafetyStatusBadge } from '../../src/components/SafetyStatusBadge';
import { useAppStore } from '../../src/store/useAppStore';
import { useAppTheme } from '../../src/theme/ThemeContext';
import { RADII, SPACING, TYPOGRAPHY } from '../../src/theme/tokens';

export default function ActiveTripScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();

  const activeTrip = useAppStore((s) => s.activeTrip);
  const geofences = useAppStore((s) => s.geofences);
  const currentLocation = useAppStore((s) => s.currentLocation);
  const lastKnownLocation = useAppStore((s) => s.lastKnownLocation);
  const breadcrumbs = useAppStore((s) => s.breadcrumbs);
  const isOnline = useAppStore((s) => s.isOnline);
  const signalStatus = useAppStore((s) => s.signalStatus);
  const batteryLevel = useAppStore((s) => s.batteryLevel);
  const distanceFromRouteMeters = useAppStore((s) => s.distanceFromRouteMeters);
  const distanceRemainingMeters = useAppStore((s) => s.distanceRemainingMeters);
  const currentGeofence = useAppStore((s) => s.currentGeofence);
  const safetyStatus = useAppStore((s) => s.safetyStatus);
  const isDemoMode = useAppStore((s) => s.isDemoMode);
  const isTrackingBackground = useAppStore((s) => s.isTrackingBackground);
  const submitSafeCheckIn = useAppStore((s) => s.submitSafeCheckIn);
  const pauseActiveTrip = useAppStore((s) => s.pauseActiveTrip);
  const resumeActiveTrip = useAppStore((s) => s.resumeActiveTrip);
  const endActiveTrip = useAppStore((s) => s.endActiveTrip);
  const simulateTrailStep = useAppStore((s) => s.simulateTrailStep);
  const lastCheckInConfirmation = useAppStore((s) => s.lastCheckInConfirmation);

  const [elapsedMinutes, setElapsedMinutes] = useState(0);
  const [tripActionBusy, setTripActionBusy] = useState(false);

  useEffect(() => {
    if (!activeTrip?.startedAt) return;
    const update = () => {
      const diffMs = Date.now() - Date.parse(activeTrip.startedAt!);
      setElapsedMinutes(Math.max(0, Math.floor(diffMs / 60000)));
    };
    update();
    const t = setInterval(update, 15000);
    return () => clearInterval(t);
  }, [activeTrip?.startedAt]);

  if (!activeTrip) {
    return (
      <View style={[styles.emptyContainer, { backgroundColor: colors.background }]}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>
          No Active Trip Running
        </Text>
        <Text style={{ color: colors.textSecondary, textAlign: 'center', fontSize: 16 }}>
          Start a planned trip to activate live trail monitoring and danger zone warnings.
        </Text>
        <PrimaryButton
          label="Plan & Start a Trip"
          onPress={() => router.replace('/trip/plan')}
        />
        <PrimaryButton
          label="Return Home"
          variant="outline"
          onPress={() => router.replace('/home')}
        />
      </View>
    );
  }

  const effectiveCoords = currentLocation ?? lastKnownLocation;
  const accuracyText =
    effectiveCoords?.accuracyMeters != null
      ? `±${Math.round(effectiveCoords.accuracyMeters)}m`
      : 'Unknown';

  const handleEndTrip = async () => {
    await endActiveTrip('COMPLETED');
    router.replace('/home');
  };

  const handlePauseResume = async () => {
    setTripActionBusy(true);
    try {
      if (activeTrip.status === 'PAUSED') await resumeActiveTrip();
      else await pauseActiveTrip();
    } finally {
      setTripActionBusy(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <ErrorActionBanner />

        <View style={styles.topRow}>
          <Pressable onPress={() => router.push('/home')} accessibilityRole="button">
            <Text style={{ color: colors.safetyBlue, fontWeight: '800', fontSize: 16 }}>
              ← Home
            </Text>
          </Pressable>
          <SafetyStatusBadge status={safetyStatus} />
        </View>

        <Text style={[styles.title, { color: colors.textPrimary }]}>
          {activeTrip.destinationName}
        </Text>
        <Text style={{ color: colors.textSecondary, fontWeight: '600', fontSize: 14 }}>
          {activeTrip.routeSnapshot.trailName} •{' '}
          {isTrackingBackground ? 'Background + Foreground GPS Active' : 'Foreground Monitoring'}
        </Text>

        {/* Large Outdoor Live Map */}
        <SafetyMapView
          route={activeTrip.routeSnapshot}
          geofences={geofences}
          currentLocation={effectiveCoords}
          breadcrumbs={breadcrumbs}
          isOnline={isOnline}
          height={310}
          showReturnLine
        />

        {/* High-Contrast Outdoor Telemetry Metrics */}
        <View style={styles.metricsGrid}>
          <MetricBox
            label="Off-Route Dist."
            value={`${distanceFromRouteMeters} m`}
            alert={distanceFromRouteMeters >= 80}
          />
          <MetricBox
            label="Remaining"
            value={`${(distanceRemainingMeters / 1000).toFixed(2)} km`}
          />
          <MetricBox label="Duration" value={`${elapsedMinutes} min`} />
          <MetricBox label="GPS Accuracy" value={accuracyText} />
          <MetricBox
            label="Signal"
            value={signalStatus}
            alert={signalStatus === 'OFFLINE'}
          />
          <MetricBox
            label="Battery"
            value={batteryLevel != null ? `${Math.round(batteryLevel * 100)}%` : '--'}
            alert={batteryLevel != null && batteryLevel <= 0.2}
          />
        </View>

        <InfoCard accentColor={currentGeofence ? colors.cautionAmber : colors.safeGreen}>
          <Text style={{ color: colors.textPrimary, fontWeight: '800', fontSize: 16 }}>
            Current Zone:{' '}
            {currentGeofence
              ? `${currentGeofence.name} (${currentGeofence.category})`
              : 'Marked Trail Corridor'}
          </Text>
          {currentGeofence && (
            <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
              {currentGeofence.recommendedAction}
            </Text>
          )}
        </InfoCard>

        {lastCheckInConfirmation && (
          <InfoCard accentColor={colors.safeGreen}>
            <Text style={{ color: colors.safeGreen, fontWeight: '700' }}>
              ✓ {lastCheckInConfirmation}
            </Text>
          </InfoCard>
        )}

        {/* Primary Outdoor Touch Actions */}
        <View style={styles.twoCol}>
          <View style={{ flex: 1 }}>
            <PrimaryButton
              label="I Am Safe"
              variant="forest"
              onPress={() => void submitSafeCheckIn()}
            />
          </View>
          <View style={{ flex: 1 }}>
            <PrimaryButton
              label="Need Guidance"
              variant="amber"
              onPress={() => router.push('/check-in')}
            />
          </View>
        </View>

        <PrimaryButton
          label={activeTrip.status === 'PAUSED' ? 'Resume Trip Monitoring' : 'Pause Trip Monitoring'}
          variant="outline"
          disabled={tripActionBusy}
          onPress={() => void handlePauseResume()}
        />

        {/* Demo Simulator for Field Hazard Walkthrough */}
        {isDemoMode && (
          <InfoCard accentColor={colors.safetyBlue}>
            <Text style={{ color: colors.safetyBlue, fontWeight: '800', fontSize: 13 }}>
              DEMO TRAIL SIMULATOR (Simulated GPS Steps)
            </Text>
            <View style={styles.simButtons}>
              <SimBtn
                label="On Trail (Safe)"
                onPress={() =>
                  void simulateTrailStep({
                    latitude: 19.3924,
                    longitude: 73.7675,
                    accuracyMeters: 8,
                    timestamp: new Date().toISOString(),
                  })
                }
              />
              <SimBtn
                label="Scree Caution"
                onPress={() =>
                  void simulateTrailStep({
                    latitude: 19.3886,
                    longitude: 73.7731,
                    accuracyMeters: 12,
                    timestamp: new Date().toISOString(),
                  })
                }
              />
              <SimBtn
                label="Cliff Danger"
                onPress={() =>
                  void simulateTrailStep({
                    latitude: 19.3842,
                    longitude: 73.7795,
                    accuracyMeters: 10,
                    timestamp: new Date().toISOString(),
                  })
                }
              />
              <SimBtn
                label="Restricted Zone"
                onPress={() =>
                  void simulateTrailStep({
                    latitude: 19.3925,
                    longitude: 73.7795,
                    accuracyMeters: 14,
                    timestamp: new Date().toISOString(),
                  })
                }
              />
              <SimBtn
                label="Wildlife Zone"
                onPress={() =>
                  void simulateTrailStep({
                    latitude: 19.3861,
                    longitude: 73.7712,
                    accuracyMeters: 16,
                    timestamp: new Date().toISOString(),
                  })
                }
              />
              <SimBtn
                label="Off-Route 250m"
                onPress={() =>
                  void simulateTrailStep({
                    latitude: 19.387,
                    longitude: 73.766,
                    accuracyMeters: 15,
                    timestamp: new Date().toISOString(),
                  })
                }
              />
            </View>
          </InfoCard>
        )}

        <PrimaryButton
          label="End Trip & Stop Location Tracking"
          variant="outline"
          onPress={() => void handleEndTrip()}
        />
      </ScrollView>

      {/* Always-visible Emergency SOS Bar */}
      <View
        style={[
          styles.sosStickyBar,
          { backgroundColor: colors.surface, borderTopColor: colors.border },
        ]}
      >
        <SOSButton compact />
      </View>
    </View>
  );
}

function MetricBox({
  label,
  value,
  alert = false,
}: {
  label: string;
  value: string;
  alert?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <View
      style={[
        styles.metricBox,
        {
          backgroundColor: alert ? colors.dangerSoft : colors.surface,
          borderColor: alert ? colors.dangerRed : colors.border,
        },
      ]}
    >
      <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
        {label}
      </Text>
      <Text
        style={{
          color: alert ? colors.dangerRed : colors.textPrimary,
          fontSize: 17,
          fontWeight: '900',
        }}
      >
        {value}
      </Text>
    </View>
  );
}

function SimBtn({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.simBtn} accessibilityRole="button">
      <Text style={styles.simBtnText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: {
    padding: SPACING.md,
    paddingBottom: 24,
    gap: 12,
  },
  emptyContainer: {
    flex: 1,
    padding: SPACING.lg,
    justifyContent: 'center',
    gap: 14,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    ...TYPOGRAPHY.title,
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  metricBox: {
    width: '31.5%',
    borderRadius: RADII.sm,
    borderWidth: 1.5,
    padding: 10,
    gap: 2,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  simButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  simBtn: {
    backgroundColor: '#E0F2FE',
    borderWidth: 1,
    borderColor: '#0369A1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  simBtnText: {
    color: '#0C4A6E',
    fontSize: 13,
    fontWeight: '700',
  },
  sosStickyBar: {
    padding: SPACING.md,
    borderTopWidth: 1,
  },
});
