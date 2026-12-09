import asyncio
import inspect

import pytest

from app.main import (
    ActionRequest,
    SafetyCheckRequest,
    TrekkingStageRequest,
    control_trekking_stage,
    get_incident,
    get_tourist,
    list_incidents,
    sim_engine,
    tourist_safety_check,
    trekking_runner,
)


def call(value):
    return asyncio.run(value) if inspect.isawaitable(value) else value


@pytest.fixture(autouse=True)
def reset_all():
    sim_engine.store.clear_all()
    sim_engine.__init__(seed=42)
    trekking_runner.sim = sim_engine
    trekking_runner.set_stage(1)


def test_eight_stage_trekking_escalation_lifecycle():
    stages = []
    for action, stage in [("set_stage", 1), ("next", None), ("next", None), ("next", None), ("next", None), ("next", None), ("next", None), ("next", None)]:
        stages.append(call(control_trekking_stage(TrekkingStageRequest(action=action, stage=stage or 1))))
    assert [item["current_stage"] for item in stages] == list(range(1, 9))
    assert get_tourist("T-101").risk_level == "LOW"
    active = next(item for item in list_incidents(status=None) if item.tourist_id == "T-101")
    assert active.status == "RESOLVED"


def test_tourist_safety_check_response():
    call(control_trekking_stage(TrekkingStageRequest(action="set_stage", stage=4)))
    result = call(tourist_safety_check("T-101", SafetyCheckRequest(is_safe=True, message="Enjoying the scenic view")))
    assert result["status"] == "safety_check_acknowledged"
    tourist = get_tourist("T-101")
    assert tourist.inactivity_minutes == 0.0
    assert "Safety check confirmed safe" in tourist.last_assessment_reason
