"""PostgreSQL repositories used by multi-node deployments.

The handlers depend on the same small methods as the SQLite repositories. The
driver is imported lazily so local tests and the SQLite development profile do
not require a running database.
"""

from __future__ import annotations

import json
import os
import threading
from typing import Any, Dict, List, Optional, Tuple

from app.engine.models import Incident, ResponseUnit


def _connect(url: Optional[str] = None):
    try:
        import psycopg
        from psycopg.rows import dict_row
    except ImportError as exc:  # pragma: no cover - exercised only in postgres profile
        raise RuntimeError("PostgreSQL mode requires psycopg[binary] to be installed") from exc
    database_url = url or os.getenv("DATABASE_URL")
    if not database_url:
        raise RuntimeError("DATABASE_URL is required for PostgreSQL mode")
    return psycopg.connect(database_url, row_factory=dict_row)


class PostgresTouristStateRepository:
    def __init__(self, url: Optional[str] = None):
        self._lock = threading.RLock()
        self._db = _connect(url)
        with self._db.cursor() as cur:
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS tourist_accounts (
                    tourist_id TEXT PRIMARY KEY,
                    payload JSONB NOT NULL,
                    updated_at DOUBLE PRECISION NOT NULL
                );
                CREATE TABLE IF NOT EXISTS tourist_sessions (
                    token_hash TEXT PRIMARY KEY,
                    tourist_id TEXT NOT NULL REFERENCES tourist_accounts(tourist_id),
                    expires_at DOUBLE PRECISION NOT NULL,
                    refresh_token_hash TEXT,
                    refresh_expires_at DOUBLE PRECISION
                );
                CREATE TABLE IF NOT EXISTS tourist_trips (
                    trip_id TEXT PRIMARY KEY,
                    tourist_id TEXT NOT NULL REFERENCES tourist_accounts(tourist_id),
                    payload JSONB NOT NULL,
                    updated_at DOUBLE PRECISION NOT NULL
                );
                CREATE TABLE IF NOT EXISTS tourist_events (
                    event_id TEXT PRIMARY KEY,
                    tourist_id TEXT NOT NULL,
                    accepted_at DOUBLE PRECISION NOT NULL
                );
                CREATE TABLE IF NOT EXISTS tourist_event_log (
                    event_id TEXT PRIMARY KEY,
                    tourist_id TEXT NOT NULL,
                    event_type TEXT NOT NULL,
                    payload JSONB NOT NULL,
                    occurred_at TEXT,
                    accepted_at DOUBLE PRECISION NOT NULL
                );
                CREATE TABLE IF NOT EXISTS tourist_outbox (
                    event_id TEXT PRIMARY KEY,
                    tourist_id TEXT NOT NULL,
                    event_type TEXT NOT NULL,
                    payload JSONB NOT NULL,
                    status TEXT NOT NULL DEFAULT 'PENDING',
                    attempts INTEGER NOT NULL DEFAULT 0,
                    next_attempt_at DOUBLE PRECISION NOT NULL,
                    created_at DOUBLE PRECISION NOT NULL,
                    updated_at DOUBLE PRECISION NOT NULL
                );
                """
            )
            cur.execute("ALTER TABLE tourist_sessions ADD COLUMN IF NOT EXISTS refresh_token_hash TEXT")
            cur.execute("ALTER TABLE tourist_sessions ADD COLUMN IF NOT EXISTS refresh_expires_at DOUBLE PRECISION")
        self._db.commit()

    @staticmethod
    def _json(value: Any) -> Any:
        try:
            from psycopg.types.json import Jsonb
            return Jsonb(value)
        except ImportError:  # pragma: no cover
            return json.dumps(value)

    @staticmethod
    def _payload(value: Any) -> Dict[str, Any]:
        return value if isinstance(value, dict) else json.loads(value)

    def load(self) -> Tuple[Dict[str, Dict[str, Any]], Dict[str, Dict[str, Any]], Dict[str, Dict[str, Any]], Dict[str, str]]:
        with self._lock, self._db.cursor() as cur:
            cur.execute("SELECT tourist_id, payload FROM tourist_accounts")
            accounts = {row["tourist_id"]: self._payload(row["payload"]) for row in cur.fetchall()}
            cur.execute("SELECT token_hash, tourist_id, expires_at, refresh_token_hash, refresh_expires_at FROM tourist_sessions")
            sessions = {row["token_hash"]: {"tourist_id": row["tourist_id"], "expires_at": row["expires_at"], "refresh_token_hash": row["refresh_token_hash"], "refresh_expires_at": row["refresh_expires_at"]} for row in cur.fetchall()}
            cur.execute("SELECT trip_id, payload FROM tourist_trips")
            trips = {row["trip_id"]: self._payload(row["payload"]) for row in cur.fetchall()}
            cur.execute("SELECT event_id, tourist_id FROM tourist_events")
            events = {row["event_id"]: row["tourist_id"] for row in cur.fetchall()}
            return accounts, sessions, trips, events

    def save_account(self, tourist_id: str, payload: Dict[str, Any], now: float) -> None:
        with self._lock, self._db.cursor() as cur:
            cur.execute("INSERT INTO tourist_accounts (tourist_id, payload, updated_at) VALUES (%s, %s, %s) ON CONFLICT (tourist_id) DO UPDATE SET payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at", (tourist_id, self._json(payload), now))
        self._db.commit()

    def save_session(self, token_hash: str, tourist_id: str, expires_at: float, refresh_token_hash: str | None = None, refresh_expires_at: float | None = None) -> None:
        with self._lock, self._db.cursor() as cur:
            cur.execute("INSERT INTO tourist_sessions (token_hash, tourist_id, expires_at, refresh_token_hash, refresh_expires_at) VALUES (%s, %s, %s, %s, %s) ON CONFLICT (token_hash) DO UPDATE SET tourist_id = EXCLUDED.tourist_id, expires_at = EXCLUDED.expires_at, refresh_token_hash = EXCLUDED.refresh_token_hash, refresh_expires_at = EXCLUDED.refresh_expires_at", (token_hash, tourist_id, expires_at, refresh_token_hash, refresh_expires_at))
        self._db.commit()

    def delete_session(self, token_hash: str) -> None:
        with self._lock, self._db.cursor() as cur:
            cur.execute("DELETE FROM tourist_sessions WHERE token_hash = %s", (token_hash,))
        self._db.commit()

    def save_trip(self, trip_id: str, tourist_id: str, payload: Dict[str, Any], now: float) -> None:
        with self._lock, self._db.cursor() as cur:
            cur.execute("INSERT INTO tourist_trips (trip_id, tourist_id, payload, updated_at) VALUES (%s, %s, %s, %s) ON CONFLICT (trip_id) DO UPDATE SET payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at", (trip_id, tourist_id, self._json(payload), now))
        self._db.commit()

    def save_event(self, event_id: str, tourist_id: str, now: float, payload: Optional[Dict[str, Any]] = None) -> None:
        event_payload = payload or {"eventId": event_id}
        with self._lock, self._db.cursor() as cur:
            cur.execute("INSERT INTO tourist_events (event_id, tourist_id, accepted_at) VALUES (%s, %s, %s) ON CONFLICT (event_id) DO NOTHING", (event_id, tourist_id, now))
            cur.execute("INSERT INTO tourist_event_log (event_id, tourist_id, event_type, payload, occurred_at, accepted_at) VALUES (%s, %s, %s, %s, %s, %s) ON CONFLICT (event_id) DO NOTHING", (event_id, tourist_id, str(event_payload.get("eventType", "SOS")), self._json(event_payload), event_payload.get("timestamp") or event_payload.get("occurredAt"), now))
            cur.execute("INSERT INTO tourist_outbox (event_id, tourist_id, event_type, payload, next_attempt_at, created_at, updated_at) VALUES (%s, %s, %s, %s, %s, %s, %s) ON CONFLICT (event_id) DO NOTHING", (event_id, tourist_id, str(event_payload.get("eventType", "UNKNOWN")), self._json(event_payload), now, now, now))
        self._db.commit()

    def list_pending_outbox(self, now: float, limit: int = 100) -> List[Dict[str, Any]]:
        with self._lock, self._db.cursor() as cur:
            cur.execute("SELECT event_id, tourist_id, event_type, payload, status, attempts, next_attempt_at FROM tourist_outbox WHERE status = 'PENDING' AND next_attempt_at <= %s ORDER BY created_at LIMIT %s", (now, max(1, min(limit, 1000))))
            return [dict(row) for row in cur.fetchall()]

    def claim_pending_outbox(self, now: float, limit: int = 100, lease_seconds: float = 60.0) -> List[Dict[str, Any]]:
        with self._lock, self._db.transaction():
            with self._db.cursor() as cur:
                cur.execute("SELECT event_id, tourist_id, event_type, payload, attempts, next_attempt_at FROM tourist_outbox WHERE status IN ('PENDING', 'PROCESSING') AND next_attempt_at <= %s ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT %s", (now, max(1, min(limit, 1000))))
                rows = [dict(row) for row in cur.fetchall()]
                for row in rows:
                    cur.execute("UPDATE tourist_outbox SET status = 'PROCESSING', attempts = attempts + 1, next_attempt_at = %s, updated_at = %s WHERE event_id = %s", (now + lease_seconds, now, row["event_id"]))
                return rows

    def fail_outbox(self, event_id: str, next_attempt_at: float, now: float) -> None:
        with self._lock, self._db.cursor() as cur:
            cur.execute("UPDATE tourist_outbox SET status = 'PENDING', next_attempt_at = %s, updated_at = %s WHERE event_id = %s", (next_attempt_at, now, event_id))
        self._db.commit()

    def mark_outbox_attempt(self, event_id: str, next_attempt_at: float, now: float) -> None:
        with self._lock, self._db.cursor() as cur:
            cur.execute("UPDATE tourist_outbox SET attempts = attempts + 1, next_attempt_at = %s, updated_at = %s WHERE event_id = %s AND status = 'PENDING'", (next_attempt_at, now, event_id))
        self._db.commit()

    def acknowledge_outbox(self, event_id: str, now: float) -> None:
        with self._lock, self._db.cursor() as cur:
            cur.execute("UPDATE tourist_outbox SET status = 'ACKNOWLEDGED', updated_at = %s WHERE event_id = %s", (now, event_id))
        self._db.commit()

    def get_event_log(self, event_id: str) -> Optional[Dict[str, Any]]:
        with self._lock, self._db.cursor() as cur:
            cur.execute("SELECT payload FROM tourist_event_log WHERE event_id = %s", (event_id,))
            row = cur.fetchone()
            return self._payload(row["payload"]) if row else None

    def export_tourist(self, tourist_id: str) -> Dict[str, Any]:
        with self._lock, self._db.cursor() as cur:
            cur.execute("SELECT payload FROM tourist_trips WHERE tourist_id = %s", (tourist_id,))
            trips = [self._payload(row["payload"]) for row in cur.fetchall()]
            cur.execute("SELECT payload FROM tourist_event_log WHERE tourist_id = %s ORDER BY accepted_at", (tourist_id,))
            events = [self._payload(row["payload"]) for row in cur.fetchall()]
            return {"trips": trips, "events": events}

    def delete_tourist(self, tourist_id: str) -> None:
        with self._lock, self._db.cursor() as cur:
            cur.execute("DELETE FROM tourist_outbox WHERE tourist_id = %s", (tourist_id,))
            cur.execute("DELETE FROM tourist_event_log WHERE tourist_id = %s", (tourist_id,))
            cur.execute("DELETE FROM tourist_events WHERE tourist_id = %s", (tourist_id,))
            cur.execute("DELETE FROM tourist_trips WHERE tourist_id = %s", (tourist_id,))
            cur.execute("DELETE FROM tourist_sessions WHERE tourist_id = %s", (tourist_id,))
            cur.execute("DELETE FROM tourist_accounts WHERE tourist_id = %s", (tourist_id,))
        self._db.commit()

    def clear(self) -> None:
        with self._lock, self._db.cursor() as cur:
            cur.execute("TRUNCATE tourist_outbox, tourist_event_log, tourist_events, tourist_sessions, tourist_trips, tourist_accounts CASCADE")
        self._db.commit()


class PostgresIncidentStore:
    def __init__(self, storage_path: Optional[str] = None):
        self._lock = threading.RLock()
        self._db = _connect(os.getenv("DATABASE_URL"))
        with self._db.cursor() as cur:
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS incidents (
                    incident_id TEXT PRIMARY KEY,
                    status TEXT NOT NULL,
                    updated_at DOUBLE PRECISION NOT NULL,
                    payload JSONB NOT NULL
                );
                CREATE TABLE IF NOT EXISTS response_units (
                    unit_id TEXT PRIMARY KEY,
                    status TEXT NOT NULL,
                    payload JSONB NOT NULL
                );
                """
            )
        self._db.commit()
        self.incidents: Dict[str, Incident] = {}
        self.response_units: Dict[str, ResponseUnit] = {}
        self._load()

    @staticmethod
    def _payload(value: Any) -> Dict[str, Any]:
        return value if isinstance(value, dict) else json.loads(value)

    @staticmethod
    def _json(value: Any) -> Any:
        from psycopg.types.json import Jsonb
        return Jsonb(value)

    def _load(self) -> None:
        with self._lock, self._db.cursor() as cur:
            cur.execute("SELECT incident_id, payload FROM incidents")
            self.incidents = {row["incident_id"]: Incident(**self._payload(row["payload"])) for row in cur.fetchall()}
            cur.execute("SELECT unit_id, payload FROM response_units")
            self.response_units = {row["unit_id"]: ResponseUnit(**self._payload(row["payload"])) for row in cur.fetchall()}
        if not self.response_units:
            self._seed_units()

    def _seed_units(self) -> None:
        from app.engine.models import Coordinates
        units = [
            ResponseUnit(unit_id="UNIT-RESCUE-01", name="Sahyadri Mountain Rescue Squad Alpha", type="MOUNTAIN_RESCUE", current_location=Coordinates(lat=17.6710, lon=73.7160), status="AVAILABLE"),
            ResponseUnit(unit_id="UNIT-POLICE-02", name="Satara Rural Police Quick Reaction Unit", type="POLICE", current_location=Coordinates(lat=17.7265, lon=73.7470), status="AVAILABLE"),
            ResponseUnit(unit_id="UNIT-MED-03", name="Koyna Backwaters Boat Ambulance Med-1", type="MEDICAL", current_location=Coordinates(lat=17.7275, lon=73.7465), status="AVAILABLE"),
            ResponseUnit(unit_id="UNIT-RANGER-04", name="Koyna Wildlife Sanctuary Forest Patrol Bravo", type="RANGER", current_location=Coordinates(lat=17.6680, lon=73.7050), status="AVAILABLE"),
        ]
        for unit in units:
            self.save_response_unit(unit)

    def clear_all(self) -> None:
        with self._lock, self._db.cursor() as cur:
            cur.execute("TRUNCATE incidents, response_units")
        self._db.commit()
        self.incidents.clear(); self.response_units.clear(); self._seed_units()

    def get_incident(self, incident_id: str) -> Optional[Incident]:
        return self.incidents.get(incident_id)

    def delete_incidents_for_tourist(self, tourist_id: str) -> None:
        with self._lock, self._db.cursor() as cur:
            cur.execute("DELETE FROM incidents WHERE payload ->> 'tourist_id' = %s", (tourist_id,))
        self._db.commit()

    def list_incidents(self, status: Optional[str] = None) -> List[Incident]:
        items = [item for item in self.incidents.values() if not status or item.status == status]
        return sorted(items, key=lambda item: item.updated_at, reverse=True)

    def save_incident(self, incident: Incident) -> None:
        with self._lock, self._db.cursor() as cur:
            cur.execute("INSERT INTO incidents (incident_id, status, updated_at, payload) VALUES (%s, %s, %s, %s) ON CONFLICT (incident_id) DO UPDATE SET status = EXCLUDED.status, updated_at = EXCLUDED.updated_at, payload = EXCLUDED.payload", (incident.incident_id, incident.status, incident.updated_at, self._json(incident.model_dump())))
        self._db.commit(); self.incidents[incident.incident_id] = incident

    def get_response_unit(self, unit_id: str) -> Optional[ResponseUnit]:
        return self.response_units.get(unit_id)

    def list_response_units(self) -> List[ResponseUnit]:
        return list(self.response_units.values())

    def save_response_unit(self, unit: ResponseUnit) -> None:
        with self._lock, self._db.cursor() as cur:
            cur.execute("INSERT INTO response_units (unit_id, status, payload) VALUES (%s, %s, %s) ON CONFLICT (unit_id) DO UPDATE SET status = EXCLUDED.status, payload = EXCLUDED.payload", (unit.unit_id, unit.status, self._json(unit.model_dump())))
        self._db.commit(); self.response_units[unit.unit_id] = unit
