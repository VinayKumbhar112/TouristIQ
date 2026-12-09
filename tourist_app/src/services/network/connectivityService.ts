import { Platform } from 'react-native';
import * as Battery from 'expo-battery';
import * as Network from 'expo-network';
import type { SignalStatus } from '../../types/models';

export interface ConnectivitySnapshot {
  isOnline: boolean;
  signalStatus: SignalStatus;
}

export async function getConnectivitySnapshot(): Promise<ConnectivitySnapshot> {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined') {
    const online = navigator.onLine !== false;
    return {
      isOnline: online,
      signalStatus: online ? 'STRONG' : 'OFFLINE',
    };
  }
  try {
    const state = await Network.getNetworkStateAsync();
    const reachable = Boolean(state.isConnected && state.isInternetReachable !== false);
    if (!reachable) {
      return { isOnline: false, signalStatus: 'OFFLINE' };
    }
    const isCellular = state.type === Network.NetworkStateType.CELLULAR;
    return {
      isOnline: true,
      signalStatus: isCellular ? 'WEAK' : 'STRONG',
    };
  } catch {
    return { isOnline: false, signalStatus: 'OFFLINE' };
  }
}

export async function getBatteryLevelSafe(): Promise<{
  level: number | null;
  lowPowerMode: boolean;
}> {
  if (Platform.OS === 'web') {
    return { level: 0.84, lowPowerMode: false };
  }
  try {
    const level = await Battery.getBatteryLevelAsync();
    const lowPowerMode = await Battery.isLowPowerModeEnabledAsync();
    return {
      level: level >= 0 ? Math.round(level * 100) / 100 : null,
      lowPowerMode,
    };
  } catch {
    return { level: null, lowPowerMode: false };
  }
}
