import { Platform, Vibration } from 'react-native';
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import * as Speech from 'expo-speech';
import type { AlertSeverity, SafetyAlert } from '../../types/models';

if (Platform.OS !== 'web') {
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });
  } catch {
    // Ignore in unsupported environments
  }
}

export async function requestNotificationPermission(): Promise<'GRANTED' | 'DENIED'> {
  if (Platform.OS === 'web') return 'DENIED';
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return 'GRANTED';
    const next = await Notifications.requestPermissionsAsync();
    return next.granted ? 'GRANTED' : 'DENIED';
  } catch {
    return 'DENIED';
  }
}

export async function getNotificationPermissionState(): Promise<
  'GRANTED' | 'DENIED' | 'UNDETERMINED'
> {
  if (Platform.OS === 'web') return 'DENIED';
  try {
    const res = await Notifications.getPermissionsAsync();
    if (res.granted) return 'GRANTED';
    if (res.canAskAgain) return 'UNDETERMINED';
    return 'DENIED';
  } catch {
    return 'UNDETERMINED';
  }
}

export async function triggerAlertFeedback(
  alert: SafetyAlert,
  enableAudio: boolean = true
): Promise<void> {
  await triggerSeverityVibration(alert.severity);

  if (Platform.OS !== 'web') {
    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: alert.title,
          body: `${alert.explanation} ${alert.recommendedAction}`,
          sound: alert.severity === 'DANGER' || alert.severity === 'CRITICAL',
          priority:
            alert.severity === 'CRITICAL'
              ? Notifications.AndroidNotificationPriority.MAX
              : Notifications.AndroidNotificationPriority.HIGH,
        },
        trigger: null,
      });
    } catch {
      // Notification permissions might be denied; vibration and in-app banner still fire
    }

    if (
      enableAudio &&
      (alert.severity === 'DANGER' || alert.severity === 'CRITICAL')
    ) {
      try {
        Speech.stop();
        Speech.speak(`${alert.title}. ${alert.recommendedAction}`, {
          rate: 0.95,
          pitch: 1.0,
        });
      } catch {
        // Ignore TTS failures
      }
    }
  }
}

export async function triggerSeverityVibration(severity: AlertSeverity): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    if (severity === 'CRITICAL' || severity === 'DANGER') {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Vibration.vibrate([0, 400, 180, 400, 180, 500]);
    } else if (severity === 'CAUTION') {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      Vibration.vibrate([0, 220, 120, 220]);
    } else {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  } catch {
    // Ignore haptic failures on simulators
  }
}
