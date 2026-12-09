# TouristIQ Production Roadmap

TouristIQ now has a functional vertical safety slice: the Expo tourist app performs local geofence and route checks, queues telemetry and SOS events in SQLite, and the police dashboard consumes authenticated FastAPI state and event streams. The remaining production gap is deployment evidence and external integrations—real identity, PostgreSQL/Redis operations, emergency providers, observability, and physical-device validation. This roadmap tracks those gates in a staged order.

## Product definition

The system protects a traveller entering remote terrain where danger comes from restricted boundaries, terrain, weather, wildlife, crowds, route deviation, inactivity, low battery, and loss of connectivity. The mobile app remains useful without internet. The command centre receives verified incidents, explains why risk was raised, coordinates the nearest response team, sends guidance, and keeps a durable audit trail.

## Implemented in this build

The first production-safety slice is now implemented: tourist registration/login sessions with optional deployment-enforced passwords, rotating durable refresh tokens, consent enforcement, SQLite-backed account/session/trip/event state, selectable PostgreSQL repositories for shared deployments, trip creation/start/end, idempotent telemetry batches, authenticated SOS, authenticated check-in, authenticated guidance, tourist incident/advisory reads, a tourist-scoped WebSocket, and local reverse breadcrumb persistence. The backend now exposes an authenticated, versioned, checksummed, HMAC-signed safety pack containing current geofences and routes, and the mobile adapter consumes it before caching offline safety data. Production authentication and safety-pack failures no longer silently create demo sessions or replace cached data with demo fixtures; a real trip requires a valid non-expired pack. Logout clears active account state, and offline retries are scoped to the authenticated tourist so a queued SOS cannot be sent under another account. The mobile app refreshes expired sessions during bootstrap and transparently refreshes once and retries an API request after an access-token expiry. The mobile adapter maps backend `lat/lon`, polygon, and `radius_meters` payloads correctly. The dashboard reads its API and WebSocket origins from Vite environment variables and sends the configured officer credential. Officer authentication supports OIDC-compatible JWT validation through a configured JWKS endpoint with issuer, audience, expiry, role, and optional required jurisdiction claims; a static bearer token remains only as a controlled transition mode. A regression suite proves that SOS and authentication cannot be downgraded by legacy fallback paths.

This slice is functional for development and integration testing. It is not the final deployment architecture yet: SQLite is the safe single-node default, live incidents can be moved to PostgreSQL for multi-node operation, jurisdiction claims filter officer REST and WebSocket state, and the dashboard remains simulation-first. The mobile trip contract preserves the client trip ID, production auth and safety-pack failures remain visible, and guidance/telemetry failures cannot downgrade to the legacy safe-check route. Those remaining deployment gaps are explicit Phase 1–3 tasks below.

The backend test harness has also been made deterministic: the legacy Starlette `TestClient` integration tests were converted to direct route-handler tests because the installed Starlette/HTTPX combination stalls on synchronous requests. The full backend suite now passes with 53 tests, including session revocation, refresh-token rotation and replay rejection, login throttling, event audit persistence, repository reopen checks, authenticated signed-pack enforcement, SOS/check-in emergency invariants, officer and tourist JWT/WebSocket ticket validation, malformed telemetry rejection, timestamp skew protection, safety-pack integrity, stale-pack rejection, write-rate limiting, durable outbox behavior, worker publish/acknowledgement, tourist data export/deletion, operational metrics, dependency-aware readiness, durable SQLite-default selection, and production security configuration checks; the tourist app suite passes 17 tests, including automatic access-token refresh and retry, protection against demo geography replacing a failed production pack fetch, and rejection of server-invalidated trip starts, and a separately deployed ASGI/device smoke test is still required for transport-level verification.

Operational hardening now includes server-side session revocation, authenticated officer identity for workflow audit records, a public `/api/ready` repository probe, bounded telemetry batches, per-tourist write-rate limits, durable event IDs, retry-safe SOS incident identity, a SQLite/PostgreSQL transactional outbox for accepted events, a Redis Streams publisher worker with leases and retry backoff, bounded stream retention, optional backend stream-to-dashboard fan-out, SQLite incident persistence, and container definitions in `docker-compose.yml`. Deployment instructions are in `docs/DEPLOYMENT.md`.

The latest contract increment adds authenticated trip pause/resume transitions, mobile tracking controls for those states, durable device-scoped event metadata (`deviceId`, schema version, and occurrence time), one-use tourist and officer WebSocket tickets so bearer tokens never appear in URLs, authenticated signed-pack route enforcement, SOS/check-in protection against clearing an active emergency, server-rejected trip-start protection, a jurisdiction-scoped `/api/incidents/export` audit endpoint, and a 53-test backend suite; the mobile suite is at 17 tests.

The core safety promise is:

1. A trip is explicitly planned and consented.
2. A route, hazard pack, safe points, emergency contacts, and expected return time are cached before departure.
3. During an active trip, the phone evaluates hazards locally and records the travelled path.
4. Alerts are shown with an explanation and a concrete action.
5. SOS and telemetry are persisted before network delivery is attempted.
6. The server accepts idempotent events, evaluates server-side risk, and opens or escalates one incident.
7. Officers see evidence, location freshness, route history, confidence, and recommended response units.
8. The incident is acknowledged, assigned, dispatched, resolved, or classified as a false alarm with an immutable audit history.

## Current architecture

### Tourist application

`tourist_app/` is an Expo Router application. `useAppStore` is the main orchestration boundary. It hydrates SecureStore, SQLite, permissions, connectivity, battery, cached routes, geofences, alerts, incidents, breadcrumbs, and queued events. `safetyMonitor.ts` calculates route distance, geofence transitions, cooldowns, risk level, local alerts, and telemetry. `locationService.ts` owns foreground and background location tasks. `offlineSyncService.ts` prioritises SOS, guidance, check-ins, and telemetry retries. Maps render a planned route, hazard zones, safe points, current location, and a reverse breadcrumb path back through the traveller’s recorded locations, with a nearest-route fallback.

The app already has consent-first onboarding, English/Marathi/Hindi dictionaries, native secure session storage, SQLite persistence, SMS and phone fallbacks, background-location configuration, remote account export/deletion calls, and a visible demo mode. These are the foundation of the production client.

### Backend

`backend/` is a FastAPI service with a simulation ticker and a deployment-controlled officer WebSocket. `AnomalyDetector` derives evidence from telemetry, geofences, route deviation, inactivity, weather, signal freshness, and SOS. `ContextualRiskEngine` turns evidence into an explainable 0–100 score with compounding factors. `ResponseWorkflowManager` manages incident transitions and nearby-unit ranking. The runtime now defaults to a transactional SQLite incident store for safe single-node persistence; JSON remains available for deterministic demos and PostgreSQL is available for multi-node deployments. The tourist namespace has bearer sessions and consent enforcement. JWT/JWKS officer authentication is now available, but PostgreSQL/PostGIS runtime validation, event workers, and operational APIs are not production-ready.

### Police dashboard

`frontend/` is a React/Vite command centre. It has a tactical Leaflet map, incident queue, evidence panel, response-unit dispatch controls, custom geofence editor, tourist companion view, audit timeline, simulation controls, and WebSocket reconnect logic. API and WebSocket origins are environment-configurable. The dashboard now supports runtime OIDC Authorization Code + PKCE login, session-only access-token storage, and authenticated REST/WebSocket requests; the static `VITE_OFFICER_TOKEN` remains available for controlled demos.

## Graphify map

The generated graph is in `graphify-out/`:

- `graph.json` — 1,382 nodes and 3,566 extracted links.
- `graph.html` — interactive graph.
- `GRAPH_REPORT.md` — communities, bridges, gaps, health diagnostics, and suggested queries.
- `graph-health.json` — read-only diagnostics.
- `extraction-audit.json` and `scan-audit.json` — reproducible audit sidecars.

The most connected implementation boundary is `useAppStore`. Other bridge nodes are `TouristBackendAdapter`, `Geofence`, `SimulationEngine`, `Incident`, and the SQLite database abstractions. The most important cross-application edges are the adapter-to-backend contract and the local safety monitor-to-offline queue path.

Graph health is usable but must be interpreted carefully: clustering and endpoint collapse can produce a smaller retained-link count than the raw extraction. Critical paths should be checked against source files. The SQL migration is included in the corpus but was not symbol-extracted because the local Graphify SQL parser is unavailable. The two SVG assets were inspected as source but remain partial visual extraction candidates.

## Production target architecture

Use a modular monolith first, with clear boundaries that can later be separated. Recommended production stack:

- FastAPI for HTTP and scoped WebSockets.
- PostgreSQL with PostGIS for users, trips, routes, geofences, telemetry, incidents, units, and spatial queries.
- Redis for short-lived presence, rate limits, WebSocket fan-out, and job locks.
- Object storage for route-pack artifacts, evidence media, and exports.
- A durable queue such as Redis Streams, RabbitMQ, or Kafka for telemetry and incident events.
- A worker process for risk evaluation, notification delivery, weather ingestion, and retention jobs.
- OpenTelemetry traces, structured logs, metrics, Sentry-style crash reporting, and an on-call alert channel.

Keep the local SQLite database as the mobile source of truth while offline. The server is authoritative after an event is accepted. Every event must have an immutable `eventId`, `occurredAt`, `deviceId`, `tripId`, and schema version. Every write endpoint must be idempotent.

## Safety-critical corrections before feature expansion

### Fix the SOS contract

The production tourist adapter now posts SOS to `/api/tourist/incidents/sos` and has no safe-check fallback. The legacy `/api/tourists/{id}/safety-check` route remains only for the simulation dashboard and compatibility tests; remove it or require an authenticated, explicitly scoped caller before deployment. The regression suite submits the authenticated SOS payload and proves the tourist remains in emergency state.

### Unify coordinate and geofence schemas

The backend uses `{lat, lon}`, `circle`, `center`, `radius_meters`, and `polygon_points`; the mobile app uses `{latitude, longitude}`, `CIRCLE`, `center`, `radiusMeters`, and `polygon`. Define one versioned wire schema and map it once in a typed client. Reject malformed geometry with 422 responses. Add contract tests for circle, polygon, category, warning buffer, safe point, route version, and explanation fields.

### Replace global unauthenticated streams

Split the current `/ws` into officer and tourist channels. Use short-lived access tokens, refresh tokens, role claims, and server-side authorization. A tourist must only receive advisories and guidance for their own trip. An officer must only see assigned jurisdictions and permitted personal data.

### Replace JSON persistence

Keep JSON fixtures for deterministic tests and demos. A SQLite incident repository is now available for durable single-node deployments, but move live incidents and unit state to PostgreSQL for multi-node operation. Use transactional status transitions, unique event IDs, optimistic versioning, and an append-only incident timeline. Do not store raw medical or identity data in dashboard payloads unless the officer role and incident purpose permit it.

### Make the return path a real breadcrumb

Store a sampled breadcrumb trail in SQLite during an active trip: timestamp, coordinate, accuracy, altitude, heading, speed, and source. Compress or simplify it with a distance threshold. When lost, show the reverse breadcrumb to the last verified safe point, then route to the nearest safe checkpoint. The existing nearest-route straight line is useful as a fallback, but it is not a safe navigation path through terrain.

## AI and risk engine design

Do not replace the transparent rule engine with an opaque model. Use a layered decision system:

1. Hard safety rules: SOS, restricted entry, severe weather, wildlife closure, stale telemetry, and geofence breach can immediately cap or raise risk.
2. Explainable score: preserve the current factor breakdown and add data-quality confidence, GPS accuracy, elevation change, terrain slope, daylight, rainfall, crowd density, battery, companion count, route difficulty, and response coverage.
3. Probabilistic model: train a calibrated gradient-boosted model or temporal model on labelled incident outcomes. Inputs are time-windowed telemetry and environmental features; outputs are probability of assistance need within a defined horizon. Start with offline evaluation and shadow mode.
4. Policy layer: map probability, severity, confidence, and response availability to actions. Never let a low-confidence model suppress SOS or a deterministic closure warning.
5. Human feedback: record officer confirmation, false alarm, dispatch outcome, and resolution. Use these labels for retraining, drift checks, and threshold review.

Every assessment should store model version, feature snapshot hash, feature values, rule hits, probability, confidence, explanation, and policy decision. The current rule engine now emits model version, confidence, evidence-quality, and policy-decision metadata; a feature snapshot hash and calibrated probabilistic score remain part of the ML shadow-mode work. Monitor false negatives separately from false positives. A safety model must optimise missed emergencies first, subject to a reviewable alert-volume budget.

Recommended initial features:

- Geofence category and distance to boundary.
- Route deviation and deviation trend over 5, 15, and 30 minutes.
- Speed, stationary duration, heading reversal, and breadcrumb shape.
- Signal age, GPS accuracy, battery, charging state, and device health.
- Local time, daylight, weather warning, rainfall, temperature, and elevation.
- Terrain slope, trail difficulty, known hazards, crowd density, and nearest safe point distance.
- Companion count, expected return time, missed check-in, and prior alerts.
- Nearest available responder type, distance, road/trail accessibility, and estimated response time.

## Backend API plan

Implement the documented tourist namespace first:

| Area | Endpoints | Required behavior |
|---|---|---|
| Auth | `POST /api/tourist/auth/register`, `POST /api/tourist/auth/login`, `GET /api/tourist/me`, refresh, revoke | Phone/email verification, consent version, scoped tokens, device binding, rate limits |
| Trip | `POST /api/tourist/trips`, `GET /api/tourist/trips/{id}`, start, pause, resume, end | Snapshot route and hazard-pack versions; enforce one active trip per device |
| Packs | route, geofence, safe-point, weather-pack download and version check | Signed manifest, checksum, expiry, region bounds, explicit offline readiness |
| Telemetry | single and batch ingestion | Idempotency, ordering tolerance, deduplication, server receipt time, backpressure |
| Incidents | SOS, guidance, check-in, list, detail, acknowledgement status | Never downgrade SOS through a safe-check endpoint; return honest transmission status |
| Advisory | tourist-scoped WebSocket and pull endpoint | Server-signed advisory, severity, expiry, recommended action, acknowledgement |
| Officer | state query, incident actions, geofence CRUD, units, audit export | RBAC, jurisdiction filtering, reason-for-access, audit trail |

Generate OpenAPI from Pydantic models and generate the TypeScript client from the same contract. Add consumer-driven contract tests so mobile and backend changes fail together.

## Mobile app plan

### Trip preparation

Add a pre-departure readiness screen: permissions, battery, storage, GPS accuracy, route pack version, geofence pack version, emergency contacts, expected return time, companion list, weather freshness, and last successful server sync. Prevent starting an offline trip unless the route pack is complete and the user acknowledges limitations.

### Active trip

Add an explicit tracking indicator, pause/resume semantics, breadcrumb storage, checkpoint confirmation, elevation and battery warnings, and a clear “last location sent” timestamp. Avoid claiming live monitoring when the OS has suspended the task. Android and iOS background execution limits must be represented honestly in the UI; Expo documents that terminated apps have platform-specific restart limits and full background support requires a development build. [Expo Location documentation](https://docs.expo.dev/versions/latest/sdk/location/)

### Lost mode

Add a single “I am lost” flow that freezes the current location, shows the reverse breadcrumb, nearest safe points, bearing, distance, terrain warning, and a timer. If the traveller moves, recompute guidance locally. If stationary beyond a policy threshold, offer check-in, guidance request, and SOS without forcing them to navigate multiple screens.

### SOS

Use the five-second hold/countdown, then persist locally, transmit through the authenticated endpoint, show `QUEUED_OFFLINE`, `SENT`, `RECEIVED`, or `OFFICER_ASSIGNED`, and expose SMS/phone fallback. Require explicit cancellation and record it. Never show “help is coming” until the backend has acknowledged receipt.

### Offline packs and maps

Cache vector route and hazard data, not bulk tiles from the public OpenStreetMap tile server. Its policy prohibits bulk prefetch and offline use of `tile.openstreetmap.org`; use a licensed offline provider, self-hosted tiles, or a packaged vector/MBTiles route product with attribution. [OSM tile policy](https://operations.osmfoundation.org/policies/tiles/)

SQLite is appropriate for persisted local state and survives app restarts. Add schema migrations, encryption decisions for sensitive records, bounded retention, and export/delete controls. [Expo SQLite documentation](https://docs.expo.dev/versions/latest/sdk/sqlite/)

## Police dashboard plan

Reframe the dashboard from simulation-first to operation-first, retaining the simulation as a training mode. Add:

- Authenticated command-centre login with role, station, jurisdiction, and shift.
- Live incident queue with severity, freshness, acknowledgement SLA, and assignment state.
- Map layers for tourist, breadcrumb, hazard, geofence, responder, weather, and last-known accuracy radius.
- Evidence panel with factor timeline, raw versus derived data, model version, confidence, and data freshness.
- One-click acknowledge, investigate, assign, dispatch, advisory, resolve, and false-alarm actions with mandatory notes where required.
- Search and filters by incident, tourist ID, route, zone, severity, status, time, and unit.
- Offline or reconnect state that never silently drops officer actions.
- Audit export, incident replay, and a training/simulation toggle clearly separated from live operations.
- Privacy controls: redacted view by default, reveal with reason, automatic timeout, and access audit.

Move all dashboard URLs into environment configuration, add a shared API client, and remove direct `fetch('http://localhost:8000/...')` calls from components.

## Security and privacy baseline

Use Argon2id or an external identity provider for passwords, short-lived JWT access tokens, refresh-token rotation, device revocation, and MFA for officers. Apply RBAC plus jurisdiction and incident ownership checks. Encrypt transport, database backups, and sensitive fields. Hash or pseudonymise tourist identifiers in analytics. Store consent version and timestamp. Define retention periods for raw telemetry, precise location, SOS evidence, and audit records. Provide account deletion and data export. Add rate limits, replay protection, payload size limits, CORS and trusted-host allowlists, security headers at the dashboard edge, CSRF protection where cookies are used, secret management, dependency scanning, and a documented breach response process.

## Reliability and operations

Define service-level objectives around incident receipt, advisory delivery, and dashboard freshness. Use an outbox/inbox pattern so database state and event publication cannot diverge. Add dead-letter queues, retry budgets, idempotency keys, clock-skew checks, health/readiness probes, graceful shutdown, and database migration checks. Test reconnects, duplicate telemetry, out-of-order GPS, app restart, process death, battery saver, no GPS, no network, server restart, and concurrent officer actions.

## Delivery sequence

### Phase 0 — Safety blockers and contract lock

Fix SOS semantics, define the versioned coordinate/geofence schema, add backend auth scaffolding, replace hard-coded URLs, and add mobile/backend contract tests. Exit when the exact mobile SOS cannot downgrade risk and the dashboard cannot mutate incidents without an authenticated role.

### Phase 1 — Vertical production slice

Implement registration/login, one active trip, route-pack download, authenticated telemetry batch, authenticated SOS, tourist-scoped advisories, PostgreSQL persistence, and one officer incident workflow. Keep the current deterministic risk engine. Exit with a device-to-officer-to-resolution test using network loss and retry.

### Phase 2 — Offline and navigation hardening

Add breadcrumb schema and reverse guidance, safe-point routing, pack checksums and expiry, local schema migrations, bounded telemetry retention, map-provider decision, and native development-build testing on physical Android and iOS devices. Exit when a traveller can start online, lose signal, continue safely, request help, and later reconcile without duplicate events.

### Phase 3 — Command-centre operations

Add officer RBAC, jurisdictions, live map layers, evidence freshness, dispatch ETA, advisory delivery, audit export, redaction, incident replay, reconnect-safe actions, and simulation/training separation. Exit with a two-officer concurrency test and a complete audit export.

### Phase 4 — Intelligence and integrations

Integrate weather, terrain, trail closures, ranger permits, responder availability, and optional SMS/satellite gateways. Add shadow-mode probabilistic risk, calibration dashboards, drift monitoring, and human feedback labels. Exit only after the model demonstrates improved recall without suppressing deterministic safety rules.

### Phase 5 — Scale and governance

Load test telemetry ingestion and WebSocket fan-out, add multi-region or regional failover as needed, formalise disaster recovery, rotate keys, run penetration testing, perform privacy review, and establish operational runbooks and on-call ownership.

## Definition of done

The project is production-ready when a real tourist can authenticate, download a signed offline pack, start a consented trip, lose network, receive local warnings, follow a breadcrumb back to a safe point, send an SOS that cannot be misclassified, and receive honest delivery status. A permitted officer can authenticate, see only authorised incidents, inspect evidence and freshness, coordinate a responder, send guidance, resolve the incident, and export the audit trail. Automated tests cover this path across app restart, duplicate/out-of-order events, weak GPS, battery loss, server restart, and concurrent officer actions.

