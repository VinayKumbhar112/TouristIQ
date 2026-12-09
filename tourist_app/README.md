# TouristIQ Tourist

Offline-first, outdoor-friendly safety mobile application for adventure tourists exploring remote waterfalls, forest trails, mountain ridges, and wildlife sanctuaries.

## Quick Start

```bash
npm install
cp .env.example .env
npx expo start
```

- Press **`a`** for Android emulator / connected Android device
- Press **`i`** for iOS simulator (macOS)
- Press **`w`** for Web preview

### Run Tests & Typecheck

```bash
npm run lint
npm test
```

## Key Features

- **Consent-First Onboarding**: Plain-language privacy promises, medical & emergency contact intake, field validation, and explicit consent toggles.
- **Secure Session Storage**: Uses `expo-secure-store` (Android Keystore / iOS Keychain) for auth tokens; never stores sensitive tokens in `AsyncStorage`.
- **Active-Trip-Only Tracking**: Foreground & background location tracking (`expo-location` + `expo-task-manager`) start only when a trip is actively started and stop immediately when the trip ends.
- **8-Category Local Geofencing**: Evaluates `SAFE`, `CAUTION`, `DANGER`, `RESTRICTED`, `WILDLIFE`, `TIGER_PRONE`, `CROWD`, and `WEATHER_HAZARD` locally even without mobile signal, with cooldown deduplication.
- **Route Deviation & Return Guidance**: Measures perpendicular distance from the planned trail polyline and draws a return vector to the nearest safe point.
- **Offline-First SQLite Queue**: Persists profile, cached routes/geofences, telemetry, check-ins, and SOS payloads in `expo-sqlite` with conflict-safe event IDs and exponential backoff retries.
- **5-Second SOS Flow**: Full-screen countdown with cancellation, honest transmission status (never displays "help is coming" unless backend confirms), emergency SMS composer, and configurable local emergency call numbers (`112`, `108`, `1926`).
- **Multilingual Ready**: English (`en`), Marathi (`mr`), and Hindi (`hi`).

## Environment Variables

Configure via `.env` (see `.env.example`):

- `EXPO_PUBLIC_API_BASE_URL` — Backend REST base URL (e.g. `http://10.0.2.2:8000` on Android emulator)
- `EXPO_PUBLIC_WS_BASE_URL` — Backend WebSocket base URL
- `EXPO_PUBLIC_DEMO_MODE` — `true` (default fallback when backend is absent; visibly labeled as Demo Simulation) or `false`

## Documentation

- [Backend Integration Contract](docs/BACKEND_CONTRACT.md)
- [Android & iOS Setup Guide](docs/ANDROID_IOS_SETUP.md)
- [Expo Permissions & Expo Go vs Dev Build](docs/PERMISSIONS_AND_BUILDS.md)
