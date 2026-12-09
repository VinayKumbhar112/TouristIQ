import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type { AuthSession } from '../../types/models';

const SESSION_KEY = 'touristiq_auth_session_v1';
const DEVICE_ID_KEY = 'touristiq_device_id_v1';

// In-memory fallback for web / node test environments (never writes auth tokens to localStorage/AsyncStorage)
let memorySessionFallback: string | null = null;
let memoryDeviceIdFallback: string | null = null;

function newDeviceId(): string {
  return `device-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`;
}

export async function getDeviceIdSecure(): Promise<string> {
  try {
    const existing =
      Platform.OS === 'web'
        ? memoryDeviceIdFallback
        : await SecureStore.getItemAsync(DEVICE_ID_KEY);
    if (existing) return existing;
    const generated = newDeviceId();
    if (Platform.OS === 'web') memoryDeviceIdFallback = generated;
    else {
      await SecureStore.setItemAsync(DEVICE_ID_KEY, generated, {
        keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
      });
    }
    return generated;
  } catch {
    return newDeviceId();
  }
}

export async function saveAuthSessionSecure(session: AuthSession): Promise<void> {
  const serialized = JSON.stringify(session);
  if (Platform.OS === 'web') {
    memorySessionFallback = serialized;
    return;
  }
  await SecureStore.setItemAsync(SESSION_KEY, serialized, {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  });
}

export async function loadAuthSessionSecure(): Promise<AuthSession | null> {
  try {
    const raw =
      Platform.OS === 'web'
        ? memorySessionFallback
        : await SecureStore.getItemAsync(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (!parsed.touristId || !parsed.token) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function clearAuthSessionSecure(): Promise<void> {
  memorySessionFallback = null;
  if (Platform.OS === 'web') return;
  try {
    await SecureStore.deleteItemAsync(SESSION_KEY);
  } catch {
    // Ignore missing item errors on cleanup
  }
}
