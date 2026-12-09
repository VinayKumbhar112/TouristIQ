import type { Coordinates, Geofence, GeofenceCategory, PlannedRoute } from '../types/models';

export interface SafetyMapViewProps {
  route: PlannedRoute | null;
  geofences: Geofence[];
  currentLocation: Coordinates | null;
  breadcrumbs?: Coordinates[];
  isOnline: boolean;
  height?: number;
  showReturnLine?: boolean;
}

export function categoryColor(category: GeofenceCategory): {
  stroke: string;
  fill: string;
} {
  switch (category) {
    case 'SAFE':
      return { stroke: '#15803D', fill: 'rgba(21, 128, 61, 0.20)' };
    case 'CAUTION':
    case 'CROWD':
      return { stroke: '#D97706', fill: 'rgba(217, 119, 6, 0.24)' };
    case 'WEATHER_HAZARD':
      return { stroke: '#0284C7', fill: 'rgba(2, 132, 199, 0.24)' };
    case 'WILDLIFE':
      return { stroke: '#EA580C', fill: 'rgba(234, 88, 12, 0.28)' };
    case 'RESTRICTED':
      return { stroke: '#7E22CE', fill: 'rgba(126, 34, 206, 0.28)' };
    case 'TIGER_PRONE':
    case 'DANGER':
    default:
      return { stroke: '#DC2626', fill: 'rgba(220, 38, 38, 0.30)' };
  }
}
