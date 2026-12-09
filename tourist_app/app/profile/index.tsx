import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { BottomNavBar } from '../../src/components/BottomNavBar';
import { InfoCard } from '../../src/components/InfoCard';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { useAppStore } from '../../src/store/useAppStore';
import { useAppTheme } from '../../src/theme/ThemeContext';
import { SPACING, TYPOGRAPHY } from '../../src/theme/tokens';

export default function ProfileScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();

  const profile = useAppStore((s) => s.profile);
  const authSession = useAppStore((s) => s.authSession);
  const pendingSyncItems = useAppStore((s) => s.pendingSyncItems);

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>
          Tourist Profile
        </Text>

        <InfoCard accentColor={colors.forestPrimary}>
          <Text style={{ color: colors.forestPrimary, fontWeight: '800', fontSize: 14 }}>
            TOURIST ID: {profile?.touristId ?? authSession?.touristId ?? 'Not Set'}
          </Text>
          <Text style={[styles.name, { color: colors.textPrimary }]}>
            {profile?.fullName ?? 'Guest Explorer'}
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 15 }}>
            Age: {profile?.age ?? '--'} • Nationality: {profile?.nationality ?? '--'}
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 15 }}>
            Phone: {profile?.phoneNumber ?? '--'}
          </Text>
          {profile?.bloodGroup && (
            <Text style={{ color: colors.dangerRed, fontWeight: '800', fontSize: 15 }}>
              Blood Group: {profile.bloodGroup}
            </Text>
          )}
          <Text style={{ color: colors.textPrimary, fontSize: 15 }}>
            Medical Notes: {profile?.medicalNotes ?? 'None'}
          </Text>
        </InfoCard>

        <InfoCard accentColor={colors.safetyBlue}>
          <Text style={{ color: colors.textPrimary, fontWeight: '800', fontSize: 16 }}>
            Primary Emergency Contact
          </Text>
          <Text style={{ color: colors.textPrimary, fontSize: 16 }}>
            {profile?.emergencyContactName ?? 'Not configured'}
          </Text>
          <Text style={{ color: colors.safetyBlue, fontWeight: '700', fontSize: 16 }}>
            {profile?.emergencyContactPhone ?? '--'}
          </Text>
        </InfoCard>

        <InfoCard>
          <Text style={{ color: colors.textPrimary, fontWeight: '800', fontSize: 15 }}>
            Consent & Privacy Status
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
            Active-trip location monitoring:{' '}
            {profile?.consentLocationMonitoring ? 'Consented' : 'Not granted'}
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
            Emergency responder data sharing:{' '}
            {profile?.consentEmergencyDataSharing ? 'Consented' : 'Not granted'}
          </Text>
        </InfoCard>

        <PrimaryButton
          label={`Offline Sync Queue (${pendingSyncItems.length} pending)`}
          variant="blue"
          onPress={() => router.push('/offline')}
        />
        <PrimaryButton
          label="Privacy, Language & Settings"
          variant="outline"
          onPress={() => router.push('/settings')}
        />
      </ScrollView>
      <BottomNavBar />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { padding: SPACING.md, gap: 12, paddingBottom: 24 },
  title: { ...TYPOGRAPHY.hero },
  name: { ...TYPOGRAPHY.title },
});
