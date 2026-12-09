import asyncio
import time
import jwt
import pytest
from fastapi import HTTPException

from app.main import (
    TouristAuthRequest,
    TouristRefreshRequest,
    TouristEventBatch,
    TouristSOSRequest,
    TouristCheckInRequest,
    TouristTripRequest,
    accepted_tourist_events,
    auth_failures,
    telemetry_windows,
    sos_windows,
    create_tourist_trip,
    ingest_tourist_telemetry,
    sim_engine,
    start_tourist_trip,
    pause_tourist_trip,
    resume_tourist_trip,
    tourist_accounts,
    tourist_register,
    tourist_logout,
    tourist_login,
    tourist_refresh,
    tourist_me,
    readiness_check,
    tourist_sessions,
    tourist_sos,
    tourist_check_in,
    tourist_trips,
    tourist_state,
    tourist_safety_check,
    SafetyCheckRequest,
    _authenticate_officer_token,
    get_current_safety_pack,
    list_incidents,
    export_tourist_data,
    delete_tourist_account,
    TouristAccountDeleteRequest,
    metrics,
    export_incident_audit,
    issue_officer_ws_ticket,
    issue_tourist_ws_ticket,
    ws_tickets,
)
from app.engine.models import Incident, Coordinates
from app.outbox_worker import publish_once


def setup_function():
    accepted_tourist_events.clear()
    tourist_accounts.clear()
    tourist_sessions.clear()
    tourist_trips.clear()
    auth_failures.clear()
    telemetry_windows.clear()
    sos_windows.clear()
    ws_tickets.clear()
    tourist_state.clear()
    sim_engine.store.clear_all()


def test_tourist_auth_trip_and_idempotent_telemetry():
    registered = tourist_register(TouristAuthRequest(
        phoneNumber="+919900000001", password="strong-test-password", fullName="Test Traveller",
        consentLocationMonitoring=True, consentEmergencyDataSharing=True,
    ))
    headers = {"Authorization": f"Bearer {registered['token']}"}
    trip = create_tourist_trip(TouristTripRequest(safetyBriefingAccepted=True, plannedReturnTime="18:00"), headers["Authorization"])
    trip_id = trip["tripId"]
    assert start_tourist_trip(trip_id, headers["Authorization"])["status"] == "ACTIVE"

    event = {
        "eventId": "event-1",
        "eventType": "GPS_PING",
        "coordinates": {"latitude": 17.67, "longitude": 73.71, "accuracyMeters": 6},
        "batteryLevel": 0.75,
    }
    first = ingest_tourist_telemetry(TouristEventBatch(events=[event]), headers["Authorization"])
    second = ingest_tourist_telemetry(TouristEventBatch(events=[event]), headers["Authorization"])
    assert first["ackedEventIds"] == ["event-1"]
    assert second["ackedEventIds"] == ["event-1"]


def test_sos_never_becomes_safe_check():
    registered = tourist_register(TouristAuthRequest(
        phoneNumber="+919900000002", password="strong-test-password", fullName="Emergency Traveller",
        consentLocationMonitoring=True, consentEmergencyDataSharing=True,
    ))
    token = registered["token"]
    tourist_id = registered["touristId"]
    sos_request = TouristSOSRequest(
        eventId="sos-1", touristId=tourist_id, timestamp="2026-12-02T00:00:00Z",
        touristMessage="Injured near waterfall", signalStatus="WEAK",
    )
    result = asyncio.run(tourist_sos(sos_request, f"Bearer {token}"))
    assert result["status"] == "RECEIVED_BY_BACKEND"
    tourist = sim_engine.tourists[tourist_id]
    assert tourist.risk_level == "CRITICAL"
    retry = asyncio.run(tourist_sos(sos_request, f"Bearer {token}"))
    assert retry["incidentId"] == result["incidentId"]
    check_in = asyncio.run(tourist_safety_check(tourist_id, SafetyCheckRequest(is_safe=True)))
    assert check_in["status"] == "safety_check_recorded_but_emergency_active"
    assert tourist.risk_level == "CRITICAL"


def test_authenticated_check_in_cannot_clear_active_sos():
    registered = tourist_register(TouristAuthRequest(
        phoneNumber="+919900000018", password="strong-test-password",
        consentLocationMonitoring=True, consentEmergencyDataSharing=True,
    ))
    authorization = f"Bearer {registered['token']}"
    tourist_id = registered["touristId"]
    asyncio.run(tourist_sos(TouristSOSRequest(
        eventId="sos-checkin-guard", touristId=tourist_id,
        timestamp="2026-12-02T00:00:00Z",
    ), authorization))
    with pytest.raises(HTTPException) as error:
        asyncio.run(tourist_check_in(
            "check-in-after-sos",
            TouristCheckInRequest(
                eventId="check-in-after-sos", touristId=tourist_id, status="SAFE"
            ),
            authorization,
        ))
    assert error.value.status_code == 409
    assert sim_engine.tourists[tourist_id].risk_score == 100.0


def test_trip_pause_and_resume_are_scoped_and_persisted():
    registered = tourist_register(TouristAuthRequest(
        phoneNumber="+919900000015", password="strong-test-password",
        consentLocationMonitoring=True, consentEmergencyDataSharing=True,
    ))
    authorization = f"Bearer {registered['token']}"
    trip = create_tourist_trip(TouristTripRequest(safetyBriefingAccepted=True), authorization)
    trip_id = trip["tripId"]
    assert create_tourist_trip(TouristTripRequest(tripId=trip_id, safetyBriefingAccepted=True), authorization)["tripId"] == trip_id
    with pytest.raises(HTTPException) as duplicate_trip:
        create_tourist_trip(TouristTripRequest(tripId="TRIP-SECOND", safetyBriefingAccepted=True), authorization)
    assert duplicate_trip.value.status_code == 409
    start_tourist_trip(trip_id, authorization)
    assert pause_tourist_trip(trip_id, authorization)["status"] == "PAUSED"
    assert tourist_trips[trip_id]["status"] == "PAUSED"
    assert resume_tourist_trip(trip_id, authorization)["status"] == "ACTIVE"
    assert tourist_trips[trip_id]["status"] == "ACTIVE"


def test_tourist_state_is_persisted_and_event_ids_are_scoped():
    registered = tourist_register(TouristAuthRequest(
        phoneNumber="+919900000003", password="strong-test-password", fullName="Persisted Traveller",
        consentLocationMonitoring=True, consentEmergencyDataSharing=True,
    ))
    token = registered["token"]
    tourist_id = registered["touristId"]
    trip = create_tourist_trip(
        TouristTripRequest(tripId="trip-persisted", safetyBriefingAccepted=True),
        f"Bearer {token}",
    )
    assert trip["tripId"] == "trip-persisted"
    accounts, sessions, trips, events = tourist_state.load()
    assert tourist_id in accounts
    assert "trip-persisted" in trips
    assert sessions
    ingest_tourist_telemetry(
        TouristEventBatch(events=[{"eventId": "scoped-event", "eventType": "CHECK_IN"}]),
        f"Bearer {token}",
    )
    _, _, _, events = tourist_state.load()
    assert events["scoped-event"] == tourist_id
    assert tourist_state.get_event_log("scoped-event")["eventType"] == "CHECK_IN"


def test_logout_revokes_server_session():
    registered = tourist_register(TouristAuthRequest(
        phoneNumber="+919900000004", password="strong-test-password",
        consentLocationMonitoring=True, consentEmergencyDataSharing=True,
    ))
    authorization = f"Bearer {registered['token']}"
    assert tourist_logout(authorization)["revoked"] is True
    with pytest.raises(HTTPException) as error:
        tourist_me(authorization)
    assert error.value.status_code == 401


def test_refresh_token_rotates_and_revokes_previous_session():
    registered = tourist_register(TouristAuthRequest(
        phoneNumber="+919900000014", password="strong-test-password",
        consentLocationMonitoring=True, consentEmergencyDataSharing=True,
    ))
    assert registered["refreshToken"]
    rotated = tourist_refresh(TouristRefreshRequest(refreshToken=registered["refreshToken"]))
    assert rotated["token"] != registered["token"]
    assert rotated["refreshToken"] != registered["refreshToken"]
    with pytest.raises(HTTPException) as error:
        tourist_refresh(TouristRefreshRequest(refreshToken=registered["refreshToken"]))
    assert error.value.status_code == 401


def test_readiness_probe_reports_dependencies():
    result = readiness_check()
    assert result["status"] == "ready"
    assert result["checks"] == {"tourist_state": "ok", "incident_store": "ok"}


def test_safety_pack_route_is_authenticated_and_signed():
    with pytest.raises(HTTPException) as error:
        get_current_safety_pack(None)
    assert error.value.status_code == 401

    registered = tourist_register(TouristAuthRequest(
        phoneNumber="+919900000017", password="strong-test-password",
        consentLocationMonitoring=True, consentEmergencyDataSharing=True,
    ))
    pack = get_current_safety_pack(f"Bearer {registered['token']}")
    assert pack["packVersion"]
    assert pack["checksumSha256"]
    assert pack["signature"]
    assert pack["expiresAt"]


def test_production_readiness_rejects_insecure_defaults(monkeypatch):
    monkeypatch.setattr("app.main.PRODUCTION_MODE", True)
    monkeypatch.setattr("app.main.TOURIST_TOKEN_SECRET_VALUE", "local-development-secret-change-me")
    with pytest.raises(HTTPException) as error:
        readiness_check()
    assert error.value.status_code == 503


def test_production_readiness_accepts_explicit_security_configuration(monkeypatch):
    monkeypatch.setattr("app.main.PRODUCTION_MODE", True)
    monkeypatch.setattr("app.main.TOURIST_TOKEN_SECRET_VALUE", "x" * 64)
    monkeypatch.setattr("app.main.ALLOWED_HOSTS", ["api.example.gov"])
    monkeypatch.setattr("app.main.OFFICER_AUTH_REQUIRED", True)
    monkeypatch.setattr("app.main.OFFICER_JWKS_URL", "https://issuer.example/.well-known/jwks.json")
    monkeypatch.setattr("app.main.REDIS_REQUIRED", False)
    result = readiness_check()
    assert result["checks"]["security_config"] == "ok"


def test_officer_websocket_ticket_is_short_lived_and_single_use():
    issued = issue_officer_ws_ticket(None)
    ticket = issued["ticket"]
    assert len(ticket) >= 32
    assert ticket in ws_tickets
    record = ws_tickets.pop(ticket)
    assert record["expires_at"] > time.time()
    assert ticket not in ws_tickets


def test_tourist_websocket_ticket_is_scoped_and_single_use():
    registered = tourist_register(TouristAuthRequest(
        phoneNumber="+919900000016", password="strong-test-password",
        consentLocationMonitoring=True, consentEmergencyDataSharing=True,
    ))
    authorization = f"Bearer {registered['token']}"
    issued = issue_tourist_ws_ticket(authorization)
    ticket = issued["ticket"]
    assert ws_tickets[ticket]["kind"] == "tourist"
    assert ws_tickets[ticket]["tourist_id"] == registered["touristId"]
    record = ws_tickets.pop(ticket)
    assert record["expires_at"] > time.time()
    assert ticket not in ws_tickets


def test_login_throttles_repeated_bad_passwords():
    tourist_register(TouristAuthRequest(
        phoneNumber="+919900000005", password="strong-test-password",
        consentLocationMonitoring=True, consentEmergencyDataSharing=True,
    ))
    for _ in range(5):
        with pytest.raises(HTTPException) as error:
            tourist_login(TouristAuthRequest(phoneNumber="+919900000005", password="wrong-pass"))
        assert error.value.status_code == 401
    with pytest.raises(HTTPException) as blocked:
        tourist_login(TouristAuthRequest(phoneNumber="+919900000005", password="strong-test-password"))
    assert blocked.value.status_code == 429


def test_officer_hs256_jwt_requires_role_and_returns_subject(monkeypatch):
    monkeypatch.setattr("app.main.OFFICER_AUTH_REQUIRED", True)
    monkeypatch.setattr("app.main.OFFICER_TOKEN", "")
    monkeypatch.setattr("app.main.OFFICER_JWKS_URL", "")
    monkeypatch.setattr("app.main._officer_jwk_client", None)
    monkeypatch.setattr("app.main.OFFICER_JWT_SECRET", "test-secret")
    monkeypatch.setattr("app.main.OFFICER_JWT_ISSUER", "https://issuer.test")
    monkeypatch.setattr("app.main.OFFICER_JWT_AUDIENCE", "touristiq-dashboard")
    token = jwt.encode({
        "sub": "officer-42", "roles": ["dispatch"],
        "iss": "https://issuer.test", "aud": "touristiq-dashboard",
        "exp": int(time.time()) + 300,
    }, "test-secret", algorithm="HS256")
    assert _authenticate_officer_token(token)["sub"] == "officer-42"
    bad_role = jwt.encode({
        "sub": "tourist", "roles": ["tourist"],
        "iss": "https://issuer.test", "aud": "touristiq-dashboard",
        "exp": int(time.time()) + 300,
    }, "test-secret", algorithm="HS256")
    with pytest.raises(HTTPException) as error:
        _authenticate_officer_token(bad_role)
    assert error.value.status_code == 403

    monkeypatch.setattr("app.main.REQUIRE_OFFICER_JURISDICTION", True)
    no_scope = jwt.encode({
        "sub": "officer-43", "roles": ["dispatch"],
        "iss": "https://issuer.test", "aud": "touristiq-dashboard",
        "exp": int(time.time()) + 300,
    }, "test-secret", algorithm="HS256")
    with pytest.raises(HTTPException) as scope_error:
        _authenticate_officer_token(no_scope)
    assert scope_error.value.status_code == 403


def test_officer_jurisdiction_filters_incident_reads(monkeypatch):
    monkeypatch.setattr("app.main.OFFICER_AUTH_REQUIRED", True)
    monkeypatch.setattr("app.main.OFFICER_TOKEN", "")
    monkeypatch.setattr("app.main.OFFICER_JWKS_URL", "")
    monkeypatch.setattr("app.main._officer_jwk_client", None)
    monkeypatch.setattr("app.main.OFFICER_JWT_SECRET", "test-secret")
    monkeypatch.setattr("app.main.OFFICER_JWT_ISSUER", "https://issuer.test")
    monkeypatch.setattr("app.main.OFFICER_JWT_AUDIENCE", "touristiq-dashboard")
    monkeypatch.setattr("app.main.REQUIRE_OFFICER_JURISDICTION", True)
    for jurisdiction, incident_id in (("SATARA", "INC-SATARA"), ("PUNE", "INC-PUNE")):
        sim_engine.store.save_incident(Incident(
            incident_id=incident_id, tourist_id="T-101", tourist_name="Traveller",
            jurisdiction=jurisdiction, type="SOS_EMERGENCY", severity="CRITICAL",
            risk_score=100, status="NEW", location=Coordinates(lat=17.67, lon=73.71),
            created_at=1, updated_at=1,
        ))
    token = jwt.encode({
        "sub": "officer-42", "roles": ["dispatch"], "jurisdictions": ["SATARA"],
        "iss": "https://issuer.test", "aud": "touristiq-dashboard", "exp": int(time.time()) + 300,
    }, "test-secret", algorithm="HS256")
    visible = list_incidents(status=None, authorization=f"Bearer {token}")
    assert [item.incident_id for item in visible] == ["INC-SATARA"]


def test_incident_audit_export_respects_jurisdiction(monkeypatch):
    monkeypatch.setattr("app.main.OFFICER_AUTH_REQUIRED", True)
    monkeypatch.setattr("app.main.OFFICER_TOKEN", "")
    monkeypatch.setattr("app.main.OFFICER_JWKS_URL", "")
    monkeypatch.setattr("app.main._officer_jwk_client", None)
    monkeypatch.setattr("app.main.OFFICER_JWT_SECRET", "test-secret")
    monkeypatch.setattr("app.main.OFFICER_JWT_ISSUER", "https://issuer.test")
    monkeypatch.setattr("app.main.OFFICER_JWT_AUDIENCE", "touristiq-dashboard")
    for jurisdiction, incident_id in (("SATARA", "INC-EXPORT-SATARA"), ("PUNE", "INC-EXPORT-PUNE")):
        sim_engine.store.save_incident(Incident(
            incident_id=incident_id, tourist_id="T-101", tourist_name="Traveller",
            jurisdiction=jurisdiction, type="SOS_EMERGENCY", severity="CRITICAL",
            risk_score=100, status="NEW", location=Coordinates(lat=17.67, lon=73.71),
            created_at=1, updated_at=1,
        ))
    token = jwt.encode({
        "sub": "officer-export", "roles": ["dispatch"], "jurisdictions": ["SATARA"],
        "iss": "https://issuer.test", "aud": "touristiq-dashboard", "exp": int(time.time()) + 300,
    }, "test-secret", algorithm="HS256")
    exported = export_incident_audit(authorization=f"Bearer {token}")
    assert exported["count"] == 1
    assert exported["incidents"][0]["incident_id"] == "INC-EXPORT-SATARA"


def test_telemetry_rate_limit_blocks_floods():
    registered = tourist_register(TouristAuthRequest(
        phoneNumber="+919900000011", password="strong-test-password",
        consentLocationMonitoring=True, consentEmergencyDataSharing=True,
    ))
    authorization = f"Bearer {registered['token']}"
    for index in range(120):
        ingest_tourist_telemetry(
            TouristEventBatch(events=[{"eventId": f"rate-{index}", "eventType": "CHECK_IN"}]),
            authorization,
        )
    with pytest.raises(HTTPException) as error:
        ingest_tourist_telemetry(TouristEventBatch(events=[{"eventId": "rate-over", "eventType": "CHECK_IN"}]), authorization)
    assert error.value.status_code == 429


def test_future_event_timestamp_is_rejected():
    registered = tourist_register(TouristAuthRequest(
        phoneNumber="+919900000013", password="strong-test-password",
        consentLocationMonitoring=True, consentEmergencyDataSharing=True,
    ))
    with pytest.raises(HTTPException) as error:
        ingest_tourist_telemetry(
            TouristEventBatch(events=[{
                "eventId": "future-event", "eventType": "CHECK_IN",
                "timestamp": "2099-01-01T00:00:00Z",
            }]),
            f"Bearer {registered['token']}",
        )
    assert error.value.status_code == 400


def test_tourist_export_and_confirmed_deletion_remove_sensitive_state():
    registered = tourist_register(TouristAuthRequest(
        phoneNumber="+919900000012", password="strong-test-password",
        fullName="Privacy Traveller", consentLocationMonitoring=True, consentEmergencyDataSharing=True,
    ))
    authorization = f"Bearer {registered['token']}"
    create_tourist_trip(TouristTripRequest(safetyBriefingAccepted=True), authorization)
    ingest_tourist_telemetry(TouristEventBatch(events=[{"eventId": "privacy-event", "eventType": "CHECK_IN"}]), authorization)
    exported = export_tourist_data(authorization)
    assert exported["touristId"] == registered["touristId"]
    assert exported["events"][0]["eventId"] == "privacy-event"
    with pytest.raises(HTTPException) as missing_confirmation:
        delete_tourist_account(TouristAccountDeleteRequest(confirm=False), authorization)
    assert missing_confirmation.value.status_code == 400
    assert delete_tourist_account(TouristAccountDeleteRequest(confirm=True), authorization)["deleted"] is True
    with pytest.raises(HTTPException) as revoked:
        tourist_me(authorization)
    assert revoked.value.status_code == 401


def test_metrics_exposes_operational_gauges():
    output = metrics()
    assert "touristiq_open_incidents_total" in output
    assert "touristiq_outbox_pending_events" in output


def test_readiness_fails_when_required_redis_is_not_configured(monkeypatch):
    monkeypatch.setattr("app.main.REDIS_REQUIRED", True)
    monkeypatch.setattr("app.main.REDIS_URL", "")
    with pytest.raises(HTTPException) as error:
        readiness_check()
    assert error.value.status_code == 503


def test_telemetry_rejects_missing_id_and_invalid_coordinates():
    registered = tourist_register(TouristAuthRequest(
        phoneNumber="+919900000006", password="strong-test-password",
        consentLocationMonitoring=True, consentEmergencyDataSharing=True,
    ))
    authorization = f"Bearer {registered['token']}"
    with pytest.raises(HTTPException) as missing_id:
        ingest_tourist_telemetry(TouristEventBatch(events=[{"eventType": "GPS_PING"}]), authorization)
    assert missing_id.value.status_code == 400
    with pytest.raises(HTTPException) as bad_coordinate:
        ingest_tourist_telemetry(TouristEventBatch(events=[{
            "eventId": "bad-gps", "eventType": "GPS_PING",
            "coordinates": {"latitude": 120, "longitude": 75},
        }]), authorization)
    assert bad_coordinate.value.status_code == 400


def test_production_event_metadata_policy(monkeypatch):
    registered = tourist_register(TouristAuthRequest(
        phoneNumber="+919900000016", password="strong-test-password",
        consentLocationMonitoring=True, consentEmergencyDataSharing=True,
    ))
    authorization = f"Bearer {registered['token']}"
    monkeypatch.setattr("app.main.REQUIRE_EVENT_METADATA", True)
    with pytest.raises(HTTPException) as missing:
        ingest_tourist_telemetry(
            TouristEventBatch(events=[{"eventId": "metadata-missing", "eventType": "CHECK_IN", "tripId": "trip-1"}]),
            authorization,
        )
    assert missing.value.status_code == 400
    accepted = ingest_tourist_telemetry(
        TouristEventBatch(events=[{
            "eventId": "metadata-present", "eventType": "CHECK_IN", "tripId": "trip-1",
            "deviceId": "device-test", "schemaVersion": 1, "occurredAt": "2026-12-02T00:00:00Z",
        }]),
        authorization,
    )
    assert accepted["ackedEventIds"] == ["metadata-present"]


def test_safety_pack_is_authenticated_and_integrity_protected():
    registered = tourist_register(TouristAuthRequest(
        phoneNumber="+919900000007", password="strong-test-password",
        consentLocationMonitoring=True, consentEmergencyDataSharing=True,
    ))
    pack = get_current_safety_pack(f"Bearer {registered['token']}")
    assert pack["packVersion"].endswith("-v1")
    assert len(pack["checksumSha256"]) == 64
    assert len(pack["signature"]) == 64
    assert pack["geofences"]
    assert pack["routes"]

    trip = create_tourist_trip(TouristTripRequest(
        tripId="TRIP-PACK-CONTRACT",
        routeId=pack["routes"][0]["route_id"],
        plannedReturnTime="2030-01-01T18:00:00Z",
        safetyBriefingAccepted=True,
        offlinePackVersion=pack["packVersion"],
        offlinePackChecksum=pack["checksumSha256"],
    ), f"Bearer {registered['token']}")
    assert trip["tripId"] == "TRIP-PACK-CONTRACT"


def test_trip_rejects_stale_offline_pack_version():
    registered = tourist_register(TouristAuthRequest(
        phoneNumber="+919900000010", password="strong-test-password",
        consentLocationMonitoring=True, consentEmergencyDataSharing=True,
    ))
    with pytest.raises(HTTPException) as error:
        create_tourist_trip(
            TouristTripRequest(
                safetyBriefingAccepted=True,
                offlinePackVersion="stale-pack-v1",
            ),
            f"Bearer {registered['token']}",
        )
    assert error.value.status_code == 409


def test_accepted_events_are_available_to_the_durable_outbox():
    registered = tourist_register(TouristAuthRequest(
        phoneNumber="+919900000008", password="strong-test-password",
        consentLocationMonitoring=True, consentEmergencyDataSharing=True,
    ))
    authorization = f"Bearer {registered['token']}"
    ingest_tourist_telemetry(
        TouristEventBatch(events=[{"eventId": "outbox-1", "eventType": "CHECK_IN"}]),
        authorization,
    )
    pending = tourist_state.list_pending_outbox(10**12)
    item = next(event for event in pending if event["event_id"] == "outbox-1")
    assert item["status"] == "PENDING"
    tourist_state.acknowledge_outbox("outbox-1", 10**12)
    assert not any(event["event_id"] == "outbox-1" for event in tourist_state.list_pending_outbox(10**12))


def test_outbox_worker_publishes_and_acknowledges_event():
    registered = tourist_register(TouristAuthRequest(
        phoneNumber="+919900000009", password="strong-test-password",
        consentLocationMonitoring=True, consentEmergencyDataSharing=True,
    ))
    ingest_tourist_telemetry(
        TouristEventBatch(events=[{"eventId": "worker-1", "eventType": "GPS_PING"}]),
        f"Bearer {registered['token']}",
    )

    class FakeRedis:
        def __init__(self):
            self.messages = []

        def xadd(self, stream, message, **_kwargs):
            self.messages.append((stream, message))

    redis = FakeRedis()
    assert publish_once(tourist_state, redis, "touristiq:test", 10**12) == 1
    assert redis.messages[0][0] == "touristiq:test"
    assert not any(item["event_id"] == "worker-1" for item in tourist_state.list_pending_outbox(10**12))
