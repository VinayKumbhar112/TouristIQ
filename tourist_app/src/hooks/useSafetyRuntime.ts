import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { TouristWebSocketClient } from '../api/wsClient';
import { APP_CONFIG } from '../constants/config';
import { subscribeBackgroundLocations } from '../services/location/locationService';
import { useAppStore } from '../store/useAppStore';

export function useSafetyRuntime(): void {
  const hydrated = useAppStore((s) => s.hydrated);
  const authSession = useAppStore((s) => s.authSession);
  const isDemoMode = useAppStore((s) => s.isDemoMode);
  const activeTrip = useAppStore((s) => s.activeTrip);

  const bootstrap = useAppStore((s) => s.bootstrap);
  const refreshDeviceTelemetry = useAppStore((s) => s.refreshDeviceTelemetry);
  const handleIncomingLocation = useAppStore((s) => s.handleIncomingLocation);
  const setWsConnected = useAppStore((s) => s.setWsConnected);
  const receiveAdvisory = useAppStore((s) => s.receiveAdvisory);
  const receiveOfficerGuidance = useAppStore((s) => s.receiveOfficerGuidance);

  const wsRef = useRef<TouristWebSocketClient | null>(null);

  useEffect(() => {
    if (!hydrated) {
      void bootstrap();
    }
  }, [hydrated, bootstrap]);

  useEffect(() => {
    if (!hydrated) return;
    const unsubBg = subscribeBackgroundLocations((coords) => {
      void handleIncomingLocation(coords);
    });

    const interval = setInterval(() => {
      void refreshDeviceTelemetry();
    }, 15_000);

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void refreshDeviceTelemetry();
      }
    });

    return () => {
      unsubBg();
      clearInterval(interval);
      appStateSub.remove();
    };
  }, [hydrated, handleIncomingLocation, refreshDeviceTelemetry]);

  useEffect(() => {
    if (!wsRef.current) {
      wsRef.current = new TouristWebSocketClient(APP_CONFIG.wsBaseUrl, APP_CONFIG.apiBaseUrl);
    }
    if (!hydrated || !authSession) {
      wsRef.current.disconnect();
      return;
    }

    wsRef.current.connect(authSession.touristId, authSession.token, isDemoMode, {
      onStatusChange: setWsConnected,
      onAdvisory: (adv) => {
        void receiveAdvisory(adv);
      },
      onOfficerGuidance: (incId, guidance) => {
        void receiveOfficerGuidance(incId, guidance);
      },
    });

    return () => {
      wsRef.current?.disconnect();
    };
  }, [
    hydrated,
    authSession,
    isDemoMode,
    activeTrip?.id,
    setWsConnected,
    receiveAdvisory,
    receiveOfficerGuidance,
  ]);
}
