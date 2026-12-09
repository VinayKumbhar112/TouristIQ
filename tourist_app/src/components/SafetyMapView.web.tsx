import React, { useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  Circle,
  MapContainer,
  Marker,
  Polygon,
  Polyline,
  TileLayer,
  useMap,
} from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './leaflet.css';
import { categoryColor, type SafetyMapViewProps } from './mapShared';
import { nearestPointOnRoute } from '../utils/geo';

const DEFAULT_CENTER: [number, number] = [19.3905, 73.7702];

function toLatLng(point: { latitude: number; longitude: number }): [number, number] {
  return [point.latitude, point.longitude];
}

function MapViewport({
  points,
  fallbackCenter,
}: {
  points: Array<{ latitude: number; longitude: number }>;
  fallbackCenter: [number, number];
}) {
  const map = useMap();

  useEffect(() => {
    if (points.length < 2) {
      map.setView(fallbackCenter, 14);
      return;
    }

    map.fitBounds(
      L.latLngBounds(points.map((point) => toLatLng(point))),
      { padding: [28, 28], maxZoom: 15 },
    );
  }, [fallbackCenter, map, points]);

  return null;
}

function safePointIcon() {
  return L.divIcon({
    className: 'touristiq-safe-marker',
    html: '<span aria-hidden="true">+</span>',
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });
}

function currentLocationIcon() {
  return L.divIcon({
    className: 'touristiq-current-marker',
    html: '<span aria-hidden="true"></span>',
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
}

export function SafetyMapView({
  route,
  geofences,
  currentLocation,
  breadcrumbs = [],
  isOnline,
  height = 320,
  showReturnLine = true,
}: SafetyMapViewProps) {
  const waypoints = route?.waypoints ?? [];
  const fallbackCenter = toLatLng(currentLocation ?? waypoints[0] ?? {
    latitude: DEFAULT_CENTER[0],
    longitude: DEFAULT_CENTER[1],
  });
  const anchor = waypoints[0];
  const visibleGeofences = geofences.filter((geofence) => {
    const point = geofence.center ?? geofence.polygon?.[0];
    return !anchor || !point
      ? true
      : Math.abs(point.latitude - anchor.latitude) < 0.08 &&
          Math.abs(point.longitude - anchor.longitude) < 0.08;
  });
  const nearest = currentLocation && waypoints.length > 0
    ? nearestPointOnRoute(currentLocation, waypoints)
    : null;
  const returnPath = currentLocation && breadcrumbs.length > 1
    ? [currentLocation, ...[...breadcrumbs].reverse()]
    : null;
  const viewportPoints = useMemo(
    () => [
      ...waypoints,
      ...(currentLocation ? [currentLocation] : []),
      ...visibleGeofences.flatMap((geofence) =>
        geofence.center ? [geofence.center] : geofence.polygon ?? []),
    ],
    [currentLocation, visibleGeofences, waypoints],
  );

  return (
    <View style={[styles.container, { height }]}>
      <MapContainer
        center={fallbackCenter}
        zoom={14}
        scrollWheelZoom
        zoomControl={false}
        style={styles.map}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapViewport points={viewportPoints} fallbackCenter={fallbackCenter} />

        {waypoints.length > 1 && (
          <Polyline
            positions={waypoints.map(toLatLng)}
            pathOptions={{ color: '#0369A1', weight: 6, opacity: 0.92 }}
          />
        )}

        {showReturnLine && returnPath && returnPath.length > 1 ? (
          <Polyline
            positions={returnPath.map(toLatLng)}
            pathOptions={{ color: '#0284C7', weight: 3, dashArray: '7 8' }}
          />
        ) : showReturnLine && currentLocation && nearest?.coordinate && nearest.distanceMeters > 25 ? (
          <Polyline
            positions={[toLatLng(currentLocation), toLatLng(nearest.coordinate)]}
            pathOptions={{ color: '#0284C7', weight: 3, dashArray: '7 8' }}
          />
        ) : null}

        {visibleGeofences.map((geofence) => {
          const colors = categoryColor(geofence.category);
          const pathOptions = {
            color: colors.stroke,
            fillColor: colors.fill,
            fillOpacity: 0.32,
            weight: 2,
          };

          if (geofence.shape === 'CIRCLE' && geofence.center && geofence.radiusMeters) {
            return (
              <Circle
                key={geofence.id}
                center={toLatLng(geofence.center)}
                radius={geofence.radiusMeters}
                pathOptions={pathOptions}
              />
            );
          }

          if (geofence.shape === 'POLYGON' && geofence.polygon && geofence.polygon.length >= 3) {
            return (
              <Polygon
                key={geofence.id}
                positions={geofence.polygon.map(toLatLng)}
                pathOptions={pathOptions}
              />
            );
          }

          return null;
        })}

        {(route?.safePoints ?? []).map((safePoint) => (
          <Marker
            key={safePoint.id}
            position={toLatLng(safePoint.coordinate)}
            icon={safePointIcon()}
            title={safePoint.name}
          />
        ))}

        {currentLocation && (
          <Marker
            position={toLatLng(currentLocation)}
            icon={currentLocationIcon()}
            title="You are here"
          />
        )}
      </MapContainer>

      <View style={styles.mapBadge}>
        <View style={styles.liveDot} />
        <Text style={styles.mapBadgeText}>
          {isOnline ? 'Live map · trail cached' : 'Offline trail cache active'}
        </Text>
      </View>
      <View style={styles.mapAttribution}>
        <Text style={styles.mapAttributionText}>OpenStreetMap</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
    position: 'relative',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#B7C9BD',
    backgroundColor: '#DDEBE1',
    shadowColor: '#0F172A',
    shadowOpacity: 0.12,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
  },
  map: {
    width: '100%',
    height: '100%',
  },
  mapBadge: {
    position: 'absolute',
    top: 14,
    left: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#4ADE80',
  },
  mapBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  mapAttribution: {
    position: 'absolute',
    right: 8,
    bottom: 4,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.78)',
  },
  mapAttributionText: {
    color: '#334155',
    fontSize: 9,
    fontWeight: '600',
  },
});
