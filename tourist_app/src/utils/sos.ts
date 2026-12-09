import { APP_CONFIG } from '../constants/config';
import type {
  Coordinates,
  Geofence,
  SOSPayload,
  SignalStatus,
  TouristProfile,
  Trip,
} from '../types/models';
import { createConflictSafeId } from './ids';

export interface CreateSOSPayloadInput {
  profile: TouristProfile;
  activeTrip: Trip | null;
  currentLocation: Coordinates | null;
  lastKnownLocation: Coordinates | null;
  batteryLevel: number | null;
  signalStatus: SignalStatus;
  currentGeofence: Geofence | null;
  activeHazards: string[];
  touristMessage?: string;
  devicePlatform: string;
  isSimulated: boolean;
  deviceId?: string | null;
  nowIso?: string;
}

export function createSOSPayload(input: CreateSOSPayloadInput): SOSPayload {
  const emergencyContacts =
    input.activeTrip && input.activeTrip.emergencyContacts.length > 0
      ? input.activeTrip.emergencyContacts
      : [
          {
            id: 'primary-ec',
            name: input.profile.emergencyContactName,
            phoneNumber: input.profile.emergencyContactPhone,
            relationship: 'Primary Emergency Contact',
            isPrimary: true,
          },
          ...input.profile.extraEmergencyContacts,
        ];

  const effectiveCoord = input.currentLocation ?? input.lastKnownLocation;

  return {
    eventId: createConflictSafeId('sos'),
    schemaVersion: 1,
    deviceId: input.deviceId ?? undefined,
    touristId: input.profile.touristId,
    tripId: input.activeTrip?.id ?? null,
    currentLatitude: input.currentLocation?.latitude ?? null,
    currentLongitude: input.currentLocation?.longitude ?? null,
    lastKnownLatitude:
      input.lastKnownLocation?.latitude ?? effectiveCoord?.latitude ?? null,
    lastKnownLongitude:
      input.lastKnownLocation?.longitude ?? effectiveCoord?.longitude ?? null,
    gpsAccuracyMeters: effectiveCoord?.accuracyMeters ?? null,
    timestamp: input.nowIso ?? new Date().toISOString(),
    occurredAt: input.nowIso ?? new Date().toISOString(),
    batteryLevel: input.batteryLevel,
    signalStatus: input.signalStatus,
    currentRouteId: input.activeTrip?.routeId ?? null,
    currentRouteName: input.activeTrip?.routeSnapshot.trailName ?? null,
    currentGeofenceId: input.currentGeofence?.id ?? null,
    currentGeofenceName: input.currentGeofence?.name ?? null,
    activeHazards: input.activeHazards,
    emergencyContacts,
    touristMessage: input.touristMessage?.trim() || undefined,
    devicePlatform: input.devicePlatform,
    appVersion: APP_CONFIG.appVersion,
    isSimulated: input.isSimulated,
  };
}
