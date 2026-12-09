import { Linking, Platform } from 'react-native';
import * as SMS from 'expo-sms';
import type { SOSPayload } from '../../types/models';

export async function callEmergencyNumber(
  phoneNumber: string
): Promise<{ launched: boolean; message: string }> {
  const sanitized = phoneNumber.replace(/[^+\d]/g, '');
  if (!sanitized) {
    return { launched: false, message: 'No valid phone number configured.' };
  }
  if (Platform.OS === 'web') {
    return {
      launched: false,
      message: `Dial ${sanitized} from your mobile phone (web preview cannot place phone calls).`,
    };
  }
  const url = `tel:${sanitized}`;
  try {
    const supported = await Linking.canOpenURL(url);
    if (!supported) {
      return {
        launched: false,
        message: `Phone dialing is not supported on this device. Dial ${sanitized} manually.`,
      };
    }
    await Linking.openURL(url);
    return { launched: true, message: `Opening phone dialer for ${sanitized}.` };
  } catch {
    return {
      launched: false,
      message: `Could not open dialer. Please dial ${sanitized} directly.`,
    };
  }
}

export function formatEmergencySmsBody(payload: SOSPayload): string {
  const lat = payload.currentLatitude ?? payload.lastKnownLatitude;
  const lng = payload.currentLongitude ?? payload.lastKnownLongitude;
  const coordsText =
    lat != null && lng != null ? `${lat.toFixed(5)}, ${lng.toFixed(5)}` : 'Unavailable';

  return [
    `EMERGENCY SOS (${payload.isSimulated ? 'SIMULATED TEST' : 'TouristIQ'})`,
    `Tourist ID: ${payload.touristId}`,
    `Coords: ${coordsText}`,
    `Route: ${payload.currentRouteName ?? 'Off-route / Unknown'}`,
    `Zone: ${payload.currentGeofenceName ?? 'Outside marked zones'}`,
    payload.batteryLevel != null
      ? `Battery: ${Math.round(payload.batteryLevel * 100)}%`
      : null,
    payload.touristMessage ? `Note: ${payload.touristMessage}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

export async function openEmergencySmsComposer(
  recipients: string[],
  payload: SOSPayload
): Promise<{ opened: boolean; message: string }> {
  const validRecipients = recipients.map((r) => r.replace(/[^+\d]/g, '')).filter(Boolean);
  if (validRecipients.length === 0) {
    return { opened: false, message: 'No emergency contact phone numbers available.' };
  }
  if (Platform.OS === 'web') {
    return {
      opened: false,
      message: 'SMS composer is available on Android and iOS devices.',
    };
  }
  try {
    const isAvailable = await SMS.isAvailableAsync();
    if (!isAvailable) {
      return {
        opened: false,
        message: 'SMS messaging is not available on this device.',
      };
    }
    const result = await SMS.sendSMSAsync(validRecipients, formatEmergencySmsBody(payload));
    return {
      opened: result.result !== 'cancelled',
      message:
        result.result === 'sent'
          ? 'Emergency SMS handed to device messaging app.'
          : result.result === 'cancelled'
          ? 'SMS composer closed before sending.'
          : 'SMS composer opened.',
    };
  } catch {
    return {
      opened: false,
      message: 'Unable to open SMS composer on this device.',
    };
  }
}
