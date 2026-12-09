import { Platform } from 'react-native';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { APP_CONFIG } from '../../constants/config';
import type { Coordinates, PermissionState } from '../../types/models';
import { localSafetyDb } from '../storage/database';

type LocationListener = (coords: Coordinates) => void;
const backgroundListeners = new Set<LocationListener>();

if (Platform.OS !== 'web') {
  try {
    if (!TaskManager.isTaskDefined(APP_CONFIG.backgroundLocationTaskName)) {
      TaskManager.defineTask(APP_CONFIG.backgroundLocationTaskName, async ({ data, error }) => {
        if (error) return;
        const payload = data as { locations?: Location.LocationObject[] } | undefined;
        const latest = payload?.locations?.[payload.locations.length - 1];
        if (!latest) return;

        const coords: Coordinates = {
          latitude: latest.coords.latitude,
          longitude: latest.coords.longitude,
          altitudeMeters: latest.coords.altitude,
          accuracyMeters: latest.coords.accuracy,
          heading: latest.coords.heading,
          speedMps: latest.coords.speed,
          timestamp: new Date(latest.timestamp).toISOString(),
        };

        await localSafetyDb.saveLastKnownLocation(coords);
        backgroundListeners.forEach((cb) => cb(coords));
      });
    }
  } catch {
    // TaskManager may not be available in some test or web environments
  }
}

export function subscribeBackgroundLocations(listener: LocationListener): () => void {
  backgroundListeners.add(listener);
  return () => {
    backgroundListeners.delete(listener);
  };
}

function mapPermissionStatus(
  status: Location.PermissionStatus
): 'GRANTED' | 'DENIED' | 'UNDETERMINED' {
  if (status === Location.PermissionStatus.GRANTED) return 'GRANTED';
  if (status === Location.PermissionStatus.DENIED) return 'DENIED';
  return 'UNDETERMINED';
}

export async function getLocationPermissionsState(): Promise<
  Pick<PermissionState, 'foregroundLocation' | 'backgroundLocation'>
> {
  if (Platform.OS === 'web') {
    return {
      foregroundLocation: 'GRANTED',
      backgroundLocation: 'DENIED',
    };
  }
  try {
    const fg = await Location.getForegroundPermissionsAsync();
    const bg = await Location.getBackgroundPermissionsAsync();
    return {
      foregroundLocation: mapPermissionStatus(fg.status),
      backgroundLocation: mapPermissionStatus(bg.status),
    };
  } catch {
    return {
      foregroundLocation: 'UNDETERMINED',
      backgroundLocation: 'UNDETERMINED',
    };
  }
}

export async function requestForegroundLocationPermission(): Promise<'GRANTED' | 'DENIED'> {
  if (Platform.OS === 'web') {
    return 'GRANTED';
  }
  const { status } = await Location.requestForegroundPermissionsAsync();
  return status === Location.PermissionStatus.GRANTED ? 'GRANTED' : 'DENIED';
}

export async function requestBackgroundLocationPermission(): Promise<'GRANTED' | 'DENIED'> {
  if (Platform.OS === 'web') {
    return 'DENIED';
  }
  const fg = await Location.getForegroundPermissionsAsync();
  if (fg.status !== Location.PermissionStatus.GRANTED) {
    return 'DENIED';
  }
  const { status } = await Location.requestBackgroundPermissionsAsync();
  return status === Location.PermissionStatus.GRANTED ? 'GRANTED' : 'DENIED';
}

let foregroundSubscription: Location.LocationSubscription | null = null;

export async function getCurrentPositionSafe(): Promise<Coordinates | null> {
  try {
    if (Platform.OS === 'web') {
      return null;
    }
    const fg = await Location.getForegroundPermissionsAsync();
    if (fg.status !== Location.PermissionStatus.GRANTED) {
      return null;
    }
    const loc = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    const coords: Coordinates = {
      latitude: loc.coords.latitude,
      longitude: loc.coords.longitude,
      altitudeMeters: loc.coords.altitude,
      accuracyMeters: loc.coords.accuracy,
      heading: loc.coords.heading,
      speedMps: loc.coords.speed,
      timestamp: new Date(loc.timestamp).toISOString(),
    };
    await localSafetyDb.saveLastKnownLocation(coords);
    return coords;
  } catch {
    return null;
  }
}

export async function startActiveTripLocationTracking(
  onUpdate: (coords: Coordinates) => void
): Promise<{
  foregroundStarted: boolean;
  backgroundStarted: boolean;
  reason?: string;
}> {
  await stopActiveTripLocationTracking();

  if (Platform.OS === 'web') {
    return {
      foregroundStarted: false,
      backgroundStarted: false,
      reason: 'Use the trail simulator or device GPS on Android/iOS for live tracking.',
    };
  }

  const fg = await Location.getForegroundPermissionsAsync();
  if (fg.status !== Location.PermissionStatus.GRANTED) {
    return {
      foregroundStarted: false,
      backgroundStarted: false,
      reason: 'Foreground location permission is required to monitor active trips.',
    };
  }

  foregroundSubscription = await Location.watchPositionAsync(
    {
      accuracy: Location.Accuracy.High,
      timeInterval: 5000,
      distanceInterval: 8,
    },
    (loc) => {
      const coords: Coordinates = {
        latitude: loc.coords.latitude,
        longitude: loc.coords.longitude,
        altitudeMeters: loc.coords.altitude,
        accuracyMeters: loc.coords.accuracy,
        heading: loc.coords.heading,
        speedMps: loc.coords.speed,
        timestamp: new Date(loc.timestamp).toISOString(),
      };
      void localSafetyDb.saveLastKnownLocation(coords);
      onUpdate(coords);
    }
  );

  let backgroundStarted = false;
  try {
    const bg = await Location.getBackgroundPermissionsAsync();
    if (bg.status === Location.PermissionStatus.GRANTED) {
      const alreadyRunning = await Location.hasStartedLocationUpdatesAsync(
        APP_CONFIG.backgroundLocationTaskName
      );
      if (!alreadyRunning) {
        await Location.startLocationUpdatesAsync(APP_CONFIG.backgroundLocationTaskName, {
          accuracy: Location.Accuracy.Balanced,
          timeInterval: 15000,
          distanceInterval: 20,
          showsBackgroundLocationIndicator: true,
          foregroundService: {
            notificationTitle: 'TouristIQ Safety Monitoring Active',
            notificationBody:
              'Monitoring nearby danger zones and trail position for your active trip.',
            notificationColor: '#14532D',
          },
        });
      }
      backgroundStarted = true;
    }
  } catch {
    backgroundStarted = false;
  }

  return {
    foregroundStarted: true,
    backgroundStarted,
  };
}

export async function stopActiveTripLocationTracking(): Promise<void> {
  if (foregroundSubscription) {
    foregroundSubscription.remove();
    foregroundSubscription = null;
  }
  if (Platform.OS !== 'web') {
    try {
      const started = await Location.hasStartedLocationUpdatesAsync(
        APP_CONFIG.backgroundLocationTaskName
      );
      if (started) {
        await Location.stopLocationUpdatesAsync(APP_CONFIG.backgroundLocationTaskName);
      }
    } catch {
      // Ignore if TaskManager isn't active (e.g., Expo Go limitations)
    }
  }
}
