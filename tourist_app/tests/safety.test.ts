import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  secureStoreMock,
  startLocationUpdatesMock,
  stopLocationUpdatesMock,
  watchPositionMock,
  permState,
  bgState,
} = vi.hoisted(() => {
  const bgState = { running: false };
  return {
    secureStoreMock: new Map<string, string>(),
    startLocationUpdatesMock: vi.fn(async () => {
      bgState.running = true;
    }),
    stopLocationUpdatesMock: vi.fn(async () => {
      bgState.running = false;
    }),
    watchPositionMock: vi.fn(async () => ({ remove: vi.fn() })),
    permState: {
      foreground: 'granted' as 'granted' | 'denied',
      background: 'granted' as 'granted' | 'denied',
    },
    bgState,
  };
});

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
  Vibration: { vibrate: vi.fn() },
  Linking: { canOpenURL: vi.fn(async () => true), openURL: vi.fn(async () => undefined) },
  AppState: { addEventListener: vi.fn(() => ({ remove: vi.fn() })) },
}));

vi.mock('expo-constants', () => ({
  default: {
    expoConfig: {
      version: '1.0.0',
      extra: { apiBaseUrl: 'http://localhost:8000', wsBaseUrl: 'ws://localhost:8000', demoMode: true },
    },
  },
}));

vi.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
  setItemAsync: vi.fn(async (k: string, v: string) => {
    secureStoreMock.set(k, v);
  }),
  getItemAsync: vi.fn(async (k: string) => secureStoreMock.get(k) ?? null),
  deleteItemAsync: vi.fn(async (k: string) => {
    secureStoreMock.delete(k);
  }),
}));

vi.mock('expo-location', () => ({
  PermissionStatus: { GRANTED: 'granted', DENIED: 'denied', UNDETERMINED: 'undetermined' },
  Accuracy: { Balanced: 3, High: 4 },
  getForegroundPermissionsAsync: vi.fn(async () => ({ status: permState.foreground })),
  getBackgroundPermissionsAsync: vi.fn(async () => ({ status: permState.background })),
  requestForegroundPermissionsAsync: vi.fn(async () => ({ status: permState.foreground })),
  requestBackgroundPermissionsAsync: vi.fn(async () => ({ status: permState.background })),
  getCurrentPositionAsync: vi.fn(async () => ({
    coords: { latitude: 19.3924, longitude: 73.7675, accuracy: 10, altitude: 900, heading: 0, speed: 0 },
    timestamp: Date.now(),
  })),
  watchPositionAsync: watchPositionMock,
  hasStartedLocationUpdatesAsync: vi.fn(async () => bgState.running),
  startLocationUpdatesAsync: startLocationUpdatesMock,
  stopLocationUpdatesAsync: stopLocationUpdatesMock,
}));

vi.mock('expo-task-manager', () => ({
  isTaskDefined: vi.fn(() => true),
  defineTask: vi.fn(),
}));

vi.mock('expo-notifications', () => ({
  AndroidNotificationPriority: { MAX: 'max', HIGH: 'high' },
  setNotificationHandler: vi.fn(),
  getPermissionsAsync: vi.fn(async () => ({ granted: true, canAskAgain: true })),
  requestPermissionsAsync: vi.fn(async () => ({ granted: true })),
  scheduleNotificationAsync: vi.fn(async () => 'notif-1'),
}));

vi.mock('expo-haptics', () => ({
  NotificationFeedbackType: { Error: 'error', Warning: 'warning' },
  ImpactFeedbackStyle: { Light: 'light' },
  notificationAsync: vi.fn(async () => undefined),
  impactAsync: vi.fn(async () => undefined),
}));

vi.mock('expo-speech', () => ({
  stop: vi.fn(),
  speak: vi.fn(),
}));

vi.mock('expo-network', () => ({
  NetworkStateType: { CELLULAR: 'CELLULAR', WIFI: 'WIFI' },
  getNetworkStateAsync: vi.fn(async () => ({ isConnected: true, isInternetReachable: true, type: 'WIFI' })),
}));

vi.mock('expo-battery', () => ({
  getBatteryLevelAsync: vi.fn(async () => 0.72),
  isLowPowerModeEnabledAsync: vi.fn(async () => false),
}));

vi.mock('expo-sms', () => ({
  isAvailableAsync: vi.fn(async () => true),
  sendSMSAsync: vi.fn(async () => ({ result: 'sent' })),
}));

import { TouristBackendAdapter } from '../src/api/adapter';
import { ApiClientError, TouristApiClient } from '../src/api/client';
import { DEMO_GEOFENCES, DEMO_ROUTES } from '../src/constants/demoData';
import { evaluateTouristPosition } from '../src/features/safety/safetyMonitor';
import { InMemorySafetyDatabase, localSafetyDb } from '../src/services/storage/database';
import { processOfflineSyncQueue } from '../src/services/sync/offlineSyncService';
import { useAppStore } from '../src/store/useAppStore';
import type { Coordinates, TouristProfile, Trip } from '../src/types/models';
import { evaluateGeofenceHit, isPointInPolygon } from '../src/utils/geo';
import { createSOSPayload } from '../src/utils/sos';
import { validateOnboardingForm } from '../src/utils/validation';

const sampleProfile: TouristProfile = {
  touristId: 'TRQ-900111',
  fullName: 'Aarav Deshmukh',
  age: 29,
  nationality: 'India',
  phoneNumber: '+919820012345',
  emergencyContactName: 'Meera Deshmukh',
  emergencyContactPhone: '+919820054321',
  extraEmergencyContacts: [],
  medicalNotes: 'None',
  bloodGroup: 'O+',
  preferredLanguage: 'en',
  consentLocationMonitoring: true,
  consentEmergencyDataSharing: true,
  consentTimestamp: '2026-11-25T08:00:00Z',
  createdAt: '2026-11-25T08:00:00Z',
  updatedAt: '2026-11-25T08:00:00Z',
};

const sampleTrip: Trip = {
  id: 'trip-test-1',
  touristId: sampleProfile.touristId,
  destinationName: DEMO_ROUTES[0].destinationName,
  routeId: DEMO_ROUTES[0].id,
  routeSnapshot: DEMO_ROUTES[0],
  plannedReturnTime: '17:30',
  companions: [],
  emergencyContacts: [
    {
      id: 'ec-1',
      name: 'Meera Deshmukh',
      phoneNumber: '+919820054321',
      relationship: 'Family',
      isPrimary: true,
    },
  ],
  safetyBriefingAccepted: true,
  status: 'ACTIVE',
  startedAt: '2026-11-25T08:10:00Z',
  isSimulated: true,
};

describe('TouristIQ Critical Safety Suite', () => {
  beforeEach(async () => {
    secureStoreMock.clear();
    permState.foreground = 'granted';
    permState.background = 'granted';
    startLocationUpdatesMock.mockClear();
    stopLocationUpdatesMock.mockClear();
    watchPositionMock.mockClear();
    await localSafetyDb.clearAllUserData();
    useAppStore.setState({
      hydrated: true,
      isDemoMode: true,
      onboardingCompleted: false,
      authSession: null,
      profile: null,
      activeTrip: null,
      alerts: [],
      incidents: [],
      pendingSyncItems: [],
      cooldownMap: {},
      isOnline: true,
      signalStatus: 'STRONG',
      errorAction: null,
    });
  });

  it('1. Detects circle and polygon geofences accurately', () => {
    const cliffZone = DEMO_GEOFENCES.find((g) => g.id === 'gf-konkan-cliff-danger')!;
    const restrictedPoly = DEMO_GEOFENCES.find((g) => g.id === 'gf-core-forest-restricted')!;

    expect(evaluateGeofenceHit({ latitude: 19.3842, longitude: 73.7795 }, cliffZone)).toBe('INSIDE');
    expect(evaluateGeofenceHit({ latitude: 19.3924, longitude: 73.7675 }, cliffZone)).toBe('OUTSIDE');

    expect(
      isPointInPolygon({ latitude: 19.3925, longitude: 73.7795 }, restrictedPoly.polygon!)
    ).toBe(true);
    expect(
      evaluateGeofenceHit({ latitude: 19.3925, longitude: 73.7795 }, restrictedPoly)
    ).toBe('INSIDE');
  });

  it('2. Triggers route deviation warning when drifting >= 80m off planned trail', () => {
    const offRouteCoords: Coordinates = {
      latitude: 19.387,
      longitude: 73.766,
      accuracyMeters: 12,
      timestamp: '2026-11-25T09:00:00Z',
    };
    const res = evaluateTouristPosition({
      touristId: sampleProfile.touristId,
      trip: sampleTrip,
      coordinates: offRouteCoords,
      geofences: DEMO_GEOFENCES,
      signalStatus: 'STRONG',
      batteryLevel: 0.8,
      hasActiveSos: false,
      cooldownMap: {},
      previousGeofenceId: null,
      nowMs: 1_000_000,
    });

    expect(res.distanceFromRouteMeters).toBeGreaterThan(200);
    expect(res.emittedAlerts.some((a) => a.kind === 'ROUTE_DEVIATION')).toBe(true);
    expect(res.riskLevel).toBe('HIGH_RISK');
  });

  it('3. Emits critical DANGER warning inside cliff danger zone', () => {
    const res = evaluateTouristPosition({
      touristId: sampleProfile.touristId,
      trip: sampleTrip,
      coordinates: { latitude: 19.3842, longitude: 73.7795, accuracyMeters: 8, timestamp: '2026-11-25T09:00:00Z' },
      geofences: DEMO_GEOFENCES,
      signalStatus: 'STRONG',
      batteryLevel: 0.8,
      hasActiveSos: false,
      cooldownMap: {},
      previousGeofenceId: null,
      nowMs: 1_000_000,
    });

    const dangerAlert = res.emittedAlerts.find((a) => a.category === 'DANGER');
    expect(dangerAlert).toBeDefined();
    expect(dangerAlert?.severity).toBe('CRITICAL');
    expect(res.riskLevel).toBe('CRITICAL');
  });

  it('4. Emits prohibited-entry warning inside RESTRICTED zone', () => {
    const res = evaluateTouristPosition({
      touristId: sampleProfile.touristId,
      trip: sampleTrip,
      coordinates: { latitude: 19.3925, longitude: 73.7795, accuracyMeters: 10, timestamp: '2026-11-25T09:00:00Z' },
      geofences: DEMO_GEOFENCES,
      signalStatus: 'STRONG',
      batteryLevel: 0.8,
      hasActiveSos: false,
      cooldownMap: {},
      previousGeofenceId: null,
      nowMs: 1_000_000,
    });

    const restrictedAlert = res.emittedAlerts.find((a) => a.category === 'RESTRICTED');
    expect(restrictedAlert).toBeDefined();
    expect(restrictedAlert?.explanation.toLowerCase()).toContain('prohibited');
  });

  it('5. Emits wildlife and tiger-prone warnings with safety instructions', () => {
    const wildlifeRes = evaluateTouristPosition({
      touristId: sampleProfile.touristId,
      trip: sampleTrip,
      coordinates: { latitude: 19.3861, longitude: 73.7712, accuracyMeters: 10, timestamp: '2026-11-25T09:00:00Z' },
      geofences: DEMO_GEOFENCES,
      signalStatus: 'STRONG',
      batteryLevel: 0.8,
      hasActiveSos: false,
      cooldownMap: {},
      previousGeofenceId: null,
      nowMs: 1_000_000,
    });
    expect(wildlifeRes.emittedAlerts.some((a) => a.category === 'WILDLIFE')).toBe(true);

    const tigerRes = evaluateTouristPosition({
      touristId: sampleProfile.touristId,
      trip: sampleTrip,
      coordinates: { latitude: 20.2235, longitude: 79.3555, accuracyMeters: 10, timestamp: '2026-11-25T09:00:00Z' },
      geofences: DEMO_GEOFENCES,
      signalStatus: 'STRONG',
      batteryLevel: 0.8,
      hasActiveSos: false,
      cooldownMap: {},
      previousGeofenceId: null,
      nowMs: 1_000_000,
    });
    const tigerAlert = tigerRes.emittedAlerts.find((a) => a.category === 'TIGER_PRONE');
    expect(tigerAlert).toBeDefined();
    expect(tigerAlert?.severity).toBe('CRITICAL');
  });

  it('6. Suppresses duplicate alerts within the cooldown window', () => {
    const coords: Coordinates = { latitude: 19.3842, longitude: 73.7795, accuracyMeters: 8, timestamp: '2026-11-25T09:00:00Z' };
    const first = evaluateTouristPosition({
      touristId: sampleProfile.touristId,
      trip: sampleTrip,
      coordinates: coords,
      geofences: DEMO_GEOFENCES,
      signalStatus: 'STRONG',
      batteryLevel: 0.8,
      hasActiveSos: false,
      cooldownMap: {},
      previousGeofenceId: null,
      nowMs: 1_000_000,
    });
    expect(first.emittedAlerts.length).toBeGreaterThan(0);

    const second = evaluateTouristPosition({
      touristId: sampleProfile.touristId,
      trip: sampleTrip,
      coordinates: coords,
      geofences: DEMO_GEOFENCES,
      signalStatus: 'STRONG',
      batteryLevel: 0.8,
      hasActiveSos: false,
      cooldownMap: first.updatedCooldownMap,
      previousGeofenceId: first.currentGeofence?.id ?? null,
      nowMs: 1_015_000, // 15s later (< 120s cooldown)
    });
    expect(second.emittedAlerts.filter((a) => a.category === 'DANGER')).toHaveLength(0);
  });

  it('7. Builds complete SOS payload with fallback last known location', () => {
    const payload = createSOSPayload({
      profile: sampleProfile,
      activeTrip: sampleTrip,
      currentLocation: null,
      lastKnownLocation: { latitude: 19.3886, longitude: 73.7731, accuracyMeters: 15, timestamp: '2026-11-25T09:05:00Z' },
      batteryLevel: 0.35,
      signalStatus: 'OFFLINE',
      currentGeofence: DEMO_GEOFENCES[2],
      activeHazards: ['Cliff Edge'],
      touristMessage: 'Injured ankle',
      devicePlatform: 'android',
      isSimulated: false,
    });

    expect(payload.touristId).toBe('TRQ-900111');
    expect(payload.currentLatitude).toBeNull();
    expect(payload.lastKnownLatitude).toBe(19.3886);
    expect(payload.signalStatus).toBe('OFFLINE');
    expect(payload.emergencyContacts.length).toBeGreaterThan(0);
    expect(payload.touristMessage).toBe('Injured ankle');
  });

  it('8 & 9. Persists SOS offline and retries with exponential backoff until acknowledged', async () => {
    const db = new InMemorySafetyDatabase();
    const client = new TouristApiClient('http://localhost:8000', {
      getToken: () => 'tok',
      onUnauthorized: vi.fn(),
    });
    const adapter = new TouristBackendAdapter(client, false);

    // Fail first attempt
    const submitSpy = vi.spyOn(adapter, 'submitSOS').mockRejectedValueOnce(new Error('No network'));

    const payload = createSOSPayload({
      profile: sampleProfile,
      activeTrip: sampleTrip,
      currentLocation: { latitude: 19.3886, longitude: 73.7731, accuracyMeters: 10, timestamp: '2026-11-25T09:05:00Z' },
      lastKnownLocation: null,
      batteryLevel: 0.4,
      signalStatus: 'OFFLINE',
      currentGeofence: null,
      activeHazards: [],
      devicePlatform: 'android',
      isSimulated: false,
    });

    await db.enqueueSyncItem({
      id: 'q-sos-1',
      eventId: payload.eventId,
      kind: 'SOS',
      payload,
      attempts: 0,
      nextRetryAt: 1000,
      createdAt: payload.timestamp,
      acked: false,
    });

    // Offline attempt does not drop SOS
    const offlineSummary = await processOfflineSyncQueue(db, adapter, false, 2000);
    expect(offlineSummary.processedCount).toBe(0);
    expect((await db.getPendingSyncItems()).length).toBe(1);

    // Online attempt fails -> schedules exponential backoff retry
    const failedAttempt = await processOfflineSyncQueue(db, adapter, true, 2000);
    expect(failedAttempt.failedEventIds).toContain(payload.eventId);
    const queuedAfterFail = (await db.getPendingSyncItems())[0];
    expect(queuedAfterFail.attempts).toBe(1);
    expect(queuedAfterFail.nextRetryAt).toBeGreaterThan(2000);

    // Subsequent retry succeeds and marks SOS acknowledged
    submitSpy.mockResolvedValueOnce({
      accepted: true,
      incidentId: 'INC-7788',
      transmissionStatus: 'RECEIVED_BY_BACKEND',
      isSimulated: false,
      serverTimestamp: '2026-11-25T09:07:00Z',
    });

    const successAttempt = await processOfflineSyncQueue(
      db,
      adapter,
      true,
      queuedAfterFail.nextRetryAt + 1
    );
    expect(successAttempt.ackedEventIds).toContain(payload.eventId);
    expect(await db.getPendingSyncItems()).toHaveLength(0);
  });

  it('10. Retains a bounded reverse breadcrumb trail locally', async () => {
    const db = new InMemorySafetyDatabase();
    await db.appendBreadcrumb('trip-1', {
      latitude: 19.38,
      longitude: 73.77,
      timestamp: '2026-11-25T09:00:00.000Z',
    });
    await db.appendBreadcrumb('trip-1', {
      latitude: 19.381,
      longitude: 73.771,
      timestamp: '2026-11-25T09:01:00.000Z',
    });
    await db.appendBreadcrumb('trip-1', {
      latitude: 19.382,
      longitude: 73.772,
      timestamp: '2026-11-25T09:02:00.000Z',
    });
    const trail = await db.getBreadcrumbs('trip-1');
    expect(trail).toHaveLength(3);
    expect([...trail].reverse()[0].latitude).toBe(19.382);
    await db.clearBreadcrumbs('trip-1');
    expect(await db.getBreadcrumbs('trip-1')).toHaveLength(0);
  });

  it('10. Handles Safe check-in and Lost guidance requests', async () => {
    await useAppStore.getState().completeOnboarding({
      fullName: sampleProfile.fullName,
      age: sampleProfile.age,
      nationality: sampleProfile.nationality,
      phoneNumber: sampleProfile.phoneNumber,
      emergencyContactName: sampleProfile.emergencyContactName,
      emergencyContactPhone: sampleProfile.emergencyContactPhone,
      extraEmergencyContacts: [],
      medicalNotes: 'None',
      preferredLanguage: 'en',
      consentLocationMonitoring: true,
      consentEmergencyDataSharing: true,
      consentTimestamp: new Date().toISOString(),
    });

    await useAppStore.getState().submitSafeCheckIn();
    expect(useAppStore.getState().inactivityWarningResetAt).not.toBeNull();

    const lostIncident = await useAppStore.getState().submitGuidanceRequest({
      requestType: 'LOST',
      message: 'Foggy ridge, cannot see cairns',
    });
    expect(lostIncident.incidentType).toBe('LOST');
    expect(lostIncident.transmissionState).toBe('RECEIVED_BY_BACKEND');
  });

  it('11. Handles permission denial with actionable recovery state', async () => {
    permState.foreground = 'denied';
    permState.background = 'denied';

    const perms = await useAppStore.getState().requestPermissions(true);
    expect(perms.foregroundLocation).toBe('DENIED');
    expect(useAppStore.getState().errorAction?.code).toBe('GPS_PERMISSION_DENIED');
  });

  it('12. Starts and stops background location tracking strictly with active trip', async () => {
    await useAppStore.getState().completeOnboarding({
      fullName: sampleProfile.fullName,
      age: sampleProfile.age,
      nationality: sampleProfile.nationality,
      phoneNumber: sampleProfile.phoneNumber,
      emergencyContactName: sampleProfile.emergencyContactName,
      emergencyContactPhone: sampleProfile.emergencyContactPhone,
      extraEmergencyContacts: [],
      medicalNotes: 'None',
      preferredLanguage: 'en',
      consentLocationMonitoring: true,
      consentEmergencyDataSharing: true,
      consentTimestamp: new Date().toISOString(),
    });

    await useAppStore.getState().startPlannedTrip({
      routeId: DEMO_ROUTES[0].id,
      plannedReturnTime: '17:30',
      companions: [],
      emergencyContacts: sampleTrip.emergencyContacts,
      safetyBriefingAccepted: true,
    });
    expect(startLocationUpdatesMock).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().activeTrip?.status).toBe('ACTIVE');

    await useAppStore.getState().endActiveTrip('COMPLETED');
    expect(stopLocationUpdatesMock).toHaveBeenCalled();
    expect(useAppStore.getState().activeTrip).toBeNull();
  });

  it('13. Enforces explicit onboarding consent, logout, and SecureStore session restoration', async () => {
    const invalidConsent = validateOnboardingForm({
      fullName: 'Aarav',
      age: '28',
      nationality: 'India',
      phoneNumber: '+91 98200 12345',
      emergencyContactName: 'Meera',
      emergencyContactPhone: '+91 98200 54321',
      medicalNotes: '',
      bloodGroup: 'O+',
      preferredLanguage: 'en',
      consentLocationMonitoring: false,
      consentEmergencyDataSharing: true,
    });
    expect(invalidConsent.valid).toBe(false);

    await useAppStore.getState().loginDemoOrBackend({
      phoneNumber: '+919820012345',
      touristId: 'TRQ-555111',
    });
    expect(useAppStore.getState().authSession?.touristId).toBe('TRQ-555111');
    expect(secureStoreMock.size).toBe(1);

    // Simulate app restart by clearing memory state and bootstrapping from SecureStore
    useAppStore.setState({ authSession: null, hydrated: false });
    await useAppStore.getState().bootstrap();
    expect(useAppStore.getState().authSession?.touristId).toBe('TRQ-555111');

    // Logout clears SecureStore token
    await useAppStore.getState().logout();
    expect(useAppStore.getState().authSession).toBeNull();
    expect(useAppStore.getState().profile).toBeNull();
    // The installation identifier remains device-scoped; the auth session is removed.
    expect(secureStoreMock.size).toBe(1);
    await expect(useAppStore.getState().triggerSOS('should require sign-in')).rejects.toThrow('Tourist profile is required');
  });

  it('14. Never converts production auth failures into demo sessions', async () => {
    const request = vi.fn(async () => {
      throw new ApiClientError('backend unavailable', 503, 'SERVER_ERROR');
    });
    const adapter = new TouristBackendAdapter(
      { request } as unknown as TouristApiClient,
      false,
    );

    await expect(adapter.login({ phoneNumber: '+919820012345', password: 'password123' }))
      .rejects.toThrow('backend unavailable');
    await expect(adapter.register(sampleProfile, 'password123'))
      .rejects.toThrow('backend unavailable');
  });

  it('15. Never replaces a failed production safety-pack fetch with demo geography', async () => {
    const request = vi.fn(async () => {
      throw new ApiClientError('pack unavailable', 503, 'SERVER_ERROR');
    });
    const adapter = new TouristBackendAdapter(
      { request } as unknown as TouristApiClient,
      false,
    );

    await expect(adapter.fetchGeofencesAndRoutes()).resolves.toEqual({
      geofences: [],
      routes: [],
      advisories: [],
      fromDemoFallback: true,
    });
    expect(request).toHaveBeenCalledWith('/api/tourist/packs/current');
  });

  it('16. Refreshes an expired access token once and retries the request', async () => {
    let token = 'expired-token';
    const refreshAccessToken = vi.fn(async () => {
      token = 'rotated-token';
      return token;
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const client = new TouristApiClient('http://backend.test', {
      getToken: () => token,
      onUnauthorized: vi.fn(),
      refreshAccessToken,
    });

    await expect(client.request('/protected')).resolves.toEqual({ ok: true });
    expect(refreshAccessToken).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });

  it('17. Does not hide server-rejected trip starts as offline success', async () => {
    const request = vi.fn(async () => {
      throw new ApiClientError('trip rejected', 409, 'SERVER_ERROR');
    });
    const adapter = new TouristBackendAdapter(
      { request } as unknown as TouristApiClient,
      false,
    );

    await expect(adapter.startTripRemote({
      ...sampleTrip,
      id: 'trip-server-reject',
    })).rejects.toThrow('trip rejected');
  });
});
