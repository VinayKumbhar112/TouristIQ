import { Platform } from 'react-native';
import { create } from 'zustand';
import { TouristBackendAdapter } from '../api/adapter';
import { TouristApiClient } from '../api/client';
import { APP_CONFIG, DEFAULT_LOCAL_EMERGENCY_NUMBERS } from '../constants/config';
import { DEMO_ADVISORIES, DEMO_GEOFENCES, DEMO_HAZARDS, DEMO_ROUTES } from '../constants/demoData';
import { evaluateTouristPosition } from '../features/safety/safetyMonitor';
import {
  getCurrentPositionSafe,
  getLocationPermissionsState,
  requestBackgroundLocationPermission,
  requestForegroundLocationPermission,
  startActiveTripLocationTracking,
  stopActiveTripLocationTracking,
} from '../services/location/locationService';
import {
  getBatteryLevelSafe,
  getConnectivitySnapshot,
} from '../services/network/connectivityService';
import {
  getNotificationPermissionState,
  requestNotificationPermission,
  triggerAlertFeedback,
} from '../services/notifications/alertFeedbackService';
import { localSafetyDb } from '../services/storage/database';
import {
  clearAuthSessionSecure,
  getDeviceIdSecure,
  loadAuthSessionSecure,
  saveAuthSessionSecure,
} from '../services/storage/secureStorage';
import { processOfflineSyncQueue } from '../services/sync/offlineSyncService';
import type {
  AppErrorAction,
  AuthSession,
  Coordinates,
  EmergencyContact,
  Geofence,
  Hazard,
  Incident,
  LocalEmergencyNumbers,
  PermissionState,
  PlannedRoute,
  ResponseAdvisory,
  RiskLevel,
  SafetyAlert,
  SignalStatus,
  SupportedLanguage,
  SyncQueueItem,
  TouristProfile,
  Trip,
} from '../types/models';
import {
  buildAlertDedupeKey,
  buildSignalLossAlert,
  recordAlertEmission,
  shouldEmitAlert,
  type AlertCooldownMap,
} from '../utils/alerts';
import { createConflictSafeId } from '../utils/ids';
import { createSOSPayload } from '../utils/sos';

export interface AppState {
  hydrated: boolean;
  isDemoMode: boolean;
  apiBaseUrl: string;
  backendReachable: boolean;
  wsConnected: boolean;
  language: SupportedLanguage;

  onboardingCompleted: boolean;
  authSession: AuthSession | null;
  deviceId: string | null;
  profile: TouristProfile | null;
  localEmergencyNumbers: LocalEmergencyNumbers;

  permissionState: PermissionState;
  isTrackingForeground: boolean;
  isTrackingBackground: boolean;

  isOnline: boolean;
  signalStatus: SignalStatus;
  batteryLevel: number | null;
  lowPowerMode: boolean;
  lastSuccessfulSyncAt: string | null;
  safetyPackExpiresAt: string | null;
  safetyPackChecksum: string | null;

  routes: PlannedRoute[];
  geofences: Geofence[];
  hazards: Hazard[];
  advisories: ResponseAdvisory[];
  activeTrip: Trip | null;

  currentLocation: Coordinates | null;
  lastKnownLocation: Coordinates | null;
  breadcrumbs: Coordinates[];
  distanceFromRouteMeters: number;
  distanceRemainingMeters: number;
  currentGeofence: Geofence | null;
  safetyStatus: RiskLevel;

  alerts: SafetyAlert[];
  activeModalAlert: SafetyAlert | null;
  cooldownMap: AlertCooldownMap;

  incidents: Incident[];
  pendingSyncItems: SyncQueueItem[];
  lastCheckInConfirmation: string | null;
  errorAction: AppErrorAction | null;
  inactivityWarningResetAt: string | null;

  bootstrap: () => Promise<void>;
  setLanguage: (lang: SupportedLanguage) => Promise<void>;
  setDemoMode: (enabled: boolean) => Promise<void>;
  completeOnboarding: (profileInput: Omit<TouristProfile, 'touristId' | 'createdAt' | 'updatedAt'> & { password?: string }) => Promise<void>;
  loginDemoOrBackend: (params: {
    phoneNumber: string;
    password?: string;
    fullName?: string;
    touristId?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  deleteAllUserData: () => Promise<void>;

  requestPermissions: (includeBackground: boolean) => Promise<PermissionState>;
  refreshDeviceTelemetry: () => Promise<void>;

  startPlannedTrip: (input: {
    routeId: string;
    plannedReturnTime: string;
    companions: string[];
    emergencyContacts: EmergencyContact[];
    safetyBriefingAccepted: boolean;
  }) => Promise<Trip>;
  pauseActiveTrip: () => Promise<void>;
  resumeActiveTrip: () => Promise<void>;
  endActiveTrip: (reason: 'COMPLETED' | 'CANCELLED') => Promise<void>;

  handleIncomingLocation: (coords: Coordinates) => Promise<void>;
  simulateTrailStep: (coords: Coordinates) => Promise<void>;

  acknowledgeAlert: (alertId: string) => Promise<void>;
  dismissModalAlert: () => void;
  dismissErrorAction: () => void;

  triggerSOS: (message?: string) => Promise<Incident>;
  submitSafeCheckIn: () => Promise<void>;
  submitGuidanceRequest: (params: {
    requestType: 'GUIDANCE' | 'MEDICAL' | 'LOST';
    message: string;
  }) => Promise<Incident>;

  retrySyncNow: () => Promise<void>;
  updateEmergencyNumbers: (numbers: LocalEmergencyNumbers) => Promise<void>;
  markAdvisoryRead: (id: string) => Promise<void>;
  setWsConnected: (connected: boolean) => void;
  receiveAdvisory: (advisory: ResponseAdvisory) => Promise<void>;
  receiveOfficerGuidance: (incidentId: string, guidance: string) => Promise<void>;
}

let apiClientInstance: TouristApiClient | null = null;
let adapterInstance: TouristBackendAdapter | null = null;

function getServices() {
  if (!apiClientInstance) {
    apiClientInstance = new TouristApiClient(APP_CONFIG.apiBaseUrl, {
      getToken: () => useAppStore.getState().authSession?.token ?? null,
      refreshAccessToken: async () => {
        const current = useAppStore.getState().authSession;
        if (!current?.refreshToken || current.isDemoSession || !adapterInstance) return null;
        try {
          const refreshed = await adapterInstance.refreshSession(current.refreshToken);
          await saveAuthSessionSecure(refreshed);
          useAppStore.setState({ authSession: refreshed });
          return refreshed.token;
        } catch {
          return null;
        }
      },
      onUnauthorized: () => {
        useAppStore.setState({
          errorAction: {
            code: 'EXPIRED_SESSION',
            title: 'Session Expired',
            message:
              'Your login session expired. Local safety data and queued SOS events are preserved.',
            actionLabel: 'Sign In Again',
            actionType: 'RELOGIN',
          },
        });
      },
      onClockSkewDetected: (skewMs) => {
        useAppStore.setState({
          errorAction: {
            code: 'CLOCK_SKEW',
            title: 'Device Clock Mismatch',
            message: `Your device clock differs from server time by ~${Math.round(
              skewMs / 60000
            )} minutes. Enable automatic network time for accurate SOS timestamps.`,
            actionLabel: 'Dismiss',
            actionType: 'DISMISS',
          },
        });
      },
    });
  }
  if (!adapterInstance) {
    adapterInstance = new TouristBackendAdapter(
      apiClientInstance,
      APP_CONFIG.defaultDemoMode
    );
  }
  return { apiClient: apiClientInstance, adapter: adapterInstance };
}

export const useAppStore = create<AppState>((set, get) => ({
  hydrated: false,
  isDemoMode: APP_CONFIG.defaultDemoMode,
  apiBaseUrl: APP_CONFIG.apiBaseUrl,
  backendReachable: false,
  wsConnected: false,
  language: 'en',

  onboardingCompleted: false,
  authSession: null,
  deviceId: null,
  profile: null,
  localEmergencyNumbers: DEFAULT_LOCAL_EMERGENCY_NUMBERS,

  permissionState: {
    foregroundLocation: 'UNDETERMINED',
    backgroundLocation: 'UNDETERMINED',
    notifications: 'UNDETERMINED',
  },
  isTrackingForeground: false,
  isTrackingBackground: false,

  isOnline: true,
  signalStatus: 'STRONG',
  batteryLevel: null,
  lowPowerMode: false,
  lastSuccessfulSyncAt: null,
  safetyPackExpiresAt: null,
  safetyPackChecksum: null,

  routes: DEMO_ROUTES,
  geofences: DEMO_GEOFENCES,
  hazards: DEMO_HAZARDS,
  advisories: DEMO_ADVISORIES,
  activeTrip: null,

  currentLocation: null,
  lastKnownLocation: null,
  breadcrumbs: [],
  distanceFromRouteMeters: 0,
  distanceRemainingMeters: 0,
  currentGeofence: null,
  safetyStatus: 'SAFE',

  alerts: [],
  activeModalAlert: null,
  cooldownMap: {},

  incidents: [],
  pendingSyncItems: [],
  lastCheckInConfirmation: null,
  errorAction: null,
  inactivityWarningResetAt: null,

  bootstrap: async () => {
    await localSafetyDb.init();
    const [
      storedSession,
      deviceId,
      storedProfile,
      onboardingCompleted,
      activeTrip,
      lastKnownLocation,
      lastSyncAt,
      cachedSafetyPackMetadata,
      language,
      emergencyNumbers,
      cachedGeofences,
      cachedRoutes,
      alerts,
      incidents,
      pendingSyncItems,
      locPerms,
      notifPerm,
      conn,
      batt,
    ] = await Promise.all([
      loadAuthSessionSecure(),
      getDeviceIdSecure(),
      localSafetyDb.getProfile(),
      localSafetyDb.getOnboardingCompleted(),
      localSafetyDb.getActiveTrip(),
      localSafetyDb.getLastKnownLocation(),
      localSafetyDb.getLastSyncAt(),
      localSafetyDb.getSafetyPackMetadata(),
      localSafetyDb.getLanguage(),
      localSafetyDb.getLocalEmergencyNumbers(),
      localSafetyDb.getCachedGeofences(),
      localSafetyDb.getCachedRoutes(),
      localSafetyDb.getAlertsHistory(),
      localSafetyDb.getIncidentsHistory(),
      localSafetyDb.getPendingSyncItems(),
      getLocationPermissionsState(),
      getNotificationPermissionState(),
      getConnectivitySnapshot(),
      getBatteryLevelSafe(),
    ]);

    const { adapter } = getServices();
    adapter.setDemoMode(get().isDemoMode);
    let session = storedSession;
    if (
      session &&
      !session.isDemoSession &&
      session.refreshToken &&
      Number.isFinite(Date.parse(session.expiresAt)) &&
      Date.parse(session.expiresAt) <= Date.now()
    ) {
      try {
        session = await adapter.refreshSession(session.refreshToken);
        await saveAuthSessionSecure(session);
      } catch {
        session = null;
        await clearAuthSessionSecure();
      }
    }
    const profile = session ? storedProfile : null;
    const scopedPendingSyncItems = session
      ? pendingSyncItems.filter((item) => (item.payload as { touristId?: string }).touristId === session.touristId)
      : [];
    const scopedIncidents = session
      ? incidents.filter((incident) => incident.touristId === session.touristId)
      : [];

    let routes = cachedRoutes.length > 0 ? cachedRoutes : DEMO_ROUTES;
    let geofences = cachedGeofences.length > 0 ? cachedGeofences : DEMO_GEOFENCES;
    let advisories = DEMO_ADVISORIES;
    let backendReachable = false;
    let safetyPackExpiresAt: string | null = null;
    let safetyPackChecksum: string | null = null;
    if (cachedSafetyPackMetadata) {
      safetyPackExpiresAt = cachedSafetyPackMetadata.expiresAt;
      safetyPackChecksum = cachedSafetyPackMetadata.checksumSha256 ?? null;
    }

    if (conn.isOnline) {
      const health = await adapter.checkHealth();
      backendReachable = health.reachable;
      const fetched = await adapter.fetchGeofencesAndRoutes();
      // Preserve the last verified offline pack during an outage. Demo
      // fixtures must never overwrite cached production safety data.
      if (!fetched.fromDemoFallback || cachedGeofences.length === 0) geofences = fetched.geofences;
      if (!fetched.fromDemoFallback || cachedRoutes.length === 0) routes = fetched.routes;
      if (!fetched.fromDemoFallback) {
        advisories = fetched.advisories;
        safetyPackExpiresAt = fetched.packExpiresAt ?? null;
        safetyPackChecksum = fetched.packChecksum ?? null;
      }
      if (!fetched.fromDemoFallback && fetched.packExpiresAt) {
        await localSafetyDb.saveSafetyPackMetadata({ expiresAt: fetched.packExpiresAt, checksumSha256: fetched.packChecksum });
      }
      await localSafetyDb.saveCachedGeofences(geofences);
      await localSafetyDb.saveCachedRoutes(routes);
    }

    const breadcrumbs = activeTrip ? await localSafetyDb.getBreadcrumbs(activeTrip.id) : [];

    set({
      hydrated: true,
      authSession: session,
      deviceId,
      profile,
      onboardingCompleted,
      activeTrip,
      lastKnownLocation,
      currentLocation: lastKnownLocation,
      breadcrumbs,
      lastSuccessfulSyncAt: lastSyncAt,
      language,
      localEmergencyNumbers: emergencyNumbers ?? DEFAULT_LOCAL_EMERGENCY_NUMBERS,
      routes,
      geofences,
      safetyPackExpiresAt,
      safetyPackChecksum,
      advisories,
      alerts,
      incidents: scopedIncidents,
      pendingSyncItems: scopedPendingSyncItems,
      backendReachable,
      permissionState: {
        ...locPerms,
        notifications: notifPerm,
      },
      isOnline: conn.isOnline,
      signalStatus: conn.signalStatus,
      batteryLevel: batt.level,
      lowPowerMode: batt.lowPowerMode,
    });

    if (activeTrip && activeTrip.status === 'ACTIVE') {
      const tracking = await startActiveTripLocationTracking((coords) => {
        void get().handleIncomingLocation(coords);
      });
      set({
        isTrackingForeground: tracking.foregroundStarted,
        isTrackingBackground: tracking.backgroundStarted,
      });
    }
  },

  setLanguage: async (lang) => {
    await localSafetyDb.saveLanguage(lang);
    const currentProfile = get().profile;
    if (currentProfile) {
      const updated = {
        ...currentProfile,
        preferredLanguage: lang,
        updatedAt: new Date().toISOString(),
      };
      await localSafetyDb.saveProfile(updated);
      set({ language: lang, profile: updated });
    } else {
      set({ language: lang });
    }
  },

  setDemoMode: async (enabled) => {
    const { adapter } = getServices();
    adapter.setDemoMode(enabled);
    const health = await adapter.checkHealth();
    set({
      isDemoMode: enabled,
      backendReachable: health.reachable,
    });
  },

  completeOnboarding: async (profileInput) => {
    if (!profileInput.consentLocationMonitoring || !profileInput.consentEmergencyDataSharing) {
      throw new Error('Explicit consent is required for location monitoring and emergency sharing.');
    }
    const nowIso = new Date().toISOString();
    const touristId =
      get().profile?.touristId ?? `TRQ-${Math.floor(100000 + Math.random() * 899999)}`;
    const newProfile: TouristProfile = {
      ...profileInput,
      touristId,
      consentTimestamp: nowIso,
      createdAt: get().profile?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };

    const { adapter } = getServices();
    const reg = await adapter.register(newProfile, profileInput.password);

    await saveAuthSessionSecure(reg.session);
    await localSafetyDb.saveProfile(reg.profile);
    await localSafetyDb.setOnboardingCompleted(true);
    await localSafetyDb.saveLanguage(reg.profile.preferredLanguage);

    set({
      profile: reg.profile,
      authSession: reg.session,
      onboardingCompleted: true,
      language: reg.profile.preferredLanguage,
    });
  },

  loginDemoOrBackend: async ({ phoneNumber, password, fullName, touristId }) => {
    const { adapter } = getServices();
    const res = await adapter.login({ phoneNumber, password, fullName, touristId });
    await saveAuthSessionSecure(res.session);

    let profile = get().profile;
    const nowIso = new Date().toISOString();
    if (!profile) {
      profile = {
        touristId: res.session.touristId,
        fullName: fullName?.trim() || 'Explorer Guest',
        age: 28,
        nationality: 'India',
        phoneNumber: phoneNumber.trim(),
        emergencyContactName: 'Family Contact',
        emergencyContactPhone: '+91 9800000001',
        extraEmergencyContacts: [],
        medicalNotes: 'None specified',
        preferredLanguage: get().language,
        consentLocationMonitoring: true,
        consentEmergencyDataSharing: true,
        consentTimestamp: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await localSafetyDb.saveProfile(profile);
    }
    await localSafetyDb.setOnboardingCompleted(true);

    set({
      authSession: res.session,
      profile,
      onboardingCompleted: true,
      errorAction: null,
    });
  },

  logout: async () => {
    await stopActiveTripLocationTracking();
    try {
      await getServices().adapter.logoutRemote();
    } catch {
      // Local logout must still complete when the device is offline.
    }
    await clearAuthSessionSecure();
    set({
      authSession: null,
      profile: null,
      activeTrip: null,
      incidents: [],
      alerts: [],
      breadcrumbs: [],
      currentLocation: null,
      lastKnownLocation: null,
      pendingSyncItems: [],
      isTrackingForeground: false,
      isTrackingBackground: false,
      wsConnected: false,
    });
  },

  deleteAllUserData: async () => {
    await stopActiveTripLocationTracking();
    try {
      if (get().authSession && !get().isDemoMode) {
        await getServices().adapter.deleteAccountRemote();
      }
    } catch {
      // Local erasure remains available offline; server deletion requires a
      // later authenticated request when connectivity is restored.
    }
    await clearAuthSessionSecure();
    await localSafetyDb.clearAllUserData();
    set({
      authSession: null,
      profile: null,
      onboardingCompleted: false,
      activeTrip: null,
      alerts: [],
      incidents: [],
      pendingSyncItems: [],
      lastKnownLocation: null,
      currentLocation: null,
      lastSuccessfulSyncAt: null,
      safetyPackExpiresAt: null,
      safetyPackChecksum: null,
      isTrackingForeground: false,
      isTrackingBackground: false,
      safetyStatus: 'SAFE',
    });
  },

  requestPermissions: async (includeBackground) => {
    const fg = await requestForegroundLocationPermission();
    let bg = get().permissionState.backgroundLocation;
    if (fg === 'GRANTED' && includeBackground) {
      bg = await requestBackgroundLocationPermission();
    }
    const notif = await requestNotificationPermission();
    const nextState: PermissionState = {
      foregroundLocation: fg,
      backgroundLocation: bg,
      notifications: notif,
    };

    let errorAction: AppErrorAction | null = null;
    if (fg === 'DENIED') {
      errorAction = {
        code: 'GPS_PERMISSION_DENIED',
        title: 'Location Permission Needed',
        message:
          'Allow "While Using App" location permission so TouristIQ can check nearby danger zones during your trek.',
        actionLabel: 'Open Settings',
        actionType: 'OPEN_SETTINGS',
      };
    } else if (includeBackground && bg === 'DENIED') {
      errorAction = {
        code: 'BACKGROUND_PERMISSION_DENIED',
        title: 'Background Location Not Enabled',
        message:
          'Safety alerts will work while the screen is open, but background pocket alerts require "Allow all the time" location access.',
        actionLabel: 'Open Settings',
        actionType: 'OPEN_SETTINGS',
      };
    }

    set({ permissionState: nextState, errorAction });
    return nextState;
  },

  refreshDeviceTelemetry: async () => {
    const [conn, batt, locPerms, notifPerm] = await Promise.all([
      getConnectivitySnapshot(),
      getBatteryLevelSafe(),
      getLocationPermissionsState(),
      getNotificationPermissionState(),
    ]);

    const prevOnline = get().isOnline;
    const state = get();

    // Emit signal loss warning when transitioning to offline during an active trip
    if (prevOnline && !conn.isOnline && state.activeTrip?.status === 'ACTIVE') {
      const key = buildAlertDedupeKey('signal-loss', 'CAUTION', 'OFFLINE');
      const nowMs = Date.now();
      if (shouldEmitAlert(state.cooldownMap, key, nowMs)) {
        const alert = buildSignalLossAlert(
          state.lastKnownLocation,
          state.isDemoMode,
          new Date(nowMs).toISOString()
        );
        await localSafetyDb.saveAlert(alert);
        set({
          alerts: [alert, ...state.alerts].slice(0, 150),
          cooldownMap: recordAlertEmission(state.cooldownMap, key, nowMs),
        });
      }
    }

    set({
      isOnline: conn.isOnline,
      signalStatus: conn.signalStatus,
      batteryLevel: batt.level,
      lowPowerMode: batt.lowPowerMode,
      permissionState: {
        ...locPerms,
        notifications: notifPerm,
      },
    });

    if (conn.isOnline) {
      await get().retrySyncNow();
    }
  },

  startPlannedTrip: async ({
    routeId,
    plannedReturnTime,
    companions,
    emergencyContacts,
    safetyBriefingAccepted,
  }) => {
    if (!safetyBriefingAccepted) {
      throw new Error('Please review and accept the safety briefing before starting.');
    }
    const profile = get().profile;
    if (!profile) {
      throw new Error('Tourist profile is required before starting a trip.');
    }
    const route = get().routes.find((r) => r.id === routeId) ?? get().routes[0];
    if (!route) {
      throw new Error('Selected route was not found.');
    }
    const packExpiry = get().safetyPackExpiresAt;
    if (!get().isDemoMode && (!packExpiry || !Number.isFinite(Date.parse(packExpiry)) || Date.parse(packExpiry) <= Date.now())) {
      throw new Error('A valid, non-expired safety pack is required before starting a trip. Connect to refresh hazard and route data.');
    }

    const nowIso = new Date().toISOString();
    const trip: Trip = {
      id: createConflictSafeId('trip'),
      touristId: profile.touristId,
      destinationName: route.destinationName,
      routeId: route.id,
      routeSnapshot: route,
      plannedReturnTime,
      companions,
      emergencyContacts,
      safetyBriefingAccepted: true,
      status: 'ACTIVE',
      startedAt: nowIso,
      lastCheckInAt: nowIso,
      isSimulated: get().isDemoMode,
    };

    const { adapter } = getServices();
    const remoteStart = await adapter.startTripRemote(trip);
    if (!remoteStart.synced && get().isOnline && get().backendReachable) {
      throw new Error('The server did not accept this trip start. Refresh the safety pack and try again.');
    }
    await localSafetyDb.saveActiveTrip(trip);

    // Seed initial trailhead position if no live GPS yet
    const livePos = await getCurrentPositionSafe();
    const initialPos: Coordinates = livePos ?? {
      ...route.waypoints[0],
      accuracyMeters: 12,
      timestamp: nowIso,
    };
    await localSafetyDb.saveLastKnownLocation(initialPos);
    await localSafetyDb.clearBreadcrumbs(trip.id);
    await localSafetyDb.appendBreadcrumb(trip.id, initialPos);

    const tracking = await startActiveTripLocationTracking((coords) => {
      void get().handleIncomingLocation(coords);
    });

    set({
      activeTrip: trip,
      currentLocation: initialPos,
      lastKnownLocation: initialPos,
      breadcrumbs: [initialPos],
      distanceRemainingMeters: route.totalDistanceMeters,
      distanceFromRouteMeters: 0,
      isTrackingForeground: tracking.foregroundStarted,
      isTrackingBackground: tracking.backgroundStarted,
    });

    await get().handleIncomingLocation(initialPos);
    return trip;
  },

  endActiveTrip: async (reason) => {
    const trip = get().activeTrip;
    await stopActiveTripLocationTracking();

    if (trip) {
      const ended: Trip = {
        ...trip,
        status: reason,
        endedAt: new Date().toISOString(),
      };
      const { adapter } = getServices();
      await adapter.endTripRemote(trip.id, reason);
      await localSafetyDb.clearBreadcrumbs(trip.id);

      if (reason === 'CANCELLED' && get().profile) {
        await localSafetyDb.enqueueSyncItem({
          id: createConflictSafeId('q'),
          eventId: createConflictSafeId('chk'),
          kind: 'CHECK_IN',
          payload: {
            eventId: createConflictSafeId('chk'),
            touristId: get().profile!.touristId,
            tripId: trip.id,
            status: 'CANCEL_TRIP',
            coordinates: get().currentLocation ?? get().lastKnownLocation,
            timestamp: new Date().toISOString(),
            isSimulated: get().isDemoMode,
          },
          attempts: 0,
          nextRetryAt: Date.now(),
          createdAt: new Date().toISOString(),
          acked: false,
        });
      }
      void ended;
    }

    await localSafetyDb.saveActiveTrip(null);
    set({
      activeTrip: null,
      isTrackingForeground: false,
      isTrackingBackground: false,
      currentGeofence: null,
      breadcrumbs: [],
      distanceFromRouteMeters: 0,
      distanceRemainingMeters: 0,
      safetyStatus: 'SAFE',
      activeModalAlert: null,
    });
  },

  pauseActiveTrip: async () => {
    const trip = get().activeTrip;
    if (!trip || trip.status !== 'ACTIVE') throw new Error('Only an active trip can be paused.');
    await stopActiveTripLocationTracking();
    await getServices().adapter.pauseTripRemote(trip.id);
    const paused = { ...trip, status: 'PAUSED' as const };
    await localSafetyDb.saveActiveTrip(paused);
    set({ activeTrip: paused, isTrackingForeground: false, isTrackingBackground: false });
  },

  resumeActiveTrip: async () => {
    const trip = get().activeTrip;
    if (!trip || trip.status !== 'PAUSED') throw new Error('Only a paused trip can be resumed.');
    await getServices().adapter.resumeTripRemote(trip.id);
    const tracking = await startActiveTripLocationTracking((coords) => {
      void get().handleIncomingLocation(coords);
    });
    const resumed = { ...trip, status: 'ACTIVE' as const };
    await localSafetyDb.saveActiveTrip(resumed);
    set({ activeTrip: resumed, isTrackingForeground: tracking.foregroundStarted, isTrackingBackground: tracking.backgroundStarted });
  },

  handleIncomingLocation: async (coords) => {
    const state = get();
    await localSafetyDb.saveLastKnownLocation(coords);

    if (!state.activeTrip || state.activeTrip.status !== 'ACTIVE' || !state.profile) {
      set({
        currentLocation: coords,
        lastKnownLocation: coords,
      });
      return;
    }

    await localSafetyDb.appendBreadcrumb(state.activeTrip.id, coords);
    const breadcrumbs = await localSafetyDb.getBreadcrumbs(state.activeTrip.id);

    const hasActiveSos = state.incidents.some(
      (i) => i.incidentType === 'SOS' && i.transmissionState !== 'RESOLVED'
    );

    const evalRes = evaluateTouristPosition({
      touristId: state.profile.touristId,
      deviceId: state.deviceId,
      trip: state.activeTrip,
      coordinates: coords,
      geofences: state.geofences,
      signalStatus: state.signalStatus,
      batteryLevel: state.batteryLevel,
      hasActiveSos,
      cooldownMap: state.cooldownMap,
      previousGeofenceId: state.currentGeofence?.id ?? null,
    });

    for (const alert of evalRes.emittedAlerts) {
      await localSafetyDb.saveAlert(alert);
      if (alert.severity !== 'INFO') {
        void triggerAlertFeedback(alert, true);
      }
    }

    for (const tel of evalRes.telemetryEvents) {
      await localSafetyDb.enqueueSyncItem({
        id: createConflictSafeId('q'),
        eventId: tel.eventId,
        kind: 'TELEMETRY',
        payload: tel,
        attempts: 0,
        nextRetryAt: Date.now(),
        createdAt: tel.timestamp,
        acked: false,
      });
    }

    const pendingSyncItems = (await localSafetyDb.getPendingSyncItems()).filter(
      (item) => state.authSession && (item.payload as { touristId?: string }).touristId === state.authSession.touristId,
    );
    const highModal =
      evalRes.emittedAlerts.find(
        (a) => a.severity === 'DANGER' || a.severity === 'CRITICAL'
      ) ?? state.activeModalAlert;

    set({
      currentLocation: coords,
      lastKnownLocation: coords,
      breadcrumbs,
      currentGeofence: evalRes.currentGeofence,
      distanceFromRouteMeters: evalRes.distanceFromRouteMeters,
      distanceRemainingMeters: evalRes.distanceRemainingMeters,
      safetyStatus: evalRes.riskLevel,
      cooldownMap: evalRes.updatedCooldownMap,
      alerts: [...evalRes.emittedAlerts, ...state.alerts].slice(0, 150),
      activeModalAlert: highModal ?? null,
      pendingSyncItems,
      errorAction: evalRes.errors[0] ?? state.errorAction,
    });

    if (state.isOnline || state.isDemoMode) {
      void get().retrySyncNow();
    }
  },

  simulateTrailStep: async (coords) => {
    await get().handleIncomingLocation(coords);
  },

  acknowledgeAlert: async (alertId) => {
    const ackIso = new Date().toISOString();
    await localSafetyDb.markAlertAcknowledged(alertId, ackIso);
    set((s) => ({
      alerts: s.alerts.map((a) =>
        a.id === alertId ? { ...a, acknowledged: true, acknowledgedAt: ackIso } : a
      ),
      activeModalAlert:
        s.activeModalAlert?.id === alertId ? null : s.activeModalAlert,
    }));
  },

  dismissModalAlert: () => {
    set({ activeModalAlert: null });
  },

  dismissErrorAction: () => {
    set({ errorAction: null });
  },

  triggerSOS: async (message) => {
    const state = get();
    const profile = state.profile;
    if (!profile) {
      throw new Error('Tourist profile is required to trigger SOS.');
    }

    const activeHazards = state.alerts
      .filter((a) => !a.acknowledged && a.severity !== 'INFO')
      .map((a) => a.title)
      .slice(0, 5);

    const payload = createSOSPayload({
      profile,
      activeTrip: state.activeTrip,
      currentLocation: state.currentLocation,
      lastKnownLocation: state.lastKnownLocation,
      batteryLevel: state.batteryLevel,
      signalStatus: state.signalStatus,
      currentGeofence: state.currentGeofence,
      activeHazards,
      touristMessage: message,
      devicePlatform: Platform.OS,
      isSimulated: state.isDemoMode,
      deviceId: state.deviceId,
    });

    const incident: Incident = {
      id: payload.eventId,
      eventId: payload.eventId,
      incidentType: 'SOS',
      severity: 'CRITICAL',
      touristId: profile.touristId,
      tripId: state.activeTrip?.id ?? null,
      payload,
      transmissionState: state.isOnline || state.isDemoMode ? 'SENDING' : 'QUEUED_OFFLINE',
      createdAt: payload.timestamp,
      isSimulated: state.isDemoMode,
    };

    // Persist locally BEFORE any network attempt so SOS is never lost offline
    await localSafetyDb.upsertIncident(incident);
    await localSafetyDb.enqueueSyncItem({
      id: createConflictSafeId('q'),
      eventId: payload.eventId,
      kind: 'SOS',
      payload,
      attempts: 0,
      nextRetryAt: Date.now(),
      createdAt: payload.timestamp,
      acked: false,
    });

    const pendingSyncItems = await localSafetyDb.getPendingSyncItems();
    set((s) => ({
      incidents: [incident, ...s.incidents],
      pendingSyncItems,
      safetyStatus: 'CRITICAL',
    }));

    await get().retrySyncNow();
    return (
      get().incidents.find((i) => i.eventId === payload.eventId) ?? incident
    );
  },

  submitSafeCheckIn: async () => {
    const state = get();
    const profile = state.profile;
    if (!profile) return;

    const nowIso = new Date().toISOString();
    const eventId = createConflictSafeId('chk');
    const coords = state.currentLocation ?? state.lastKnownLocation;

    const incident: Incident = {
      id: eventId,
      eventId,
      incidentType: 'SAFE_CHECK_IN',
      severity: 'INFO',
      touristId: profile.touristId,
      tripId: state.activeTrip?.id ?? null,
      message: 'Tourist checked in as SAFE.',
      coordinates: coords,
      transmissionState: state.isOnline || state.isDemoMode ? 'SENDING' : 'QUEUED_OFFLINE',
      createdAt: nowIso,
      isSimulated: state.isDemoMode,
    };

    await localSafetyDb.upsertIncident(incident);
    await localSafetyDb.enqueueSyncItem({
      id: createConflictSafeId('q'),
      eventId,
      kind: 'CHECK_IN',
      payload: {
        eventId,
        touristId: profile.touristId,
        tripId: state.activeTrip?.id ?? null,
        status: 'SAFE',
        coordinates: coords,
        timestamp: nowIso,
        isSimulated: state.isDemoMode,
      },
      attempts: 0,
      nextRetryAt: Date.now(),
      createdAt: nowIso,
      acked: false,
    });

    if (state.activeTrip) {
      const updatedTrip: Trip = { ...state.activeTrip, lastCheckInAt: nowIso };
      await localSafetyDb.saveActiveTrip(updatedTrip);
      set({ activeTrip: updatedTrip });
    }

    const pendingSyncItems = await localSafetyDb.getPendingSyncItems();
    set((s) => ({
      incidents: [incident, ...s.incidents],
      pendingSyncItems,
      inactivityWarningResetAt: nowIso,
      lastCheckInConfirmation:
        state.isOnline || state.isDemoMode
          ? 'Safe check-in recorded and inactivity timer reset.'
          : 'Safe check-in saved offline. Will sync automatically when signal returns.',
    }));

    await get().retrySyncNow();
  },

  submitGuidanceRequest: async ({ requestType, message }) => {
    const state = get();
    const profile = state.profile;
    if (!profile) {
      throw new Error('Tourist profile required.');
    }
    const nowIso = new Date().toISOString();
    const eventId = createConflictSafeId('gud');
    const coords = state.currentLocation ?? state.lastKnownLocation;

    const incident: Incident = {
      id: eventId,
      eventId,
      incidentType: requestType,
      severity: requestType === 'GUIDANCE' ? 'CAUTION' : 'DANGER',
      touristId: profile.touristId,
      tripId: state.activeTrip?.id ?? null,
      message: message.trim() || `Requested ${requestType.toLowerCase()} assistance`,
      coordinates: coords,
      transmissionState: state.isOnline || state.isDemoMode ? 'SENDING' : 'QUEUED_OFFLINE',
      createdAt: nowIso,
      isSimulated: state.isDemoMode,
    };

    await localSafetyDb.upsertIncident(incident);
    await localSafetyDb.enqueueSyncItem({
      id: createConflictSafeId('q'),
      eventId,
      kind: 'GUIDANCE',
      payload: {
        eventId,
        touristId: profile.touristId,
        tripId: state.activeTrip?.id ?? null,
        requestType,
        message: incident.message,
        coordinates: coords,
        batteryLevel: state.batteryLevel,
        signalStatus: state.signalStatus,
        timestamp: nowIso,
        isSimulated: state.isDemoMode,
      },
      attempts: 0,
      nextRetryAt: Date.now(),
      createdAt: nowIso,
      acked: false,
    });

    const pendingSyncItems = await localSafetyDb.getPendingSyncItems();
    set((s) => ({
      incidents: [incident, ...s.incidents],
      pendingSyncItems,
    }));

    await get().retrySyncNow();
    return get().incidents.find((i) => i.eventId === eventId) ?? incident;
  },

  retrySyncNow: async () => {
    const state = get();
    if (!state.authSession && !state.isDemoMode) {
      return;
    }
    const { adapter } = getServices();
    const summary = await processOfflineSyncQueue(
      localSafetyDb,
      adapter,
      state.isOnline,
      Date.now(),
      state.authSession?.touristId,
    );

    const pendingSyncItems = await localSafetyDb.getPendingSyncItems();
    let updatedIncidents = [...state.incidents];

    for (const upd of summary.sosUpdates) {
      updatedIncidents = updatedIncidents.map((inc) => {
        if (inc.eventId === upd.eventId && inc.incidentType === 'SOS') {
          const next: Incident = {
            ...inc,
            transmissionState: upd.transmissionState,
            backendIncidentId: upd.backendIncidentId ?? inc.backendIncidentId,
            assignedOfficerLabel: upd.assignedOfficerLabel ?? inc.assignedOfficerLabel,
            acknowledgedAt:
              upd.transmissionState === 'RECEIVED_BY_BACKEND' ||
              upd.transmissionState === 'OFFICER_ASSIGNED'
                ? new Date().toISOString()
                : inc.acknowledgedAt,
          };
          void localSafetyDb.upsertIncident(next);
          return next;
        }
        return inc;
      });
    }

    for (const upd of summary.guidanceUpdates) {
      updatedIncidents = updatedIncidents.map((inc) => {
        if (inc.eventId === upd.eventId && inc.incidentType !== 'SOS') {
          const next: Incident = {
            ...inc,
            transmissionState: upd.transmissionState,
            backendIncidentId: upd.backendIncidentId ?? inc.backendIncidentId,
            officerGuidance: upd.officerGuidance ?? inc.officerGuidance,
            acknowledgedAt: new Date().toISOString(),
          };
          void localSafetyDb.upsertIncident(next);
          return next;
        }
        return inc;
      });
    }

    const sosRetryFailed = summary.sosUpdates.some(
      (u) => u.transmissionState === 'FAILED_RETRYING'
    );

    set({
      incidents: updatedIncidents,
      pendingSyncItems,
      lastSuccessfulSyncAt: summary.lastSuccessfulSyncAt ?? state.lastSuccessfulSyncAt,
      errorAction: sosRetryFailed
        ? {
            code: 'SOS_RETRY_FAILED',
            title: 'SOS Saved Offline — Retrying',
            message:
              'Could not reach TouristIQ server yet. Your SOS stays saved locally and will automatically retry, or use SMS/Phone Call below.',
            actionLabel: 'Retry Now',
            actionType: 'RETRY_SYNC',
          }
        : state.errorAction,
    });
  },

  updateEmergencyNumbers: async (numbers) => {
    await localSafetyDb.saveLocalEmergencyNumbers(numbers);
    set({ localEmergencyNumbers: numbers });
  },

  markAdvisoryRead: async (id) => {
    const next = get().advisories.map((a) =>
      a.id === id ? { ...a, read: true } : a
    );
    await localSafetyDb.saveAdvisories(next);
    set({ advisories: next });
  },

  setWsConnected: (connected) => {
    set({ wsConnected: connected });
  },

  receiveAdvisory: async (advisory) => {
    const next = [advisory, ...get().advisories.filter((a) => a.id !== advisory.id)];
    await localSafetyDb.saveAdvisories(next);
    set({ advisories: next });
  },

  receiveOfficerGuidance: async (incidentId, guidance) => {
    const next = get().incidents.map((inc) => {
      if (
        (inc.id === incidentId || inc.backendIncidentId === incidentId) &&
        inc.incidentType !== 'SOS'
      ) {
        const updated: Incident = {
          ...inc,
          officerGuidance: guidance,
          transmissionState: 'OFFICER_ASSIGNED',
        };
        void localSafetyDb.upsertIncident(updated);
        return updated;
      }
      return inc;
    });
    set({ incidents: next });
  },
}));
