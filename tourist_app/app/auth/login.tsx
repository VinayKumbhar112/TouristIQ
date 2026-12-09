import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { InfoCard } from '../../src/components/InfoCard';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { useAppStore } from '../../src/store/useAppStore';
import { useAppTheme } from '../../src/theme/ThemeContext';
import { RADII, SPACING, TYPOGRAPHY } from '../../src/theme/tokens';

export default function LoginScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const loginDemoOrBackend = useAppStore((s) => s.loginDemoOrBackend);
  const isDemoMode = useAppStore((s) => s.isDemoMode);

  const [phoneNumber, setPhoneNumber] = useState('+91 98200 12345');
  const [password, setPassword] = useState('');
  const [touristId, setTouristId] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    if (phoneNumber.trim().length < 8) {
      setError('Enter a valid phone number.');
      return;
    }
    if (!isDemoMode && password.length < 8) {
      setError('Enter the password created during safety onboarding.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await loginDemoOrBackend({ phoneNumber, password, touristId });
      router.replace('/home');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.container}
    >
      <View style={styles.heroHeader}>
        <View style={[styles.logoBadge, { backgroundColor: colors.forestSoft }]}>
          <Ionicons name="shield-checkmark" size={32} color={colors.forestPrimary} />
        </View>
        <Text style={[styles.title, { color: colors.textPrimary }]}>
          TouristIQ Sign In
        </Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Your session token is stored in encrypted device storage (Expo SecureStore on Android & iOS).
        </Text>
      </View>

      <InfoCard accentColor={colors.safetyBlue}>
        <Text style={{ color: colors.safetyBlue, fontWeight: '700', fontSize: 14 }}>
          {isDemoMode
            ? 'Demo Mode Active: Sign in immediately with a demo Tourist ID to explore trails and alerts.'
            : 'Connected Mode: Authenticating with your configured TouristIQ server.'}
        </Text>
      </InfoCard>

      <InfoCard>
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textPrimary }]}>Mobile Number *</Text>
          <TextInput
            value={phoneNumber}
            onChangeText={setPhoneNumber}
            keyboardType="phone-pad"
            style={[
              styles.input,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
                color: colors.textPrimary,
              },
            ]}
          />
        </View>

        {!isDemoMode && (
          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>Password *</Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder="Your account password"
              placeholderTextColor={colors.textSecondary}
              style={[styles.input, { backgroundColor: colors.surfaceElevated, borderColor: colors.border, color: colors.textPrimary }]}
            />
          </View>
        )}

        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textPrimary }]}>
            Tourist ID (Optional)
          </Text>
          <TextInput
            value={touristId}
            onChangeText={setTouristId}
            placeholder="e.g. TRQ-482190"
            placeholderTextColor={colors.textSecondary}
            style={[
              styles.input,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
                color: colors.textPrimary,
              },
            ]}
          />
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <PrimaryButton
          label={loading ? 'Signing In...' : isDemoMode ? 'Sign In (Demo Mode)' : 'Sign In'}
          onPress={() => void handleLogin()}
          disabled={loading}
        />
      </InfoCard>

      <PrimaryButton
        label="New Tourist? Complete Safety Onboarding"
        variant="outline"
        onPress={() => router.push('/onboarding')}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: SPACING.lg,
    gap: 16,
  },
  heroHeader: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  logoBadge: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: {
    ...TYPOGRAPHY.hero,
    textAlign: 'center',
  },
  subtitle: {
    ...TYPOGRAPHY.body,
    textAlign: 'center',
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: 14,
    fontWeight: '700',
  },
  input: {
    minHeight: 50,
    borderWidth: 1.5,
    borderRadius: RADII.sm,
    paddingHorizontal: 12,
    fontSize: 16,
  },
  error: {
    color: '#DC2626',
    fontWeight: '700',
  },
});
