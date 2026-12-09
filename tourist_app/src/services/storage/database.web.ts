import { InMemorySafetyDatabase, type LocalSafetyDatabase, type SafetyPackMetadata } from './databaseTypes';

// Web preview uses non-persistent or non-sensitive Indexed/memory storage (never auth tokens in localStorage)
class WebSafetyDatabase extends InMemorySafetyDatabase {
  private readonly storageKey = 'touristiq_web_preview_cache_v1';

  override async init(): Promise<void> {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      const raw = window.localStorage.getItem(this.storageKey);
      if (!raw) return;
      const snapshot = JSON.parse(raw) as Record<string, unknown>;
      if (snapshot.profile) await super.saveProfile(snapshot.profile as never);
      if (typeof snapshot.onboardingCompleted === 'boolean') {
        await super.setOnboardingCompleted(snapshot.onboardingCompleted);
      }
      if (snapshot.activeTrip) await super.saveActiveTrip(snapshot.activeTrip as never);
      if (snapshot.activeTrip && Array.isArray(snapshot.breadcrumbs)) {
        for (const point of snapshot.breadcrumbs) {
          await super.appendBreadcrumb((snapshot.activeTrip as { id: string }).id, point as never);
        }
      }
      if (snapshot.lastKnownLocation) {
        await super.saveLastKnownLocation(snapshot.lastKnownLocation as never);
      }
      if (snapshot.lastSyncAt) await super.saveLastSyncAt(snapshot.lastSyncAt as string);
      if (snapshot.safetyPackMetadata) await super.saveSafetyPackMetadata(snapshot.safetyPackMetadata as SafetyPackMetadata);
      if (snapshot.language) await super.saveLanguage(snapshot.language as never);
      if (snapshot.emergencyNumbers) {
        await super.saveLocalEmergencyNumbers(snapshot.emergencyNumbers as never);
      }
      if (Array.isArray(snapshot.alerts)) {
        for (const a of [...snapshot.alerts].reverse()) {
          await super.saveAlert(a as never);
        }
      }
      if (Array.isArray(snapshot.incidents)) {
        for (const inc of [...snapshot.incidents].reverse()) {
          await super.upsertIncident(inc as never);
        }
      }
      if (Array.isArray(snapshot.queue)) {
        for (const item of snapshot.queue) {
          await super.enqueueSyncItem(item as never);
        }
      }
    } catch {
      // Ignore corrupt cache in preview
    }
  }

  private async persistSnapshot(): Promise<void> {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      const activeTrip = await this.getActiveTrip();
      const snapshot = {
        profile: await this.getProfile(),
        onboardingCompleted: await this.getOnboardingCompleted(),
        activeTrip,
        breadcrumbs: activeTrip ? await this.getBreadcrumbs(activeTrip.id) : [],
        lastKnownLocation: await this.getLastKnownLocation(),
        lastSyncAt: await this.getLastSyncAt(),
        safetyPackMetadata: await this.getSafetyPackMetadata(),
        language: await this.getLanguage(),
        emergencyNumbers: await this.getLocalEmergencyNumbers(),
        alerts: await this.getAlertsHistory(),
        incidents: await this.getIncidentsHistory(),
        queue: await this.getPendingSyncItems(),
      };
      window.localStorage.setItem(this.storageKey, JSON.stringify(snapshot));
    } catch {
      // Ignore storage quota errors
    }
  }

  override async saveProfile(profile: Parameters<LocalSafetyDatabase['saveProfile']>[0]) {
    await super.saveProfile(profile);
    await this.persistSnapshot();
  }
  override async setOnboardingCompleted(completed: boolean) {
    await super.setOnboardingCompleted(completed);
    await this.persistSnapshot();
  }
  override async saveActiveTrip(trip: Parameters<LocalSafetyDatabase['saveActiveTrip']>[0]) {
    await super.saveActiveTrip(trip);
    await this.persistSnapshot();
  }
  override async saveLastKnownLocation(
    coords: Parameters<LocalSafetyDatabase['saveLastKnownLocation']>[0]
  ) {
    await super.saveLastKnownLocation(coords);
    await this.persistSnapshot();
  }
  override async appendBreadcrumb(tripId: string, coords: Parameters<LocalSafetyDatabase['appendBreadcrumb']>[1]) {
    await super.appendBreadcrumb(tripId, coords);
    await this.persistSnapshot();
  }
  override async clearBreadcrumbs(tripId: string) {
    await super.clearBreadcrumbs(tripId);
    await this.persistSnapshot();
  }
  override async saveLastSyncAt(iso: string | null) {
    await super.saveLastSyncAt(iso);
    await this.persistSnapshot();
  }
  override async saveSafetyPackMetadata(metadata: SafetyPackMetadata | null) {
    await super.saveSafetyPackMetadata(metadata);
    await this.persistSnapshot();
  }
  override async saveLanguage(lang: Parameters<LocalSafetyDatabase['saveLanguage']>[0]) {
    await super.saveLanguage(lang);
    await this.persistSnapshot();
  }
  override async saveLocalEmergencyNumbers(
    numbers: Parameters<LocalSafetyDatabase['saveLocalEmergencyNumbers']>[0]
  ) {
    await super.saveLocalEmergencyNumbers(numbers);
    await this.persistSnapshot();
  }
  override async saveAlert(alert: Parameters<LocalSafetyDatabase['saveAlert']>[0]) {
    await super.saveAlert(alert);
    await this.persistSnapshot();
  }
  override async markAlertAcknowledged(alertId: string, ackIso: string) {
    await super.markAlertAcknowledged(alertId, ackIso);
    await this.persistSnapshot();
  }
  override async upsertIncident(incident: Parameters<LocalSafetyDatabase['upsertIncident']>[0]) {
    await super.upsertIncident(incident);
    await this.persistSnapshot();
  }
  override async enqueueSyncItem(item: Parameters<LocalSafetyDatabase['enqueueSyncItem']>[0]) {
    await super.enqueueSyncItem(item);
    await this.persistSnapshot();
  }
  override async updateSyncItem(item: Parameters<LocalSafetyDatabase['updateSyncItem']>[0]) {
    await super.updateSyncItem(item);
    await this.persistSnapshot();
  }
  override async markSyncItemAcked(eventId: string) {
    await super.markSyncItemAcked(eventId);
    await this.persistSnapshot();
  }
  override async clearAllUserData() {
    await super.clearAllUserData();
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(this.storageKey);
    }
  }
}

export const localSafetyDb: LocalSafetyDatabase = new WebSafetyDatabase();
