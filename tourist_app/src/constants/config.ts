import Constants from 'expo-constants';
import type { LocalEmergencyNumbers } from '../types/models';

const extra = (Constants.expoConfig?.extra ?? {}) as {
  apiBaseUrl?: string;
  wsBaseUrl?: string;
  demoMode?: boolean;
};

export const APP_CONFIG = {
  appName: 'TouristIQ Tourist',
  appVersion: Constants.expoConfig?.version ?? '1.0.0',
  apiBaseUrl:
    process.env.EXPO_PUBLIC_API_BASE_URL ??
    extra.apiBaseUrl ??
    'http://localhost:8000',
  wsBaseUrl:
    process.env.EXPO_PUBLIC_WS_BASE_URL ??
    extra.wsBaseUrl ??
    'ws://localhost:8000',
  defaultDemoMode:
    (process.env.EXPO_PUBLIC_DEMO_MODE ?? String(extra.demoMode ?? 'false')) ===
    'true',
  requestTimeoutMs: 8000,
  routeDeviationCautionMeters: 80,
  routeDeviationDangerMeters: 200,
  weakGpsAccuracyMeters: 50,
  lowBatteryThreshold: 0.2,
  alertCooldownMs: 120_000,
  maxClockSkewMs: 10 * 60 * 1000,
  sosCountdownSeconds: 5,
  backoffScheduleMs: [2_000, 5_000, 15_000, 30_000, 60_000, 120_000],
  backgroundLocationTaskName: 'TOURISTIQ_BACKGROUND_LOCATION_TASK',
};

export const DEFAULT_LOCAL_EMERGENCY_NUMBERS: LocalEmergencyNumbers = {
  nationalEmergency: '112',
  medicalAmbulance: '108',
  forestAndWildlifeHelpline: '1926',
  touristPoliceHelpline: '1363',
};
