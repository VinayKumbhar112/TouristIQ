from app.engine.models import Incident, Coordinates
from app.engine.sqlite_store import SQLiteIncidentStore
from app.engine.simulation import SimulationEngine


def test_sqlite_incident_store_survives_reopen(tmp_path):
    path = str(tmp_path / "incidents.sqlite3")
    store = SQLiteIncidentStore(path)
    incident = Incident(
        incident_id="INC-PERSIST-1",
        tourist_id="T-101",
        tourist_name="Test Tourist",
        type="SOS_EMERGENCY",
        severity="CRITICAL",
        risk_score=100.0,
        status="NEW",
        location=Coordinates(lat=17.67, lon=73.71),
        created_at=1.0,
        updated_at=1.0,
    )
    store.save_incident(incident)

    reopened = SQLiteIncidentStore(path)
    loaded = reopened.get_incident("INC-PERSIST-1")
    assert loaded is not None
    assert loaded.status == "NEW"
    assert len(reopened.list_response_units()) == 4


def test_simulation_uses_durable_sqlite_by_default(monkeypatch, tmp_path):
    monkeypatch.delenv("TOURISTIQ_INCIDENT_STORE", raising=False)
    monkeypatch.setenv("TOURISTIQ_INCIDENT_DB", str(tmp_path / "default.sqlite3"))
    engine = SimulationEngine(seed=7)
    assert isinstance(engine.store, SQLiteIncidentStore)
