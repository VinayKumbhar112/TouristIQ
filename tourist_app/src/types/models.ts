export type SupportedLanguage = 'en' | 'mr' | 'hi';

export type SignalStatus = 'STRONG' | 'WEAK' | 'OFFLINE';

export type RiskLevel = 'SAFE' | 'CAUTION' | 'HIGH_RISK' | 'CRITICAL';

export type GeofenceCategory =
  | 'SAFE'
  | 'CAUTION'
  | 'DANGER'
  | 'RESTRICTED'
  | 'WILDLIFE'
  | 'TIGER_PRONE'
  | 'CROWD'
  | 'WEATHER_HAZARD';

export type AlertSeverity = 'INFO' | 'CAUTION' | 'DANGER' | 'CRITICAL';

export interface Coordinates {
  latitude: number;
  longitude: number;
  altitudeMeters?: number | null;
  accuracyMeters?: number | null;
  heading?: number | null;
  speedMps?: number | null;
  timestamp: string;
}

export interface EmergencyContact {
  id: string;
  name: string;
  phoneNumber: string;
  relationship: string;
  isPrimary: boolean;
}

export interface LocalEmergencyNumbers {
  nationalEmergency: string;
  medicalAmbulance: string;
  forestAndWildlifeHelpline: string;
  touristPoliceHelpline: string;
}

export interface TouristProfile {
  touristId: string;
  fullName: string;
  age: number;
  nationality: string;
  phoneNumber: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  extraEmergencyContacts: EmergencyContact[];
  medicalNotes: string;
  bloodGroup?: string;
  preferredLanguage: SupportedLanguage;
  consentLocationMonitoring: boolean;
  consentEmergencyDataSharing: boolean;
  consentTimestamp: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuthSession {
  touristId: string;
  token: string;
  refreshToken?: string;
  expiresAt: string;
  isDemoSession: boolean;
}

export interface SafePoint {
  id: string;
  name: string;
  kind: 'FOREST_CHECKPOST' | 'RANGER_STATION' | 'RESCUE_SHELTER' | 'BASE_VILLAGE';
  coordinate: { latitude: number; longitude: number };
  notes: string;
}

export interface Hazard {
  id: string;
  title: string;
  category: GeofenceCategory;
  severity: AlertSeverity;
  description: string;
  recommendedAction: string;
  weatherType?: 'RAIN' | 'FLOOD' | 'LANDSLIDE' | 'LIGHTNING' | 'LOW_VISIBILITY';
  activeFrom: string;
  activeUntil?: string;
  isSimulated: boolean;
}

export interface Geofence {
  id: string;
  name: string;
  category: GeofenceCategory;
  severity: AlertSeverity;
  shape: 'CIRCLE' | 'POLYGON';
  center?: { latitude: number; longitude: number };
  radiusMeters?: number;
  polygon?: Array<{ latitude: number; longitude: number }>;
  warningBufferMeters: number;
  explanation: string;
  recommendedAction: string;
  prohibitedEntry: boolean;
  weatherType?: 'RAIN' | 'FLOOD' | 'LANDSLIDE' | 'LIGHTNING' | 'LOW_VISIBILITY';
  isSimulated: boolean;
}

export interface PlannedRoute {
  id: string;
  destinationName: string;
  regionName: string;
  trailName: string;
  difficulty: 'EASY' | 'MODERATE' | 'CHALLENGING';
  estimatedDurationMinutes: number;
  totalDistanceMeters: number;
  waypoints: Array<{ latitude: number; longitude: number }>;
  safePoints: SafePoint[];
  offlinePackVersion: string;
  supportedBounds: {
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
  };
}

export type TripStatus = 'PLANNED' | 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'CANCELLED';

export interface Trip {
  id: string;
  touristId: string;
  destinationName: string;
  routeId: string;
  routeSnapshot: PlannedRoute;
  plannedReturnTime: string;
  companions: string[];
  emergencyContacts: EmergencyContact[];
  safetyBriefingAccepted: boolean;
  status: TripStatus;
  startedAt?: string;
  endedAt?: string;
  lastCheckInAt?: string;
  isSimulated: boolean;
}

export interface TelemetryMetadata {
  schemaVersion?: number;
  deviceId?: string;
  occurredAt?: string;
}

export type TelemetryEvent = TelemetryMetadata & (
  | {
      eventId: string;
      eventType: 'GPS_PING';
      touristId: string;
      tripId: string;
      coordinates: Coordinates;
      batteryLevel: number | null;
      signalStatus: SignalStatus;
      distanceFromRouteMeters: number;
      currentGeofenceId: string | null;
      timestamp: string;
      isSimulated: boolean;
    }
  | {
      eventId: string;
      eventType: 'GEOFENCE_TRANSITION';
      touristId: string;
      tripId: string;
      geofenceId: string;
      geofenceName: string;
      category: GeofenceCategory;
      transition: 'APPROACHING' | 'ENTERED' | 'EXITED';
      coordinates: Coordinates;
      timestamp: string;
      isSimulated: boolean;
    }
  | {
      eventId: string;
      eventType: 'ROUTE_DEVIATION';
      touristId: string;
      tripId: string;
      distanceFromRouteMeters: number;
      coordinates: Coordinates;
      timestamp: string;
      isSimulated: boolean;
    }
  | {
      eventId: string;
      eventType: 'SIGNAL_LOSS';
      touristId: string;
      tripId: string;
      lastKnownCoordinates: Coordinates;
      timestamp: string;
      isSimulated: boolean;
    }
  | {
      eventId: string;
      eventType: 'BATTERY_LOW';
      touristId: string;
      tripId: string;
      batteryLevel: number;
      coordinates: Coordinates | null;
      timestamp: string;
      isSimulated: boolean;
    }
);

export type SafetyAlert =
  | {
      id: string;
      kind: 'GEOFENCE';
      category: GeofenceCategory;
      severity: AlertSeverity;
      zoneId: string;
      zoneName: string;
      title: string;
      explanation: string;
      recommendedAction: string;
      navigateToSafeRouteAvailable: boolean;
      acknowledged: boolean;
      acknowledgedAt?: string;
      timestamp: string;
      isSimulated: boolean;
    }
  | {
      id: string;
      kind: 'ROUTE_DEVIATION';
      category: 'CAUTION' | 'DANGER';
      severity: 'CAUTION' | 'DANGER';
      zoneId: string;
      zoneName: string;
      distanceMeters: number;
      title: string;
      explanation: string;
      recommendedAction: string;
      navigateToSafeRouteAvailable: true;
      acknowledged: boolean;
      acknowledgedAt?: string;
      timestamp: string;
      isSimulated: boolean;
    }
  | {
      id: string;
      kind: 'SIGNAL_LOSS' | 'WEATHER' | 'BATTERY' | 'GPS_ACCURACY';
      category: GeofenceCategory;
      severity: AlertSeverity;
      zoneId: string;
      zoneName: string;
      title: string;
      explanation: string;
      recommendedAction: string;
      navigateToSafeRouteAvailable: boolean;
      acknowledged: boolean;
      acknowledgedAt?: string;
      timestamp: string;
      isSimulated: boolean;
    };

export interface SOSPayload {
  eventId: string;
  schemaVersion?: number;
  deviceId?: string;
  occurredAt?: string;
  touristId: string;
  tripId: string | null;
  currentLatitude: number | null;
  currentLongitude: number | null;
  lastKnownLatitude: number | null;
  lastKnownLongitude: number | null;
  gpsAccuracyMeters: number | null;
  timestamp: string;
  batteryLevel: number | null;
  signalStatus: SignalStatus;
  currentRouteId: string | null;
  currentRouteName: string | null;
  currentGeofenceId: string | null;
  currentGeofenceName: string | null;
  activeHazards: string[];
  emergencyContacts: EmergencyContact[];
  touristMessage?: string;
  devicePlatform: string;
  appVersion: string;
  isSimulated: boolean;
}

export type IncidentTransmissionState =
  | 'QUEUED_OFFLINE'
  | 'SENDING'
  | 'RECEIVED_BY_BACKEND'
  | 'OFFICER_ASSIGNED'
  | 'RESOLVED'
  | 'FAILED_RETRYING';

export type Incident =
  | {
      id: string;
      eventId: string;
      incidentType: 'SOS';
      severity: 'CRITICAL';
      touristId: string;
      tripId: string | null;
      payload: SOSPayload;
      transmissionState: IncidentTransmissionState;
      backendIncidentId?: string;
      assignedOfficerLabel?: string;
      createdAt: string;
      acknowledgedAt?: string;
      isSimulated: boolean;
    }
  | {
      id: string;
      eventId: string;
      incidentType: 'GUIDANCE' | 'MEDICAL' | 'LOST' | 'SAFE_CHECK_IN';
      severity: AlertSeverity;
      touristId: string;
      tripId: string | null;
      message: string;
      coordinates: Coordinates | null;
      transmissionState: IncidentTransmissionState;
      backendIncidentId?: string;
      officerGuidance?: string;
      createdAt: string;
      acknowledgedAt?: string;
      isSimulated: boolean;
    };

export interface GuidanceRequest {
  eventId: string;
  touristId: string;
  tripId: string | null;
  requestType: 'GUIDANCE' | 'MEDICAL' | 'LOST';
  message: string;
  coordinates: Coordinates | null;
  batteryLevel: number | null;
  signalStatus: SignalStatus;
  timestamp: string;
  isSimulated: boolean;
}

export interface ResponseAdvisory {
  id: string;
  incidentId?: string;
  title: string;
  message: string;
  senderRole: 'SAFETY_OFFICER' | 'FOREST_CONTROL' | 'WEATHER_DESK';
  severity: AlertSeverity;
  recommendedAction: string;
  issuedAt: string;
  read: boolean;
  isSimulated: boolean;
}

export type SyncQueueItem =
  | {
      id: string;
      eventId: string;
      kind: 'TELEMETRY';
      payload: TelemetryEvent;
      attempts: number;
      nextRetryAt: number;
      createdAt: string;
      lastError?: string;
      acked: boolean;
    }
  | {
      id: string;
      eventId: string;
      kind: 'SOS';
      payload: SOSPayload;
      attempts: number;
      nextRetryAt: number;
      createdAt: string;
      lastError?: string;
      acked: boolean;
    }
  | {
      id: string;
      eventId: string;
      kind: 'CHECK_IN';
      payload: {
        eventId: string;
        touristId: string;
        tripId: string | null;
        status: 'SAFE' | 'CANCEL_TRIP';
        coordinates: Coordinates | null;
        timestamp: string;
        isSimulated: boolean;
      };
      attempts: number;
      nextRetryAt: number;
      createdAt: string;
      lastError?: string;
      acked: boolean;
    }
  | {
      id: string;
      eventId: string;
      kind: 'GUIDANCE';
      payload: GuidanceRequest;
      attempts: number;
      nextRetryAt: number;
      createdAt: string;
      lastError?: string;
      acked: boolean;
    };

export interface PermissionState {
  foregroundLocation: 'GRANTED' | 'DENIED' | 'UNDETERMINED';
  backgroundLocation: 'GRANTED' | 'DENIED' | 'UNDETERMINED';
  notifications: 'GRANTED' | 'DENIED' | 'UNDETERMINED';
}

export interface AppErrorAction {
  code:
    | 'GPS_PERMISSION_DENIED'
    | 'BACKGROUND_PERMISSION_DENIED'
    | 'WEAK_GPS'
    | 'NO_INTERNET'
    | 'BACKEND_UNAVAILABLE'
    | 'WS_DISCONNECTED'
    | 'INVALID_RESPONSE'
    | 'EXPIRED_SESSION'
    | 'SOS_RETRY_FAILED'
    | 'OUTSIDE_REGION'
    | 'LOW_BATTERY'
    | 'CLOCK_SKEW';
  title: string;
  message: string;
  actionLabel: string;
  actionType: 'OPEN_SETTINGS' | 'RETRY_SYNC' | 'RELOGIN' | 'ENABLE_DEMO' | 'VIEW_OFFLINE' | 'DISMISS';
}
