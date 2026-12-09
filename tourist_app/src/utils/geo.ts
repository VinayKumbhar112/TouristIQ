import type { Geofence, PlannedRoute, SafePoint } from '../types/models';

export interface LatLng {
  latitude: number;
  longitude: number;
}

const EARTH_RADIUS_METERS = 6_371_000;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function distanceMeters(a: LatLng, b: LatLng): number {
  const dLat = toRadians(b.latitude - a.latitude);
  const dLng = toRadians(b.longitude - a.longitude);
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);

  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;

  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return EARTH_RADIUS_METERS * c;
}

export function isPointInPolygon(point: LatLng, polygon: LatLng[]): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].longitude;
    const yi = polygon[i].latitude;
    const xj = polygon[j].longitude;
    const yj = polygon[j].latitude;

    const intersect =
      yi > point.latitude !== yj > point.latitude &&
      point.longitude <
        ((xj - xi) * (point.latitude - yi)) / (yj - yi + Number.EPSILON) + xi;

    if (intersect) {
      inside = !inside;
    }
  }
  return inside;
}

function projectToLocalMeters(point: LatLng, origin: LatLng): { x: number; y: number } {
  const cosLat = Math.cos(toRadians(origin.latitude));
  const x = toRadians(point.longitude - origin.longitude) * EARTH_RADIUS_METERS * cosLat;
  const y = toRadians(point.latitude - origin.latitude) * EARTH_RADIUS_METERS;
  return { x, y };
}

function localMetersToLatLng(xy: { x: number; y: number }, origin: LatLng): LatLng {
  const cosLat = Math.cos(toRadians(origin.latitude));
  const latitude = origin.latitude + (xy.y / EARTH_RADIUS_METERS) * (180 / Math.PI);
  const longitude =
    origin.longitude +
    (xy.x / (EARTH_RADIUS_METERS * Math.max(cosLat, 0.0001))) * (180 / Math.PI);
  return { latitude, longitude };
}

export function nearestPointOnSegment(
  point: LatLng,
  segStart: LatLng,
  segEnd: LatLng
): { coordinate: LatLng; distanceMeters: number } {
  const p = projectToLocalMeters(point, segStart);
  const a = { x: 0, y: 0 };
  const b = projectToLocalMeters(segEnd, segStart);

  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;

  if (lenSq <= 0.0001) {
    return {
      coordinate: segStart,
      distanceMeters: distanceMeters(point, segStart),
    };
  }

  const t = Math.max(0, Math.min(1, (p.x * abx + p.y * aby) / lenSq));
  const proj = { x: a.x + t * abx, y: a.y + t * aby };
  const coordinate = localMetersToLatLng(proj, segStart);
  return {
    coordinate,
    distanceMeters: distanceMeters(point, coordinate),
  };
}

export function nearestPointOnRoute(
  point: LatLng,
  waypoints: LatLng[]
): { coordinate: LatLng | null; distanceMeters: number; segmentIndex: number } {
  if (waypoints.length === 0) {
    return { coordinate: null, distanceMeters: 0, segmentIndex: -1 };
  }
  if (waypoints.length === 1) {
    return {
      coordinate: waypoints[0],
      distanceMeters: distanceMeters(point, waypoints[0]),
      segmentIndex: 0,
    };
  }

  let bestDistance = Number.POSITIVE_INFINITY;
  let bestCoord: LatLng = waypoints[0];
  let bestSeg = 0;

  for (let i = 0; i < waypoints.length - 1; i++) {
    const res = nearestPointOnSegment(point, waypoints[i], waypoints[i + 1]);
    if (res.distanceMeters < bestDistance) {
      bestDistance = res.distanceMeters;
      bestCoord = res.coordinate;
      bestSeg = i;
    }
  }

  return {
    coordinate: bestCoord,
    distanceMeters: Math.round(bestDistance),
    segmentIndex: bestSeg,
  };
}

export function distanceFromRouteMeters(point: LatLng, waypoints: LatLng[]): number {
  return nearestPointOnRoute(point, waypoints).distanceMeters;
}

export function estimatedRemainingDistanceMeters(
  point: LatLng,
  waypoints: LatLng[]
): number {
  if (waypoints.length < 2) return 0;
  const nearest = nearestPointOnRoute(point, waypoints);
  if (!nearest.coordinate || nearest.segmentIndex < 0) return 0;

  let remaining = distanceMeters(nearest.coordinate, waypoints[nearest.segmentIndex + 1]);
  for (let i = nearest.segmentIndex + 1; i < waypoints.length - 1; i++) {
    remaining += distanceMeters(waypoints[i], waypoints[i + 1]);
  }
  return Math.round(remaining);
}

export function distanceToGeofenceEdgeMeters(
  point: LatLng,
  geofence: Geofence
): number {
  if (geofence.shape === 'CIRCLE' && geofence.center && geofence.radiusMeters != null) {
    const distFromCenter = distanceMeters(point, geofence.center);
    return distFromCenter - geofence.radiusMeters;
  }

  if (geofence.shape === 'POLYGON' && geofence.polygon && geofence.polygon.length >= 3) {
    if (isPointInPolygon(point, geofence.polygon)) {
      return -1;
    }
    let minEdgeDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < geofence.polygon.length; i++) {
      const start = geofence.polygon[i];
      const end = geofence.polygon[(i + 1) % geofence.polygon.length];
      const seg = nearestPointOnSegment(point, start, end);
      if (seg.distanceMeters < minEdgeDist) {
        minEdgeDist = seg.distanceMeters;
      }
    }
    return minEdgeDist;
  }

  return Number.POSITIVE_INFINITY;
}

export type GeofenceHitStatus = 'INSIDE' | 'APPROACHING' | 'OUTSIDE';

export function evaluateGeofenceHit(
  point: LatLng,
  geofence: Geofence
): GeofenceHitStatus {
  const edgeDist = distanceToGeofenceEdgeMeters(point, geofence);
  if (edgeDist <= 0) {
    return 'INSIDE';
  }
  if (geofence.warningBufferMeters > 0 && edgeDist <= geofence.warningBufferMeters) {
    return 'APPROACHING';
  }
  return 'OUTSIDE';
}

export function findNearestSafePoint(
  point: LatLng,
  safePoints: SafePoint[]
): { safePoint: SafePoint; distanceMeters: number } | null {
  if (safePoints.length === 0) return null;
  let best = safePoints[0];
  let bestDist = distanceMeters(point, safePoints[0].coordinate);
  for (let i = 1; i < safePoints.length; i++) {
    const d = distanceMeters(point, safePoints[i].coordinate);
    if (d < bestDist) {
      bestDist = d;
      best = safePoints[i];
    }
  }
  return { safePoint: best, distanceMeters: Math.round(bestDist) };
}

export function isWithinSupportedRegion(
  point: LatLng,
  bounds: PlannedRoute['supportedBounds']
): boolean {
  return (
    point.latitude >= bounds.minLat &&
    point.latitude <= bounds.maxLat &&
    point.longitude >= bounds.minLng &&
    point.longitude <= bounds.maxLng
  );
}
