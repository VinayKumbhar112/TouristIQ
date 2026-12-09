# TouristIQ Backend Integration Contract

The mobile app (`src/api/adapter.ts`) connects to the TouristIQ backend via a dual-mode adapter:

1. **Existing Platform Endpoints** (supported out of the box when connected to the existing server)
2. **Recommended Production Tourist Endpoints** (strongly scoped to tourist identity & non-officer data)
3. **Typed Demo Mode** (activated when `EXPO_PUBLIC_DEMO_MODE=true`; all generated alerts and SOS responses include `isSimulated: true` and are visibly labeled in the UI)

---

## 1. Existing Backend Compatibility Mapping

| Existing Endpoint | Mobile Adapter Usage | Security Boundary |
|---|---|---|
| `GET /api/health` | Probes backend availability during bootstrap | Public |
| `GET /api/geofences` | Syncs active geofences into local SQLite cache | Maps polygons/circles to `Geofence` |
| `POST /api/tourists/{tourist_id}/safety-check` | Legacy officer/demo compatibility only | Never use for SOS; tourist writes use authenticated `/api/tourist/*` endpoints |
| `GET /api/state` / `WS /ws` | **Not exposed to tourists.** Officer-only risk engine state & controls are filtered out in `wsClient.ts` | Tourist client only reads `ADVISORY` and `OFFICER_GUIDANCE` messages |

---

## 2. Recommended Production Tourist Endpoints

### Authentication & Profile
- `POST /api/tourist/auth/register` -> `{ token, touristId, expiresAt }`
- `POST /api/tourist/auth/login` -> `{ token, touristId, expiresAt, profile }`
- `GET /api/tourist/me` -> `TouristProfile`
- `GET /api/tourist/me/export` -> authenticated profile, trips, event history, and incidents
- `DELETE /api/tourist/me` -> confirmed account deletion with session and safety-data revocation

### Trips
- `POST /api/tourist/trips` -> `{ tripId }`
- `GET /api/tourist/trips/{trip_id}` -> `Trip`
- `POST /api/tourist/trips/{trip_id}/start` -> `{ startedAt, status: 'ACTIVE' }`
- `POST /api/tourist/trips/{trip_id}/end` -> `{ endedAt, status: 'COMPLETED' | 'CANCELLED' }`

### Telemetry
- `POST /api/tourist/telemetry` -> `{ ackedEventId }`
- `POST /api/tourist/telemetry/batch` -> `{ ackedEventIds: string[] }` (idempotent by `eventId`)

### SOS, Check-Ins & Guidance
- `POST /api/tourist/incidents/sos` -> `{ incidentId, status: 'RECEIVED_BY_BACKEND' | 'OFFICER_ASSIGNED', assignedOfficer?: string }`
- `POST /api/tourist/incidents/{incident_id}/acknowledge` -> `{ acknowledgedAt }`
- `POST /api/tourist/incidents/{incident_id}/check-in` -> `{ incidentId, inactivityTimerReset: boolean }`
- `POST /api/tourist/incidents/{incident_id}/guidance` -> `{ incidentId, guidance?: string }`
- `GET /api/tourist/incidents` -> `Incident[]`
- `GET /api/tourist/advisories` -> `ResponseAdvisory[]`

### Scoped WebSocket ticket
- `POST /api/tourist/ws-ticket` -> `{ ticket, expiresAt }` (authenticated, one-use, tourist-scoped)

### Offline safety pack
- `GET /api/tourist/packs/current` -> versioned geofences/routes pack with `packVersion`, `expiresAt`, `checksumSha256`, and `signature`
- The client persists the pack before an offline trip and uses the cached copy when connectivity is unavailable.

Every write requires `Authorization: Bearer <tourist-token>` and an idempotent `eventId`. A safe check-in is the only tourist action that resets inactivity and risk state; an SOS is never routed through the safe-check endpoint.

### Scoped WebSocket
- `WebSocket /ws/tourist/{tourist_id}?ticket=<one-use-ticket>`
  - Server pushes only tourist-scoped `{ type: 'ADVISORY', ... }` and `{ type: 'OFFICER_GUIDANCE', incidentId, guidance }`.
