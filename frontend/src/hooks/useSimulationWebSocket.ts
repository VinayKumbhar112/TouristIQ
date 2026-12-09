import { useEffect, useRef, useState, useCallback } from 'react';
import type { SimulationState } from '../types';
import { apiUrl, officerHeaders, wsUrl } from '../config';

export function useSimulationWebSocket(enabled = true) {
  const [data, setData] = useState<SimulationState | null>(null);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<number | null>(null);
  const disposedRef = useRef(false);
  const connectRef = useRef<() => void>(() => undefined);

  const parseAndSetPayload = useCallback((payload: any) => {
    setData({
      sim_time: payload.sim_time,
      is_paused: payload.is_paused ?? false,
      speed_multiplier: payload.speed_multiplier ?? 1.0,
      tourists: payload.tourists || [],
      incidents: payload.incidents || [],
      response_units: payload.response_units || [],
      geofences: payload.geofences || [],
      stats: payload.stats || {
        total_tourists: (payload.tourists || []).length,
        high_critical_risk_count: (payload.tourists || []).filter((t: any) => t.risk_level === 'HIGH' || t.risk_level === 'CRITICAL').length,
        open_incidents_count: (payload.incidents || []).filter((i: any) => i.status !== 'RESOLVED' && i.status !== 'FALSE_ALARM').length,
        available_units_count: (payload.response_units || []).filter((u: any) => u.status === 'AVAILABLE').length,
      },
      trekking_scenario: payload.trekking_scenario
    });
  }, []);

  const refreshState = useCallback(async () => {
    try {
      const res = await fetch(apiUrl('/api/state'), { headers: officerHeaders() });
      if (res.ok) {
        const payload = await res.json();
        parseAndSetPayload(payload);
        return payload;
      }
    } catch (e) {
      console.error("Failed to fetch state snapshot:", e);
    }
    return null;
  }, [parseAndSetPayload]);

  const connect = useCallback(() => {
    void (async () => {
      let ticket: string | null = null;
      try {
        const response = await fetch(apiUrl('/api/officer/ws-ticket'), {
          method: 'POST',
          headers: officerHeaders(),
        });
        if (response.ok) {
          const payload = (await response.json()) as { ticket?: string };
          ticket = payload.ticket ?? null;
        }
      } catch (error) {
        console.error('Failed to obtain WebSocket ticket:', error);
      }
      if (disposedRef.current) return;

      // Never put the long-lived officer access token in the WebSocket URL.
      // If ticket issuance fails, the server will reject this connection when
      // officer authentication is required and the normal retry loop applies.
      const socketBase = wsUrl('/ws');
      const socketUrl = ticket
        ? `${socketBase}${socketBase.includes('?') ? '&' : '?'}ticket=${encodeURIComponent(ticket)}`
        : socketBase;

      try {
        const socket = new WebSocket(socketUrl);
        wsRef.current = socket;

      socket.onopen = () => {
        setIsConnected(true);
        void refreshState();
      };

      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          if (payload.event === 'SIMULATION_TICK' || payload.event === 'INIT_STATE' || payload.event === 'STATE_SNAPSHOT') {
            parseAndSetPayload(payload);
          }
        } catch (err) {
          console.error("Error parsing websocket message:", err);
        }
      };

      socket.onclose = () => {
        setIsConnected(false);
        if (!disposedRef.current) {
          reconnectTimeoutRef.current = window.setTimeout(() => connectRef.current(), 2000);
        }
      };

        socket.onerror = () => {
          socket.close();
        };
      } catch (e) {
        console.error("WS connection error:", e);
        if (!disposedRef.current) {
          reconnectTimeoutRef.current = window.setTimeout(() => connectRef.current(), 3000);
        }
      }
    })();
  }, [parseAndSetPayload, refreshState]);

  useEffect(() => {
    if (!enabled) return;
    disposedRef.current = false;
    connectRef.current = connect;
    connect();
    return () => {
      disposedRef.current = true;
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, [connect, enabled, refreshState]);

  return { data, isConnected, refreshState };
}
