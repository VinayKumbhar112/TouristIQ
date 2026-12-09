import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Polygon, Polyline, Text as SvgText } from 'react-native-svg';
import { nearestPointOnRoute } from '../utils/geo';
import { categoryColor, type SafetyMapViewProps } from './mapShared';

export function SafetyMapSvg({
  route,
  geofences,
  currentLocation,
  breadcrumbs = [],
  isOnline,
  height = 320,
  showReturnLine = true,
}: SafetyMapViewProps) {
  const waypoints = route?.waypoints ?? [];
  const allPoints: Array<{ latitude: number; longitude: number }> = [...waypoints];
  if (currentLocation) allPoints.push(currentLocation);
  for (const gf of geofences) {
    if (gf.center) allPoints.push(gf.center);
    if (gf.polygon) allPoints.push(...gf.polygon);
  }

  const focusPoints =
    waypoints.length > 0
      ? [
          ...waypoints,
          ...(currentLocation ? [currentLocation] : []),
          ...geofences
            .filter((g) => {
              const p = g.center ?? g.polygon?.[0];
              if (!p) return false;
              return (
                Math.abs(p.latitude - waypoints[0].latitude) < 0.08 &&
                Math.abs(p.longitude - waypoints[0].longitude) < 0.08
              );
            })
            .flatMap((g) => (g.center ? [g.center] : g.polygon ?? [])),
        ]
      : allPoints;

  const lats = focusPoints.map((p) => p.latitude);
  const lngs = focusPoints.map((p) => p.longitude);
  const minLat = (lats.length ? Math.min(...lats) : 19.38) - 0.003;
  const maxLat = (lats.length ? Math.max(...lats) : 19.4) + 0.003;
  const minLng = (lngs.length ? Math.min(...lngs) : 73.76) - 0.003;
  const maxLng = (lngs.length ? Math.max(...lngs) : 73.79) + 0.003;

  const vbW = 360;
  const vbH = 260;

  const toXY = (p: { latitude: number; longitude: number }) => {
    const x = ((p.longitude - minLng) / Math.max(maxLng - minLng, 0.0001)) * (vbW - 40) + 20;
    const y =
      vbH -
      20 -
      ((p.latitude - minLat) / Math.max(maxLat - minLat, 0.0001)) * (vbH - 40);
    return { x, y };
  };

  const routePolylinePoints = waypoints
    .map((w) => {
      const { x, y } = toXY(w);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const nearestRoute =
    currentLocation && waypoints.length > 0
      ? nearestPointOnRoute(currentLocation, waypoints)
      : null;
  const returnPath = currentLocation && breadcrumbs.length > 1
    ? [currentLocation, ...[...breadcrumbs].reverse()]
    : null;

  return (
    <View style={[styles.container, { height }]}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${vbW} ${vbH}`}>
        {geofences
          .filter((gf) => {
            const p = gf.center ?? gf.polygon?.[0];
            if (!p || waypoints.length === 0) return true;
            return (
              Math.abs(p.latitude - waypoints[0].latitude) < 0.08 &&
              Math.abs(p.longitude - waypoints[0].longitude) < 0.08
            );
          })
          .map((gf) => {
            const c = categoryColor(gf.category);
            if (gf.shape === 'CIRCLE' && gf.center) {
              const pt = toXY(gf.center);
              const rPx = Math.max(14, Math.min(34, (gf.radiusMeters ?? 150) / 8));
              return (
                <Circle
                  key={gf.id}
                  cx={pt.x}
                  cy={pt.y}
                  r={rPx}
                  fill={c.fill}
                  stroke={c.stroke}
                  strokeWidth={2}
                />
              );
            }
            if (gf.shape === 'POLYGON' && gf.polygon && gf.polygon.length >= 3) {
              const pts = gf.polygon
                .map((p) => {
                  const xy = toXY(p);
                  return `${xy.x.toFixed(1)},${xy.y.toFixed(1)}`;
                })
                .join(' ');
              return (
                <Polygon
                  key={gf.id}
                  points={pts}
                  fill={c.fill}
                  stroke={c.stroke}
                  strokeWidth={2}
                />
              );
            }
            return null;
          })}

        {waypoints.length > 1 && (
          <Polyline
            points={routePolylinePoints}
            fill="none"
            stroke="#0369A1"
            strokeWidth={4}
            strokeDasharray="6,4"
          />
        )}

        {(route?.safePoints ?? []).map((sp) => {
          const pt = toXY(sp.coordinate);
          return (
            <React.Fragment key={sp.id}>
              <Circle cx={pt.x} cy={pt.y} r={7} fill="#14532D" stroke="#FFFFFF" strokeWidth={2} />
              <SvgText
                x={pt.x + 10}
                y={pt.y + 4}
                fontSize={10}
                fontWeight="700"
                fill="#14532D"
              >
                {sp.name.split(' ').slice(0, 2).join(' ')}
              </SvgText>
            </React.Fragment>
          );
        })}

        {showReturnLine && returnPath && returnPath.length > 1 ? (
          <Polyline
            points={returnPath.map((point) => {
              const xy = toXY(point);
              return `${xy.x.toFixed(1)},${xy.y.toFixed(1)}`;
            }).join(' ')}
            fill="none"
            stroke="#0284C7"
            strokeWidth={2.5}
            strokeDasharray="3,3"
          />
        ) : showReturnLine && currentLocation && nearestRoute?.coordinate && nearestRoute.distanceMeters > 25 ? (
            <Line
              x1={toXY(currentLocation).x}
              y1={toXY(currentLocation).y}
              x2={toXY(nearestRoute.coordinate).x}
              y2={toXY(nearestRoute.coordinate).y}
              stroke="#0284C7"
              strokeWidth={2.5}
              strokeDasharray="3,3"
            />
        ) : null}

        {currentLocation && (
          <>
            <Circle
              cx={toXY(currentLocation).x}
              cy={toXY(currentLocation).y}
              r={13}
              fill="rgba(3, 105, 161, 0.25)"
            />
            <Circle
              cx={toXY(currentLocation).x}
              cy={toXY(currentLocation).y}
              r={7}
              fill="#0369A1"
              stroke="#FFFFFF"
              strokeWidth={2.5}
            />
          </>
        )}
      </Svg>

      <View style={styles.cacheChip}>
        <Text style={styles.cacheChipText}>
          {isOnline ? 'Live + Offline Trail Cached' : 'Offline Trail Cache Active'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#E8EFE9',
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#94A3B8',
    overflow: 'hidden',
    position: 'relative',
  },
  cacheChip: {
    position: 'absolute',
    top: 10,
    left: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.84)',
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
