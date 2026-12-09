import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from '../i18n';
import { useAppStore } from '../store/useAppStore';
import { RADII, SPACING } from '../theme/tokens';

export function DangerAlertModal() {
  const activeModalAlert = useAppStore((s) => s.activeModalAlert);
  const acknowledgeAlert = useAppStore((s) => s.acknowledgeAlert);
  const dismissModalAlert = useAppStore((s) => s.dismissModalAlert);
  const router = useRouter();
  const { t } = useTranslation();

  if (!activeModalAlert) return null;

  const isCritical =
    activeModalAlert.severity === 'CRITICAL' ||
    activeModalAlert.severity === 'DANGER';

  const bgColor = isCritical ? '#991B1B' : '#B45309';

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      onRequestClose={dismissModalAlert}
    >
      <View style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: bgColor }]}>
          <View style={styles.topRow}>
            <Ionicons name="warning" size={32} color="#FFFFFF" />
            <View style={styles.badges}>
              <Text style={styles.severityPill}>
                {activeModalAlert.severity} • {activeModalAlert.category}
              </Text>
              {activeModalAlert.isSimulated && (
                <Text style={styles.simTag}>SIMULATED DEMO ALERT</Text>
              )}
            </View>
          </View>

          <Text style={styles.title}>{activeModalAlert.title}</Text>
          <Text style={styles.zoneMeta}>
            Zone: {activeModalAlert.zoneName} •{' '}
            {new Date(activeModalAlert.timestamp).toLocaleTimeString()}
          </Text>

          <View style={styles.box}>
            <Text style={styles.boxLabel}>What is happening</Text>
            <Text style={styles.boxText}>{activeModalAlert.explanation}</Text>
          </View>

          <View style={styles.box}>
            <Text style={styles.boxLabel}>Recommended action</Text>
            <Text style={styles.boxText}>{activeModalAlert.recommendedAction}</Text>
          </View>

          <View style={styles.actions}>
            {activeModalAlert.navigateToSafeRouteAvailable && (
              <Pressable
                onPress={() => {
                  void acknowledgeAlert(activeModalAlert.id);
                  router.push('/map');
                }}
                accessibilityRole="button"
                style={styles.safeRouteBtn}
              >
                <Ionicons name="navigate" size={20} color="#0F172A" />
                <Text style={styles.safeRouteText}>
                  Navigate Back to Safe Route
                </Text>
              </Pressable>
            )}

            <Pressable
              onPress={() => void acknowledgeAlert(activeModalAlert.id)}
              accessibilityRole="button"
              style={styles.ackBtn}
            >
              <Text style={styles.ackText}>{t.common.acknowledge}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'center',
    padding: SPACING.md,
  },
  card: {
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    gap: 12,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  badges: {
    flex: 1,
    gap: 4,
  },
  severityPill: {
    color: '#FEF2F2',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  simTag: {
    alignSelf: 'flex-start',
    backgroundColor: '#E0E7FF',
    color: '#1E1B4B',
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '900',
    lineHeight: 28,
  },
  zoneMeta: {
    color: '#FEE2E2',
    fontSize: 13,
    fontWeight: '600',
  },
  box: {
    backgroundColor: 'rgba(0,0,0,0.28)',
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 4,
  },
  boxLabel: {
    color: '#FDE68A',
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  boxText: {
    color: '#FFFFFF',
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
  },
  actions: {
    gap: 10,
    marginTop: 6,
  },
  safeRouteBtn: {
    backgroundColor: '#FFFFFF',
    minHeight: 52,
    borderRadius: RADII.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
  },
  safeRouteText: {
    color: '#0F172A',
    fontSize: 16,
    fontWeight: '800',
  },
  ackBtn: {
    backgroundColor: '#0F172A',
    minHeight: 52,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#FFFFFF',
  },
  ackText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
});
