import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { BottomNavBar } from '../../src/components/BottomNavBar';
import { InfoCard } from '../../src/components/InfoCard';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { SOSButton } from '../../src/components/SOSButton';
import { useTranslation } from '../../src/i18n';
import { useAppStore } from '../../src/store/useAppStore';
import { useAppTheme } from '../../src/theme/ThemeContext';
import { RADII, SPACING, TYPOGRAPHY } from '../../src/theme/tokens';
import { findNearestSafePoint, nearestPointOnRoute } from '../../src/utils/geo';

export default function CheckInScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { t } = useTranslation();

  const activeTrip = useAppStore((s) => s.activeTrip);
  const currentLocation = useAppStore((s) => s.currentLocation);
  const lastKnownLocation = useAppStore((s) => s.lastKnownLocation);
  const incidents = useAppStore((s) => s.incidents);
  const lastCheckInConfirmation = useAppStore((s) => s.lastCheckInConfirmation);
  const submitSafeCheckIn = useAppStore((s) => s.submitSafeCheckIn);
  const submitGuidanceRequest = useAppStore((s) => s.submitGuidanceRequest);
  const endActiveTrip = useAppStore((s) => s.endActiveTrip);

  const [guidanceMsg, setGuidanceMsg] = useState('');
  const [lostMode, setLostMode] = useState(false);
  const [busy, setBusy] = useState(false);

  const effectiveCoords = currentLocation ?? lastKnownLocation;
  const route = activeTrip?.routeSnapshot;
  const nearestRoute =
    effectiveCoords && route
      ? nearestPointOnRoute(effectiveCoords, route.waypoints)
      : null;
  const nearestSafe =
    effectiveCoords && route
      ? findNearestSafePoint(effectiveCoords, route.safePoints)
      : null;

  const latestGuidanceIncident = incidents.find(
    (i) => i.incidentType === 'GUIDANCE' || i.incidentType === 'MEDICAL' || i.incidentType === 'LOST'
  );

  const handleGuidance = async (type: 'GUIDANCE' | 'MEDICAL' | 'LOST') => {
    setBusy(true);
    try {
      if (type === 'LOST') setLostMode(true);
      await submitGuidanceRequest({
        requestType: type,
        message:
          guidanceMsg.trim() ||
          (type === 'LOST'
            ? 'Tourist reported being lost on trail.'
            : type === 'MEDICAL'
            ? 'Tourist requested medical help.'
            : 'Tourist requested route guidance.'),
      });
      setGuidanceMsg('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>
          {t.checkIn.title}
        </Text>

        {lastCheckInConfirmation && (
          <InfoCard accentColor={colors.safeGreen}>
            <Text style={{ color: colors.safeGreen, fontWeight: '800' }}>
              ✓ {lastCheckInConfirmation}
            </Text>
          </InfoCard>
        )}

        <PrimaryButton
          label={t.checkIn.iAmSafe}
          variant="forest"
          disabled={busy}
          onPress={() => void submitSafeCheckIn()}
        />

        <InfoCard>
          <Text style={{ color: colors.textPrimary, fontWeight: '800', fontSize: 16 }}>
            Message for Safety Officer (Optional)
          </Text>
          <TextInput
            value={guidanceMsg}
            onChangeText={setGuidanceMsg}
            placeholder="Describe what you see or what help you need..."
            placeholderTextColor={colors.textSecondary}
            multiline
            style={[
              styles.input,
              { backgroundColor: colors.surfaceElevated, borderColor: colors.border, color: colors.textPrimary },
            ]}
          />
          <View style={{ gap: 10 }}>
            <PrimaryButton
              label={t.checkIn.needGuidance}
              variant="blue"
              disabled={busy}
              onPress={() => void handleGuidance('GUIDANCE')}
            />
            <PrimaryButton
              label={t.checkIn.needMedical}
              variant="amber"
              disabled={busy}
              onPress={() => void handleGuidance('MEDICAL')}
            />
            <PrimaryButton
              label={t.checkIn.iAmLost}
              variant="danger"
              disabled={busy}
              onPress={() => void handleGuidance('LOST')}
            />
          </View>
        </InfoCard>

        {lostMode && (
          <InfoCard accentColor={colors.dangerRed}>
            <Text style={{ color: colors.dangerRed, fontWeight: '900', fontSize: 17 }}>
              STOP MOVING — Stay Where You Are Visible
            </Text>
            <Text style={{ color: colors.textPrimary, fontSize: 15 }}>
              Walking randomly increases risk near cliffs and dense forest. Conserve phone battery and stay put unless directed by an officer.
            </Text>
            {nearestRoute?.coordinate && (
              <Text style={{ color: colors.safetyBlue, fontWeight: '700' }}>
                Last safe trail point: {nearestRoute.distanceMeters}m away (
                {nearestRoute.coordinate.latitude.toFixed(5)},{' '}
                {nearestRoute.coordinate.longitude.toFixed(5)})
              </Text>
            )}
            {nearestSafe && (
              <Text style={{ color: colors.forestPrimary, fontWeight: '700' }}>
                Nearest safe point: {nearestSafe.safePoint.name} ({nearestSafe.distanceMeters}m)
              </Text>
            )}
            <PrimaryButton
              label="View Trail Map"
              variant="blue"
              onPress={() => router.push('/map')}
            />
          </InfoCard>
        )}

        {latestGuidanceIncident && latestGuidanceIncident.incidentType !== 'SOS' && (
          <InfoCard accentColor={colors.safetyBlue}>
            <Text style={{ color: colors.safetyBlue, fontWeight: '800', fontSize: 15 }}>
              Latest Request ({latestGuidanceIncident.incidentType})
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
              Status: {latestGuidanceIncident.transmissionState}
            </Text>
            <Text style={{ color: colors.textPrimary, fontSize: 15 }}>
              {latestGuidanceIncident.officerGuidance ??
                'Waiting for safety officer response. Keep your phone audible.'}
            </Text>
          </InfoCard>
        )}

        {activeTrip && (
          <PrimaryButton
            label={t.checkIn.cancelTrip}
            variant="outline"
            onPress={async () => {
              await endActiveTrip('CANCELLED');
              router.replace('/home');
            }}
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
  scroll: { padding: SPACING.md, gap: 12, paddingBottom: 24 },
  title: { ...TYPOGRAPHY.hero },
  input: {
    minHeight: 74,
    borderWidth: 1.5,
    borderRadius: RADII.sm,
    padding: 12,
    fontSize: 16,
  },
});
