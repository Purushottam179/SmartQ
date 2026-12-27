from datetime import timedelta
import json
from pathlib import Path
import sys

from fastapi.testclient import TestClient
import pandas as pd
import pytest

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.config import settings  # noqa: E402
from app.core.security import (  # noqa: E402
    create_access_token,
    decode_access_token,
    hash_password,
    validate_password_strength,
    verify_password,
)
from app.main import app  # noqa: E402
from app.services.alert_service import classify_congestion_level  # noqa: E402
from app.services.analytics_service import resolve_date_window  # noqa: E402
from app.services.mqtt_service import MqttBridgeService  # noqa: E402
from app.services.ws_manager import QueueWebSocketManager  # noqa: E402

ML_SRC_DIR = BACKEND_ROOT.parent / "ml" / "src"
if str(ML_SRC_DIR) not in sys.path:
    sys.path.insert(0, str(ML_SRC_DIR))

from features import engineer_feature_frame  # type: ignore[import-not-found]  # noqa: E402
from predict import WaitTimePredictor  # type: ignore[import-not-found]  # noqa: E402

from tests.test_queue_flow import client, client_and_sessionmaker  # noqa: F401, E402


# ---------------------------------------------------------------------------
# Unit Tests
# ---------------------------------------------------------------------------


def test_unit_password_hashing_strength_and_jwt_tamper_resistance():
    pw = "SmartQ2026!"
    h1 = hash_password(pw)
    h2 = hash_password(pw)

    assert h1 != pw and h2 != pw
    assert h1 != h2  # Unique CSPRNG salt per hash
    assert h1.startswith("pbkdf2_sha256$310000$")
    assert verify_password(pw, h1) is True
    assert verify_password("WrongPass1", h1) is False
    assert verify_password(pw, "corrupt_hash_format") is False

    with pytest.raises(ValueError):
        validate_password_strength("abc12")
    with pytest.raises(ValueError):
        validate_password_strength("onlyletters")
    with pytest.raises(ValueError):
        validate_password_strength("12345678")

    jwt_tok, _ = create_access_token(
        user_id="usr-1",
        username="admin",
        role="super_admin",
        session_id="sess-1",
    )
    decoded = decode_access_token(jwt_tok)
    assert decoded is not None and decoded["sub"] == "usr-1" and decoded["role"] == "super_admin"

    # Tamper payload section -> signature verification must fail
    parts = jwt_tok.split(".")
    tampered = f"{parts[0]}.{parts[1]}X.{parts[2]}"
    assert decode_access_token(tampered) is None

    # Expired token -> rejected
    expired_tok, _ = create_access_token(
        user_id="usr-1",
        username="admin",
        role="super_admin",
        session_id="sess-exp",
        expires_delta=timedelta(seconds=-5),
    )
    assert decode_access_token(expired_tok) is None


def test_unit_congestion_tiers_and_date_window_validation():
    lvl_low, _ = classify_congestion_level(
        waiting_count=0, online_counters=2, avg_wait_min=2.0, max_wait_min=3.0, sla_wait_min=15, peak_iot_density_pct=20
    )
    lvl_med, _ = classify_congestion_level(
        waiting_count=6, online_counters=2, avg_wait_min=12.0, max_wait_min=12.0, sla_wait_min=15, peak_iot_density_pct=50
    )
    lvl_high, _ = classify_congestion_level(
        waiting_count=9, online_counters=2, avg_wait_min=14.0, max_wait_min=18.8, sla_wait_min=15, peak_iot_density_pct=68
    )
    lvl_crit, score_crit = classify_congestion_level(
        waiting_count=5, online_counters=0, avg_wait_min=20.0, max_wait_min=30.0, sla_wait_min=15, peak_iot_density_pct=88
    )
    assert lvl_low == "Low"
    assert lvl_med == "Medium"
    assert lvl_high == "High"
    assert lvl_crit == "Critical" and score_crit >= 80

    s_d, e_d, _, _ = resolve_date_window("custom", "2026-12-01", "2026-12-10")
    assert (e_d - s_d).days == 9

    from fastapi import HTTPException

    with pytest.raises(HTTPException) as exc_info:
        resolve_date_window("custom", "2026-12-15", "2026-12-01")
    assert exc_info.value.status_code == 422


def test_unit_ml_features_and_predictor_cold_start_resilience():
    df = pd.DataFrame(
        [
            {
                "people_waiting": -3,
                "active_counters": 0,
                "avg_service_time_min": -1.0,
                "current_queue_length": -5,
                "hour_of_day": 27,
                "day_of_week": 9,
                "historical_avg_wait_min": 0.0,
                "service_code": None,
                "priority": None,
            }
        ]
    )
    engineered = engineer_feature_frame(df)
    assert engineered["active_counters"].iloc[0] == 1.0
    assert engineered["people_waiting"].iloc[0] == 0.0
    assert engineered["service_code"].iloc[0] == "GEN"

    predictor = WaitTimePredictor()
    # Even if artifacts are absent in cold start, deterministic baseline runs safely
    predictor.wait_bundle = None
    out = predictor.predict(
        people_waiting=10,
        active_counters=2,
        avg_service_time_min=5.0,
        current_queue_length=4,
        hour_of_day=10,
        day_of_week=2,
        historical_avg_wait_min=6.0,
        real_samples_count=0,
    )
    assert out["is_experimental"] is True
    assert out["predicted_wait_min"] >= 1.0
    assert out["confidence_interval_min"][0] <= out["predicted_wait_min"]


# ---------------------------------------------------------------------------
# Audit Integration Tests
# ---------------------------------------------------------------------------


def test_integration_cors_whitelist_and_telemetry_security(client_and_sessionmaker, monkeypatch):
    admin_client, _ = client_and_sessionmaker
    anon_client = TestClient(app)

    # Disallowed CORS origin does not receive Access-Control-Allow-Origin
    bad_cors = anon_client.options(
        "/api/v1/health",
        headers={
            "Origin": "https://evil.example.com",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert bad_cors.headers.get("access-control-allow-origin") is None

    # Allowed origin receives CORS header
    good_cors = anon_client.options(
        "/api/v1/health",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert good_cors.headers.get("access-control-allow-origin") == "http://localhost:5173"

    # Unauthenticated HTTP hardware telemetry rejected (401); valid API key allowed
    valid_telemetry = {
        "device_id": "ESP32-AUDIT-01",
        "venue_code": "smartq-hub-01",
        "zone_id": "audit-zone",
        "source_mode": "hardware",
        "status": "Online",
        "ir_in_delta": 2,
        "ir_out_delta": 1,
        "ultrasonic_distance_cm": 54.0,
        "queue_density_pct": 48,
        "rssi_dbm": -58,
    }
    assert anon_client.post("/api/v1/iot/telemetry", json=valid_telemetry).status_code == 401

    monkeypatch.setattr(settings, "IOT_INGEST_API_KEY", "hw-secret-audit-key-99")
    hw_ok = anon_client.post(
        "/api/v1/iot/telemetry",
        json=valid_telemetry,
        headers={"X-API-Key": "hw-secret-audit-key-99"},
    )
    assert hw_ok.status_code == 200
    assert hw_ok.json()["net_occupancy"] == 1

    # Invalid sensor readings rejected with 422
    for bad_patch in [
        {"ir_in_delta": -2},
        {"ultrasonic_distance_cm": 999.0},
        {"rssi_dbm": 25},
        {"queue_density_pct": 140},
    ]:
        bad_payload = {**valid_telemetry, **bad_patch}
        assert admin_client.post("/api/v1/iot/telemetry", json=bad_payload).status_code == 422


def test_integration_mqtt_rejects_invalid_nested_sensor_readings(client_and_sessionmaker):
    _client, SessionFactory = client_and_sessionmaker
    bridge = MqttBridgeService()
    db = SessionFactory()
    try:
        # Negative nested IR count must be rejected (validation_errors++, returns None)
        res_neg = bridge.handle_incoming_message(
            "smartq/smartq-hub-01/main-lobby/events",
            json.dumps(
                {
                    "device_id": "ESP32-HUB-LOBBY-01",
                    "ir": {"in_delta": -4, "out_delta": 0},
                    "ultrasonic": {"distance_cm": 60.0, "queue_density_pct": 40},
                }
            ).encode("utf-8"),
            db,
        )
        assert res_neg is None
        assert bridge.validation_errors == 1

        # Non-numeric nested IR & out-of-range ultrasonic rejected gracefully without raising
        res_bad_us = bridge.handle_incoming_message(
            "smartq/smartq-hub-01/main-lobby/events",
            json.dumps(
                {
                    "device_id": "ESP32-HUB-LOBBY-01",
                    "ir": {"in_delta": 2, "out_delta": 0},
                    "ultrasonic": {"distance_cm": 9999.0, "queue_density_pct": 50},
                }
            ).encode("utf-8"),
            db,
        )
        assert res_bad_us is None
        assert bridge.validation_errors == 2

        res_bad_type = bridge.handle_incoming_message(
            "smartq/smartq-hub-01/main-lobby/events",
            json.dumps(
                {
                    "device_id": "ESP32-HUB-LOBBY-01",
                    "ir": {"in_delta": "corrupt"},
                }
            ).encode("utf-8"),
            db,
        )
        assert res_bad_type is None
        assert bridge.validation_errors == 3
    finally:
        db.close()


def test_integration_db_consistency_guards_and_ws_resilience(client: TestClient):
    # Duplicate counter code within venue rejected with 409 Conflict
    dup_cnt = client.post(
        "/api/v1/counters",
        json={
            "venue_id": "venue-hub",
            "code": "DESK-01",
            "name": "Duplicate Desk",
            "operator_name": "Someone",
            "service_types": ["GEN"],
        },
    )
    assert dup_cnt.status_code == 409

    # Create token, verify Serving without counter rejected (409), complete, then reject transfer
    created = client.post(
        "/api/v1/tokens",
        json={
            "venue_id": "venue-hub",
            "visitor_name": "Audit Consistency Token",
            "service_category": "General Enquiry",
        },
    )
    assert created.status_code == 201
    tok_id = created.json()["token_id"]

    # Case-insensitive & whitespace token lookup
    lookup = client.get(f"/api/v1/tokens/%20{tok_id.lower()}%20")
    assert lookup.status_code == 200 and lookup.json()["token_id"] == tok_id

    bad_serving = client.patch(
        f"/api/v1/tokens/{tok_id}/status",
        json={"status": "Serving"},
    )
    assert bad_serving.status_code == 409

    done = client.post(f"/api/v1/tokens/{tok_id}/complete")
    assert done.status_code == 200

    bad_transfer = client.patch(
        f"/api/v1/tokens/{tok_id}",
        json={"service_category": "Banking Services"},
    )
    assert bad_transfer.status_code == 409

    # WebSocket disconnect cleanup: connect two clients, close one, broadcast continues cleanly
    with client.websocket_connect("/api/v1/ws/queue?venue_id=venue-hub") as ws_alive:
        ws_alive.receive_json()  # queue_synced
        with client.websocket_connect("/api/v1/ws/queue?venue_id=venue-hub") as ws_closing:
            ws_closing.receive_json()

        # ws_closing is now closed; creating a token must still deliver to ws_alive without errors
        t2 = client.post(
            "/api/v1/tokens",
            json={
                "venue_id": "venue-hub",
                "visitor_name": "WS Resilience Visitor",
                "service_category": "General Enquiry",
            },
        )
        assert t2.status_code == 201
        msg = ws_alive.receive_json()
        assert msg["event"] == "token_created"
        assert msg["token"]["token_id"] == t2.json()["token_id"]


def test_unit_ws_manager_cleans_dead_sockets_on_send_failure():
    import asyncio

    class DeadWebSocket:
        async def accept(self):
            return None

        async def send_json(self, _data):
            raise ConnectionResetError("Simulated broken pipe")

    async def run_check():
        mgr = QueueWebSocketManager()
        dead = DeadWebSocket()
        await mgr.connect(dead, "venue-test")  # type: ignore[arg-type]
        await mgr.connect_token(dead, "venue-test", "GEN-900")  # type: ignore[arg-type]
        assert "venue-test" in mgr._connections_by_venue
        assert "venue-test" in mgr._token_connections_by_venue

        await mgr.broadcast_event(
            "venue-test",
            {
                "event": "queue_updated",
                "tokens": [{"token_id": "GEN-900", "status": "Waiting", "queue_position": 1}],
                "notifications": [],
            },
        )
        assert "venue-test" not in mgr._connections_by_venue
        assert "venue-test" not in mgr._token_connections_by_venue

    asyncio.run(run_check())


def test_integration_venue_settings_persistence_and_rbac(client_and_sessionmaker):
    admin_client, _ = client_and_sessionmaker
    anon_client = TestClient(app)

    # Public read returns default persisted settings
    get_res = anon_client.get("/api/v1/venues/venue-hub/settings")
    assert get_res.status_code == 200
    assert get_res.json()["surge_threshold_pct"] == 75
    assert get_res.json()["ai_insights_enabled"] is True

    # Unauthenticated update must be rejected (401)
    unauth_put = anon_client.put(
        "/api/v1/venues/venue-hub/settings",
        json={"surge_threshold_pct": 85},
    )
    assert unauth_put.status_code == 401

    # Non-admin (queue_manager) must also be rejected (403)
    mgr_login = anon_client.post(
        "/api/v1/auth/login",
        json={"username": "audit_mgr", "password": "MgrPassword!9"},
    )
    # Use admin_client to create a temporary manager session cleanly if seeded users differ
    if mgr_login.status_code != 200:
        import secrets
        from app.core.security import hash_password
        from app.models.user import User

        mgr_pw = f"Mgr!{secrets.token_hex(6)}"
        _client, SessionFactory = client_and_sessionmaker
        db = SessionFactory()
        try:
            db.add(
                User(
                    id="usr-settings-mgr",
                    username="settings_mgr",
                    full_name="Settings Manager",
                    role="queue_manager",
                    password_hash=hash_password(mgr_pw),
                    is_active=True,
                )
            )
            db.commit()
        finally:
            db.close()
        mgr_login = anon_client.post(
            "/api/v1/auth/login",
            json={"username": "settings_mgr", "password": mgr_pw},
        )
    assert mgr_login.status_code == 200
    mgr_token = mgr_login.json()["access_token"]

    forbidden_put = anon_client.put(
        "/api/v1/venues/venue-hub/settings",
        json={"surge_threshold_pct": 85},
        headers={"Authorization": f"Bearer {mgr_token}"},
    )
    assert forbidden_put.status_code == 403

    # Super Admin persists settings and subsequent GET returns updated SQLite row
    put_ok = admin_client.put(
        "/api/v1/venues/venue-hub/settings",
        json={
            "surge_threshold_pct": 85,
            "audio_announcements_enabled": False,
            "telemetry_interval_sec": 7,
            "ai_visitor_support_enabled": False,
        },
    )
    assert put_ok.status_code == 200
    assert put_ok.json()["surge_threshold_pct"] == 85
    assert put_ok.json()["telemetry_interval_sec"] == 7

    re_read = anon_client.get("/api/v1/venues/venue-hub/settings")
    assert re_read.status_code == 200
    data = re_read.json()
    assert data["surge_threshold_pct"] == 85
    assert data["audio_announcements_enabled"] is False
    assert data["telemetry_interval_sec"] == 7
    assert data["ai_visitor_support_enabled"] is False


def test_integration_ai_insights_and_visitor_support_api(
    client_and_sessionmaker, monkeypatch
):
    admin_client, _ = client_and_sessionmaker
    anon_client = TestClient(app)

    # 1. /ai/status never leaks GEMINI_API_KEY
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    st_off = anon_client.get("/api/v1/ai/status")
    assert st_off.status_code == 200
    assert st_off.json()["configured"] is False
    assert st_off.json()["provider"] == "local_fallback"

    # 2. Operations insights requires manager/admin auth; public is rejected (401)
    assert (
        anon_client.post(
            "/api/v1/venues/venue-hub/ai/insights",
            json={"question": "Summarize queue bottlenecks"},
        ).status_code
        == 401
    )

    # Fallback deterministic insight works when no Gemini API key is configured
    fb_res = admin_client.post(
        "/api/v1/venues/venue-hub/ai/insights",
        json={"question": "Summarize current bottlenecks and staffing", "focus": "bottlenecks"},
    )
    assert fb_res.status_code == 200
    fb_body = fb_res.json()
    assert fb_body["provider"] == "local_fallback"
    assert fb_body["configured"] is False
    assert fb_body["context_snapshot"]["venue_id"] == "venue-hub"
    assert "Operations Briefing" in fb_body["answer"]

    # 3. Visitor support works publicly and includes tracked token status safely
    vis_fb = anon_client.post(
        "/api/v1/venues/venue-hub/ai/visitor-support",
        json={"question": "How long is my wait?", "token_id": "GEN-101"},
    )
    assert vis_fb.status_code == 200
    assert vis_fb.json()["provider"] == "local_fallback"
    assert vis_fb.json()["context_snapshot"]["tracked_token_id"] == "GEN-101"

    # 4. Live Gemini API path via mocked httpx.AsyncClient verifying header key & payload isolation
    import httpx

    captured = {}

    class DummyResp:
        status_code = 200

        def json(self):
            return {
                "candidates": [
                    {
                        "content": {
                            "parts": [
                                {"text": "DESK-02 can be opened after admin confirmation."}
                            ]
                        }
                    }
                ]
            }

    class DummyAsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def post(self, url, json=None, headers=None):
            captured["url"] = url
            captured["json"] = json
            captured["headers"] = headers
            return DummyResp()

    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-gemini-secret-xyz")
    monkeypatch.setattr(httpx, "AsyncClient", DummyAsyncClient)

    st_on = anon_client.get("/api/v1/ai/status")
    assert st_on.status_code == 200
    assert st_on.json()["configured"] is True
    assert "test-gemini-secret-xyz" not in st_on.text

    live_res = admin_client.post(
        "/api/v1/venues/venue-hub/ai/insights",
        json={"question": "Which counter should open?", "focus": "staffing"},
    )
    assert live_res.status_code == 200
    live_body = live_res.json()
    assert live_body["provider"] == "gemini"
    assert live_body["configured"] is True
    assert "DESK-02" in live_body["answer"]
    assert captured["headers"]["x-goog-api-key"] == "test-gemini-secret-xyz"
    assert "x-goog-api-key" in captured["headers"]
    assert "test-gemini-secret-xyz" not in captured["url"]

    # Visitor support must NOT leak internal counters/optimization keys in context JSON
    captured.clear()
    vis_live = anon_client.post(
        "/api/v1/venues/venue-hub/ai/visitor-support",
        json={"question": "Which service is fastest?"},
    )
    assert vis_live.status_code == 200
    prompt_text = captured["json"]["contents"][-1]["parts"][0]["text"]
    assert '"operator_name"' not in prompt_text
    assert '"optimization"' not in prompt_text


def test_unit_ml_predictor_recovers_from_cross_version_pickle_typeerror(monkeypatch):
    import joblib
    import predict as predict_mod

    rebuild_calls = {"count": 0}

    def broken_joblib_load(_path):
        raise TypeError("Simulated cross-version sklearn/python pickle TypeError")

    def noop_rebuild(self):
        rebuild_calls["count"] += 1

    monkeypatch.setattr(joblib, "load", broken_joblib_load)
    monkeypatch.setattr(WaitTimePredictor, "_rebuild_compatible_artifacts", noop_rebuild)

    # Must NOT raise TypeError during initialization when joblib.load fails
    predictor = predict_mod.WaitTimePredictor()
    assert rebuild_calls["count"] == 1
    assert predictor.wait_bundle is None
    assert predictor.surge_pipeline is None

    res = predictor.predict(
        people_waiting=10,
        active_counters=2,
        avg_service_time_min=5.0,
        current_queue_length=6,
        hour_of_day=11,
        day_of_week=2,
        historical_avg_wait_min=6.0,
        real_samples_count=5,
    )
    assert res["predicted_wait_min"] > 0
    assert res["is_experimental"] is True
