import React, { useState } from 'react';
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
import type { SupportedLanguage } from '../../src/types/models';
import { validateOnboardingForm } from '../../src/utils/validation';

const SAFETY_PROMISES = [
  {
    icon: 'navigate-circle' as const,
    text: 'Monitors your location ONLY while an active trip is running — never secretly in the background.',
  },
  {
    icon: 'warning' as const,
    text: 'Warns you before and after entering steep cliffs, restricted forests, and wildlife/tiger-prone zones.',
  },
  {
    icon: 'medkit' as const,
    text: 'Shares emergency SOS coordinates, battery, and medical notes with authorized safety officers.',
  },
  {
    icon: 'radio' as const,
    text: 'Allows instant SOS alerts with 5-second cancellation and automatic offline retry.',
  },
  {
    icon: 'location' as const,
    text: 'Foreground location permission is required for live trail monitoring.',
  },
  {
    icon: 'shield-checkmark' as const,
    text: 'Background location permission is recommended during an active trip for pocket warnings.',
  },
  {
    icon: 'volume-high' as const,
    text: 'Notifications, vibration, and audible alerts help keep you safe outdoors.',
  },
  {
    icon: 'call' as const,
    text: 'TouristIQ does NOT replace local emergency services (112 / 108).',
  },
];

export default function OnboardingScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const completeOnboarding = useAppStore((s) => s.completeOnboarding);
  const requestPermissions = useAppStore((s) => s.requestPermissions);
  const permissionState = useAppStore((s) => s.permissionState);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('');
  const [nationality, setNationality] = useState('India');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');
  const [medicalNotes, setMedicalNotes] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState<SupportedLanguage>('en');
  const [consentLocation, setConsentLocation] = useState(false);
  const [consentSharing, setConsentSharing] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const handleSaveProfile = async () => {
    const check = validateOnboardingForm({
      fullName,
      age,
      nationality,
      phoneNumber,
      emergencyContactName,
      emergencyContactPhone,
      medicalNotes,
      bloodGroup,
      preferredLanguage,
      consentLocationMonitoring: consentLocation,
      consentEmergencyDataSharing: consentSharing,
    });

    if (!check.valid) {
      setErrors(check.errors);
      return;
    }
    if (password.length < 8) {
      setErrors({ password: 'Create a password with at least 8 characters.' });
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      await completeOnboarding({
        fullName: fullName.trim(),
        age: Number(age),
        nationality: nationality.trim(),
        phoneNumber: phoneNumber.trim(),
        password,
        emergencyContactName: emergencyContactName.trim(),
        emergencyContactPhone: emergencyContactPhone.trim(),
        extraEmergencyContacts: [],
        medicalNotes: medicalNotes.trim() || 'None reported',
        bloodGroup: bloodGroup.trim().toUpperCase() || undefined,
        preferredLanguage,
        consentLocationMonitoring: true,
        consentEmergencyDataSharing: true,
        consentTimestamp: new Date().toISOString(),
      });
      setStep(3);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.container}
    >
      {/* Clean Brand Header & Progress Bar */}
      <View style={styles.brandHeader}>
        <View style={[styles.brandBadge, { backgroundColor: colors.forestSoft }]}>
          <Ionicons name="shield-checkmark" size={22} color={colors.forestPrimary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.brandName, { color: colors.forestPrimary }]}>
            TouristIQ Tourist
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '600' }}>
            Step {step} of 3 • Trail & Wildlife Safety Companion
          </Text>
        </View>
      </View>

      <View style={styles.progressTrack}>
        {[1, 2, 3].map((s) => (
          <View
            key={s}
            style={[
              styles.progressSegment,
              {
                backgroundColor:
                  s <= step ? colors.forestPrimary : colors.border,
              },
            ]}
          />
        ))}
      </View>

      {step === 1 && (
        <View style={styles.section}>
          <Text style={[styles.heading, { color: colors.textPrimary }]}>
            How TouristIQ Protects You
          </Text>
          <Text style={[styles.lead, { color: colors.textSecondary }]}>
            Calm, offline-ready protection for remote waterfalls, mountain ridges, forest trails, and wildlife zones.
          </Text>

          <InfoCard accentColor={colors.forestPrimary}>
            {SAFETY_PROMISES.map((item, idx) => {
              const isLast = idx === SAFETY_PROMISES.length - 1;
              return (
                <View key={idx} style={styles.bulletRow}>
                  <View
                    style={[
                      styles.bulletIconWrap,
                      {
                        backgroundColor: isLast
                          ? colors.cautionSoft
                          : colors.forestSoft,
                      },
                    ]}
                  >
                    <Ionicons
                      name={item.icon}
                      size={16}
                      color={isLast ? colors.cautionAmber : colors.forestPrimary}
                    />
                  </View>
                  <Text style={[styles.bulletText, { color: colors.textPrimary }]}>
                    {item.text}
                  </Text>
                </View>
              );
            })}
          </InfoCard>

          <PrimaryButton
            label="Understand & Continue to Profile"
            onPress={() => setStep(2)}
          />
          <PrimaryButton
            label="Already Registered? Sign In"
            variant="outline"
            onPress={() => router.push('/auth/login')}
          />
        </View>
      )}

      {step === 2 && (
        <View style={styles.section}>
          <Text style={[styles.heading, { color: colors.textPrimary }]}>
            Tourist & Emergency Details
          </Text>
          <Text style={[styles.lead, { color: colors.textSecondary }]}>
            Stored securely on your device and shared only if you trigger an SOS or assistance request.
          </Text>

          <InfoCard>
            <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 14 }}>
              Preferred Language / भाषा
            </Text>
            <View style={styles.langRow}>
              {(['en', 'mr', 'hi'] as SupportedLanguage[]).map((lang) => (
                <Pressable
                  key={lang}
                  onPress={() => setPreferredLanguage(lang)}
                  style={[
                    styles.langBtn,
                    {
                      borderColor:
                        preferredLanguage === lang ? colors.forestPrimary : colors.border,
                      backgroundColor:
                        preferredLanguage === lang ? colors.forestSoft : colors.surfaceElevated,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color:
                        preferredLanguage === lang
                          ? colors.forestPrimary
                          : colors.textPrimary,
                      fontWeight: '700',
                    }}
                  >
                    {lang === 'en' ? 'English' : lang === 'mr' ? 'मराठी' : 'हिन्दी'}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Field
              label="Full Name *"
              value={fullName}
              onChangeText={setFullName}
              placeholder="e.g. Aarav Deshmukh"
              error={errors.fullName}
            />
            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <Field
                  label="Age *"
                  value={age}
                  onChangeText={setAge}
                  keyboardType="numeric"
                  placeholder="27"
                  error={errors.age}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Field
                  label="Blood Group (Optional)"
                  value={bloodGroup}
                  onChangeText={setBloodGroup}
                  placeholder="O+"
                  error={errors.bloodGroup}
                />
              </View>
            </View>
            <Field
              label="Nationality *"
              value={nationality}
              onChangeText={setNationality}
              placeholder="India"
              error={errors.nationality}
            />
            <Field
              label="Your Mobile Number *"
              value={phoneNumber}
              onChangeText={setPhoneNumber}
              keyboardType="phone-pad"
              placeholder="+91 98200 12345"
              error={errors.phoneNumber}
            />
            <Field
              label="Account Password *"
              value={password}
              onChangeText={setPassword}
              placeholder="At least 8 characters"
              error={errors.password}
              secureTextEntry
            />
            <Field
              label="Emergency Contact Name *"
              value={emergencyContactName}
              onChangeText={setEmergencyContactName}
              placeholder="e.g. Meera Deshmukh"
              error={errors.emergencyContactName}
            />
            <Field
              label="Emergency Contact Phone *"
              value={emergencyContactPhone}
              onChangeText={setEmergencyContactPhone}
              keyboardType="phone-pad"
              placeholder="+91 98200 54321"
              error={errors.emergencyContactPhone}
            />
            <Field
              label="Medical Notes / Allergies"
              value={medicalNotes}
              onChangeText={setMedicalNotes}
              placeholder="Asthma inhaler, knee injury, or None"
              multiline
            />
          </InfoCard>

          <InfoCard accentColor={colors.safetyBlue}>
            <Text style={{ color: colors.safetyBlue, fontWeight: '800', fontSize: 14 }}>
              Explicit Privacy & Safety Consent
            </Text>
            <View style={styles.consentRow}>
              <Switch
                value={consentLocation}
                onValueChange={setConsentLocation}
                accessibilityLabel="Consent to location monitoring during active trips"
              />
              <Text style={[styles.consentText, { color: colors.textPrimary }]}>
                I explicitly consent to location monitoring ONLY during my active trips.
              </Text>
            </View>
            {errors.consentLocationMonitoring && (
              <Text style={styles.errText}>{errors.consentLocationMonitoring}</Text>
            )}

            <View style={styles.consentRow}>
              <Switch
                value={consentSharing}
                onValueChange={setConsentSharing}
                accessibilityLabel="Consent to share emergency data with authorized responders"
              />
              <Text style={[styles.consentText, { color: colors.textPrimary }]}>
                I explicitly consent to sharing my emergency details and coordinates with authorized safety officers during an SOS or assistance request.
              </Text>
            </View>
            {errors.consentEmergencyDataSharing && (
              <Text style={styles.errText}>{errors.consentEmergencyDataSharing}</Text>
            )}
          </InfoCard>

          <PrimaryButton
            label={submitting ? 'Saving Profile...' : 'Save & Continue to Permissions'}
            onPress={() => void handleSaveProfile()}
            disabled={submitting}
          />
          <PrimaryButton label="Back" variant="outline" onPress={() => setStep(1)} />
        </View>
      )}

      {step === 3 && (
        <View style={styles.section}>
          <Text style={[styles.heading, { color: colors.textPrimary }]}>
            Location & Alert Permissions
          </Text>
          <Text style={[styles.lead, { color: colors.textSecondary }]}>
            First allow foreground location so we can show your trail map, then allow background location so pocket warnings keep working during treks.
          </Text>

          <InfoCard accentColor={colors.forestPrimary}>
            <PermRow
              label="Foreground Location"
              status={permissionState.foregroundLocation}
            />
            <PermRow
              label="Background Location"
              status={permissionState.backgroundLocation}
            />
            <PermRow
              label="Safety Notifications"
              status={permissionState.notifications}
            />
          </InfoCard>

          <PrimaryButton
            label="Grant Location & Alert Permissions"
            variant="blue"
            onPress={() => void requestPermissions(true)}
          />
          <PrimaryButton
            label="Finish Setup & Open Home"
            onPress={() => router.replace('/home')}
          />
        </View>
      )}
    </ScrollView>
  );
}

function PermRow({ label, status }: { label: string; status: string }) {
  const { colors } = useAppTheme();
  const granted = status === 'GRANTED';
  return (
    <View style={styles.permRow}>
      <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 15 }}>
        {label}
      </Text>
      <View
        style={[
          styles.permBadge,
          { backgroundColor: granted ? colors.safeSoft : colors.surfaceElevated },
        ]}
      >
        <Text
          style={{
            color: granted ? colors.safeGreen : colors.textSecondary,
            fontWeight: '800',
            fontSize: 12,
          }}
        >
          {status}
        </Text>
      </View>
    </View>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  keyboardType,
  multiline,
  secureTextEntry,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  error?: string;
  keyboardType?: 'default' | 'numeric' | 'phone-pad';
  multiline?: boolean;
  secureTextEntry?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={{ gap: 5 }}>
      <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 14 }}>
        {label}
      </Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textSecondary}
        keyboardType={keyboardType ?? 'default'}
        multiline={multiline}
        secureTextEntry={secureTextEntry}
        style={[
          styles.input,
          {
            backgroundColor: colors.surfaceElevated,
            borderColor: error ? colors.dangerRed : colors.border,
            color: colors.textPrimary,
            minHeight: multiline ? 76 : 48,
          },
        ]}
      />
      {error && <Text style={styles.errText}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: SPACING.md,
    paddingBottom: 40,
    gap: 14,
  },
  brandHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  brandBadge: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandName: {
    fontSize: 18,
    fontWeight: '800',
  },
  progressTrack: {
    flexDirection: 'row',
    gap: 6,
  },
  progressSegment: {
    flex: 1,
    height: 5,
    borderRadius: 99,
  },
  section: {
    gap: 14,
  },
  heading: {
    ...TYPOGRAPHY.hero,
  },
  lead: {
    ...TYPOGRAPHY.body,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 2,
  },
  bulletIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bulletText: {
    flex: 1,
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: '500',
  },
  langRow: {
    flexDirection: 'row',
    gap: 8,
  },
  langBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: RADII.sm,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  input: {
    borderWidth: 1.5,
    borderRadius: RADII.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  consentText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 20,
  },
  errText: {
    color: '#DC2626',
    fontSize: 13,
    fontWeight: '700',
  },
  permRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  permBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
  },
});
