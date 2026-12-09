from app.main import create_custom_geofence, delete_geofence, list_geofences, reset_geofences
from app.engine.models import Geofence


def test_list_geofences():
    data = list_geofences()
    assert isinstance(data, list)
    assert len(data) >= 3


def test_create_custom_circle_geofence():
    created = create_custom_geofence(Geofence(
        id="gf_test_custom_precipice", name="Kala Chor Edge Watchpoint", type="circle",
        category="danger", center={"lat": 17.6650, "lon": 73.6920}, radius_meters=200.0,
        description="Steep dropoff perimeter along western flank", weather_hazard="landslide_risk",
        crowd_density=0.0,
    ))
    assert created.id == "gf_test_custom_precipice"
    assert created.name == "Kala Chor Edge Watchpoint"
    assert created.category == "danger"
    assert created.center.lat == 17.6650
    assert any(item.id == created.id for item in list_geofences())


def test_create_custom_polygon_geofence():
    created = create_custom_geofence(Geofence(
        id="gf_test_custom_poly", name="Bamnoli Marshland Zone", type="polygon",
        category="caution", polygon_points=[
            {"lat": 17.720, "lon": 73.740}, {"lat": 17.725, "lon": 73.740},
            {"lat": 17.725, "lon": 73.745}, {"lat": 17.720, "lon": 73.745},
        ], description="Wetland boundary during high tide", weather_hazard="flash_flood",
    ))
    assert created.type == "polygon"
    assert len(created.polygon_points) == 4


def test_delete_custom_geofence():
    result = delete_geofence("gf_test_custom_precipice")
    assert result["deleted"] is True
    assert all(item.id != "gf_test_custom_precipice" for item in list_geofences())


def test_reset_geofences():
    data = reset_geofences()
    ids = [item.id for item in data]
    assert "gf_test_custom_poly" not in ids
    assert "gf_forest_danger" in ids
