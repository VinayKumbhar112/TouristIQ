import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { InfoCard } from '../../src/components/InfoCard';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { useAppStore } from '../../src/store/useAppStore';
import { useAppTheme, type ThemePreference } from '../../src/theme/ThemeContext';
import { RADII, SPACING, TYPOGRAPHY } from '../../src/theme/tokens';
import type { SupportedLanguage } from '../../src/types/models';

export default function SettingsScreen() {
  const router = useRouter();
  const { colors, preference, setPreference } = useAppTheme();

  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const isDemoMode = useAppStore((s) => s.isDemoMode);
  const setDemoMode = useAppStore((s) => s.setDemoMode);
  const apiBaseUrl = useAppStore((s) => s.apiBaseUrl);
  const backendReachable = useAppStore((s) => s.backendReachable);
  const localEmergencyNumbers = useAppStore((s) => s.localEmergencyNumbers);
  const updateEmergencyNumbers = useAppStore((s) => s.updateEmergencyNumbers);
  const logout = useAppStore((s) => s.logout);
  const deleteAllUserData = useAppStore((s) => s.deleteAllUserData);

  const [erss, setErss] = useState(localEmergencyNumbers.nationalEmergency);
  const [med, setMed] = useState(localEmergencyNumbers.medicalAmbulance);
  const [forest, setForest] = useState(localEmergencyNumbers.forestAndWildlifeHelpline);
  const [savedMsg, setSavedMsg] = useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const handleSaveNumbers = async () => {
    await updateEmergencyNumbers({
      ...localEmergencyNumbers,
      nationalEmergency: erss.trim() || '112',
      medicalAmbulance: med.trim() || '108',
      forestAndWildlifeHelpline: forest.trim() || '1926',
    });
    setSavedMsg('Local emergency numbers updated.');
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.container}
    >
      <Pressable onPress={() => router.back()} accessibilityRole="button">
        <Text style={{ color: colors.safetyBlue, fontWeight: '700', fontSize: 16 }}>
          ← Back
        </Text>
      </Pressable>

      <Text style={[styles.title, { color: colors.textPrimary }]}>
        Settings, Privacy & Emergency Numbers
      </Text>

      <InfoCard>
        <Text style={[styles.sub, { color: colors.textPrimary }]}>Language / भाषा</Text>
        <View style={styles.row}>
          {(['en', 'mr', 'hi'] as SupportedLanguage[]).map((lang) => (
            <Pressable
              key={lang}
              onPress={() => void setLanguage(lang)}
              style={[
                styles.chip,
                {
                  borderColor: language === lang ? colors.forestPrimary : colors.border,
                  backgroundColor: language === lang ? colors.forestSoft : colors.surfaceElevated,
                },
              ]}
            >
              <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>
                {lang === 'en' ? 'English' : lang === 'mr' ? 'मराठी' : 'हिन्दी'}
              </Text>
            </Pressable>
          ))}
        </View>
      </InfoCard>

      <InfoCard>
        <Text style={[styles.sub, { color: colors.textPrimary }]}>Display Theme</Text>
        <View style={styles.row}>
          {(['system', 'light', 'dark'] as ThemePreference[]).map((pref) => (
            <Pressable
              key={pref}
              onPress={() => setPreference(pref)}
              style={[
                styles.chip,
                {
                  borderColor: preference === pref ? colors.forestPrimary : colors.border,
                  backgroundColor: preference === pref ? colors.forestSoft : colors.surfaceElevated,
                },
              ]}
            >
              <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>
                {pref.toUpperCase()}
              </Text>
            </Pressable>
          ))}
        </View>
      </InfoCard>

      <InfoCard accentColor={colors.safetyBlue}>
        <Text style={[styles.sub, { color: colors.textPrimary }]}>
          Backend & Demo Mode
        </Text>
        <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
          API URL: {apiBaseUrl || 'Not configured'} • Status:{' '}
          {backendReachable ? 'Connected' : 'Using Offline/Demo'}
        </Text>
        <View style={styles.switchRow}>
          <Switch value={isDemoMode} onValueChange={(v) => void setDemoMode(v)} />
          <Text style={{ flex: 1, color: colors.textPrimary, fontWeight: '700' }}>
            Demo Simulation Mode (clearly marks all test alerts & SOS as simulated)
          </Text>
        </View>
      </InfoCard>

      <InfoCard>
        <Text style={[styles.sub, { color: colors.textPrimary }]}>
          Configurable Local Emergency Numbers
        </Text>
        <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
          Customize regional helpline numbers for your trek area.
        </Text>
        <TextInput
          value={erss}
          onChangeText={setErss}
          placeholder="National Emergency (e.g. 112)"
          style={[
            styles.input,
            { backgroundColor: colors.surfaceElevated, borderColor: colors.border, color: colors.textPrimary },
          ]}
        />
        <TextInput
          value={med}
          onChangeText={setMed}
          placeholder="Ambulance (e.g. 108)"
          style={[
            styles.input,
            { backgroundColor: colors.surfaceElevated, borderColor: colors.border, color: colors.textPrimary },
          ]}
        />
        <TextInput
          value={forest}
          onChangeText={setForest}
          placeholder="Forest / Wildlife Helpline (e.g. 1926)"
          style={[
            styles.input,
            { backgroundColor: colors.surfaceElevated, borderColor: colors.border, color: colors.textPrimary },
          ]}
        />
        {savedMsg ? (
          <Text style={{ color: colors.safeGreen, fontWeight: '700' }}>{savedMsg}</Text>
        ) : null}
        <PrimaryButton
          label="Save Emergency Numbers"
          variant="forest"
          onPress={() => void handleSaveNumbers()}
        />
      </InfoCard>

      <InfoCard accentColor={colors.forestPrimary}>
        <Text style={[styles.sub, { color: colors.textPrimary }]}>
          Privacy & Data Protection
        </Text>
        <Text style={{ color: colors.textSecondary, fontSize: 14, lineHeight: 20 }}>
          TouristIQ never collects background GPS outside an active trip, stores session tokens in encrypted SecureStore, and shares coordinates only with authorized safety officers when you start a monitored trip, check in, or trigger an SOS.
        </Text>
      </InfoCard>

      <PrimaryButton
        label="Sign Out"
        variant="outline"
        onPress={async () => {
          await logout();
          router.replace('/auth/login');
        }}
      />

      <PrimaryButton
        label="Delete Account & All Local Data"
        variant="danger"
        onPress={() => setConfirmDeleteOpen(true)}
      />

      <Modal visible={confirmDeleteOpen} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <Text style={[styles.sub, { color: colors.dangerRed }]}>
              Delete All Tourist Data?
            </Text>
            <Text style={{ color: colors.textPrimary, fontSize: 15 }}>
              This will stop any active tracking and erase your local profile, alerts, incidents, and secure session token from this device.
            </Text>
            <PrimaryButton
              label="Yes, Delete Everything"
              variant="danger"
              onPress={async () => {
                setConfirmDeleteOpen(false);
                await deleteAllUserData();
                router.replace('/onboarding');
              }}
            />
            <PrimaryButton
              label="Cancel"
              variant="outline"
              onPress={() => setConfirmDeleteOpen(false)}
            />
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: SPACING.md, gap: 12, paddingBottom: 40 },
  title: { ...TYPOGRAPHY.hero },
  sub: { ...TYPOGRAPHY.subtitle },
  row: { flexDirection: 'row', gap: 8 },
  chip: {
    flex: 1,
    minHeight: 44,
    borderRadius: RADII.sm,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: {
    minHeight: 48,
    borderWidth: 1.5,
    borderRadius: RADII.sm,
    paddingHorizontal: 12,
    fontSize: 16,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    padding: SPACING.lg,
  },
  modalCard: {
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    gap: 12,
  },
});
