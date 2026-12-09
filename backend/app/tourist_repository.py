"""Durable tourist identity, trip, session, and event state.

SQLite is the development and single-node deployment repository. Its interface
is deliberately small so the same HTTP handlers can be moved to PostgreSQL
without changing the API contract.
"""

from __future__ import annotations

import json
import os
import sqlite3
import threading
from pathlib import Path
from typing import Any, Dict, Tuple


class TouristStateRepository:
    def __init__(self, path: str):
        self.path = path
        if path != ":memory:":
            Path(path).parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._db = sqlite3.connect(path, check_same_thread=False)
        self._db.row_factory = sqlite3.Row
        self._db.executescript(
            """
            PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS tourist_accounts (
                tourist_id TEXT PRIMARY KEY,
                payload TEXT NOT NULL,
                updated_at REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS tourist_sessions (
                token_hash TEXT PRIMARY KEY,
                tourist_id TEXT NOT NULL,
                expires_at REAL NOT NULL,
                refresh_token_hash TEXT,
                refresh_expires_at REAL
            );
            CREATE TABLE IF NOT EXISTS tourist_trips (
                trip_id TEXT PRIMARY KEY,
                tourist_id TEXT NOT NULL,
                payload TEXT NOT NULL,
                updated_at REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS tourist_events (
                event_id TEXT PRIMARY KEY,
                tourist_id TEXT NOT NULL,
                accepted_at REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS tourist_event_log (
                event_id TEXT PRIMARY KEY,
                tourist_id TEXT NOT NULL,
                event_type TEXT NOT NULL,
                payload TEXT NOT NULL,
                occurred_at TEXT,
                accepted_at REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS tourist_outbox (
                event_id TEXT PRIMARY KEY,
                tourist_id TEXT NOT NULL,
                event_type TEXT NOT NULL,
                payload TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'PENDING',
                attempts INTEGER NOT NULL DEFAULT 0,
                next_attempt_at REAL NOT NULL,
                created_at REAL NOT NULL,
                updated_at REAL NOT NULL
            );
            """
        )
        for statement in (
            "ALTER TABLE tourist_sessions ADD COLUMN refresh_token_hash TEXT",
            "ALTER TABLE tourist_sessions ADD COLUMN refresh_expires_at REAL",
        ):
            try:
                self._db.execute(statement)
            except sqlite3.OperationalError:
                pass
        self._db.commit()

    def load(self) -> Tuple[Dict[str, Dict[str, Any]], Dict[str, Dict[str, Any]], Dict[str, Dict[str, Any]], Dict[str, str]]:
        with self._lock:
            accounts = {
                row["tourist_id"]: json.loads(row["payload"])
                for row in self._db.execute("SELECT tourist_id, payload FROM tourist_accounts")
            }
            sessions = {
                row["token_hash"]: {
                    "tourist_id": row["tourist_id"],
                    "expires_at": row["expires_at"],
                    "refresh_token_hash": row["refresh_token_hash"],
                    "refresh_expires_at": row["refresh_expires_at"],
                }
                for row in self._db.execute("SELECT token_hash, tourist_id, expires_at, refresh_token_hash, refresh_expires_at FROM tourist_sessions")
            }
            trips = {
                row["trip_id"]: json.loads(row["payload"])
                for row in self._db.execute("SELECT trip_id, payload FROM tourist_trips")
            }
            events = {
                row["event_id"]: row["tourist_id"]
                for row in self._db.execute("SELECT event_id, tourist_id FROM tourist_events")
            }
            return accounts, sessions, trips, events

    def save_account(self, tourist_id: str, payload: Dict[str, Any], now: float) -> None:
        with self._lock:
            self._db.execute(
                "INSERT OR REPLACE INTO tourist_accounts (tourist_id, payload, updated_at) VALUES (?, ?, ?)",
                (tourist_id, json.dumps(payload), now),
            )
            self._db.commit()

    def save_session(self, token_hash: str, tourist_id: str, expires_at: float, refresh_token_hash: str | None = None, refresh_expires_at: float | None = None) -> None:
        with self._lock:
            self._db.execute(
                "INSERT OR REPLACE INTO tourist_sessions (token_hash, tourist_id, expires_at, refresh_token_hash, refresh_expires_at) VALUES (?, ?, ?, ?, ?)",
                (token_hash, tourist_id, expires_at, refresh_token_hash, refresh_expires_at),
            )
            self._db.commit()

    def delete_session(self, token_hash: str) -> None:
        with self._lock:
            self._db.execute("DELETE FROM tourist_sessions WHERE token_hash = ?", (token_hash,))
            self._db.commit()

    def save_trip(self, trip_id: str, tourist_id: str, payload: Dict[str, Any], now: float) -> None:
        with self._lock:
            self._db.execute(
                "INSERT OR REPLACE INTO tourist_trips (trip_id, tourist_id, payload, updated_at) VALUES (?, ?, ?, ?)",
                (trip_id, tourist_id, json.dumps(payload), now),
            )
            self._db.commit()

    def save_event(self, event_id: str, tourist_id: str, now: float, payload: Dict[str, Any] | None = None) -> None:
        with self._lock:
            self._db.execute(
                "INSERT OR IGNORE INTO tourist_events (event_id, tourist_id, accepted_at) VALUES (?, ?, ?)",
                (event_id, tourist_id, now),
            )
            event_payload = payload or {"eventId": event_id}
            self._db.execute(
                "INSERT OR IGNORE INTO tourist_event_log (event_id, tourist_id, event_type, payload, occurred_at, accepted_at) VALUES (?, ?, ?, ?, ?, ?)",
                (
                    event_id,
                    tourist_id,
                    str(event_payload.get("eventType", "SOS")),
                    json.dumps(event_payload),
                    event_payload.get("timestamp") or event_payload.get("occurredAt"),
                    now,
                ),
            )
            self._db.execute(
                "INSERT OR IGNORE INTO tourist_outbox (event_id, tourist_id, event_type, payload, next_attempt_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (event_id, tourist_id, str(event_payload.get("eventType", "UNKNOWN")), json.dumps(event_payload), now, now, now),
            )
            self._db.commit()

    def list_pending_outbox(self, now: float, limit: int = 100) -> list[Dict[str, Any]]:
        with self._lock:
            rows = self._db.execute(
                "SELECT event_id, tourist_id, event_type, payload, status, attempts, next_attempt_at FROM tourist_outbox WHERE status = 'PENDING' AND next_attempt_at <= ? ORDER BY created_at LIMIT ?",
                (now, max(1, min(limit, 1000))),
            ).fetchall()
            return [{**dict(row), "payload": json.loads(row["payload"])} for row in rows]

    def claim_pending_outbox(self, now: float, limit: int = 100, lease_seconds: float = 60.0) -> list[Dict[str, Any]]:
        with self._lock:
            self._db.execute("BEGIN IMMEDIATE")
            rows = self._db.execute(
                "SELECT event_id, tourist_id, event_type, payload, attempts, next_attempt_at FROM tourist_outbox WHERE status IN ('PENDING', 'PROCESSING') AND next_attempt_at <= ? ORDER BY created_at LIMIT ?",
                (now, max(1, min(limit, 1000))),
            ).fetchall()
            ids = [row["event_id"] for row in rows]
            for event_id in ids:
                self._db.execute(
                    "UPDATE tourist_outbox SET status = 'PROCESSING', attempts = attempts + 1, next_attempt_at = ?, updated_at = ? WHERE event_id = ?",
                    (now + lease_seconds, now, event_id),
                )
            self._db.commit()
            return [{**dict(row), "payload": json.loads(row["payload"])} for row in rows]

    def fail_outbox(self, event_id: str, next_attempt_at: float, now: float) -> None:
        with self._lock:
            self._db.execute(
                "UPDATE tourist_outbox SET status = 'PENDING', next_attempt_at = ?, updated_at = ? WHERE event_id = ?",
                (next_attempt_at, now, event_id),
            )
            self._db.commit()

    def mark_outbox_attempt(self, event_id: str, next_attempt_at: float, now: float) -> None:
        with self._lock:
            self._db.execute(
                "UPDATE tourist_outbox SET attempts = attempts + 1, next_attempt_at = ?, updated_at = ? WHERE event_id = ? AND status = 'PENDING'",
                (next_attempt_at, now, event_id),
            )
            self._db.commit()

    def acknowledge_outbox(self, event_id: str, now: float) -> None:
        with self._lock:
            self._db.execute(
                "UPDATE tourist_outbox SET status = 'ACKNOWLEDGED', updated_at = ? WHERE event_id = ?",
                (now, event_id),
            )
            self._db.commit()

    def get_event_log(self, event_id: str) -> Dict[str, Any] | None:
        with self._lock:
            row = self._db.execute(
                "SELECT payload FROM tourist_event_log WHERE event_id = ?",
                (event_id,),
            ).fetchone()
            return json.loads(row["payload"]) if row else None

    def export_tourist(self, tourist_id: str) -> Dict[str, Any]:
        with self._lock:
            trips = [json.loads(row["payload"]) for row in self._db.execute("SELECT payload FROM tourist_trips WHERE tourist_id = ?", (tourist_id,))]
            events = [json.loads(row["payload"]) for row in self._db.execute("SELECT payload FROM tourist_event_log WHERE tourist_id = ? ORDER BY accepted_at", (tourist_id,))]
            return {"trips": trips, "events": events}

    def delete_tourist(self, tourist_id: str) -> None:
        with self._lock:
            self._db.execute("DELETE FROM tourist_outbox WHERE tourist_id = ?", (tourist_id,))
            self._db.execute("DELETE FROM tourist_event_log WHERE tourist_id = ?", (tourist_id,))
            self._db.execute("DELETE FROM tourist_events WHERE tourist_id = ?", (tourist_id,))
            self._db.execute("DELETE FROM tourist_trips WHERE tourist_id = ?", (tourist_id,))
            self._db.execute("DELETE FROM tourist_sessions WHERE tourist_id = ?", (tourist_id,))
            self._db.execute("DELETE FROM tourist_accounts WHERE tourist_id = ?", (tourist_id,))
            self._db.commit()

    def clear(self) -> None:
        """Clear state for deterministic tests and local demo resets."""
        with self._lock:
            self._db.executescript(
                "DELETE FROM tourist_accounts; DELETE FROM tourist_sessions; "
                "DELETE FROM tourist_trips; DELETE FROM tourist_events; "
                "DELETE FROM tourist_event_log; DELETE FROM tourist_outbox;"
            )
            self._db.commit()


def repository_from_environment() -> Any:
    if os.getenv("TOURISTIQ_STATE_STORE", "sqlite").lower() == "postgres":
        from app.postgres_repositories import PostgresTouristStateRepository
        return PostgresTouristStateRepository()
    return TouristStateRepository(os.getenv("TOURISTIQ_STATE_DB", "data/tourist_state.db"))
