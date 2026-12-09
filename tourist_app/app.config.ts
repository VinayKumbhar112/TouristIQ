import type { ExpoConfig, ConfigContext } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'TouristIQ Tourist',
  slug: 'touristiq-tourist',
  version: '1.0.0',
  scheme: 'touristiq',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  platforms: ['android', 'ios', 'web'],
  ios: {
    supportsTablet: false,
    bundleIdentifier: 'com.touristiq.tourist',
    infoPlist: {
      NSLocationWhenInUseUsageDescription:
        'TouristIQ Tourist uses your location during active trips to monitor trail safety, warn you before entering danger or wildlife zones, and share coordinates during an SOS.',
      NSLocationAlwaysAndWhenInUseUsageDescription:
        'Background location allows TouristIQ Tourist to warn you of danger zones and record your last known safe location even when your phone is in your pocket during an active trek.',
      UIBackgroundModes: ['location'],
    },
  },
  android: {
    package: 'com.touristiq.tourist',
    permissions: [
      'ACCESS_COARSE_LOCATION',
      'ACCESS_FINE_LOCATION',
      'ACCESS_BACKGROUND_LOCATION',
      'FOREGROUND_SERVICE',
      'FOREGROUND_SERVICE_LOCATION',
      'VIBRATE',
      'POST_NOTIFICATIONS',
    ],
  },
  web: {
    bundler: 'metro',
    output: 'single',
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    'expo-sqlite',
    'expo-localization',
    [
      'expo-location',
      {
        locationAlwaysAndWhenInUsePermission:
          'Allow TouristIQ Tourist to monitor your location during active trips for danger zone alerts and emergency SOS.',
        locationAlwaysPermission:
          'Allow TouristIQ Tourist to continue safety monitoring when the screen is off during an active trip.',
        locationWhenInUsePermission:
          'Allow TouristIQ Tourist to show your position on the trail map and detect nearby hazards.',
        isAndroidBackgroundLocationEnabled: true,
        isAndroidForegroundServiceEnabled: true,
      },
    ],
    [
      'expo-notifications',
      {
        color: '#14532D',
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
  extra: {
    apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL ?? '',
    wsBaseUrl: process.env.EXPO_PUBLIC_WS_BASE_URL ?? '',
    demoMode: process.env.EXPO_PUBLIC_DEMO_MODE === 'true',
  },
});
