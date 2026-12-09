# Graph Report - TouristIQ  (2026-12-02)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 1188 nodes · 3056 edges · 77 communities (35 shown, 42 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 49 edges (avg confidence: 0.9)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `bf20ef9f`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- useAppStore
- WebSafetyDatabase
- frontend/package.json
- SafetyMapView.web.tsx
- IncidentStore
- ExpoSQLiteSafetyDatabase
- simulation.py
- test_safety_engine.py
- main.py
- Geofence
- test_scenarios_integration.py
- adapter.ts
- dependencies
- locationService.ts
- tourist_app/package.json
- TouristIQ Production Roadmap
- useAppStore.ts
- compilerOptions
- devDependencies
- backend
- test_custom_geofence.py
- SQLiteIncidentStore
- test_tourist_api.py
- compilerOptions
- PostgresTouristStateRepository
- App.tsx
- InMemorySafetyDatabase
- build_state_payload
- sqlite_store.py
- Coordinates
- OfficerAuthMiddleware
- test_eight_stage_scenario.py
- compilerOptions
- server.ts
- PostgresIncidentStore
- expo-notifications
- Mobile Feature Documentation
- Incident
- Trip
- scripts
- SupportedLanguage
- DEPLOYMENT.md
- .oxlintrc.json
- SimulationEngine
- expo
- expo-linking
- expo-speech
- vitest
- expo-network
- router.d.ts
- TouristWebSocketClient
- expo-secure-store
- frontend/tsconfig.json
- expo-sqlite
- leaflet@^1.9.4
- expo-system-ui
- expo-task-manager
- react-native-reanimated
- zustand
- @types/leaflet@^1.9.23
- lucide-react@^0.546.0
- react-native-screens
- react@19.3.0
- react-dom@19.3.0
- @tailwindcss/vite@^4.3.3
- tourist-safety-backend
- Social Icon Sprite
- Dashboard Template Documentation
- Template Hero Illustration
- React Logo
- Vite Logo
- Project Readme
- Generated Expo Documentation

## God Nodes (most connected - your core abstractions)
1. `useAppStore` - 65 edges
2. `InMemorySafetyDatabase` - 51 edges
3. `LocalSafetyDatabase` - 51 edges
4. `useAppTheme()` - 45 edges
5. `ExpoSQLiteSafetyDatabase` - 39 edges
6. `react-native` - 36 edges
7. `Incident` - 33 edges
8. `Coordinates` - 33 edges
9. `InfoCard()` - 28 edges
10. `Coordinates` - 26 edges

## Surprising Connections (you probably didn't know these)
- `Graphify map` --references--> `SimulationEngine`  [INFERRED]
  docs/PRODUCTION_ROADMAP.md → backend/app/engine/simulation.py
- `Backend` --references--> `ContextualRiskEngine`  [INFERRED]
  docs/PRODUCTION_ROADMAP.md → backend/app/engine/risk_engine.py
- `Backend` --references--> `ResponseWorkflowManager`  [INFERRED]
  docs/PRODUCTION_ROADMAP.md → backend/app/engine/workflow.py
- `Graphify map` --references--> `TouristBackendAdapter`  [INFERRED]
  docs/PRODUCTION_ROADMAP.md → tourist_app/src/api/adapter.ts
- `Backend` --references--> `AnomalyDetector`  [INFERRED]
  docs/PRODUCTION_ROADMAP.md → backend/app/engine/detector.py

## Import Cycles
- None detected.

## Communities (77 total, 42 thin omitted)

### Community 0 - "useAppStore"
Cohesion: 0.06
Nodes (90): expo-router, @expo/vector-icons, react-native, react-native-safe-area-context, AlertDetailScreen(), styles, AlertsScreen(), styles (+82 more)

### Community 1 - "WebSafetyDatabase"
Cohesion: 0.11
Nodes (3): WebSafetyDatabase, LocalSafetyDatabase, Coordinates

### Community 2 - "frontend/package.json"
Cohesion: 0.06
Nodes (43): dependencies, clsx@^2.1.1, leaflet@^1.9.4, lucide-react@^1.55.0, react@^19.2.8, react-dom@^19.2.8, react-leaflet@^5.0.0, tailwindcss@^4.3.3 (+35 more)

### Community 3 - "SafetyMapView.web.tsx"
Cohesion: 0.12
Nodes (27): categoryColor(), SafetyMapViewProps, SafetyMapSvg(), styles, SafetyMapView(), styles, currentLocationIcon(), DEFAULT_CENTER (+19 more)

### Community 4 - "IncidentStore"
Cohesion: 0.18
Nodes (3): ResponseUnit, IncidentStore, clean_workflow()

### Community 7 - "test_safety_engine.py"
Cohesion: 0.17
Nodes (13): AnomalyDetector, SafetyEngineConfig, distance_point_to_polyline(), distance_point_to_segment(), haversine_distance(), is_point_in_circle(), is_point_in_polygon(), Geofence (+5 more)

### Community 8 - "main.py"
Cohesion: 0.09
Nodes (26): end_tourist_trip(), get_incident(), get_recommended_units(), get_tourist_trip(), get_trekking_stage_state(), health_check(), list_response_units(), list_tourist_advisories() (+18 more)

### Community 9 - "Geofence"
Cohesion: 0.22
Nodes (3): Geofence, TouristProfile, CreateSOSPayloadInput

### Community 10 - "test_scenarios_integration.py"
Cohesion: 0.18
Nodes (27): acknowledge_incident(), ActionRequest, assign_unit(), AssignRequest, broadcast_now(), control_simulation(), dispatch_unit(), DispatchRequest (+19 more)

### Community 11 - "adapter.ts"
Cohesion: 0.07
Nodes (26): BackendHealthResult, CheckInSubmitResponse, mapLegacyCategory(), SOSSubmitResponse, TouristBackendAdapter, ApiClientError, TouristApiClient, DEMO_ADVISORIES (+18 more)

### Community 12 - "dependencies"
Cohesion: 0.08
Nodes (25): expo-battery, expo-constants, expo-haptics, expo-localization, expo-location, @google/genai, react-native-maps, react-native-svg (+17 more)

### Community 13 - "locationService.ts"
Cohesion: 0.24
Nodes (9): backgroundListeners, getCurrentPositionSafe(), getLocationPermissionsState(), LocationListener, mapPermissionStatus(), requestBackgroundLocationPermission(), requestForegroundLocationPermission(), startActiveTripLocationTracking() (+1 more)

### Community 14 - "tourist_app/package.json"
Cohesion: 0.11
Nodes (18): dotenv, expo-sms, expo-status-bar, motion, react-native-gesture-handler, react-native-web, dotenv@^17.2.3, expo-sms@~58.0.3 (+10 more)

### Community 15 - "TouristIQ Production Roadmap"
Cohesion: 0.06
Nodes (33): Active trip, AI and risk engine design, Backend API plan, Current architecture, Definition of done, Delivery sequence, Fix the SOS contract, Graphify map (+25 more)

### Community 16 - "useAppStore.ts"
Cohesion: 0.11
Nodes (36): ApiClientHooks, APP_CONFIG, DEFAULT_LOCAL_EMERGENCY_NUMBERS, extra, EvaluatePositionInput, EvaluatePositionOutput, evaluateTouristPosition(), ConnectivitySnapshot (+28 more)

### Community 17 - "compilerOptions"
Cohesion: 0.10
Nodes (19): compilerOptions, allowArbitraryExtensions, allowImportingTsExtensions, erasableSyntaxOnly, jsx, lib, module, moduleDetection (+11 more)

### Community 18 - "devDependencies"
Cohesion: 0.11
Nodes (19): autoprefixer, esbuild, tsx, @types/express, devDependencies, autoprefixer@^10.4.21, esbuild@^0.27.0, tailwindcss@^4.3.3 (+11 more)

### Community 19 - "backend"
Cohesion: 0.07
Nodes (27): VITE_API_BASE_URL, VITE_OFFICER_TOKEN, VITE_WS_BASE_URL, build, condition, env_file, environment, ports (+19 more)

### Community 20 - "test_custom_geofence.py"
Cohesion: 0.15
Nodes (9): create_custom_geofence(), delete_geofence(), list_geofences(), reset_geofences(), test_create_custom_circle_geofence(), test_create_custom_polygon_geofence(), test_delete_custom_geofence(), test_list_geofences() (+1 more)

### Community 22 - "test_tourist_api.py"
Cohesion: 0.19
Nodes (24): _check_auth_rate_limit(), create_tourist_trip(), _ensure_sim_tourist(), ingest_tourist_telemetry(), _issue_tourist_token(), _password_digest(), _record_auth_failure(), start_tourist_trip() (+16 more)

### Community 23 - "compilerOptions"
Cohesion: 0.12
Nodes (16): compilerOptions, allowImportingTsExtensions, erasableSyntaxOnly, lib, module, moduleDetection, noEmit, noFallthroughCasesInSwitch (+8 more)

### Community 24 - "PostgresTouristStateRepository"
Cohesion: 0.13
Nodes (3): PostgresTouristStateRepository, repository_from_environment(), TouristStateRepository

### Community 25 - "App.tsx"
Cohesion: 0.05
Nodes (68): TouristIQ dashboard entry, Shield and location pin SVG brand, App(), handleDeleteGeofence(), handleResetGeofences(), handleStageAction(), handleTriggerScenario(), BrandEmblem() (+60 more)

### Community 26 - "InMemorySafetyDatabase"
Cohesion: 0.05
Nodes (9): TouristWsCallbacks, localSafetyDb, localSafetyDb, InMemorySafetyDatabase, Incident, LocalEmergencyNumbers, PlannedRoute, ResponseAdvisory (+1 more)

### Community 27 - "build_state_payload"
Cohesion: 0.21
Nodes (4): build_state_payload(), ConnectionManager, get_full_state(), websocket_endpoint()

### Community 29 - "Coordinates"
Cohesion: 0.21
Nodes (10): Coordinates, PlannedRoute, TouristProfile, ContextualRiskEngine, test_complete_response_lifecycle(), test_false_alarm_workflow(), test_incident_auto_creation_and_escalation(), test_anomaly_detection_route_and_inactivity() (+2 more)

### Community 31 - "test_eight_stage_scenario.py"
Cohesion: 0.33
Nodes (9): control_trekking_stage(), get_tourist(), SafetyCheckRequest, tourist_safety_check(), TrekkingStageRequest, call(), reset_all(), test_eight_stage_trekking_escalation_lifecycle() (+1 more)

### Community 32 - "compilerOptions"
Cohesion: 0.17
Nodes (11): expo/tsconfig.base, compilerOptions, jsx, noImplicitAny, paths, skipLibCheck, strict, strictNullChecks (+3 more)

### Community 33 - "server.ts"
Cohesion: 0.20
Nodes (6): express, express@^4.21.2, app, DIST_DIR, INDEX_FILE, PORT

### Community 36 - "Mobile Feature Documentation"
Cohesion: 0.14
Nodes (15): Android and iOS development builds, Proposed tourist authentication, Proposed tourist backend contract, Proposed tourist SOS API, Proposed idempotent telemetry API, Proposed trip lifecycle API, Proposed scoped tourist WebSocket, Active trip location permissions (+7 more)

### Community 39 - "scripts"
Cohesion: 0.20
Nodes (10): scripts, android, build, clean, dev, ios, lint, start (+2 more)

### Community 40 - "SupportedLanguage"
Cohesion: 0.25
Nodes (4): SupportedLanguage, BLOOD_GROUPS, OnboardingFormInput, ValidationResult

### Community 42 - ".oxlintrc.json"
Cohesion: 0.33
Nodes (5): plugins, rules, react/only-export-components, react/rules-of-hooks, $schema

### Community 43 - "SimulationEngine"
Cohesion: 0.10
Nodes (5): TrekkingScenarioRunner, generate_route_waypoints(), SimulationEngine, main(), test_simulation_engine_20_tourists()

### Community 50 - "router.d.ts"
Cohesion: 0.50
Nodes (3): expo-router, ExpoRouter, __routes

## Knowledge Gaps
- **21 isolated node(s):** `tourist-safety-backend`, `expo/tsconfig.base`, `Shield and location pin SVG brand`, `Proposed tourist authentication`, `Proposed tourist SOS API` (+16 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 345 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **42 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `TouristBackendAdapter` connect `adapter.ts` to `Mobile Feature Documentation`, `test_safety_engine.py`, `TouristIQ Production Roadmap`, `useAppStore.ts`, `test_eight_stage_scenario.py`?**
  _High betweenness centrality (0.298) - this node is a cross-community bridge._
- **What connects `tourist-safety-backend`, `expo/tsconfig.base`, `Shield and location pin SVG brand` to the rest of the system?**
  _21 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `useAppStore` be split into smaller, more focused modules?**
  _Cohesion score 0.061973114604693555 - nodes in this community are weakly interconnected._
- **Why does `Geofence` connect `test_safety_engine.py` to `simulation.py`, `main.py`, `adapter.ts`, `test_custom_geofence.py`, `Coordinates`?**
  _High betweenness centrality (0.149) - this node is a cross-community bridge._
- **Should `WebSafetyDatabase` be split into smaller, more focused modules?**
  _Cohesion score 0.10695187165775401 - nodes in this community are weakly interconnected._
- **Why does `SafetyCheckRequest` connect `test_eight_stage_scenario.py` to `main.py`, `test_scenarios_integration.py`, `adapter.ts`, `test_tourist_api.py`?**
  _High betweenness centrality (0.085) - this node is a cross-community bridge._
- **Should `frontend/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.06236786469344609 - nodes in this community are weakly interconnected._