import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { BottomNavBar } from '../../src/components/BottomNavBar';
import { InfoCard } from '../../src/components/InfoCard';
import { useAppStore } from '../../src/store/useAppStore';
import { useAppTheme } from '../../src/theme/ThemeContext';
import { SPACING, TYPOGRAPHY } from '../../src/theme/tokens';

export default function AlertsScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();

  const alerts = useAppStore((s) => s.alerts);
  const advisories = useAppStore((s) => s.advisories);
  const acknowledgeAlert = useAppStore((s) => s.acknowledgeAlert);

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>
          Safety Alerts & Advisories
        </Text>

        {advisories.length > 0 && (
          <View style={{ gap: 8 }}>
            <Text style={[styles.sub, { color: colors.textPrimary }]}>
              Official Advisories
            </Text>
            {advisories.map((adv) => (
              <InfoCard key={adv.id} accentColor={colors.safetyBlue}>
                <Text style={{ color: colors.safetyBlue, fontWeight: '800', fontSize: 15 }}>
                  {adv.title}
                </Text>
                <Text style={{ color: colors.textPrimary, fontSize: 14 }}>
                  {adv.message}
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                  Action: {adv.recommendedAction}
                </Text>
              </InfoCard>
            ))}
          </View>
        )}

        <Text style={[styles.sub, { color: colors.textPrimary }]}>
          Triggered Zone & Route Warnings ({alerts.length})
        </Text>

        {alerts.length === 0 ? (
          <InfoCard>
            <Text style={{ color: colors.textSecondary, fontSize: 15 }}>
              No active warnings yet. Danger, wildlife, weather, and off-route alerts will appear here automatically during your trip.
            </Text>
          </InfoCard>
        ) : (
          alerts.map((alert) => {
            const accent =
              alert.severity === 'CRITICAL' || alert.severity === 'DANGER'
                ? colors.dangerRed
                : alert.severity === 'CAUTION'
                ? colors.cautionAmber
                : colors.safeGreen;

            return (
              <Pressable
                key={alert.id}
                onPress={() => router.push(`/alerts/${alert.id}`)}
                accessibilityRole="button"
              >
                <InfoCard accentColor={accent}>
                  <View style={styles.rowBetween}>
                    <Text style={{ color: accent, fontWeight: '800', fontSize: 13 }}>
                      {alert.severity} • {alert.category}
                      {alert.isSimulated ? ' • DEMO' : ''}
                    </Text>
                    <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                      {new Date(alert.timestamp).toLocaleTimeString()}
                    </Text>
                  </View>
                  <Text style={{ color: colors.textPrimary, fontWeight: '800', fontSize: 16 }}>
                    {alert.title}
                  </Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
                    {alert.explanation}
                  </Text>
                  <View style={styles.rowBetween}>
                    <Text style={{ color: colors.safetyBlue, fontWeight: '700', fontSize: 14 }}>
                      View Details & Actions →
                    </Text>
                    {!alert.acknowledged && (
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          void acknowledgeAlert(alert.id);
                        }}
                        style={[styles.ackChip, { backgroundColor: colors.forestPrimary }]}
                      >
                        <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 12 }}>
                          Acknowledge
                        </Text>
                      </Pressable>
                    )}
                  </View>
                </InfoCard>
              </Pressable>
            );
          })
        )}
      </ScrollView>
      <BottomNavBar />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { padding: SPACING.md, gap: 12, paddingBottom: 24 },
  title: { ...TYPOGRAPHY.hero },
  sub: { ...TYPOGRAPHY.subtitle },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  ackChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
});
