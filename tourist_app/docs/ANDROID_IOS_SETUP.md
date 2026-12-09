# Android & iOS Setup Instructions

## Prerequisites

- Node.js 20+ (tested on Node 22)
- npm 10+
- Android Studio (with Android SDK + Emulator) or physical Android device (Android 10+ recommended)
- Xcode 15+ (macOS only, for iOS Simulator / physical iOS builds)

## Android Setup (Primary Target)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables:
   ```bash
   cp .env.example .env
   ```
   - For Android Emulator connecting to a backend on your host machine, set:
     `EXPO_PUBLIC_API_BASE_URL=http://10.0.2.2:8000`
     `EXPO_PUBLIC_WS_BASE_URL=ws://10.0.2.2:8000`
3. Start Metro:
   ```bash
   npx expo start
   ```
4. For full background location + foreground service notification + `react-native-maps`, create an Android development build:
   ```bash
   npx expo prebuild --platform android
   npx expo run:android
   ```
5. Testing GPS & Battery Optimization on Android:
   - In Android Emulator Extended Controls (`...` -> Location), feed GPX trail coordinates or jump to Harishchandragad (`19.3842, 73.7795`) to verify danger-zone alerts.
   - Disable battery optimization ("Unrestricted") for TouristIQ under Android App Info -> Battery so OS Doze mode does not throttle active-trip foreground service updates.

## iOS Setup (Compatible Target)

1. On macOS, install CocoaPods dependencies and build the development client:
   ```bash
   npx expo prebuild --platform ios
   npx expo run:ios
   ```
2. When prompted during trip start:
   - First approve **Allow While Using App**.
   - When iOS later prompts to upgrade to **Always Allow** for background pocket alerts, select **Change to Always Allow**.
3. Note on SMS & Calls:
   - `tel:` dialing and `expo-sms` work on physical iPhones; iOS Simulator does not support cellular calling or SMS sending.
