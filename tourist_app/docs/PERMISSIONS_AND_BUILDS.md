# Expo Permissions & Expo Go vs Development Build

## Required Permissions (`app.config.ts`)

### Android
- `ACCESS_COARSE_LOCATION` & `ACCESS_FINE_LOCATION`: Required for live trail position, distance-from-route calculation, and local geofence checks.
- `ACCESS_BACKGROUND_LOCATION`: Requested **only after** foreground location is granted and explained, and used **only during an active trip** so pocket warnings still fire when the screen is off.
- `FOREGROUND_SERVICE` & `FOREGROUND_SERVICE_LOCATION`: Displays a persistent, transparent notification ("TouristIQ Safety Monitoring Active") while a trip is running so Android does not kill GPS monitoring.
- `POST_NOTIFICATIONS`: Delivers high-priority hazard alerts on Android 13+.
- `VIBRATE`: Triggers distinct haptic/vibration patterns for Caution vs Danger/Tiger zones.

### iOS
- `NSLocationWhenInUseUsageDescription`: Explains foreground trail tracking and hazard detection.
- `NSLocationAlwaysAndWhenInUseUsageDescription` + `UIBackgroundModes: ["location"]`: Enables active-trip background location monitoring.

---

## Expo Go vs Development Build Matrix

| Capability | Expo Go | Development Build (`expo-dev-client` / `expo run:android`) |
|---|---|---|
| Onboarding, Auth, SecureStore | Works | Works |
| SQLite Offline Queue (`expo-sqlite`) | Works | Works |
| Foreground GPS (`watchPositionAsync`) | Works | Works |
| **Background Location + Android Foreground Service** | **Limited / Unsupported on iOS & restricted on Android** | **Full Support** |
| Local Notifications, Vibration, TTS Speech | Works (local notifications) | Full Support |
| `react-native-maps` | Works with Expo Go default key; custom Google Maps API key requires Dev/EAS build | Full Support |
| Phone Dialer (`tel:`) & SMS Composer (`expo-sms`) | Works on physical devices | Full Support |
| Web Preview (`npx expo start --web`) | Uses `SafetyMapView.web.tsx` SVG trail map & memory-safe token storage | N/A |
