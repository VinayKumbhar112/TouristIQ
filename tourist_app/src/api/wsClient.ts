import { APP_CONFIG } from '../constants/config';
import type { ResponseAdvisory } from '../types/models';
import { createConflictSafeId } from '../utils/ids';

export interface TouristWsCallbacks {
  onStatusChange: (connected: boolean) => void;
  onAdvisory: (advisory: ResponseAdvisory) => void;
  onOfficerGuidance: (incidentId: string, guidance: string) => void;
}

export class TouristWebSocketClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private intentionallyClosed = false;
  private baseUrl: string;
  private apiBaseUrl: string;
  private connectionGeneration = 0;

  constructor(
    baseUrl: string = APP_CONFIG.wsBaseUrl,
    apiBaseUrl: string = APP_CONFIG.apiBaseUrl,
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.apiBaseUrl = apiBaseUrl.replace(/\/+$/, '');
  }

  connect(touristId: string, token: string, demoMode: boolean, callbacks: TouristWsCallbacks): void {
    this.disconnect();
    if (demoMode || !this.baseUrl) {
      callbacks.onStatusChange(false);
      return;
    }

    this.intentionallyClosed = false;
    const generation = ++this.connectionGeneration;
    void this.open(touristId, token, callbacks, generation);
  }

  private async open(
    touristId: string,
    token: string,
    callbacks: TouristWsCallbacks,
    generation: number,
  ): Promise<void> {
    if (this.intentionallyClosed || generation !== this.connectionGeneration) return;

    let ticket: string;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(`${this.apiBaseUrl}/api/tourist/ws-ticket`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`WebSocket ticket request failed (${response.status})`);
      const payload = (await response.json()) as { ticket?: string };
      if (!payload.ticket) throw new Error('WebSocket ticket response was invalid');
      ticket = payload.ticket;
    } catch {
      clearTimeout(timeout);
      callbacks.onStatusChange(false);
      if (!this.intentionallyClosed && generation === this.connectionGeneration) {
        this.reconnectTimer = setTimeout(() => {
          void this.open(touristId, token, callbacks, generation);
        }, 8000);
      }
      return;
    }
    clearTimeout(timeout);

    if (this.intentionallyClosed || generation !== this.connectionGeneration) return;
    const url = `${this.baseUrl}/ws/tourist/${encodeURIComponent(touristId)}?ticket=${encodeURIComponent(ticket)}`;

    try {
      const socket = new WebSocket(url);
      this.ws = socket;

      socket.onopen = () => {
        callbacks.onStatusChange(true);
      };

      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(String(event.data)) as Record<string, unknown>;
          // Strictly ignore officer-only simulation/dashboard payloads; only handle tourist-facing advisories or guidance
          if (data.type === 'ADVISORY' && typeof data.message === 'string') {
            callbacks.onAdvisory({
              id: String(data.id ?? createConflictSafeId('adv')),
              title: String(data.title ?? 'Safety Advisory'),
              message: data.message,
              senderRole: 'SAFETY_OFFICER',
              severity: 'CAUTION',
              recommendedAction: String(
                data.recommendedAction ?? 'Follow official trail instructions.'
              ),
              issuedAt: String(data.issuedAt ?? new Date().toISOString()),
              read: false,
              isSimulated: Boolean(data.isSimulated),
            });
          } else if (
            data.type === 'OFFICER_GUIDANCE' &&
            typeof data.incidentId === 'string' &&
            typeof data.guidance === 'string'
          ) {
            callbacks.onOfficerGuidance(data.incidentId, data.guidance);
          }
        } catch {
          // Ignore malformed frames
        }
      };

      socket.onerror = () => {
        callbacks.onStatusChange(false);
      };

      socket.onclose = () => {
        callbacks.onStatusChange(false);
        if (!this.intentionallyClosed && generation === this.connectionGeneration) {
          this.reconnectTimer = setTimeout(() => {
            void this.open(touristId, token, callbacks, generation);
          }, 8000);
        }
      };
    } catch {
      callbacks.onStatusChange(false);
    }
  }

  disconnect(): void {
    this.connectionGeneration += 1;
    this.intentionallyClosed = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
  }
}
