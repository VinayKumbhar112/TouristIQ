import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { InfoCard } from '../src/components/InfoCard';
import { PrimaryButton } from '../src/components/PrimaryButton';
import { useAppStore } from '../src/store/useAppStore';
import { useAppTheme } from '../src/theme/ThemeContext';
import { SPACING, TYPOGRAPHY } from '../src/theme/tokens';

export default function OfflineQueueScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();

  const isOnline = useAppStore((s) => s.isOnline);
  const lastSuccessfulSyncAt = useAppStore((s) => s.lastSuccessfulSyncAt);
  const pendingSyncItems = useAppStore((s) => s.pendingSyncItems);
  const retrySyncNow = useAppStore((s) => s.retrySyncNow);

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
        Offline Safety & Sync Queue
      </Text>

      <InfoCard accentColor={isOnline ? colors.safeGreen : colors.cautionAmber}>
        <Text style={{ color: colors.textPrimary, fontWeight: '800', fontSize: 16 }}>
          Connection: {isOnline ? 'Online' : 'Offline Mode Active'}
        </Text>
        <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
          Last successful sync:{' '}
          {lastSuccessfulSyncAt
            ? new Date(lastSuccessfulSyncAt).toLocaleString()
            : 'No server sync completed yet'}
        </Text>
        <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
          Pending items in SQLite queue: {pendingSyncItems.length}
        </Text>
      </InfoCard>

      <PrimaryButton
        label="Retry Sync Now"
        variant="blue"
        onPress={() => void retrySyncNow()}
      />

      {pendingSyncItems.length === 0 ? (
        <InfoCard>
          <Text style={{ color: colors.textSecondary, fontSize: 15 }}>
            All SOS events, check-ins, and GPS pings are synced.
          </Text>
        </InfoCard>
      ) : (
        pendingSyncItems.map((item) => (
          <InfoCard
            key={item.eventId}
            accentColor={item.kind === 'SOS' ? colors.dangerRed : colors.cautionAmber}
          >
            <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>
              {item.kind} • Attempts: {item.attempts}
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
              ID: {item.eventId}
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
              Next retry: {new Date(item.nextRetryAt).toLocaleTimeString()}
            </Text>
            {item.lastError && (
              <Text style={{ color: colors.dangerRed, fontSize: 13 }}>
                {item.lastError}
              </Text>
            )}
          </InfoCard>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: SPACING.md, gap: 12, paddingBottom: 32 },
  title: { ...TYPOGRAPHY.hero },
});
