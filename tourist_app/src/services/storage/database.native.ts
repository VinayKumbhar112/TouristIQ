import * as SQLite from 'expo-sqlite';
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
import type { LocalSafetyDatabase, SafetyPackMetadata } from './databaseTypes';

class ExpoSQLiteSafetyDatabase implements LocalSafetyDatabase {
  private db: SQLite.SQLiteDatabase | null = null;
  private initPromise: Promise<void> | null = null;

  private async getDb(): Promise<SQLite.SQLiteDatabase> {
    if (!this.db) {
      await this.init();
    }
    return this.db!;
  }

  async init(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('touristiq_v1.db');
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS kv_store (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS cached_geofences (
          id TEXT PRIMARY KEY NOT NULL,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS cached_routes (
          id TEXT PRIMARY KEY NOT NULL,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS alerts_history (
          id TEXT PRIMARY KEY NOT NULL,
          timestamp TEXT NOT NULL,
          acknowledged INTEGER NOT NULL DEFAULT 0,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS incidents_history (
          id TEXT PRIMARY KEY NOT NULL,
          created_at TEXT NOT NULL,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sync_queue (
          event_id TEXT PRIMARY KEY NOT NULL,
          kind TEXT NOT NULL,
          acked INTEGER NOT NULL DEFAULT 0,
          next_retry_at INTEGER NOT NULL,
          created_at TEXT NOT NULL,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS breadcrumbs (
          trip_id TEXT NOT NULL,
          timestamp TEXT NOT NULL,
          payload TEXT NOT NULL,
          PRIMARY KEY (trip_id, timestamp)
        );
      `);
      this.db = db;
    })();
    return this.initPromise;
  }

  private async getKv<T>(key: string): Promise<T | null> {
    const db = await this.getDb();
    const row = await db.getFirstAsync<{ value: string }>(
      'SELECT value FROM kv_store WHERE key = ?',
      [key]
    );
    if (!row) return null;
    try {
      return JSON.parse(row.value) as T;
    } catch {
      return null;
    }
  }

  private async setKv<T>(key: string, value: T | null): Promise<void> {
    const db = await this.getDb();
    if (value === null) {
      await db.runAsync('DELETE FROM kv_store WHERE key = ?', [key]);
      return;
    }
    await db.runAsync(
      'INSERT OR REPLACE INTO kv_store (key, value) VALUES (?, ?)',
      [key, JSON.stringify(value)]
    );
  }

  async getProfile() {
    return this.getKv<TouristProfile>('profile');
  }
  async saveProfile(profile: TouristProfile) {
    return this.setKv('profile', profile);
  }
  async getOnboardingCompleted() {
    return (await this.getKv<boolean>('onboarding_completed')) ?? false;
  }
  async setOnboardingCompleted(completed: boolean) {
    return this.setKv('onboarding_completed', completed);
  }
  async getActiveTrip() {
    return this.getKv<Trip>('active_trip');
  }
  async saveActiveTrip(trip: Trip | null) {
    return this.setKv('active_trip', trip);
  }
  async getLastKnownLocation() {
    return this.getKv<Coordinates>('last_known_location');
  }
  async saveLastKnownLocation(coords: Coordinates | null) {
    return this.setKv('last_known_location', coords);
  }
  async getBreadcrumbs(tripId: string): Promise<Coordinates[]> {
    const db = await this.getDb();
    const rows = await db.getAllAsync<{ payload: string }>(
      'SELECT payload FROM breadcrumbs WHERE trip_id = ? ORDER BY timestamp ASC LIMIT 5000',
      [tripId],
    );
    return rows.map((row) => JSON.parse(row.payload) as Coordinates);
  }
  async appendBreadcrumb(tripId: string, coords: Coordinates): Promise<void> {
    const db = await this.getDb();
    await db.runAsync(
      'INSERT OR IGNORE INTO breadcrumbs (trip_id, timestamp, payload) VALUES (?, ?, ?)',
      [tripId, coords.timestamp, JSON.stringify(coords)],
    );
    await db.runAsync(
      `DELETE FROM breadcrumbs WHERE trip_id = ? AND timestamp NOT IN (
        SELECT timestamp FROM breadcrumbs WHERE trip_id = ? ORDER BY timestamp DESC LIMIT 5000
      )`,
      [tripId, tripId],
    );
  }
  async clearBreadcrumbs(tripId: string): Promise<void> {
    const db = await this.getDb();
    await db.runAsync('DELETE FROM breadcrumbs WHERE trip_id = ?', [tripId]);
  }
  async getLastSyncAt() {
    return this.getKv<string>('last_sync_at');
  }
  async saveLastSyncAt(iso: string | null) {
    return this.setKv('last_sync_at', iso);
  }
  async getLanguage() {
    return (await this.getKv<SupportedLanguage>('language')) ?? 'en';
  }
  async saveLanguage(lang: SupportedLanguage) {
    return this.setKv('language', lang);
  }
  async getLocalEmergencyNumbers() {
    return this.getKv<LocalEmergencyNumbers>('emergency_numbers');
  }
  async saveLocalEmergencyNumbers(numbers: LocalEmergencyNumbers) {
    return this.setKv('emergency_numbers', numbers);
  }

  async getCachedGeofences(): Promise<Geofence[]> {
    const db = await this.getDb();
    const rows = await db.getAllAsync<{ payload: string }>(
      'SELECT payload FROM cached_geofences'
    );
    return rows.map((r) => JSON.parse(r.payload) as Geofence);
  }

  async saveCachedGeofences(geofences: Geofence[]): Promise<void> {
    const db = await this.getDb();
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM cached_geofences');
      for (const gf of geofences) {
        await db.runAsync(
          'INSERT OR REPLACE INTO cached_geofences (id, payload) VALUES (?, ?)',
          [gf.id, JSON.stringify(gf)]
        );
      }
    });
  }

  async getCachedRoutes(): Promise<PlannedRoute[]> {
    const db = await this.getDb();
    const rows = await db.getAllAsync<{ payload: string }>(
      'SELECT payload FROM cached_routes'
    );
    return rows.map((r) => JSON.parse(r.payload) as PlannedRoute);
  }

  async saveCachedRoutes(routes: PlannedRoute[]): Promise<void> {
    const db = await this.getDb();
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM cached_routes');
      for (const route of routes) {
        await db.runAsync(
          'INSERT OR REPLACE INTO cached_routes (id, payload) VALUES (?, ?)',
          [route.id, JSON.stringify(route)]
        );
      }
    });
  }

  async getSafetyPackMetadata(): Promise<SafetyPackMetadata | null> {
    return this.getKv<SafetyPackMetadata>('safety_pack_metadata');
  }

  async saveSafetyPackMetadata(metadata: SafetyPackMetadata | null): Promise<void> {
    return this.setKv('safety_pack_metadata', metadata);
  }

  async getAlertsHistory(): Promise<SafetyAlert[]> {
    const db = await this.getDb();
    const rows = await db.getAllAsync<{ payload: string }>(
      'SELECT payload FROM alerts_history ORDER BY timestamp DESC LIMIT 150'
    );
    return rows.map((r) => JSON.parse(r.payload) as SafetyAlert);
  }

  async saveAlert(alert: SafetyAlert): Promise<void> {
    const db = await this.getDb();
    await db.runAsync(
      'INSERT OR REPLACE INTO alerts_history (id, timestamp, acknowledged, payload) VALUES (?, ?, ?, ?)',
      [alert.id, alert.timestamp, alert.acknowledged ? 1 : 0, JSON.stringify(alert)]
    );
  }

  async markAlertAcknowledged(alertId: string, ackIso: string): Promise<void> {
    const db = await this.getDb();
    const row = await db.getFirstAsync<{ payload: string }>(
      'SELECT payload FROM alerts_history WHERE id = ?',
      [alertId]
    );
    if (!row) return;
    const alert = JSON.parse(row.payload) as SafetyAlert;
    const updated: SafetyAlert = { ...alert, acknowledged: true, acknowledgedAt: ackIso };
    await db.runAsync(
      'UPDATE alerts_history SET acknowledged = 1, payload = ? WHERE id = ?',
      [JSON.stringify(updated), alertId]
    );
  }

  async getIncidentsHistory(): Promise<Incident[]> {
    const db = await this.getDb();
    const rows = await db.getAllAsync<{ payload: string }>(
      'SELECT payload FROM incidents_history ORDER BY created_at DESC LIMIT 100'
    );
    return rows.map((r) => JSON.parse(r.payload) as Incident);
  }

  async upsertIncident(incident: Incident): Promise<void> {
    const db = await this.getDb();
    await db.runAsync(
      'INSERT OR REPLACE INTO incidents_history (id, created_at, payload) VALUES (?, ?, ?)',
      [incident.id, incident.createdAt, JSON.stringify(incident)]
    );
  }

  async getAdvisories(): Promise<ResponseAdvisory[]> {
    return (await this.getKv<ResponseAdvisory[]>('advisories')) ?? [];
  }

  async saveAdvisories(advisories: ResponseAdvisory[]): Promise<void> {
    await this.setKv('advisories', advisories);
  }

  async enqueueSyncItem(item: SyncQueueItem): Promise<void> {
    const db = await this.getDb();
    await db.runAsync(
      'INSERT OR IGNORE INTO sync_queue (event_id, kind, acked, next_retry_at, created_at, payload) VALUES (?, ?, ?, ?, ?, ?)',
      [
        item.eventId,
        item.kind,
        item.acked ? 1 : 0,
        item.nextRetryAt,
        item.createdAt,
        JSON.stringify(item),
      ]
    );
  }

  async getPendingSyncItems(): Promise<SyncQueueItem[]> {
    const db = await this.getDb();
    const rows = await db.getAllAsync<{ payload: string }>(
      'SELECT payload FROM sync_queue WHERE acked = 0 ORDER BY CASE WHEN kind = \'SOS\' THEN 0 WHEN kind = \'GUIDANCE\' THEN 1 WHEN kind = \'CHECK_IN\' THEN 2 ELSE 3 END, created_at ASC'
    );
    return rows.map((r) => JSON.parse(r.payload) as SyncQueueItem);
  }

  async updateSyncItem(item: SyncQueueItem): Promise<void> {
    const db = await this.getDb();
    await db.runAsync(
      'UPDATE sync_queue SET acked = ?, next_retry_at = ?, payload = ? WHERE event_id = ?',
      [item.acked ? 1 : 0, item.nextRetryAt, JSON.stringify(item), item.eventId]
    );
  }

  async markSyncItemAcked(eventId: string): Promise<void> {
    const db = await this.getDb();
    const row = await db.getFirstAsync<{ payload: string }>(
      'SELECT payload FROM sync_queue WHERE event_id = ?',
      [eventId]
    );
    if (!row) return;
    const item = JSON.parse(row.payload) as SyncQueueItem;
    const updated: SyncQueueItem = { ...item, acked: true };
    await db.runAsync(
      'UPDATE sync_queue SET acked = 1, payload = ? WHERE event_id = ?',
      [JSON.stringify(updated), eventId]
    );
  }

  async clearAllUserData(): Promise<void> {
    const db = await this.getDb();
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM kv_store');
      await db.runAsync('DELETE FROM alerts_history');
      await db.runAsync('DELETE FROM incidents_history');
      await db.runAsync('DELETE FROM sync_queue');
    });
  }
}

export const localSafetyDb: LocalSafetyDatabase = new ExpoSQLiteSafetyDatabase();
