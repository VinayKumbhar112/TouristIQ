import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Circle, Marker, Polygon, Polyline } from 'react-native-maps';
import { categoryColor, type SafetyMapViewProps } from './mapShared';
import { nearestPointOnRoute } from '../utils/geo';

export function SafetyMapView({
  route,
  geofences,
  currentLocation,
  breadcrumbs = [],
  isOnline,
  height = 320,
  showReturnLine = true,
}: SafetyMapViewProps) {
  const fallbackCenter = route?.waypoints[0] ?? {
    latitude: 19.3905,
    longitude: 73.7702,
  };

  const center = currentLocation ?? fallbackCenter;
  const waypoints = route?.waypoints ?? [];
  const nearest =
    currentLocation && waypoints.length > 0
      ? nearestPointOnRoute(currentLocation, waypoints)
      : null;
  const returnPath = currentLocation && breadcrumbs.length > 1
    ? [currentLocation, ...[...breadcrumbs].reverse()]
    : null;

  return (
    <View style={[styles.container, { height }]}>
      <MapView
        style={StyleSheet.absoluteFill}
        initialRegion={{
          latitude: center.latitude,
          longitude: center.longitude,
          latitudeDelta: 0.025,
          longitudeDelta: 0.025,
        }}
        region={{
          latitude: center.latitude,
          longitude: center.longitude,
          latitudeDelta: 0.022,
          longitudeDelta: 0.022,
        }}
        showsCompass
        showsScale
      >
        {waypoints.length > 1 && (
          <Polyline
            coordinates={waypoints}
            strokeColor="#0369A1"
            strokeWidth={5}
          />
        )}

        {showReturnLine && returnPath && returnPath.length > 1 ? (
          <Polyline
            coordinates={returnPath}
            strokeColor="#0284C7"
            strokeWidth={3}
            lineDashPattern={[6, 4]}
          />
        ) : showReturnLine && currentLocation && nearest?.coordinate && nearest.distanceMeters > 25 ? (
            <Polyline
              coordinates={[currentLocation, nearest.coordinate]}
              strokeColor="#0284C7"
              strokeWidth={3}
              lineDashPattern={[6, 4]}
          />
        ) : null}

        {geofences.map((gf) => {
          const c = categoryColor(gf.category);
          if (gf.shape === 'CIRCLE' && gf.center && gf.radiusMeters) {
            return (
              <Circle
                key={gf.id}
                center={gf.center}
                radius={gf.radiusMeters}
                strokeColor={c.stroke}
                fillColor={c.fill}
                strokeWidth={2}
              />
            );
          }
          if (gf.shape === 'POLYGON' && gf.polygon && gf.polygon.length >= 3) {
            return (
              <Polygon
                key={gf.id}
                coordinates={gf.polygon}
                strokeColor={c.stroke}
                fillColor={c.fill}
                strokeWidth={2}
              />
            );
          }
          return null;
        })}

        {(route?.safePoints ?? []).map((sp) => (
          <Marker
            key={sp.id}
            coordinate={sp.coordinate}
            title={sp.name}
            description={sp.notes}
            pinColor="#14532D"
          />
        ))}

        {currentLocation && (
          <Marker
            coordinate={currentLocation}
            title="You are here"
            description={
              currentLocation.accuracyMeters
                ? `GPS accuracy ±${Math.round(currentLocation.accuracyMeters)}m`
                : undefined
            }
            pinColor="#0369A1"
          />
        )}
      </MapView>

      <View style={styles.cacheChip}>
        <Text style={styles.cacheChipText}>
          {isOnline ? 'Live Map + Offline Trail Cached' : 'Offline Cached Map Data'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#94A3B8',
    position: 'relative',
  },
  cacheChip: {
    position: 'absolute',
    top: 10,
    left: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  cacheChipText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
});
