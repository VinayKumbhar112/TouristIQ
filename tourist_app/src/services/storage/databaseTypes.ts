import type {
  Coordinates,
  Geofence,
  Incident,
  LocalEmergencyNumbers,
  PlannedRoute,
  ResponseAdvisory,
  SafetyAlert,
  SupportedLanguage,
  SyncQueueItem,
  TouristProfile,
  Trip,
} from '../../types/models';

export interface SafetyPackMetadata {
  expiresAt: string;
  checksumSha256?: string;
}

export interface LocalSafetyDatabase {
  init(): Promise<void>;
  getProfile(): Promise<TouristProfile | null>;
  saveProfile(profile: TouristProfile): Promise<void>;
  getOnboardingCompleted(): Promise<boolean>;
  setOnboardingCompleted(completed: boolean): Promise<void>;
  getActiveTrip(): Promise<Trip | null>;
  saveActiveTrip(trip: Trip | null): Promise<void>;
  getLastKnownLocation(): Promise<Coordinates | null>;
  saveLastKnownLocation(coords: Coordinates | null): Promise<void>;
  getBreadcrumbs(tripId: string): Promise<Coordinates[]>;
  appendBreadcrumb(tripId: string, coords: Coordinates): Promise<void>;
  clearBreadcrumbs(tripId: string): Promise<void>;
  getLastSyncAt(): Promise<string | null>;
  saveLastSyncAt(iso: string | null): Promise<void>;
  getLanguage(): Promise<SupportedLanguage>;
  saveLanguage(lang: SupportedLanguage): Promise<void>;
  getLocalEmergencyNumbers(): Promise<LocalEmergencyNumbers | null>;
  saveLocalEmergencyNumbers(numbers: LocalEmergencyNumbers): Promise<void>;
  getCachedGeofences(): Promise<Geofence[]>;
  saveCachedGeofences(geofences: Geofence[]): Promise<void>;
  getCachedRoutes(): Promise<PlannedRoute[]>;
  saveCachedRoutes(routes: PlannedRoute[]): Promise<void>;
  getSafetyPackMetadata(): Promise<SafetyPackMetadata | null>;
  saveSafetyPackMetadata(metadata: SafetyPackMetadata | null): Promise<void>;
  getAlertsHistory(): Promise<SafetyAlert[]>;
  saveAlert(alert: SafetyAlert): Promise<void>;
  markAlertAcknowledged(alertId: string, ackIso: string): Promise<void>;
  getIncidentsHistory(): Promise<Incident[]>;
  upsertIncident(incident: Incident): Promise<void>;
  getAdvisories(): Promise<ResponseAdvisory[]>;
  saveAdvisories(advisories: ResponseAdvisory[]): Promise<void>;
  enqueueSyncItem(item: SyncQueueItem): Promise<void>;
  getPendingSyncItems(): Promise<SyncQueueItem[]>;
  updateSyncItem(item: SyncQueueItem): Promise<void>;
  markSyncItemAcked(eventId: string): Promise<void>;
  clearAllUserData(): Promise<void>;
}

export class InMemorySafetyDatabase implements LocalSafetyDatabase {
  private profile: TouristProfile | null = null;
  private onboardingCompleted = false;
  private activeTrip: Trip | null = null;
  private lastKnownLocation: Coordinates | null = null;
  private breadcrumbs: Record<string, Coordinates[]> = {};
  private lastSyncAt: string | null = null;
  private language: SupportedLanguage = 'en';
  private emergencyNumbers: LocalEmergencyNumbers | null = null;
  private geofences: Geofence[] = [];
  private routes: PlannedRoute[] = [];
  private safetyPackMetadata: SafetyPackMetadata | null = null;
  private alerts: SafetyAlert[] = [];
  private incidents: Incident[] = [];
  private advisories: ResponseAdvisory[] = [];
  private queue: SyncQueueItem[] = [];

  async init(): Promise<void> {}
  async getProfile() { return this.profile; }
  async saveProfile(profile: TouristProfile) { this.profile = profile; }
  async getOnboardingCompleted() { return this.onboardingCompleted; }
  async setOnboardingCompleted(completed: boolean) { this.onboardingCompleted = completed; }
  async getActiveTrip() { return this.activeTrip; }
  async saveActiveTrip(trip: Trip | null) { this.activeTrip = trip; }
  async getLastKnownLocation() { return this.lastKnownLocation; }
  async saveLastKnownLocation(coords: Coordinates | null) { this.lastKnownLocation = coords; }
  async getBreadcrumbs(tripId: string) { return this.breadcrumbs[tripId] ?? []; }
  async appendBreadcrumb(tripId: string, coords: Coordinates) {
    const existing = this.breadcrumbs[tripId] ?? [];
    const previous = existing[existing.length - 1];
    if (previous && previous.timestamp === coords.timestamp) return;
    this.breadcrumbs[tripId] = [...existing, coords].slice(-5000);
  }
  async clearBreadcrumbs(tripId: string) { delete this.breadcrumbs[tripId]; }
  async getLastSyncAt() { return this.lastSyncAt; }
  async saveLastSyncAt(iso: string | null) { this.lastSyncAt = iso; }
  async getLanguage() { return this.language; }
  async saveLanguage(lang: SupportedLanguage) { this.language = lang; }
  async getLocalEmergencyNumbers() { return this.emergencyNumbers; }
  async saveLocalEmergencyNumbers(numbers: LocalEmergencyNumbers) { this.emergencyNumbers = numbers; }
  async getCachedGeofences() { return this.geofences; }
  async saveCachedGeofences(geofences: Geofence[]) { this.geofences = geofences; }
  async getCachedRoutes() { return this.routes; }
  async saveCachedRoutes(routes: PlannedRoute[]) { this.routes = routes; }
  async getSafetyPackMetadata() { return this.safetyPackMetadata; }
  async saveSafetyPackMetadata(metadata: SafetyPackMetadata | null) { this.safetyPackMetadata = metadata; }
  async getAlertsHistory() { return this.alerts; }
  async saveAlert(alert: SafetyAlert) {
    this.alerts = [alert, ...this.alerts.filter((a) => a.id !== alert.id)].slice(0, 150);
  }
  async markAlertAcknowledged(alertId: string, ackIso: string) {
    this.alerts = this.alerts.map((a) =>
      a.id === alertId ? { ...a, acknowledged: true, acknowledgedAt: ackIso } : a
    );
  }
  async getIncidentsHistory() { return this.incidents; }
  async upsertIncident(incident: Incident) {
    const exists = this.incidents.some((i) => i.id === incident.id);
    this.incidents = exists
      ? this.incidents.map((i) => (i.id === incident.id ? incident : i))
      : [incident, ...this.incidents];
  }
  async getAdvisories() { return this.advisories; }
  async saveAdvisories(advisories: ResponseAdvisory[]) { this.advisories = advisories; }
  async enqueueSyncItem(item: SyncQueueItem) {
    if (!this.queue.some((q) => q.eventId === item.eventId)) {
      this.queue = [...this.queue, item];
    }
  }
  async getPendingSyncItems() {
    return this.queue.filter((q) => !q.acked);
  }
  async updateSyncItem(item: SyncQueueItem) {
    this.queue = this.queue.map((q) => (q.eventId === item.eventId ? item : q));
  }
  async markSyncItemAcked(eventId: string) {
    this.queue = this.queue.map((q) =>
      q.eventId === eventId ? { ...q, acked: true } : q
    );
  }
  async clearAllUserData() {
    this.profile = null;
    this.onboardingCompleted = false;
    this.activeTrip = null;
    this.lastKnownLocation = null;
    this.breadcrumbs = {};
    this.lastSyncAt = null;
    this.safetyPackMetadata = null;
    this.alerts = [];
    this.incidents = [];
    this.advisories = [];
    this.queue = [];
  }
}
