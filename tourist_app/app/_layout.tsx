import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { DangerAlertModal } from '../src/components/DangerAlertModal';
import { DemoModeBanner } from '../src/components/DemoModeBanner';
import { useSafetyRuntime } from '../src/hooks/useSafetyRuntime';
import { ThemeProvider, useAppTheme } from '../src/theme/ThemeContext';

function AppShell() {
  useSafetyRuntime();
  const { colors, isDark } = useAppTheme();

  return (
    <View
      style={[
        styles.outerFrame,
        { backgroundColor: isDark ? '#070D0A' : '#E8EEEA' },
      ]}
    >
      <SafeAreaView
        edges={['top']}
        style={[
          styles.safeTop,
          { backgroundColor: colors.background },
          Platform.OS === 'web' ? styles.webColumn : null,
        ]}
      >
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <DemoModeBanner />
        <View style={styles.content}>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.background },
            }}
          >
            <Stack.Screen name="index" />
            <Stack.Screen name="onboarding/index" />
            <Stack.Screen name="auth/login" />
            <Stack.Screen name="auth/register" />
            <Stack.Screen name="home/index" />
            <Stack.Screen name="trip/plan" />
            <Stack.Screen name="trip/active" />
            <Stack.Screen name="map/index" />
            <Stack.Screen name="alerts/index" />
            <Stack.Screen name="alerts/[id]" />
            <Stack.Screen
              name="sos/index"
              options={{
                gestureEnabled: false,
                presentation: 'fullScreenModal',
              }}
            />
            <Stack.Screen name="check-in/index" />
            <Stack.Screen name="profile/index" />
            <Stack.Screen name="settings/index" />
            <Stack.Screen name="offline" />
          </Stack>
        </View>
        <DangerAlertModal />
      </SafeAreaView>
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AppShell />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  outerFrame: {
    flex: 1,
    alignItems: 'center',
  },
  safeTop: {
    flex: 1,
    width: '100%',
  },
  webColumn: {
    maxWidth: 520,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: '#D5DFD8',
  },
  content: {
    flex: 1,
  },
});
