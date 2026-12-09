import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Redirect } from 'expo-router';
import { useAppStore } from '../src/store/useAppStore';
import { useAppTheme } from '../src/theme/ThemeContext';

export default function IndexGate() {
  const hydrated = useAppStore((s) => s.hydrated);
  const onboardingCompleted = useAppStore((s) => s.onboardingCompleted);
  const authSession = useAppStore((s) => s.authSession);
  const { colors } = useAppTheme();

  if (!hydrated) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.forestPrimary} />
        <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
          Loading offline safety maps & profile...
        </Text>
      </View>
    );
  }

  if (!onboardingCompleted) {
    return <Redirect href="/onboarding" />;
  }

  if (!authSession) {
    return <Redirect href="/auth/login" />;
  }

  return <Redirect href="/home" />;
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
  },
  loadingText: {
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
});
