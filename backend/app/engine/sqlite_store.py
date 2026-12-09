"""SQLite incident repository for single-node production deployments."""

from __future__ import annotations

import json
import os
import sqlite3
import threading
from pathlib import Path
from typing import Dict, List, Optional

from app.engine.models import Incident, ResponseUnit, Coordinates


class SQLiteIncidentStore:
    def __init__(self, storage_path: Optional[str] = None):
        path = storage_path or os.getenv("TOURISTIQ_INCIDENT_DB", "data/incidents_db.sqlite3")
        self.storage_path = path
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._db = sqlite3.connect(path, check_same_thread=False)
        self._db.row_factory = sqlite3.Row
        self._db.executescript(
            """
            PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS incidents (
                incident_id TEXT PRIMARY KEY,
                status TEXT NOT NULL,
                updated_at REAL NOT NULL,
                payload TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS response_units (
                unit_id TEXT PRIMARY KEY,
                status TEXT NOT NULL,
                payload TEXT NOT NULL
            );
            """
        )
        self._db.commit()
        self.incidents: Dict[str, Incident] = {}
        self.response_units: Dict[str, ResponseUnit] = {}
        self._load()
        self._init_default_response_units()

    def _load(self) -> None:
        with self._lock:
            for row in self._db.execute("SELECT incident_id, payload FROM incidents"):
                try:
                    self.incidents[row["incident_id"]] = Incident(**json.loads(row["payload"]))
                except Exception:
                    continue
            for row in self._db.execute("SELECT unit_id, payload FROM response_units"):
                try:
                    self.response_units[row["unit_id"]] = ResponseUnit(**json.loads(row["payload"]))
                except Exception:
                    continue

    def clear_all(self) -> None:
        with self._lock:
            self.incidents.clear()
            self._db.execute("DELETE FROM incidents")
            self._db.execute("DELETE FROM response_units")
            self.response_units.clear()
            self._db.commit()
            self._init_default_response_units()

    def _init_default_response_units(self) -> None:
        if self.response_units:
            return
        units = [
            ResponseUnit(unit_id="UNIT-RESCUE-01", name="Sahyadri Mountain Rescue Squad Alpha", type="MOUNTAIN_RESCUE", current_location=Coordinates(lat=17.6710, lon=73.7160), status="AVAILABLE"),
            ResponseUnit(unit_id="UNIT-POLICE-02", name="Satara Rural Police Quick Reaction Unit", type="POLICE", current_location=Coordinates(lat=17.7265, lon=73.7470), status="AVAILABLE"),
            ResponseUnit(unit_id="UNIT-MED-03", name="Koyna Backwaters Boat Ambulance Med-1", type="MEDICAL", current_location=Coordinates(lat=17.7275, lon=73.7465), status="AVAILABLE"),
            ResponseUnit(unit_id="UNIT-RANGER-04", name="Koyna Wildlife Sanctuary Forest Patrol Bravo", type="RANGER", current_location=Coordinates(lat=17.6680, lon=73.7050), status="AVAILABLE"),
        ]
        for unit in units:
            self.save_response_unit(unit)

    def get_incident(self, incident_id: str) -> Optional[Incident]:
        return self.incidents.get(incident_id)

    def delete_incidents_for_tourist(self, tourist_id: str) -> None:
        with self._lock:
            self.incidents = {key: item for key, item in self.incidents.items() if item.tourist_id != tourist_id}
            self._db.execute("DELETE FROM incidents WHERE json_extract(payload, '$.tourist_id') = ?", (tourist_id,))
            self._db.commit()

    def list_incidents(self, status: Optional[str] = None) -> List[Incident]:
        items = list(self.incidents.values())
        if status:
            items = [item for item in items if item.status == status]
        return sorted(items, key=lambda item: item.updated_at, reverse=True)

    def save_incident(self, incident: Incident) -> None:
        with self._lock:
            self.incidents[incident.incident_id] = incident
            self._db.execute(
                "INSERT OR REPLACE INTO incidents (incident_id, status, updated_at, payload) VALUES (?, ?, ?, ?)",
                (incident.incident_id, incident.status, incident.updated_at, json.dumps(incident.model_dump())),
            )
            self._db.commit()

    def get_response_unit(self, unit_id: str) -> Optional[ResponseUnit]:
        return self.response_units.get(unit_id)

    def list_response_units(self) -> List[ResponseUnit]:
        return list(self.response_units.values())

    def save_response_unit(self, unit: ResponseUnit) -> None:
        with self._lock:
            self.response_units[unit.unit_id] = unit
            self._db.execute(
                "INSERT OR REPLACE INTO response_units (unit_id, status, payload) VALUES (?, ?, ?)",
                (unit.unit_id, unit.status, json.dumps(unit.model_dump())),
            )
            self._db.commit()
