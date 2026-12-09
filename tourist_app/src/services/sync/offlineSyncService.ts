import type { TouristBackendAdapter } from '../../api/adapter';
import type { IncidentTransmissionState, SyncQueueItem, TelemetryEvent } from '../../types/models';
import { computeNextRetryTimestamp } from '../../utils/backoff';
import type { LocalSafetyDatabase } from '../storage/database';

export interface SyncCycleSummary {
  processedCount: number;
  ackedEventIds: string[];
  failedEventIds: string[];
  lastSuccessfulSyncAt: string | null;
  sosUpdates: Array<{
    eventId: string;
    transmissionState: IncidentTransmissionState;
    backendIncidentId?: string;
    assignedOfficerLabel?: string;
  }>;
  guidanceUpdates: Array<{
    eventId: string;
    transmissionState: IncidentTransmissionState;
    backendIncidentId?: string;
    officerGuidance?: string;
  }>;
}

export async function processOfflineSyncQueue(
  db: LocalSafetyDatabase,
  adapter: TouristBackendAdapter,
  isOnline: boolean,
  nowMs: number = Date.now(),
  touristId?: string,
): Promise<SyncCycleSummary> {
  const summary: SyncCycleSummary = {
    processedCount: 0,
    ackedEventIds: [],
    failedEventIds: [],
    lastSuccessfulSyncAt: null,
    sosUpdates: [],
    guidanceUpdates: [],
  };

  if (!isOnline && !adapter.isDemoMode()) {
    return summary;
  }

  const pending = (await db.getPendingSyncItems()).filter((item) => {
    // Callers that do not provide an identity retain the low-level queue
    // processor's existing behavior; the app store always supplies one for
    // authenticated production sync.
    if (!touristId) return true;
    const payload = item.payload as { touristId?: string };
    return payload.touristId === touristId;
  });
  const dueItems = pending.filter((item) => item.nextRetryAt <= nowMs);
  if (dueItems.length === 0) {
    return summary;
  }

  // 1. SOS items have highest priority and must never be dropped until acknowledged
  const sosItems = dueItems.filter((i) => i.kind === 'SOS');
  for (const item of sosItems) {
    summary.processedCount += 1;
    try {
      const res = await adapter.submitSOS(item.payload);
      if (res.accepted) {
        await db.markSyncItemAcked(item.eventId);
        summary.ackedEventIds.push(item.eventId);
        summary.lastSuccessfulSyncAt = res.serverTimestamp;
        summary.sosUpdates.push({
          eventId: item.eventId,
          transmissionState: res.transmissionStatus,
          backendIncidentId: res.incidentId,
          assignedOfficerLabel: res.assignedOfficerLabel,
        });
      }
    } catch (err) {
      const attempts = item.attempts + 1;
      await db.updateSyncItem({
        ...item,
        attempts,
        nextRetryAt: computeNextRetryTimestamp(attempts, nowMs),
        lastError: err instanceof Error ? err.message : 'SOS retry failed',
      });
      summary.failedEventIds.push(item.eventId);
      summary.sosUpdates.push({
        eventId: item.eventId,
        transmissionState: 'FAILED_RETRYING',
      });
    }
  }

  // 2. Guidance / Lost / Medical requests
  const guidanceItems = dueItems.filter((i) => i.kind === 'GUIDANCE');
  for (const item of guidanceItems) {
    summary.processedCount += 1;
    try {
      const res = await adapter.submitGuidanceRequest(item.payload);
      if (res.accepted) {
        await db.markSyncItemAcked(item.eventId);
        summary.ackedEventIds.push(item.eventId);
        summary.lastSuccessfulSyncAt = res.serverTimestamp;
        summary.guidanceUpdates.push({
          eventId: item.eventId,
          transmissionState: 'RECEIVED_BY_BACKEND',
          backendIncidentId: res.incidentId,
          officerGuidance: res.officerGuidance,
        });
      }
    } catch (err) {
      const attempts = item.attempts + 1;
      await db.updateSyncItem({
        ...item,
        attempts,
        nextRetryAt: computeNextRetryTimestamp(attempts, nowMs),
        lastError: err instanceof Error ? err.message : 'Guidance retry failed',
      });
      summary.failedEventIds.push(item.eventId);
    }
  }

  // 3. Safety Check-ins
  const checkInItems = dueItems.filter((i) => i.kind === 'CHECK_IN');
  for (const item of checkInItems) {
    summary.processedCount += 1;
    try {
      const res = await adapter.submitCheckIn(item.payload);
      if (res.accepted) {
        await db.markSyncItemAcked(item.eventId);
        summary.ackedEventIds.push(item.eventId);
        summary.lastSuccessfulSyncAt = res.serverTimestamp;
        summary.guidanceUpdates.push({
          eventId: item.eventId,
          transmissionState: 'RECEIVED_BY_BACKEND',
          backendIncidentId: res.incidentId,
        });
      }
    } catch (err) {
      const attempts = item.attempts + 1;
      await db.updateSyncItem({
        ...item,
        attempts,
        nextRetryAt: computeNextRetryTimestamp(attempts, nowMs),
        lastError: err instanceof Error ? err.message : 'Check-in retry failed',
      });
      summary.failedEventIds.push(item.eventId);
    }
  }

  // 4. Batched telemetry events
  const telemetryItems = dueItems.filter((i) => i.kind === 'TELEMETRY');
  if (telemetryItems.length > 0) {
    summary.processedCount += telemetryItems.length;
    const events: TelemetryEvent[] = telemetryItems.map((t) => t.payload);
    try {
      const res = await adapter.sendTelemetryBatch(events);
      for (const id of res.ackedEventIds) {
        await db.markSyncItemAcked(id);
        summary.ackedEventIds.push(id);
      }
      summary.lastSuccessfulSyncAt = new Date(nowMs).toISOString();
    } catch (err) {
      for (const item of telemetryItems) {
        const attempts = item.attempts + 1;
        await db.updateSyncItem({
          ...item,
          attempts,
          nextRetryAt: computeNextRetryTimestamp(attempts, nowMs),
          lastError: err instanceof Error ? err.message : 'Telemetry retry failed',
        });
        summary.failedEventIds.push(item.eventId);
      }
    }
  }

  if (summary.lastSuccessfulSyncAt) {
    await db.saveLastSyncAt(summary.lastSuccessfulSyncAt);
  }

  return summary;
}
