import React, { useEffect, useState } from 'react';
import {
  BackHandler,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { InfoCard } from '../../src/components/InfoCard';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { APP_CONFIG } from '../../src/constants/config';
import { useTranslation } from '../../src/i18n';
import {
  callEmergencyNumber,
  openEmergencySmsComposer,
} from '../../src/services/emergency/deviceActions';
import { triggerSeverityVibration } from '../../src/services/notifications/alertFeedbackService';
import { useAppStore } from '../../src/store/useAppStore';
import { useAppTheme } from '../../src/theme/ThemeContext';
import { RADII, SPACING, TYPOGRAPHY } from '../../src/theme/tokens';
import type { Incident } from '../../src/types/models';

export default function SOSScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { t } = useTranslation();

  const triggerSOS = useAppStore((s) => s.triggerSOS);
  const retrySyncNow = useAppStore((s) => s.retrySyncNow);
  const profile = useAppStore((s) => s.profile);
  const localEmergencyNumbers = useAppStore((s) => s.localEmergencyNumbers);
  const lastKnownLocation = useAppStore((s) => s.lastKnownLocation);
  const currentLocation = useAppStore((s) => s.currentLocation);
  const incidents = useAppStore((s) => s.incidents);
  const isDemoMode = useAppStore((s) => s.isDemoMode);

  const [countdown, setCountdown] = useState(APP_CONFIG.sosCountdownSeconds);
  const [message, setMessage] = useState('');
  const [sentEventId, setSentEventId] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const sentIncident: Incident | undefined = sentEventId
    ? incidents.find((i) => i.eventId === sentEventId)
    : undefined;

  // Prevent accidental hardware back press while SOS countdown is running
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!sentEventId) {
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [sentEventId]);

  useEffect(() => {
    if (sentEventId || sending) return;
    void triggerSeverityVibration('DANGER');

    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          void handleConfirmSend();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sentEventId]);

  const handleConfirmSend = async () => {
    if (sending || sentEventId) return;
    setSending(true);
    try {
      const incident = await triggerSOS(message);
      setSentEventId(incident.eventId);
    } finally {
      setSending(false);
    }
  };

  const handleCall = async (num: string) => {
    const res = await callEmergencyNumber(num);
    setActionFeedback(res.message);
  };

  const handleSms = async () => {
    if (!sentIncident || sentIncident.incidentType !== 'SOS') return;
    const recipients = sentIncident.payload.emergencyContacts.map((c) => c.phoneNumber);
    const res = await openEmergencySmsComposer(recipients, sentIncident.payload);
    setActionFeedback(res.message);
  };

  const coords = currentLocation ?? lastKnownLocation;

  if (!sentIncident) {
    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: '#7F1D1D' }}
        contentContainerStyle={styles.confirmContainer}
      >
        <View style={styles.sosHeader}>
          <Ionicons name="warning" size={44} color="#FFFFFF" />
          <Text style={styles.confirmTitle}>{t.sos.confirmTitle}</Text>
          <View style={styles.countdownCircle}>
            <Text style={styles.countdownNumber}>{countdown}</Text>
          </View>
          <Text style={styles.countdownSub}>
            {t.sos.countdownSubtitle.replace('{seconds}', String(countdown))}
          </Text>
        </View>

        {isDemoMode && (
          <View style={styles.demoNotice}>
            <Text style={styles.demoNoticeText}>
              DEMO MODE: This SOS will create a simulated local incident and will NOT dispatch real rescue teams.
            </Text>
          </View>
        )}

        <View style={styles.whiteBox}>
          <Text style={styles.boxHeading}>What will happen</Text>
          <Text style={styles.boxBody}>{t.sos.whatWillHappen}</Text>
        </View>

        <TextInput
          value={message}
          onChangeText={setMessage}
          placeholder="Optional note (e.g. twisted ankle near waterfall, 2 people)"
          placeholderTextColor="#64748B"
          multiline
          style={styles.messageInput}
        />

        <View style={styles.whiteBox}>
          <Text style={styles.boxHeading}>Emergency Disclaimer</Text>
          <Text style={styles.boxBody}>{t.sos.disclaimer}</Text>
        </View>

        <PrimaryButton
          label={sending ? 'Recording SOS...' : t.sos.sendNow}
          variant="danger"
          disabled={sending}
          onPress={() => void handleConfirmSend()}
        />

        <PrimaryButton
          label={t.sos.cancelSos}
          variant="outline"
          style={{ backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' }}
          onPress={() => router.back()}
        />
      </ScrollView>
    );
  }

  const transmissionState = sentIncident.transmissionState;
  const backendConfirmed =
    !sentIncident.isSimulated &&
    (transmissionState === 'RECEIVED_BY_BACKEND' ||
      transmissionState === 'OFFICER_ASSIGNED');

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.sentContainer}
    >
      <InfoCard accentColor={colors.dangerRed}>
        <View style={styles.row}>
          <Ionicons name="radio" size={26} color={colors.dangerRed} />
          <Text style={[styles.sentTitle, { color: colors.dangerRed }]}>
            {sentIncident.isSimulated
              ? 'Simulated SOS Recorded (Demo)'
              : transmissionState === 'QUEUED_OFFLINE' ||
                transmissionState === 'FAILED_RETRYING'
              ? 'SOS Saved Offline — Retrying'
              : 'SOS Sent'}
          </Text>
        </View>

        <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 15 }}>
          Transmission Status: {transmissionState}
        </Text>
        <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
          Incident ID: {sentIncident.backendIncidentId ?? sentIncident.eventId}
        </Text>
        {sentIncident.incidentType === 'SOS' && sentIncident.assignedOfficerLabel && (
          <Text style={{ color: colors.forestPrimary, fontWeight: '800', fontSize: 15 }}>
            Assigned Responder: {sentIncident.assignedOfficerLabel}
          </Text>
        )}

        <Text style={{ color: colors.textPrimary, fontSize: 14, marginTop: 4 }}>
          {backendConfirmed
            ? 'Backend confirmed receipt of your SOS. Stay visible and conserve battery if safe to stay put.'
            : sentIncident.isSimulated
            ? 'Demo simulation complete. No real emergency alert was sent.'
            : 'Your SOS is saved locally on this device and will keep retrying until acknowledged by the TouristIQ server. Do not assume rescue is dispatched until confirmed or you reach 112/108.'}
        </Text>
      </InfoCard>

      <InfoCard>
        <Text style={{ color: colors.textPrimary, fontWeight: '800', fontSize: 16 }}>
          Last Known Coordinates
        </Text>
        <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '700' }}>
          {coords
            ? `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`
            : 'Waiting for GPS fix'}
        </Text>
        {coords?.accuracyMeters != null && (
          <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
            Accuracy ±{Math.round(coords.accuracyMeters)}m •{' '}
            {new Date(coords.timestamp).toLocaleTimeString()}
          </Text>
        )}
      </InfoCard>

      {(transmissionState === 'QUEUED_OFFLINE' ||
        transmissionState === 'FAILED_RETRYING') && (
        <PrimaryButton
          label="Retry Sending SOS Now"
          variant="blue"
          onPress={() => void retrySyncNow()}
        />
      )}

      <Text style={[styles.sectionHead, { color: colors.textPrimary }]}>
        Direct Contact & Emergency Services
      </Text>

      {profile?.emergencyContactPhone && (
        <PrimaryButton
          label={`Call ${profile.emergencyContactName} (${profile.emergencyContactPhone})`}
          variant="forest"
          onPress={() => void handleCall(profile.emergencyContactPhone)}
        />
      )}

      <PrimaryButton
        label="Open Emergency SMS with Coordinates"
        variant="amber"
        onPress={() => void handleSms()}
      />

      <View style={styles.twoCol}>
        <View style={{ flex: 1 }}>
          <PrimaryButton
            label={`Call ${localEmergencyNumbers.nationalEmergency} (ERSS)`}
            variant="danger"
            onPress={() => void handleCall(localEmergencyNumbers.nationalEmergency)}
          />
        </View>
        <View style={{ flex: 1 }}>
          <PrimaryButton
            label={`Call ${localEmergencyNumbers.medicalAmbulance} (Medical)`}
            variant="danger"
            onPress={() => void handleCall(localEmergencyNumbers.medicalAmbulance)}
          />
        </View>
      </View>

      {actionFeedback && (
        <InfoCard accentColor={colors.safetyBlue}>
          <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>
            {actionFeedback}
          </Text>
        </InfoCard>
      )}

      <PrimaryButton
        label="Return to Safety Screen"
        variant="outline"
        onPress={() => router.replace('/home')}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  confirmContainer: {
    padding: SPACING.lg,
    gap: 14,
    paddingBottom: 40,
  },
  sosHeader: {
    alignItems: 'center',
    gap: 8,
  },
  confirmTitle: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '900',
    textAlign: 'center',
  },
  countdownCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    backgroundColor: '#991B1B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  countdownNumber: {
    color: '#FFFFFF',
    fontSize: 38,
    fontWeight: '900',
  },
  countdownSub: {
    color: '#FEE2E2',
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  demoNotice: {
    backgroundColor: '#E0E7FF',
    borderRadius: RADII.sm,
    padding: 10,
  },
  demoNoticeText: {
    color: '#1E1B4B',
    fontWeight: '800',
    fontSize: 13,
    textAlign: 'center',
  },
  whiteBox: {
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 4,
  },
  boxHeading: {
    color: '#7F1D1D',
    fontSize: 13,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  boxBody: {
    color: '#0F172A',
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '500',
  },
  messageInput: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADII.md,
    padding: 12,
    minHeight: 72,
    fontSize: 16,
    color: '#0F172A',
  },
  sentContainer: {
    padding: SPACING.md,
    gap: 14,
    paddingBottom: 40,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sentTitle: {
    ...TYPOGRAPHY.title,
    flex: 1,
  },
  sectionHead: {
    ...TYPOGRAPHY.subtitle,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
});
