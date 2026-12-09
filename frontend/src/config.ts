export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000').replace(/\/+$/, '');
export const WS_BASE_URL = (import.meta.env.VITE_WS_BASE_URL ?? '').replace(/\/+$/, '');
export const OFFICER_TOKEN = (import.meta.env.VITE_OFFICER_TOKEN ?? '').trim();
export const OIDC_AUTHORITY = (import.meta.env.VITE_OIDC_AUTHORITY ?? '').replace(/\/+$/, '');
export const OIDC_CLIENT_ID = (import.meta.env.VITE_OIDC_CLIENT_ID ?? '').trim();
export const OIDC_REDIRECT_URI = (import.meta.env.VITE_OIDC_REDIRECT_URI ?? window.location.origin).trim();
const SESSION_TOKEN_KEY = 'touristiq.officer.access_token';

export function getOfficerToken(): string {
  // OIDC is authoritative when configured. Never embed or send a static
  // transition token alongside a real browser identity-provider session.
  if (OFFICER_TOKEN && !OIDC_AUTHORITY) return OFFICER_TOKEN;
  try {
    return sessionStorage.getItem(SESSION_TOKEN_KEY) ?? '';
  } catch {
    return '';
  }
}

export function officerHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = getOfficerToken();
  return token
    ? { ...extra, Authorization: `Bearer ${token}` }
    : extra;
}

export function saveOfficerToken(token: string): void {
  sessionStorage.setItem(SESSION_TOKEN_KEY, token);
}

export function clearOfficerToken(): void {
  sessionStorage.removeItem(SESSION_TOKEN_KEY);
}

export function apiUrl(path: string): string {
  return `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

export function wsUrl(path: string): string {
  if (WS_BASE_URL) return `${WS_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
  // Derive the socket origin from the configured API origin so deployed
  // dashboards do not silently reconnect to localhost:8000.
  try {
    const api = new URL(API_BASE_URL);
    const protocol = api.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${api.host}${path.startsWith('/') ? path : `/${path}`}`;
  } catch {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}${path.startsWith('/') ? path : `/${path}`}`;
  }
}
