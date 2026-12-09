import asyncio
import inspect

import pytest

from app.main import (
    ActionRequest,
    AssignRequest,
    DispatchRequest,
    FalseAlarmRequest,
    ResolveRequest,
    ScenarioRequest,
    SimControlRequest,
    control_simulation,
    get_incident,
    get_tourist,
    list_incidents,
    sim_engine,
    trigger_scenario,
    acknowledge_incident,
    assign_unit,
    dispatch_unit,
    resolve_incident,
)


def call(value):
    return asyncio.run(value) if inspect.isawaitable(value) else value


@pytest.fixture(autouse=True)
def reset_engine():
    sim_engine.store.clear_all()
    sim_engine.__init__(seed=42)


def test_scenario_normal_tourist():
    result = call(control_simulation(SimControlRequest(action="step")))
    assert result["status"] == "success"
    tourist = get_tourist("T-102")
    assert tourist.risk_level == "LOW"
    assert tourist.risk_score < 25.0
    assert "Normal" in tourist.last_assessment_reason


def test_scenario_trekking_risk_escalation():
    result = call(trigger_scenario(ScenarioRequest(scenario_name="trekking_escalation", tourist_id="T-101")))
    assert result["tourist_risk_level"] in ["HIGH", "CRITICAL"]
    incident = next(i for i in list_incidents(status=None) if i.tourist_id == "T-101")
    assert incident.status == "NEW"
    incident = call(acknowledge_incident(incident.incident_id, ActionRequest(officer_id="OFFICER-TEST", note="Acknowledged alert.")))
    assert incident.status == "ACKNOWLEDGED"
    recommendations = get_incident(incident.incident_id)
    assert recommendations is not None
    units = sim_engine.workflow.get_recommended_units(incident.incident_id)
    unit_id = units[0]["unit"].unit_id
    incident = call(assign_unit(incident.incident_id, AssignRequest(officer_id="OFFICER-TEST", unit_id=unit_id)))
    assert incident.status == "TEAM_ASSIGNED"
    incident = call(dispatch_unit(incident.incident_id, DispatchRequest(officer_id="OFFICER-TEST", eta_minutes=10)))
    assert incident.status == "RESPONDING"
    incident = call(resolve_incident(incident.incident_id, ResolveRequest(officer_id="OFFICER-TEST", summary="Tourist brought to safety.")))
    assert incident.status == "RESOLVED"


def test_scenario_immediate_sos():
    result = call(trigger_scenario(ScenarioRequest(scenario_name="sos_immediate", tourist_id="T-105")))
    assert result["tourist_risk_score"] == 100.0
    assert result["tourist_risk_level"] == "CRITICAL"
    incident = next(i for i in list_incidents(status=None) if i.tourist_id == "T-105")
    assert incident.type == "SOS_EMERGENCY"
    assert incident.severity == "CRITICAL"


def test_scenario_false_alarm_cafe_stop():
    call(trigger_scenario(ScenarioRequest(scenario_name="false_alarm_cafe", tourist_id="T-103")))
    tourist = get_tourist("T-103")
    assert tourist.risk_level in ["LOW", "MEDIUM"]
    assert tourist.risk_score < 50.0


def test_scenario_crowd_risk():
    result = call(trigger_scenario(ScenarioRequest(scenario_name="crowd_surge")))
    assert result["active_incidents"] >= 1
    incident = next(i for i in list_incidents(status=None) if i.type == "CROWD_SURGE")
    assert incident.status == "NEW"
    assert "Bamnoli" in incident.tourist_name
    assert incident.evidence_breakdown["recommended_actions"]


def test_scenario_signal_loss():
    call(trigger_scenario(ScenarioRequest(scenario_name="signal_loss", tourist_id="T-104")))
    tourist = get_tourist("T-104")
    assert tourist.is_signal_lost is True
    assert tourist.signal_delay_seconds >= 300.0
