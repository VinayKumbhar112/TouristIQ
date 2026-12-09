import { APP_CONFIG } from '../constants/config';
import type {
  AlertSeverity,
  Coordinates,
  Geofence,
  GeofenceCategory,
  RiskLevel,
  SafetyAlert,
  SignalStatus,
} from '../types/models';
import { createConflictSafeId } from './ids';

export type AlertCooldownMap = Record<string, number>;

export function buildAlertDedupeKey(
  zoneId: string,
  category: GeofenceCategory | string,
  transition: string
): string {
  return `${zoneId}::${category}::${transition}`;
}

export function shouldEmitAlert(
  cooldownMap: AlertCooldownMap,
  dedupeKey: string,
  nowMs: number,
  cooldownMs: number = APP_CONFIG.alertCooldownMs
): boolean {
  const lastEmittedAt = cooldownMap[dedupeKey];
  if (lastEmittedAt == null) return true;
  return nowMs - lastEmittedAt >= cooldownMs;
}

export function recordAlertEmission(
  cooldownMap: AlertCooldownMap,
  dedupeKey: string,
  nowMs: number
): AlertCooldownMap {
  return {
    ...cooldownMap,
    [dedupeKey]: nowMs,
  };
}

export function severityForCategory(category: GeofenceCategory): AlertSeverity {
  switch (category) {
    case 'DANGER':
    case 'TIGER_PRONE':
      return 'CRITICAL';
    case 'RESTRICTED':
    case 'WILDLIFE':
      return 'DANGER';
    case 'CAUTION':
    case 'CROWD':
    case 'WEATHER_HAZARD':
      return 'CAUTION';
    case 'SAFE':
    default:
      return 'INFO';
  }
}

export function buildGeofenceAlert(
  geofence: Geofence,
  transition: 'APPROACHING' | 'ENTERED',
  nowIso: string = new Date().toISOString()
): SafetyAlert {
  const isApproaching = transition === 'APPROACHING';
  let title = '';
  let explanation = geofence.explanation;

  switch (geofence.category) {
    case 'TIGER_PRONE':
      title = isApproaching
        ? `Approaching Tiger-Prone Zone: ${geofence.name}`
        : `CRITICAL: Inside Tiger-Prone Zone (${geofence.name})`;
      explanation = `${geofence.explanation} Keep calm, stay upright, and do not move deeper into cover.`;
      break;
    case 'WILDLIFE':
      title = isApproaching
        ? `Approaching Wildlife Corridor: ${geofence.name}`
        : `Wildlife Warning: Inside ${geofence.name}`;
      break;
    case 'RESTRICTED':
      title = isApproaching
        ? `Approaching Restricted Area: ${geofence.name}`
        : `Entry Prohibited: Restricted Zone (${geofence.name})`;
      explanation = `Entry into this zone is prohibited. ${geofence.explanation}`;
      break;
    case 'DANGER':
      title = isApproaching
        ? `Danger Ahead: ${geofence.name}`
        : `DANGER ZONE: ${geofence.name}`;
      break;
    case 'WEATHER_HAZARD':
      title = `Weather Hazard (${geofence.weatherType ?? 'HAZARD'}): ${geofence.name}`;
      break;
    case 'CROWD':
      title = `Crowded Section: ${geofence.name}`;
      break;
    case 'CAUTION':
      title = isApproaching
        ? `Caution Ahead: ${geofence.name}`
        : `Caution Area: ${geofence.name}`;
      break;
    case 'SAFE':
    default:
      title = `Safe Zone: ${geofence.name}`;
      break;
  }

  return {
    id: createConflictSafeId('alert'),
    kind: 'GEOFENCE',
    category: geofence.category,
    severity:
      isApproaching && geofence.severity === 'CRITICAL'
        ? 'DANGER'
        : geofence.severity,
    zoneId: geofence.id,
    zoneName: geofence.name,
    title,
    explanation,
    recommendedAction: geofence.recommendedAction,
    navigateToSafeRouteAvailable: geofence.category !== 'SAFE',
    acknowledged: false,
    timestamp: nowIso,
    isSimulated: geofence.isSimulated,
  };
}

export function buildRouteDeviationAlert(
  distanceMeters: number,
  routeName: string,
  isSimulated: boolean,
  nowIso: string = new Date().toISOString()
): SafetyAlert {
  const isDanger = distanceMeters >= APP_CONFIG.routeDeviationDangerMeters;
  return {
    id: createConflictSafeId('alert'),
    kind: 'ROUTE_DEVIATION',
    category: isDanger ? 'DANGER' : 'CAUTION',
    severity: isDanger ? 'DANGER' : 'CAUTION',
    zoneId: 'route-deviation',
    zoneName: routeName,
    distanceMeters,
    title: isDanger
      ? `Off Planned Trail by ${distanceMeters}m`
      : `Drifting Off Trail (${distanceMeters}m)`,
    explanation: `You are ${distanceMeters} meters away from the marked ${routeName} trail.`,
    recommendedAction:
      'Stop and look for trail markers. Use "Navigate Back to Safe Route" to rejoin the planned path.',
    navigateToSafeRouteAvailable: true,
    acknowledged: false,
    timestamp: nowIso,
    isSimulated,
  };
}

export function buildSignalLossAlert(
  lastKnown: Coordinates | null,
  isSimulated: boolean,
  nowIso: string = new Date().toISOString()
): SafetyAlert {
  const coordText = lastKnown
    ? `${lastKnown.latitude.toFixed(5)}, ${lastKnown.longitude.toFixed(5)}`
    : 'none recorded yet';
  return {
    id: createConflictSafeId('alert'),
    kind: 'SIGNAL_LOSS',
    category: 'CAUTION',
    severity: 'CAUTION',
    zoneId: 'signal-loss',
    zoneName: 'Connectivity Status',
    title: 'Mobile Signal Lost — Offline Safety Active',
    explanation: `No mobile data signal. TouristIQ is using your last known location (${coordText}) and continues local GPS & hazard checks offline.`,
    recommendedAction:
      'Keep your trip active. Any check-ins or SOS will be saved on your device and sent automatically when signal returns.',
    navigateToSafeRouteAvailable: true,
    acknowledged: false,
    timestamp: nowIso,
    isSimulated,
  };
}

export function computeOverallRiskLevel(params: {
  insideGeofence: Geofence | null;
  approachingGeofences: Geofence[];
  distanceFromRouteMeters: number;
  signalStatus: SignalStatus;
  hasActiveSos: boolean;
}): RiskLevel {
  if (params.hasActiveSos) return 'CRITICAL';

  if (
    params.insideGeofence &&
    (params.insideGeofence.category === 'DANGER' ||
      params.insideGeofence.category === 'TIGER_PRONE')
  ) {
    return 'CRITICAL';
  }

  if (
    params.insideGeofence &&
    (params.insideGeofence.category === 'RESTRICTED' ||
      params.insideGeofence.category === 'WILDLIFE')
  ) {
    return 'HIGH_RISK';
  }

  if (params.distanceFromRouteMeters >= APP_CONFIG.routeDeviationDangerMeters) {
    return 'HIGH_RISK';
  }

  if (
    params.insideGeofence?.category === 'CAUTION' ||
    params.insideGeofence?.category === 'WEATHER_HAZARD' ||
    params.insideGeofence?.category === 'CROWD' ||
    params.approachingGeofences.some((g) => g.category !== 'SAFE') ||
    params.distanceFromRouteMeters >= APP_CONFIG.routeDeviationCautionMeters ||
    params.signalStatus === 'OFFLINE'
  ) {
    return 'CAUTION';
  }

  return 'SAFE';
}
