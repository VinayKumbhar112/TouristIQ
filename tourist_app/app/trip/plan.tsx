import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { InfoCard } from '../../src/components/InfoCard';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { useAppStore } from '../../src/store/useAppStore';
import { useAppTheme } from '../../src/theme/ThemeContext';
import { RADII, SPACING, TYPOGRAPHY } from '../../src/theme/tokens';
import type { EmergencyContact } from '../../src/types/models';
import { distanceMeters } from '../../src/utils/geo';

const SAFETY_BRIEFING_ITEMS = [
  'Stay on marked trails at all times',
  'Do not enter restricted or wildlife/tiger-prone zones',
  'Keep your phone charged and carry a power bank if possible',
  'Carry drinking water and basic medical/first-aid supplies',
  'Do not approach, feed, or provoke wild animals',
  'Follow official forest and weather warnings immediately',
  'Contact safety officers or local emergency services if uncertain',
];

export default function PlanTripScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();

  const routes = useAppStore((s) => s.routes);
  const geofences = useAppStore((s) => s.geofences);
  const hazards = useAppStore((s) => s.hazards);
  const profile = useAppStore((s) => s.profile);
  const startPlannedTrip = useAppStore((s) => s.startPlannedTrip);
  const requestPermissions = useAppStore((s) => s.requestPermissions);

  const [selectedRouteId, setSelectedRouteId] = useState(routes[0]?.id ?? '');
  const [returnTime, setReturnTime] = useState('17:30 today');
  const [companionsText, setCompanionsText] = useState('');
  const [extraContactName, setExtraContactName] = useState('');
  const [extraContactPhone, setExtraContactPhone] = useState('');
  const [briefingAccepted, setBriefingAccepted] = useState(false);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);

  const selectedRoute = useMemo(
    () => routes.find((r) => r.id === selectedRouteId) ?? routes[0],
    [routes, selectedRouteId]
  );

  // Filter hazards/geofences near the chosen trail
  const routeZones = useMemo(() => {
    if (!selectedRoute || selectedRoute.waypoints.length === 0) return geofences;
    const anchor = selectedRoute.waypoints[0];
    return geofences.filter((gf) => {
      const target = gf.center ?? gf.polygon?.[0];
      if (!target) return false;
      return distanceMeters(anchor, target) < 15000;
    });
  }, [selectedRoute, geofences]);

  const handleStartTrip = async () => {
    if (!selectedRoute) return;
    if (returnTime.trim().length < 2) {
      setError('Enter your planned return time.');
      return;
    }
    if (!briefingAccepted) {
      setError('Please read and accept the safety briefing checklist before starting.');
      return;
    }
    setError('');
    setStarting(true);
    try {
      await requestPermissions(true);

      const contacts: EmergencyContact[] = [];
      if (profile) {
        contacts.push({
          id: 'primary',
          name: profile.emergencyContactName,
          phoneNumber: profile.emergencyContactPhone,
          relationship: 'Primary Emergency Contact',
          isPrimary: true,
        });
      }
      if (extraContactName.trim() && extraContactPhone.trim()) {
        contacts.push({
          id: 'trip-extra',
          name: extraContactName.trim(),
          phoneNumber: extraContactPhone.trim(),
          relationship: 'Trip Emergency Contact',
          isPrimary: false,
        });
      }

      const companions = companionsText
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);

      await startPlannedTrip({
        routeId: selectedRoute.id,
        plannedReturnTime: returnTime.trim(),
        companions,
        emergencyContacts: contacts,
        safetyBriefingAccepted: true,
      });

      router.replace('/trip/active');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to start trip.');
    } finally {
      setStarting(false);
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.container}
    >
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} accessibilityRole="button">
          <Text style={[styles.backLink, { color: colors.safetyBlue }]}>← Back</Text>
        </Pressable>
        <Text style={[styles.title, { color: colors.textPrimary }]}>Plan Your Trip</Text>
      </View>

      <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
        1. Choose Destination & Route
      </Text>
      {routes.map((route) => {
        const selected = route.id === selectedRoute?.id;
        return (
          <Pressable
            key={route.id}
            onPress={() => setSelectedRouteId(route.id)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            style={[
              styles.routeCard,
              {
                backgroundColor: selected ? colors.forestSoft : colors.surface,
                borderColor: selected ? colors.forestPrimary : colors.border,
              },
            ]}
          >
            <Text style={[styles.routeName, { color: colors.textPrimary }]}>
              {route.destinationName}
            </Text>
            <Text style={{ color: colors.textSecondary, fontWeight: '600' }}>
              {route.trailName} • {route.regionName}
            </Text>
            <Text style={{ color: colors.forestPrimary, fontWeight: '700', fontSize: 13 }}>
              {(route.totalDistanceMeters / 1000).toFixed(1)} km • ~{route.estimatedDurationMinutes} mins • {route.difficulty}
            </Text>
          </Pressable>
        );
      })}

      <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
        2. Return Time & Companions
      </Text>
      <TextInput
        value={returnTime}
        onChangeText={setReturnTime}
        placeholder="Planned return time (e.g. 17:30 today)"
        placeholderTextColor={colors.textSecondary}
        style={[
          styles.input,
          { backgroundColor: colors.surface, borderColor: colors.border, color: colors.textPrimary },
        ]}
      />
      <TextInput
        value={companionsText}
        onChangeText={setCompanionsText}
        placeholder="Companions (comma separated, optional)"
        placeholderTextColor={colors.textSecondary}
        style={[
          styles.input,
          { backgroundColor: colors.surface, borderColor: colors.border, color: colors.textPrimary },
        ]}
      />
      <TextInput
        value={extraContactName}
        onChangeText={setExtraContactName}
        placeholder="Extra local/trip emergency contact name (optional)"
        placeholderTextColor={colors.textSecondary}
        style={[
          styles.input,
          { backgroundColor: colors.surface, borderColor: colors.border, color: colors.textPrimary },
        ]}
      />
      <TextInput
        value={extraContactPhone}
        onChangeText={setExtraContactPhone}
        keyboardType="phone-pad"
        placeholder="Extra contact phone number (optional)"
        placeholderTextColor={colors.textSecondary}
        style={[
          styles.input,
          { backgroundColor: colors.surface, borderColor: colors.border, color: colors.textPrimary },
        ]}
      />

      <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
        3. Known Zones & Weather Warnings
      </Text>
      <InfoCard accentColor={colors.cautionAmber}>
        {routeZones
          .filter((z) => z.category !== 'SAFE')
          .map((z) => (
            <View key={z.id} style={styles.zoneItem}>
              <Text style={{ color: colors.dangerRed, fontWeight: '800', fontSize: 14 }}>
                [{z.category}] {z.name}
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
                {z.explanation}
              </Text>
            </View>
          ))}
        {hazards.map((h) => (
          <View key={h.id} style={styles.zoneItem}>
            <Text style={{ color: colors.cautionAmber, fontWeight: '800', fontSize: 14 }}>
              [WEATHER] {h.title}
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
              {h.description}
            </Text>
          </View>
        ))}
      </InfoCard>

      <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
        4. Pre-Trip Safety Briefing
      </Text>
      <InfoCard accentColor={colors.forestPrimary}>
        {SAFETY_BRIEFING_ITEMS.map((item, idx) => (
          <View key={idx} style={styles.briefRow}>
            <Ionicons name="checkmark-circle" size={18} color={colors.forestPrimary} />
            <Text style={{ flex: 1, color: colors.textPrimary, fontSize: 15 }}>
              {item}
            </Text>
          </View>
        ))}

        <View style={styles.acceptRow}>
          <Switch
            value={briefingAccepted}
            onValueChange={setBriefingAccepted}
            accessibilityLabel="Accept pre-trip safety briefing"
          />
          <Text style={{ flex: 1, color: colors.textPrimary, fontWeight: '800', fontSize: 15 }}>
            I have reviewed all hazards and agree to follow the safety briefing.
          </Text>
        </View>
      </InfoCard>

      {error ? <Text style={styles.errText}>{error}</Text> : null}

      <PrimaryButton
        label={starting ? 'Starting Monitoring...' : 'Start Active Safety Monitoring'}
        variant="forest"
        disabled={starting}
        onPress={() => void handleStartTrip()}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: SPACING.md,
    paddingBottom: 40,
    gap: 12,
  },
  topBar: {
    gap: 6,
  },
  backLink: {
    fontSize: 16,
    fontWeight: '700',
  },
  title: {
    ...TYPOGRAPHY.hero,
  },
  sectionTitle: {
    ...TYPOGRAPHY.subtitle,
    marginTop: 6,
  },
  routeCard: {
    borderRadius: RADII.md,
    borderWidth: 2,
    padding: SPACING.md,
    gap: 4,
  },
  routeName: {
    fontSize: 17,
    fontWeight: '800',
  },
  input: {
    minHeight: 50,
    borderWidth: 1.5,
    borderRadius: RADII.sm,
    paddingHorizontal: 12,
    fontSize: 16,
  },
  zoneItem: {
    gap: 2,
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#CBD5E1',
  },
  briefRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  acceptRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 8,
  },
  errText: {
    color: '#B91C1C',
    fontWeight: '700',
  },
});
