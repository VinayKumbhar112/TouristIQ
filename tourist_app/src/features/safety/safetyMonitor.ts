import { APP_CONFIG } from '../../constants/config';
import type {
  AppErrorAction,
  Coordinates,
  Geofence,
  RiskLevel,
  SafetyAlert,
  SignalStatus,
  TelemetryEvent,
  Trip,
} from '../../types/models';
import {
  buildAlertDedupeKey,
  buildGeofenceAlert,
  buildRouteDeviationAlert,
  computeOverallRiskLevel,
  recordAlertEmission,
  shouldEmitAlert,
  type AlertCooldownMap,
} from '../../utils/alerts';
import {
  distanceFromRouteMeters,
  estimatedRemainingDistanceMeters,
  evaluateGeofenceHit,
  isWithinSupportedRegion,
} from '../../utils/geo';
import { createConflictSafeId } from '../../utils/ids';

export interface EvaluatePositionInput {
  touristId: string;
  deviceId?: string | null;
  trip: Trip;
  coordinates: Coordinates;
  geofences: Geofence[];
  signalStatus: SignalStatus;
  batteryLevel: number | null;
  hasActiveSos: boolean;
  cooldownMap: AlertCooldownMap;
  previousGeofenceId: string | null;
  nowMs?: number;
}

export interface EvaluatePositionOutput {
  currentGeofence: Geofence | null;
  approachingGeofences: Geofence[];
  distanceFromRouteMeters: number;
  distanceRemainingMeters: number;
  riskLevel: RiskLevel;
  emittedAlerts: SafetyAlert[];
  telemetryEvents: TelemetryEvent[];
  updatedCooldownMap: AlertCooldownMap;
  errors: AppErrorAction[];
}

export function evaluateTouristPosition(
  input: EvaluatePositionInput
): EvaluatePositionOutput {
  const nowMs = input.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  let cooldownMap = { ...input.cooldownMap };
  const emittedAlerts: SafetyAlert[] = [];
  const telemetryEvents: TelemetryEvent[] = [];
  const errors: AppErrorAction[] = [];

  const insideList: Geofence[] = [];
  const approachingGeofences: Geofence[] = [];

  for (const gf of input.geofences) {
    const hit = evaluateGeofenceHit(input.coordinates, gf);
    if (hit === 'INSIDE') {
      insideList.push(gf);
    } else if (hit === 'APPROACHING') {
      approachingGeofences.push(gf);
    }
  }

  // Pick highest-severity inside geofence
  const priorityOrder: Record<string, number> = {
    TIGER_PRONE: 7,
    DANGER: 6,
    RESTRICTED: 5,
    WILDLIFE: 4,
    WEATHER_HAZARD: 3,
    CAUTION: 2,
    CROWD: 1,
    SAFE: 0,
  };
  insideList.sort(
    (a, b) => (priorityOrder[b.category] ?? 0) - (priorityOrder[a.category] ?? 0)
  );
  const currentGeofence = insideList[0] ?? null;

  // Geofence entered alerts
  for (const gf of insideList) {
    if (gf.category === 'SAFE' && input.previousGeofenceId === gf.id) {
      continue;
    }
    const key = buildAlertDedupeKey(gf.id, gf.category, 'ENTERED');
    if (shouldEmitAlert(cooldownMap, key, nowMs)) {
      cooldownMap = recordAlertEmission(cooldownMap, key, nowMs);
      emittedAlerts.push(buildGeofenceAlert(gf, 'ENTERED', nowIso));
      telemetryEvents.push({
        eventId: createConflictSafeId('tel'),
        eventType: 'GEOFENCE_TRANSITION',
        touristId: input.touristId,
        tripId: input.trip.id,
        geofenceId: gf.id,
        geofenceName: gf.name,
        category: gf.category,
        transition: 'ENTERED',
        coordinates: input.coordinates,
        timestamp: nowIso,
        isSimulated: input.trip.isSimulated || gf.isSimulated,
      });
    }
  }

  // Geofence approaching alerts (skip SAFE zone approach)
  for (const gf of approachingGeofences) {
    if (gf.category === 'SAFE') continue;
    const key = buildAlertDedupeKey(gf.id, gf.category, 'APPROACHING');
    if (shouldEmitAlert(cooldownMap, key, nowMs)) {
      cooldownMap = recordAlertEmission(cooldownMap, key, nowMs);
      emittedAlerts.push(buildGeofenceAlert(gf, 'APPROACHING', nowIso));
      telemetryEvents.push({
        eventId: createConflictSafeId('tel'),
        eventType: 'GEOFENCE_TRANSITION',
        touristId: input.touristId,
        tripId: input.trip.id,
        geofenceId: gf.id,
        geofenceName: gf.name,
        category: gf.category,
        transition: 'APPROACHING',
        coordinates: input.coordinates,
        timestamp: nowIso,
        isSimulated: input.trip.isSimulated || gf.isSimulated,
      });
    }
  }

  const waypoints = input.trip.routeSnapshot.waypoints;
  const distFromRoute = distanceFromRouteMeters(input.coordinates, waypoints);
  const distRemaining = estimatedRemainingDistanceMeters(input.coordinates, waypoints);

  if (distFromRoute >= APP_CONFIG.routeDeviationCautionMeters) {
    const devSeverity =
      distFromRoute >= APP_CONFIG.routeDeviationDangerMeters ? 'DANGER' : 'CAUTION';
    const key = buildAlertDedupeKey('route-deviation', devSeverity, 'DEVIATION');
    if (shouldEmitAlert(cooldownMap, key, nowMs)) {
      cooldownMap = recordAlertEmission(cooldownMap, key, nowMs);
      emittedAlerts.push(
        buildRouteDeviationAlert(
          distFromRoute,
          input.trip.routeSnapshot.trailName,
          input.trip.isSimulated,
          nowIso
        )
      );
      telemetryEvents.push({
        eventId: createConflictSafeId('tel'),
        eventType: 'ROUTE_DEVIATION',
        touristId: input.touristId,
        tripId: input.trip.id,
        distanceFromRouteMeters: distFromRoute,
        coordinates: input.coordinates,
        timestamp: nowIso,
        isSimulated: input.trip.isSimulated,
      });
    }
  }

  // Always record GPS ping telemetry during active trip
  telemetryEvents.push({
    eventId: createConflictSafeId('tel'),
    eventType: 'GPS_PING',
    touristId: input.touristId,
    tripId: input.trip.id,
    coordinates: input.coordinates,
    batteryLevel: input.batteryLevel,
    signalStatus: input.signalStatus,
    distanceFromRouteMeters: distFromRoute,
    currentGeofenceId: currentGeofence?.id ?? null,
    timestamp: nowIso,
    isSimulated: input.trip.isSimulated,
  });

  if (
    input.coordinates.accuracyMeters != null &&
    input.coordinates.accuracyMeters > APP_CONFIG.weakGpsAccuracyMeters
  ) {
    errors.push({
      code: 'WEAK_GPS',
      title: 'Weak GPS Signal',
      message: `Location accuracy is currently ±${Math.round(
        input.coordinates.accuracyMeters
      )}m under tree cover or valley walls.`,
      actionLabel: 'Move to Open Sky',
      actionType: 'DISMISS',
    });
  }

  if (!isWithinSupportedRegion(input.coordinates, input.trip.routeSnapshot.supportedBounds)) {
    errors.push({
      code: 'OUTSIDE_REGION',
      title: 'Outside Cached Trail Region',
      message:
        'Your GPS position is outside the offline trail pack bounds for this route.',
      actionLabel: 'Check Map',
      actionType: 'DISMISS',
    });
  }

  if (
    input.batteryLevel != null &&
    input.batteryLevel <= APP_CONFIG.lowBatteryThreshold
  ) {
    errors.push({
      code: 'LOW_BATTERY',
      title: 'Low Phone Battery',
      message: `Battery is at ${Math.round(
        input.batteryLevel * 100
      )}%. Enable battery saver and carry a power bank if available.`,
      actionLabel: 'Dismiss',
      actionType: 'DISMISS',
    });
  }

  const riskLevel = computeOverallRiskLevel({
    insideGeofence: currentGeofence,
    approachingGeofences,
    distanceFromRouteMeters: distFromRoute,
    signalStatus: input.signalStatus,
    hasActiveSos: input.hasActiveSos,
  });

  return {
    currentGeofence,
    approachingGeofences,
    distanceFromRouteMeters: distFromRoute,
    distanceRemainingMeters: distRemaining,
    riskLevel,
    emittedAlerts,
    telemetryEvents: telemetryEvents.map((event) => ({
      ...event,
      schemaVersion: 1,
      deviceId: input.deviceId ?? undefined,
      occurredAt: event.timestamp,
    })),
    updatedCooldownMap: cooldownMap,
    errors,
  };
}
