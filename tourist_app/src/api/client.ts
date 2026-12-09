import { APP_CONFIG } from '../constants/config';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code:
    | 'NETWORK_ERROR'
    | 'TIMEOUT'
    | 'UNAUTHORIZED'
    | 'SERVER_ERROR'
    | 'INVALID_RESPONSE';

  constructor(
    message: string,
    status: number,
    code: ApiClientError['code']
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

export interface ApiClientHooks {
  getToken: () => string | null;
  onUnauthorized: () => void;
  refreshAccessToken?: () => Promise<string | null>;
  onClockSkewDetected?: (skewMs: number) => void;
}

export class TouristApiClient {
  private baseUrl: string;
  private hooks: ApiClientHooks;
  private refreshInFlight: Promise<string | null> | null = null;

  constructor(baseUrl: string = APP_CONFIG.apiBaseUrl, hooks: ApiClientHooks) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.hooks = hooks;
  }

  setBaseUrl(url: string): void {
    this.baseUrl = url.replace(/\/+$/, '');
  }

  async request<T>(
    path: string,
    options: {
      method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
      body?: unknown;
      requiresAuth?: boolean;
      timeoutMs?: number;
      skipAuthRefresh?: boolean;
    } = {}
  ): Promise<T> {
    const {
      method = 'GET',
      body,
      requiresAuth = true,
      timeoutMs = APP_CONFIG.requestTimeoutMs,
      skipAuthRefresh = false,
    } = options;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-Client-Platform': 'touristiq-mobile',
      'X-App-Version': APP_CONFIG.appVersion,
    };

    const token = this.hooks.getToken();
    if (requiresAuth && token) {
      headers.Authorization = `Bearer ${token}`;
    }

    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });

      const serverDateHeader = response.headers.get('date');
      if (serverDateHeader) {
        const serverMs = Date.parse(serverDateHeader);
        if (!Number.isNaN(serverMs)) {
          const skew = Math.abs(serverMs - Date.now());
          if (skew > APP_CONFIG.maxClockSkewMs) {
            this.hooks.onClockSkewDetected?.(skew);
          }
        }
      }

      if (response.status === 401) {
        if (!skipAuthRefresh && this.hooks.refreshAccessToken) {
          if (!this.refreshInFlight) {
            this.refreshInFlight = this.hooks.refreshAccessToken().finally(() => {
              this.refreshInFlight = null;
            });
          }
          const refreshedToken = await this.refreshInFlight;
          if (refreshedToken) {
            return this.request<T>(path, { ...options, skipAuthRefresh: true });
          }
        }
        this.hooks.onUnauthorized();
        throw new ApiClientError('Session expired or unauthorized.', 401, 'UNAUTHORIZED');
      }

      if (!response.ok) {
        throw new ApiClientError(
          `Backend returned HTTP ${response.status}`,
          response.status,
          'SERVER_ERROR'
        );
      }

      const text = await response.text();
      if (!text) {
        return {} as T;
      }

      try {
        return JSON.parse(text) as T;
      } catch {
        throw new ApiClientError(
          'Received invalid JSON from server.',
          response.status,
          'INVALID_RESPONSE'
        );
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        throw err;
      }
      if (err instanceof Error && err.name === 'AbortError') {
        throw new ApiClientError('Request timed out.', 0, 'TIMEOUT');
      }
      throw new ApiClientError(
        err instanceof Error ? err.message : 'Network unavailable.',
        0,
        'NETWORK_ERROR'
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
