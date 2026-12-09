import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { InfoCard } from '../../src/components/InfoCard';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { SOSButton } from '../../src/components/SOSButton';
import { useAppStore } from '../../src/store/useAppStore';
import { useAppTheme } from '../../src/theme/ThemeContext';
import { SPACING, TYPOGRAPHY } from '../../src/theme/tokens';

export default function AlertDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useAppTheme();

  const alert = useAppStore((s) => s.alerts.find((a) => a.id === id));
  const acknowledgeAlert = useAppStore((s) => s.acknowledgeAlert);

  if (!alert) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>Alert Not Found</Text>
        <PrimaryButton label="Back to Alerts" onPress={() => router.back()} />
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.container}
    >
      <Pressable onPress={() => router.back()} accessibilityRole="button">
        <Text style={{ color: colors.safetyBlue, fontWeight: '700', fontSize: 16 }}>
          ← Back to Alerts
        </Text>
      </Pressable>

      <Text style={[styles.title, { color: colors.dangerRed }]}>{alert.title}</Text>
      <Text style={{ color: colors.textSecondary, fontWeight: '700' }}>
        Zone: {alert.zoneName} • Severity: {alert.severity} •{' '}
        {new Date(alert.timestamp).toLocaleString()}
      </Text>

      <InfoCard accentColor={colors.dangerRed}>
        <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>What happened</Text>
        <Text style={{ color: colors.textPrimary, fontSize: 16, lineHeight: 22 }}>
          {alert.explanation}
        </Text>
      </InfoCard>

      <InfoCard accentColor={colors.forestPrimary}>
        <Text style={{ color: colors.forestPrimary, fontWeight: '800' }}>
          Recommended Action
        </Text>
        <Text style={{ color: colors.textPrimary, fontSize: 16, lineHeight: 22 }}>
          {alert.recommendedAction}
        </Text>
      </InfoCard>

      {alert.navigateToSafeRouteAvailable && (
        <PrimaryButton
          label="Navigate Back to Safe Route"
          variant="blue"
          onPress={() => router.push('/map')}
        />
      )}

      {!alert.acknowledged ? (
        <PrimaryButton
          label="Acknowledge Warning"
          variant="forest"
          onPress={() => {
            void acknowledgeAlert(alert.id);
            router.back();
          }}
        />
      ) : (
        <Text style={{ color: colors.safeGreen, fontWeight: '700' }}>
          ✓ Acknowledged at {new Date(alert.acknowledgedAt!).toLocaleTimeString()}
        </Text>
      )}

      <SOSButton compact />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: SPACING.md, gap: 14 },
  title: { ...TYPOGRAPHY.hero },
});
