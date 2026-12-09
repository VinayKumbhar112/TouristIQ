import { DEMO_ADVISORIES, DEMO_GEOFENCES, DEMO_ROUTES } from '../constants/demoData';
import type {
  AuthSession,
  Coordinates,
  Geofence,
  GeofenceCategory,
  GuidanceRequest,
  PlannedRoute,
  ResponseAdvisory,
  SOSPayload,
  TelemetryEvent,
  TouristProfile,
  Trip,
} from '../types/models';
import { severityForCategory } from '../utils/alerts';
import { createConflictSafeId } from '../utils/ids';
import { ApiClientError, TouristApiClient } from './client';

export interface BackendHealthResult {
  reachable: boolean;
  mode: 'PRODUCTION_TOURIST_API' | 'EXISTING_PLATFORM_ADAPTER' | 'DEMO_MOCK';
  message: string;
}

export interface SOSSubmitResponse {
  accepted: boolean;
  incidentId: string;
  transmissionStatus: 'RECEIVED_BY_BACKEND' | 'OFFICER_ASSIGNED';
  assignedOfficerLabel?: string;
  isSimulated: boolean;
  serverTimestamp: string;
}

export interface CheckInSubmitResponse {
  accepted: boolean;
  incidentId: string;
  inactivityTimerReset: boolean;
  officerGuidance?: string;
  isSimulated: boolean;
  serverTimestamp: string;
}

type SafetyPackResponse =
  | Array<Record<string, unknown>>
  | { geofences?: Array<Record<string, unknown>>; routes?: Array<Record<string, unknown>>; packVersion?: string; expiresAt?: string; checksumSha256?: string };

function mapLegacyCategory(raw: string | undefined): GeofenceCategory {
  const upper = (raw ?? 'CAUTION').toUpperCase();
  const valid: GeofenceCategory[] = [
    'SAFE',
    'CAUTION',
    'DANGER',
    'RESTRICTED',
    'WILDLIFE',
    'TIGER_PRONE',
    'CROWD',
    'WEATHER_HAZARD',
  ];
  return valid.includes(upper as GeofenceCategory)
    ? (upper as GeofenceCategory)
    : 'CAUTION';
}

export class TouristBackendAdapter {
  private readonly client: TouristApiClient;
  private demoMode: boolean;

  constructor(client: TouristApiClient, demoMode: boolean) {
    this.client = client;
    this.demoMode = demoMode;
  }

  setDemoMode(enabled: boolean): void {
    this.demoMode = enabled;
  }

  isDemoMode(): boolean {
    return this.demoMode;
  }

  async checkHealth(): Promise<BackendHealthResult> {
    if (this.demoMode) {
      return {
        reachable: false,
        mode: 'DEMO_MOCK',
        message: 'Demo simulation mode is active.',
      };
    }

    try {
      await this.client.request<Record<string, unknown>>('/api/health', {
        requiresAuth: false,
        timeoutMs: 3500,
      });
      return {
        reachable: true,
        mode: 'EXISTING_PLATFORM_ADAPTER',
        message: 'Connected to TouristIQ backend.',
      };
    } catch {
      return {
        reachable: false,
        mode: 'DEMO_MOCK',
        message: 'Backend unreachable. Offline & cached safety rules remain active.',
      };
    }
  }

  async login(params: {
    phoneNumber: string;
    touristId?: string;
    fullName?: string;
    password?: string;
  }): Promise<{ session: AuthSession; profile?: Partial<TouristProfile> }> {
    if (!this.demoMode) {
      const res = await this.client.request<{
        token: string;
          refreshToken?: string;
        touristId: string;
        expiresAt?: string;
        profile?: Partial<TouristProfile>;
      }>('/api/tourist/auth/login', {
        method: 'POST',
        requiresAuth: false,
        body: params,
      });
      return {
        session: {
          touristId: res.touristId,
          token: res.token,
            refreshToken: res.refreshToken,
          expiresAt:
            res.expiresAt ?? new Date(Date.now() + 7 * 86_400_000).toISOString(),
          isDemoSession: false,
        },
        profile: res.profile,
      };
    }

    const demoId = params.touristId?.trim() || `TRQ-${Math.floor(100000 + Math.random() * 899999)}`;
    return {
      session: {
        touristId: demoId,
        token: `demo_tok_${createConflictSafeId('auth')}`,
        expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
        isDemoSession: true,
      },
    };
  }

  async register(profile: TouristProfile, password?: string): Promise<{ session: AuthSession; profile: TouristProfile }> {
    if (!this.demoMode) {
      const res = await this.client.request<{
        token: string;
        refreshToken?: string;
        touristId: string;
        expiresAt?: string;
      }>('/api/tourist/auth/register', {
        method: 'POST',
        requiresAuth: false,
        body: { ...profile, ...(password ? { password } : {}) },
      });
      return {
        session: {
          touristId: res.touristId,
          token: res.token,
          refreshToken: res.refreshToken,
          expiresAt:
            res.expiresAt ?? new Date(Date.now() + 7 * 86_400_000).toISOString(),
          isDemoSession: false,
        },
        profile: { ...profile, touristId: res.touristId },
      };
    }

    return {
      session: {
        touristId: profile.touristId,
        token: `demo_tok_${createConflictSafeId('auth')}`,
        expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
        isDemoSession: true,
      },
      profile,
    };
  }

  async logoutRemote(): Promise<void> {
    if (this.demoMode) return;
    await this.client.request('/api/tourist/auth/logout', { method: 'POST' });
  }

  async refreshSession(refreshToken: string): Promise<AuthSession> {
    if (this.demoMode) {
      return {
        touristId: 'DEMO',
        token: `demo_tok_${createConflictSafeId('refresh')}`,
        expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
        isDemoSession: true,
      };
    }
    const res = await this.client.request<{ token: string; refreshToken?: string; touristId: string; expiresAt?: string }>(
      '/api/tourist/auth/refresh',
      { method: 'POST', requiresAuth: false, body: { refreshToken } },
    );
    return {
      touristId: res.touristId,
      token: res.token,
      refreshToken: res.refreshToken,
      expiresAt: res.expiresAt ?? new Date(Date.now() + 15 * 60_000).toISOString(),
      isDemoSession: false,
    };
  }

  async exportAccountRemote(): Promise<Record<string, unknown> | null> {
    if (this.demoMode) return null;
    return this.client.request<Record<string, unknown>>('/api/tourist/me/export');
  }

  async deleteAccountRemote(): Promise<void> {
    if (this.demoMode) return;
    await this.client.request('/api/tourist/me', {
      method: 'DELETE',
      body: { confirm: true },
    });
  }

  async fetchGeofencesAndRoutes(): Promise<{
    geofences: Geofence[];
    routes: PlannedRoute[];
    advisories: ResponseAdvisory[];
    fromDemoFallback: boolean;
    packExpiresAt?: string;
    packChecksum?: string;
  }> {
    if (!this.demoMode) {
      try {
        // The authenticated pack is versioned and checksummed so offline data
        // can be audited and expired deliberately. A production outage must
        // preserve the last verified local pack, never replace it with demo
        // geography.
        const raw = await this.client.request<SafetyPackResponse>('/api/tourist/packs/current');
        const list = Array.isArray(raw) ? raw : raw.geofences ?? [];
        if (!Array.isArray(raw) && raw.packVersion && raw.expiresAt && raw.checksumSha256 && Array.isArray(raw.routes)) {
          const mapped: Geofence[] = list.map((item, idx) => {
            const category = mapLegacyCategory(
              (item.category as string) ?? (item.type as string)
            );
            const polygon = Array.isArray(item.polygon_points ?? item.polygon)
              ? ((item.polygon_points ?? item.polygon) as Array<{ latitude?: number; longitude?: number; lat?: number; lon?: number }>).map((point) => ({
                  latitude: point.latitude ?? point.lat ?? 0,
                  longitude: point.longitude ?? point.lon ?? 0,
                }))
              : undefined;
            const center =
              item.center && typeof item.center === 'object'
                ? (() => {
                    const raw = item.center as { latitude?: number; longitude?: number; lat?: number; lon?: number };
                    return {
                      latitude: raw.latitude ?? raw.lat ?? 0,
                      longitude: raw.longitude ?? raw.lon ?? 0,
                    };
                  })()
                : typeof item.lat === 'number' && (typeof item.lon === 'number' || typeof item.lng === 'number')
                ? { latitude: item.lat, longitude: (item.lon ?? item.lng) as number }
                : undefined;
            return {
              id: String(item.id ?? `gf-srv-${idx}`),
              name: String(item.name ?? 'Safety Zone'),
              category,
              severity: severityForCategory(category),
              shape: String(item.type ?? '').toLowerCase() === 'polygon' || (polygon && polygon.length >= 3) ? 'POLYGON' : 'CIRCLE',
              center,
              radiusMeters: typeof item.radiusMeters === 'number' ? item.radiusMeters : 160,
              polygon,
              warningBufferMeters: 60,
              explanation: String(
                item.explanation ??
                  item.description ??
                  'Active safety zone synchronized from TouristIQ.'
              ),
              recommendedAction: String(
                item.recommendedAction ?? 'Stay alert and follow marked trail markers.'
              ),
              prohibitedEntry: category === 'RESTRICTED' || category === 'DANGER',
              isSimulated: false,
            };
          });
          const serverRoutes = !Array.isArray(raw) && Array.isArray(raw.routes)
            ? raw.routes.map((item, idx): PlannedRoute => {
                const points = Array.isArray(item.points)
                  ? item.points.map((point) => {
                      const value = point as { lat?: number; lon?: number; latitude?: number; longitude?: number };
                      return { latitude: value.latitude ?? value.lat ?? 0, longitude: value.longitude ?? value.lon ?? 0 };
                    })
                  : [];
                return {
                  id: String(item.route_id ?? item.id ?? `route-server-${idx}`),
                  destinationName: String(item.name ?? 'Protected trail'),
                  regionName: 'TouristIQ safety region',
                  trailName: String(item.name ?? 'Protected trail'),
                  difficulty: 'MODERATE',
                  estimatedDurationMinutes: Number(item.expected_duration_minutes ?? 60),
                  totalDistanceMeters: Number(item.total_distance_meters ?? Math.max(points.length - 1, 0) * 250),
                  waypoints: points,
                  safePoints: [],
                  offlinePackVersion: String(!Array.isArray(raw) && raw.packVersion ? raw.packVersion : 'server-pack-v1'),
                  supportedBounds: {
                    minLat: Math.min(...points.map((point) => point.latitude), 0),
                    maxLat: Math.max(...points.map((point) => point.latitude), 0),
                    minLng: Math.min(...points.map((point) => point.longitude), 0),
                    maxLng: Math.max(...points.map((point) => point.longitude), 0),
                  },
                };
              }).filter((route) => route.waypoints.length > 0)
            : [];
          return {
            geofences: mapped,
            routes: serverRoutes,
            advisories: await this.client.request<ResponseAdvisory[]>('/api/tourist/advisories').catch(() => []),
            fromDemoFallback: false,
            packExpiresAt: !Array.isArray(raw) ? raw.expiresAt : undefined,
            packChecksum: !Array.isArray(raw) ? raw.checksumSha256 : undefined,
          };
        }
      } catch {
        // The store keeps the last verified local pack when this flag is true.
        // Empty production results deliberately prevent a new trip from
        // starting until a valid server pack is available.
      }
    }

    if (!this.demoMode) {
      return {
        geofences: [],
        routes: [],
        advisories: [],
        fromDemoFallback: true,
      };
    }

    return {
      geofences: DEMO_GEOFENCES,
      routes: DEMO_ROUTES,
      advisories: DEMO_ADVISORIES,
      fromDemoFallback: true,
    };
  }

  async startTripRemote(trip: Trip): Promise<{ synced: boolean }> {
    if (this.demoMode) {
      return { synced: true };
    }
    try {
      await this.client.request(`/api/tourist/trips`, {
        method: 'POST',
        body: {
          tripId: trip.id,
          routeId: trip.routeId,
          plannedReturnTime: trip.plannedReturnTime,
          companions: trip.companions,
          emergencyContacts: trip.emergencyContacts,
          safetyBriefingAccepted: trip.safetyBriefingAccepted,
          offlinePackVersion: trip.routeSnapshot.offlinePackVersion,
        },
      });
      await this.client.request(`/api/tourist/trips/${trip.id}/start`, {
        method: 'POST',
        body: { startedAt: trip.startedAt },
      });
      return { synced: true };
    } catch (error) {
      // A network outage can be handled as an offline start because the
      // caller already verified a non-expired safety pack. A server response
      // (401/4xx/5xx) is authoritative and must stop the trip rather than
      // leaving the device and backend with different lifecycle state.
      if (error instanceof ApiClientError && error.status === 0) {
        return { synced: false };
      }
      throw error;
    }
  }

  async endTripRemote(tripId: string, status: 'COMPLETED' | 'CANCELLED'): Promise<{ synced: boolean }> {
    if (this.demoMode) {
      return { synced: true };
    }
    try {
      await this.client.request(`/api/tourist/trips/${tripId}/end`, {
        method: 'POST',
        body: { status, endedAt: new Date().toISOString() },
      });
      return { synced: true };
    } catch {
      return { synced: false };
    }
  }

  async pauseTripRemote(tripId: string): Promise<{ synced: boolean }> {
    if (this.demoMode) return { synced: true };
    try {
      await this.client.request(`/api/tourist/trips/${tripId}/pause`, { method: 'POST' });
      return { synced: true };
    } catch {
      return { synced: false };
    }
  }

  async resumeTripRemote(tripId: string): Promise<{ synced: boolean }> {
    if (this.demoMode) return { synced: true };
    try {
      await this.client.request(`/api/tourist/trips/${tripId}/resume`, { method: 'POST' });
      return { synced: true };
    } catch {
      return { synced: false };
    }
  }

  async sendTelemetryBatch(events: TelemetryEvent[]): Promise<{ ackedEventIds: string[] }> {
    if (events.length === 0) return { ackedEventIds: [] };
    if (this.demoMode) {
      return { ackedEventIds: events.map((e) => e.eventId) };
    }
    try {
      await this.client.request('/api/tourist/telemetry/batch', {
        method: 'POST',
        body: { events },
      });
      return { ackedEventIds: events.map((e) => e.eventId) };
    } catch {
      // Keep the event in the durable offline queue; never silently downgrade
      // telemetry to a state-changing legacy endpoint.
      throw new ApiClientError('Telemetry batch sync failed.', 0, 'NETWORK_ERROR');
    }
  }

  async submitSOS(payload: SOSPayload): Promise<SOSSubmitResponse> {
    if (this.demoMode) {
      return {
        accepted: true,
        incidentId: `SIM-SOS-${payload.eventId.slice(-6).toUpperCase()}`,
        transmissionStatus: 'RECEIVED_BY_BACKEND',
        isSimulated: true,
        serverTimestamp: new Date().toISOString(),
      };
    }

    try {
      const res = await this.client.request<{
        incidentId?: string;
        id?: string;
        status?: string;
        assignedOfficer?: string;
      }>('/api/tourist/incidents/sos', {
        method: 'POST',
        body: payload,
      });

      return {
        accepted: true,
        incidentId: res.incidentId ?? res.id ?? payload.eventId,
        transmissionStatus: res.assignedOfficer ? 'OFFICER_ASSIGNED' : 'RECEIVED_BY_BACKEND',
        assignedOfficerLabel: res.assignedOfficer,
        isSimulated: false,
        serverTimestamp: new Date().toISOString(),
      };
    } catch (err) {
      throw err;
    }
  }

  async submitCheckIn(params: {
    eventId: string;
    touristId: string;
    tripId: string | null;
    status: 'SAFE' | 'CANCEL_TRIP';
    coordinates: Coordinates | null;
    timestamp: string;
  }): Promise<CheckInSubmitResponse> {
    if (this.demoMode) {
      return {
        accepted: true,
        incidentId: `SIM-CHK-${params.eventId.slice(-6).toUpperCase()}`,
        inactivityTimerReset: params.status === 'SAFE',
        isSimulated: true,
        serverTimestamp: new Date().toISOString(),
      };
    }

    try {
      const res = await this.client.request<{ incidentId?: string }>(
        `/api/tourist/incidents/${encodeURIComponent(params.eventId)}/check-in`,
        {
          method: 'POST',
          body: {
            eventId: params.eventId,
            touristId: params.touristId,
            tripId: params.tripId,
            status: params.status,
            coordinates: params.coordinates,
            timestamp: params.timestamp,
          },
        }
      );
      return {
        accepted: true,
        incidentId: res.incidentId ?? params.eventId,
        inactivityTimerReset: params.status === 'SAFE',
        isSimulated: false,
        serverTimestamp: new Date().toISOString(),
      };
    } catch (err) {
      throw err;
    }
  }

  async submitGuidanceRequest(req: GuidanceRequest): Promise<CheckInSubmitResponse> {
    if (this.demoMode) {
      const simulatedGuidance =
        req.requestType === 'LOST'
          ? 'SIMULATED OFFICER GUIDANCE: Stay at your current spot. Follow the blue line on your Safety Map back to the nearest Forest Checkpost.'
          : req.requestType === 'MEDICAL'
          ? 'SIMULATED OFFICER GUIDANCE: First-aid team notified in demo mode. Keep the injured person warm and stationary.'
          : 'SIMULATED OFFICER GUIDANCE: Ranger station received your note. Stay on the marked ridge stones.';
      return {
        accepted: true,
        incidentId: `SIM-GUD-${req.eventId.slice(-6).toUpperCase()}`,
        inactivityTimerReset: false,
        officerGuidance: simulatedGuidance,
        isSimulated: true,
        serverTimestamp: new Date().toISOString(),
      };
    }

    try {
      const res = await this.client.request<{
        incidentId?: string;
        guidance?: string;
      }>(`/api/tourist/incidents/${encodeURIComponent(req.eventId)}/guidance`, {
        method: 'POST',
        body: req,
      });
      return {
        accepted: true,
        incidentId: res.incidentId ?? req.eventId,
        inactivityTimerReset: false,
        officerGuidance: res.guidance,
        isSimulated: false,
        serverTimestamp: new Date().toISOString(),
      };
    } catch (err) {
      // Never downgrade a guidance request to the legacy safety-check route:
      // that endpoint defaults to is_safe=true and could clear an active risk.
      throw err;
    }
  }
}
