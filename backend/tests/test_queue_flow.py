from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import sys

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.db.database import Base, ensure_schema_migrations, get_db  # noqa: E402
from app.db.seed import seed_initial_data  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture()
def client_and_sessionmaker(tmp_path):
    db_file = tmp_path / "test_smartq.db"
    engine = create_engine(
        f"sqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False},
        future=True,
    )

    @event.listens_for(engine, "connect")
    def _set_pragmas(dbapi_connection, _record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA journal_mode=WAL;")
        cursor.execute("PRAGMA foreign_keys=ON;")
        cursor.execute("PRAGMA busy_timeout=5000;")
        cursor.close()

    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
    Base.metadata.create_all(bind=engine)
    ensure_schema_migrations(engine)

    seed_db = TestingSessionLocal()
    try:
        seed_initial_data(seed_db)
    finally:
        seed_db.close()

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        import secrets
        from app.core.security import hash_password
        from app.models.user import User

        test_admin_pw = f"Adm1n!{secrets.token_hex(6)}"
        auth_seed = TestingSessionLocal()
        try:
            auth_seed.add(
                User(
                    id="usr-test-admin",
                    username="testadmin",
                    full_name="Test Super Admin",
                    role="super_admin",
                    assigned_counter_id=None,
                    password_hash=hash_password(test_admin_pw),
                    is_active=True,
                )
            )
            auth_seed.commit()
        finally:
            auth_seed.close()

        login_res = test_client.post(
            "/api/v1/auth/login",
            json={"username": "testadmin", "password": test_admin_pw},
        )
        assert login_res.status_code == 200
        test_client.headers.update(
            {"Authorization": f"Bearer {login_res.json()['access_token']}"}
        )
        yield test_client, TestingSessionLocal
    app.dependency_overrides.clear()
    engine.dispose()


@pytest.fixture()
def client(client_and_sessionmaker):
    test_client, _ = client_and_sessionmaker
    return test_client


def test_health_and_separate_service_queues(client: TestClient):
    health = client.get("/api/v1/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    # Generate tokens in two separate categories -> each starts independently at pos 1 in GEN / DOC
    t_gen = client.post(
        "/api/v1/tokens",
        json={
            "venue_id": "venue-hub",
            "visitor_name": "Gen Visitor",
            "service_category": "General Enquiry",
        },
    )
    assert t_gen.status_code == 201
    assert t_gen.json()["queue_position"] == 1

    t_doc = client.post(
        "/api/v1/tokens",
        json={
            "venue_id": "venue-hub",
            "visitor_name": "Doc Visitor",
            "service_category": "Document Verification",
        },
    )
    assert t_doc.status_code == 201
    assert t_doc.json()["queue_position"] == 1

    queues = client.get("/api/v1/venues/venue-hub/queues")
    assert queues.status_code == 200
    by_code = {q["service_code"]: q for q in queues.json()}
    assert by_code["GEN"]["waiting_count"] == 1
    assert by_code["DOC"]["waiting_count"] == 1
    assert by_code["BNK"]["waiting_count"] == 1


def test_prevent_duplicate_token_ids(client: TestClient):
    first = client.post(
        "/api/v1/tokens",
        json={
            "venue_id": "venue-hub",
            "visitor_name": "Alice",
            "service_category": "Banking Services",
            "token_id": "BNK-999",
        },
    )
    assert first.status_code == 201

    duplicate = client.post(
        "/api/v1/tokens",
        json={
            "venue_id": "venue-hub",
            "visitor_name": "Bob",
            "service_category": "Banking Services",
            "token_id": "BNK-999",
        },
    )
    assert duplicate.status_code == 409


def test_conflict_prevention_recall_skip_and_complete(client: TestClient):
    # cnt-hub-1 is seeded as serving GEN-101 -> calling next while busy MUST conflict (409)
    t_gen1 = client.post(
        "/api/v1/tokens",
        json={
            "venue_id": "venue-hub",
            "visitor_name": "Next Gen 1",
            "service_category": "General Enquiry",
        },
    ).json()
    t_gen2 = client.post(
        "/api/v1/tokens",
        json={
            "venue_id": "venue-hub",
            "visitor_name": "Next Gen 2",
            "service_category": "General Enquiry",
        },
    ).json()
    assert t_gen1["queue_position"] == 1
    assert t_gen2["queue_position"] == 2
    assert t_gen2["estimated_wait_min"] >= t_gen1["estimated_wait_min"]

    conflict_call = client.post("/api/v1/counters/cnt-hub-1/call-next")
    assert conflict_call.status_code == 409

    # Complete GEN-101 at cnt-hub-1 first
    done_prev = client.post("/api/v1/counters/cnt-hub-1/complete")
    assert done_prev.status_code == 200
    assert done_prev.json()["current_token_number"] is None

    # Now call next -> picks t_gen1 with status Called
    called = client.post(
        "/api/v1/counters/cnt-hub-1/call-next",
        json={"service_category": "General Enquiry"},
    )
    assert called.status_code == 200
    assert called.json()["token_id"] == t_gen1["token_id"]
    assert called.json()["status"] == "Called"
    assert called.json()["counter_code"] == "DESK-01"

    # t_gen2 automatically moved up to #1 in General Enquiry
    refetched_gen2 = client.get(f"/api/v1/tokens/{t_gen2['token_id']}").json()
    assert refetched_gen2["queue_position"] == 1

    # Recall t_gen1 -> increments recall_count
    recalled = client.post(f"/api/v1/counters/cnt-hub-1/recall")
    assert recalled.status_code == 200
    assert recalled.json()["recall_count"] == 1
    assert recalled.json()["last_recalled_at"] is not None

    # Recalling a Waiting token must fail with 409
    bad_recall = client.post(f"/api/v1/tokens/{t_gen2['token_id']}/recall")
    assert bad_recall.status_code == 409

    # Skip active token at cnt-hub-1 -> status becomes Skipped and counter is freed
    skipped_cnt = client.post("/api/v1/counters/cnt-hub-1/skip")
    assert skipped_cnt.status_code == 200
    assert skipped_cnt.json()["current_token_number"] is None
    assert client.get(f"/api/v1/tokens/{t_gen1['token_id']}").json()["status"] == "Skipped"

    # Call t_gen2 from the General Enquiry queue, mark Serving, then Complete
    called2 = client.post(
        "/api/v1/counters/cnt-hub-1/call-next",
        json={"service_category": "General Enquiry"},
    )
    assert called2.status_code == 200
    assert called2.json()["token_id"] == t_gen2["token_id"]

    serving = client.patch(
        f"/api/v1/tokens/{t_gen2['token_id']}/status",
        json={"status": "Serving"},
    )
    assert serving.status_code == 200
    assert serving.json()["status"] == "Serving"

    completed = client.post(f"/api/v1/tokens/{t_gen2['token_id']}/complete")
    assert completed.status_code == 200
    assert completed.json()["status"] == "Completed"


def test_websocket_real_time_broadcast(client: TestClient):
    # Free cnt-hub-1 first
    client.post("/api/v1/counters/cnt-hub-1/complete")

    with client.websocket_connect("/api/v1/ws/queue?venue_id=venue-hub") as ws:
        sync_msg = ws.receive_json()
        assert sync_msg["event"] == "queue_synced"
        assert len(sync_msg["queues"]) == 5

        # Create token via REST -> WebSocket client receives token_created automatically
        created = client.post(
            "/api/v1/tokens",
            json={
                "venue_id": "venue-hub",
                "visitor_name": "WS Live Visitor",
                "service_category": "General Enquiry",
            },
        )
        assert created.status_code == 201
        ws_created = ws.receive_json()
        assert ws_created["event"] == "token_created"
        assert ws_created["token"]["token_id"] == created.json()["token_id"]

        # Call next via REST -> WebSocket client receives token_called with currently_serving updated
        called = client.post(
            "/api/v1/venues/venue-hub/queues/General Enquiry/call-next"
        )
        assert called.status_code == 200
        ws_called = ws.receive_json()
        assert ws_called["event"] == "token_called"
        assert ws_called["token"]["status"] == "Called"
        assert any(
            t["token_id"] == created.json()["token_id"]
            for t in ws_called["currently_serving"]
        )

        # Recall -> WebSocket client receives token_recalled
        recalled = client.post(f"/api/v1/tokens/{created.json()['token_id']}/recall")
        assert recalled.status_code == 200
        ws_recalled = ws.receive_json()
        assert ws_recalled["event"] == "token_recalled"
        assert ws_recalled["token"]["recall_count"] == 1


def test_concurrent_call_next_prevents_double_assignment(client_and_sessionmaker):
    from app.services.queue_service import call_next_token_for_counter, create_token
    from app.schemas.token import TokenCreateRequest

    test_client, SessionFactory = client_and_sessionmaker

    # Complete existing tokens at cnt-hub-1 and cnt-hub-3 so both are idle and support GEN
    test_client.post("/api/v1/counters/cnt-hub-1/complete")
    test_client.post("/api/v1/counters/cnt-hub-3/complete")

    # Seed exactly ONE General Enquiry Waiting token
    db_init = SessionFactory()
    try:
        tok = create_token(
            db_init,
            TokenCreateRequest(
                venue_id="venue-hub",
                visitor_name="Single GEN Token",
                service_category="General Enquiry",
            ),
        )
    finally:
        db_init.close()

    def worker(counter_id: str):
        db = SessionFactory()
        try:
            _cnt, resp = call_next_token_for_counter(db, counter_id, service_category="General Enquiry")
            return resp.token_id
        except Exception as exc:
            return f"ERR:{getattr(exc, 'status_code', type(exc).__name__)}"
        finally:
            db.close()

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(worker, ["cnt-hub-1", "cnt-hub-3"]))

    successes = [r for r in results if not r.startswith("ERR:")]
    errors = [r for r in results if r.startswith("ERR:")]
    assert len(successes) == 1
    assert successes[0] == tok.token_id
    assert len(errors) == 1


def test_iot_simulator_entries_exits_statuses_and_ws(client: TestClient):
    # Verify initial seeded sensors include device_id, sensor_type, Online status, occupancy, in/out
    nodes_resp = client.get("/api/v1/venues/venue-hub/iot/status")
    assert nodes_resp.status_code == 200
    nodes = nodes_resp.json()
    assert len(nodes) >= 1
    node = nodes[0]
    device_id = node["device_id"]
    initial_occ = node["net_occupancy"]
    initial_in = node["ir_in_count"]
    initial_out = node["ir_out_count"]

    with client.websocket_connect("/api/v1/ws/queue?venue_id=venue-hub") as ws:
        ws.receive_json()  # queue_synced

        # Manual Entry (+3) -> increments ir_in_count and net_occupancy, broadcasts iot_telemetry
        entry_resp = client.post(
            f"/api/v1/iot/devices/{device_id}/action",
            json={"action": "entry", "count": 3},
        )
        assert entry_resp.status_code == 200
        assert entry_resp.json()["ir_in_count"] == initial_in + 3
        assert entry_resp.json()["net_occupancy"] == initial_occ + 3
        ws_msg = ws.receive_json()
        assert ws_msg["event"] == "iot_telemetry"

        # Manual Exit (-2) -> increments ir_out_count and decrements net_occupancy
        exit_resp = client.post(
            f"/api/v1/iot/devices/{device_id}/action",
            json={"action": "exit", "count": 2},
        )
        assert exit_resp.status_code == 200
        assert exit_resp.json()["ir_out_count"] == initial_out + 2
        assert exit_resp.json()["net_occupancy"] == initial_occ + 1
        ws.receive_json()

        # Transition status to Error and Offline, then back Online
        err_resp = client.post(
            f"/api/v1/iot/devices/{device_id}/action",
            json={"action": "status", "status": "Error", "error_message": "IR beam blocked"},
        )
        assert err_resp.status_code == 200
        assert err_resp.json()["status"] == "Error"
        assert err_resp.json()["error_message"] == "IR beam blocked"
        ws.receive_json()

        off_resp = client.post(
            f"/api/v1/iot/devices/{device_id}/action",
            json={"action": "status", "status": "Offline"},
        )
        assert off_resp.status_code == 200
        assert off_resp.json()["status"] == "Offline"
        ws.receive_json()

        on_resp = client.post(
            f"/api/v1/iot/devices/{device_id}/action",
            json={"action": "status", "status": "Online"},
        )
        assert on_resp.status_code == 200
        assert on_resp.json()["status"] == "Online"
        ws.receive_json()

    # Configurable simulator interval & hardware vs simulation mode switching
    cfg_sim = client.post(
        "/api/v1/iot/simulator/config",
        json={"venue_id": "venue-hub", "mode": "simulation", "running": True, "interval_sec": 2.0},
    )
    assert cfg_sim.status_code == 200
    assert cfg_sim.json()["mode"] == "simulation"
    assert cfg_sim.json()["interval_sec"] == 2.0

    # Simulator tick + hardware ingestion distinction
    tick_resp = client.post("/api/v1/iot/simulator/tick?venue_id=venue-hub")
    assert tick_resp.status_code == 200

    hw_resp = client.post(
        "/api/v1/iot/telemetry",
        json={
            "device_id": "HW-ESP32-GATE-99",
            "venue_code": "smartq-hub-01",
            "zone_id": "hw-gate",
            "sensor_type": "ESP32 + Dual IR + Ultrasonic",
            "source_mode": "hardware",
            "status": "Online",
            "ir_in_delta": 2,
            "ir_out_delta": 1,
        },
    )
    assert hw_resp.status_code == 200
    assert hw_resp.json()["source_mode"] == "hardware"
    assert hw_resp.json()["net_occupancy"] == 1

    logs_resp = client.get("/api/v1/venues/venue-hub/iot/logs?limit=15")
    assert logs_resp.status_code == 200
    assert len(logs_resp.json()) >= 5


def test_mqtt_handler_validation_entry_exit_heartbeat_and_health(client_and_sessionmaker):
    import json
    from app.services.mqtt_service import MqttBridgeService

    test_client, SessionFactory = client_and_sessionmaker
    bridge = MqttBridgeService()

    # 1. Invalid JSON and invalid negative count should be rejected cleanly
    db = SessionFactory()
    try:
        assert bridge.handle_incoming_message("smartq/smartq-hub-01/main-lobby/events", b"{bad json", db) is None
        assert bridge.validation_errors == 1

        bad_delta = json.dumps({
            "device_id": "ESP32-HW-TEST-01",
            "event_type": "ENTRY",
            "ir_in_delta": -5,
        }).encode()
        assert bridge.handle_incoming_message("smartq/smartq-hub-01/main-lobby/events", bad_delta, db) is None
        assert bridge.validation_errors == 2

        # 2. Valid ENTRY message from ESP32 Sensor 1 (topic resolves venue_code & zone_id)
        entry_payload = json.dumps({
            "device_id": "ESP32-HW-TEST-01",
            "sensor_type": "ESP32 + Dual IR Obstacle",
            "source_mode": "hardware",
            "event_type": "ENTRY",
            "status": "Online",
            "ir_in_delta": 1,
            "ir_out_delta": 0,
            "sensor_health": {"entry_ir": "ok", "exit_ir": "ok"},
            "rssi_dbm": -52,
            "uptime_sec": 120,
            "timestamp": "2026-12-25T15:10:00Z",
        }).encode()
        v_id = bridge.handle_incoming_message(
            "smartq/smartq-hub-01/main-lobby/events", entry_payload, db
        )
        assert v_id == "venue-hub"

        # Second ENTRY + EXIT
        entry2 = json.dumps({
            "device_id": "ESP32-HW-TEST-01",
            "event_type": "ENTRY",
            "status": "Online",
            "ir_in_delta": 2,
            "ir_out_delta": 0,
        }).encode()
        bridge.handle_incoming_message("smartq/smartq-hub-01/main-lobby/events", entry2, db)

        exit_payload = json.dumps({
            "device_id": "ESP32-HW-TEST-01",
            "event_type": "EXIT",
            "status": "Online",
            "ir_in_delta": 0,
            "ir_out_delta": 1,
        }).encode()
        bridge.handle_incoming_message("smartq/smartq-hub-01/main-lobby/events", exit_payload, db)

        # 3. Heartbeat + Sensor Health Error event
        err_hb = json.dumps({
            "device_id": "ESP32-HW-TEST-01",
            "event_type": "HEARTBEAT",
            "status": "Error",
            "error_message": "Sensor 1 (Entry IR) continuous obstruction >8s",
            "sensor_health": {"entry_ir": "error", "exit_ir": "ok"},
            "rssi_dbm": -55,
            "free_heap_bytes": 210400,
            "uptime_sec": 300,
        }).encode()
        bridge.handle_incoming_message("smartq/smartq-hub-01/main-lobby/heartbeat", err_hb, db)
        assert bridge.messages_received == 4
    finally:
        db.close()

    # Verify occupancy (1 + 2 - 1 = 2) and Error status persisted via API
    nodes = test_client.get("/api/v1/venues/venue-hub/iot/status").json()
    hw_node = next(n for n in nodes if n["device_id"] == "ESP32-HW-TEST-01")
    assert hw_node["source_mode"] == "hardware"
    assert hw_node["ir_in_count"] == 3
    assert hw_node["ir_out_count"] == 1
    assert hw_node["net_occupancy"] == 2
    assert hw_node["status"] == "Error"
    assert "obstruction" in hw_node["error_message"]

    mqtt_status = test_client.get("/api/v1/iot/mqtt/status")
    assert mqtt_status.status_code == 200
    assert mqtt_status.json()["subscribed_topic"] == "smartq/+/+/+"


def test_ml_prediction_deterministic_experimental_and_calibration(client_and_sessionmaker):
    from datetime import datetime, timezone
    from app.models.service_log import ServiceLog

    test_client, SessionFactory = client_and_sessionmaker

    # 1. Status endpoint reports real MAE, RMSE, R2, and experimental flag (< 30 real samples)
    status_resp = test_client.get("/api/v1/ml/status")
    assert status_resp.status_code == 200
    st = status_resp.json()
    assert st["is_experimental"] is True
    assert st["model_maturity"] == "experimental"
    assert st["real_samples_count"] == 1
    assert st["min_real_samples_required"] == 30
    assert st["mae_minutes"] is not None and st["rmse_minutes"] is not None

    # 2. Custom prediction endpoint uses all 7 features deterministically (never random)
    payload = {
        "venue_id": "venue-hub",
        "service_category": "GEN",
        "priority": "standard",
        "people_waiting": 18,
        "active_counters": 2,
        "avg_service_time_min": 5.5,
        "current_queue_length": 8,
        "hour_of_day": 11,
        "day_of_week": 2,
        "historical_avg_wait_min": 7.0,
    }
    p1 = test_client.post("/api/v1/ml/predict", json=payload)
    p2 = test_client.post("/api/v1/ml/predict", json=payload)
    assert p1.status_code == 200 and p2.status_code == 200
    d1, d2 = p1.json(), p2.json()
    assert d1["predicted_wait_min"] == d2["predicted_wait_min"]
    assert d1["ml_model_estimate_min"] == d2["ml_model_estimate_min"]
    assert d1["confidence_interval_min"] == d2["confidence_interval_min"]
    assert d1["is_experimental"] is True
    assert d1["prediction_method"] == "baseline_with_experimental_ml"
    assert d1["congestion_level"] in ("Optimal", "Moderate", "High")
    assert d1["actual_avg_wait_min"] > 0

    # 3. Live venue prediction endpoint
    venue_pred = test_client.get("/api/v1/venues/venue-hub/ml/predict?service_category=BNK")
    assert venue_pred.status_code == 200
    assert len(venue_pred.json()["confidence_interval_min"]) == 2

    # 4. Once >= 30 real ServiceLog rows accumulate, model graduates from experimental -> calibrated
    db = SessionFactory()
    try:
        for i in range(32):
            db.add(
                ServiceLog(
                    venue_id="venue-hub",
                    counter_id="cnt-hub-1",
                    token_id=f"LOG-{i:03d}",
                    service_code="GEN",
                    priority="standard",
                    queue_length_at_issue=4 + (i % 5),
                    active_counters_at_issue=2,
                    sensor_occupancy_at_issue=12 + (i % 8),
                    actual_wait_min=6.5 + (i % 4),
                    service_duration_min=4.8,
                    logged_at=datetime.now(timezone.utc),
                )
            )
        db.commit()
    finally:
        db.close()

    calibrated_pred = test_client.post("/api/v1/ml/predict", json=payload).json()
    assert calibrated_pred["is_experimental"] is False
    assert calibrated_pred["model_status"] == "calibrated"
    assert calibrated_pred["prediction_method"] == "sklearn_regressor"
    assert calibrated_pred["real_samples_count"] >= 30


def test_optimization_engine_read_only_congestion_and_confirmed_apply(
    client_and_sessionmaker,
):
    from datetime import timedelta
    from app.models.counter import Counter
    from app.models.token import Token
    from app.utils.time_utils import utc_now

    test_client, SessionFactory = client_and_sessionmaker

    # 1. Baseline read-only report check
    baseline = test_client.get("/api/v1/venues/venue-hub/optimization")
    assert baseline.status_code == 200
    base_data = baseline.json()
    assert base_data["auto_apply_enabled"] is False
    assert base_data["congestion_level"] in ("Low", "Medium", "High", "Critical")
    assert isinstance(base_data["overall_utilization_pct"], float)
    assert len(base_data["counter_metrics"]) >= 1

    # 2. Fetch counters to set up congestion + inactive standby desk + incompatible pair
    counters_list = test_client.get("/api/v1/venues/venue-hub/counters").json()
    gen_counters = [c for c in counters_list if "GEN" in c["service_types"]]
    assert len(gen_counters) >= 2
    busy_counter = gen_counters[0]
    standby_counter = gen_counters[1]

    # Find a counter that does NOT handle BNK (or any service that differs) for 409 check
    non_bnk_counter = next(
        (c for c in counters_list if "BNK" not in c["service_types"]), None
    )

    # Pause standby counter -> inactive counter with compatible waiting queue
    pause_resp = test_client.patch(
        f"/api/v1/counters/{standby_counter['id']}/status",
        json={"status": "paused"},
    )
    assert pause_resp.status_code == 200
    assert pause_resp.json()["status"] == "paused"

    # Generate heavy waiting queue for General Enquiry + 1 Banking token + 1 overdue standard token
    created_gen_ids = []
    for i in range(15):
        r = test_client.post(
            "/api/v1/tokens",
            json={
                "venue_id": "venue-hub",
                "visitor_name": f"Queue Visitor {i}",
                "service_category": "General Enquiry",
                "priority": "priority" if i == 14 else "standard",
            },
        )
        assert r.status_code == 201
        created_gen_ids.append(r.json()["token_id"])

    bnk_tok = test_client.post(
        "/api/v1/tokens",
        json={
            "venue_id": "venue-hub",
            "visitor_name": "Incompatible BNK Visitor",
            "service_category": "Banking Services",
            "priority": "standard",
        },
    ).json()

    # Make the first created standard GEN token unusually delayed (overdue by 35 min)
    overdue_id = created_gen_ids[0]
    db = SessionFactory()
    try:
        overdue_tok = db.query(Token).filter(Token.token_id == overdue_id).first()
        assert overdue_tok is not None
        overdue_tok.created_at = utc_now() - timedelta(minutes=35)
        db.commit()
    finally:
        db.close()

    # 3. Call GET /optimization twice -> must detect High/Critical, congested & inactive counters,
    #    long-wait token, compatible distribution plan, and NEVER auto-mutate DB state.
    rep_resp_1 = test_client.get("/api/v1/venues/venue-hub/optimization")
    rep_resp_2 = test_client.get("/api/v1/venues/venue-hub/optimization")
    assert rep_resp_1.status_code == 200 and rep_resp_2.status_code == 200
    rep = rep_resp_1.json()

    assert rep["auto_apply_enabled"] is False
    assert rep["congestion_level"] in ("High", "Critical")
    assert rep["inactive_counters_count"] >= 1
    assert rep["congested_counters_count"] >= 1

    metrics_by_id = {m["counter_id"]: m for m in rep["counter_metrics"]}
    assert metrics_by_id[standby_counter["id"]]["is_inactive"] is True
    assert metrics_by_id[busy_counter["id"]]["compatible_waiting_count"] >= 15

    # Every proposed distribution must obey service-category compatibility
    for prop in rep["proposed_distributions"]:
        target_metric = metrics_by_id[prop["recommended_counter_id"]]
        assert prop["service_code"] in target_metric["service_types"]

    # Overdue token detected
    long_wait_ids = {lw["token_id"] for lw in rep["long_waiting_tokens"]}
    assert overdue_id in long_wait_ids

    # Standby activation recommendation generated
    act_recs = [r for r in rep["recommendations"] if r["action_type"] == "activate_counter"]
    assert len(act_recs) >= 1
    assert any(r["target_counter_id"] == standby_counter["id"] for r in act_recs)

    # Confirm DB was NOT modified automatically during GET calls
    db_check = SessionFactory()
    try:
        cnt_row = db_check.query(Counter).filter(Counter.id == standby_counter["id"]).first()
        tok_row = db_check.query(Token).filter(Token.token_id == overdue_id).first()
        assert cnt_row is not None and cnt_row.status == "paused"
        assert tok_row is not None and tok_row.priority == "standard"
    finally:
        db_check.close()

    # 4. Guardrail: assigning an incompatible service category must be rejected (409 Conflict)
    if non_bnk_counter is not None:
        bad_apply = test_client.post(
            "/api/v1/venues/venue-hub/optimization/apply",
            json={
                "action_type": "assign_compatible_token",
                "target_counter_id": non_bnk_counter["id"],
                "target_token_id": bnk_tok["token_id"],
            },
        )
        assert bad_apply.status_code == 409

    # 5. Guardrail: priority queue rules respected (trying to assign a standard token
    #    must select/call the higher-priority waiting token in that service category first)
    if busy_counter.get("current_token_id"):
        test_client.post(f"/api/v1/counters/{busy_counter['id']}/complete")

    prio_id = created_gen_ids[14]
    prio_preserve = test_client.post(
        "/api/v1/venues/venue-hub/optimization/apply",
        json={
            "action_type": "assign_compatible_token",
            "target_counter_id": busy_counter["id"],
            "target_token_id": overdue_id,
        },
    )
    assert prio_preserve.status_code == 200
    prio_body = prio_preserve.json()
    assert prio_body["applied"] is True
    assert "Priority rule preserved" in prio_body["message"]
    assert prio_id in prio_body["message"]

    # Overdue standard token must still be Waiting (never skipped ahead of priority)
    db_after_prio = SessionFactory()
    try:
        tok_std = db_after_prio.query(Token).filter(Token.token_id == overdue_id).first()
        tok_prio = db_after_prio.query(Token).filter(Token.token_id == prio_id).first()
        assert tok_std is not None and tok_std.status == "Waiting"
        assert tok_prio is not None and tok_prio.status == "Called"
    finally:
        db_after_prio.close()

    # 6. Admin explicitly confirms activate_counter + prioritize_long_wait -> broadcasts WS
    with test_client.websocket_connect("/api/v1/ws/queue?venue_id=venue-hub") as ws:
        sync_msg = ws.receive_json()
        assert sync_msg["event"] == "queue_synced"

        confirm_activate = test_client.post(
            "/api/v1/venues/venue-hub/optimization/apply",
            json={
                "action_type": "activate_counter",
                "target_counter_id": standby_counter["id"],
                "call_next_after_activate": True,
            },
        )
        assert confirm_activate.status_code == 200
        act_body = confirm_activate.json()
        assert act_body["applied"] is True
        ws_after_activate = ws.receive_json()
        assert ws_after_activate["event"] == "queue_updated"

        confirm_escalate = test_client.post(
            "/api/v1/venues/venue-hub/optimization/apply",
            json={
                "action_type": "prioritize_long_wait",
                "target_token_id": overdue_id,
            },
        )
        assert confirm_escalate.status_code == 200
        assert confirm_escalate.json()["applied"] is True
        ws_after_escalate = ws.receive_json()
        assert ws_after_escalate["event"] == "queue_updated"

    # Verify standby counter is now online and overdue token was escalated
    db_verify = SessionFactory()
    try:
        cnt_row = db_verify.query(Counter).filter(Counter.id == standby_counter["id"]).first()
        tok_row = db_verify.query(Token).filter(Token.token_id == overdue_id).first()
        assert cnt_row is not None and cnt_row.status == "online"
        assert tok_row is not None and tok_row.priority == "priority"
    finally:
        db_verify.close()


def test_visitor_notifications_tracking_ws_and_extensions(client: TestClient):
    # Free any busy counters (including Banking counter) before testing call-next lifecycle
    for cnt in client.get("/api/v1/venues/venue-hub/counters").json():
        if cnt.get("current_token_id"):
            client.post(f"/api/v1/counters/{cnt['id']}/complete")

    # Issue 3 Banking tokens (check position dynamically via /track)
    created_bnk = []
    for idx in range(3):
        resp = client.post(
            "/api/v1/tokens",
            json={
                "venue_id": "venue-hub",
                "visitor_name": f"Notify Visitor {idx + 1}",
                "service_category": "Banking Services",
                "phone_masked": "+91-98XXXX1001",
            },
        )
        assert resp.status_code == 201
        created_bnk.append(resp.json())

    t3_id = created_bnk[2]["token_id"]

    # Ensure t3 starts beyond position 2 if no prior tokens existed (position == 3)
    track_initial = client.get(f"/api/v1/tokens/{t3_id}/track")
    assert track_initial.status_code == 200
    t3_data = track_initial.json()
    assert t3_data["token"]["status"] == "Waiting"
    assert t3_data["token"]["queue_position"] >= 3
    assert t3_data["turn_approaching"] is False
    assert all(n["event_type"] != "turn_approaching" for n in t3_data["notifications"])

    # Connect visitor tracking WebSocket for t3
    with client.websocket_connect(f"/api/v1/ws/track/{t3_id}") as ws_track:
        synced = ws_track.receive_json()
        assert synced["event"] == "tracking_synced"
        assert synced["token"]["token_id"] == t3_id
        assert synced["people_ahead"] == synced["token"]["queue_position"] - 1

        # Call tokens ahead until t3 enters Turn Approaching window (position <= 2)
        while True:
            call_resp = client.post(
                "/api/v1/venues/venue-hub/queues/Banking Services/call-next"
            )
            assert call_resp.status_code == 200
            called_tok = call_resp.json()
            ws_evt = ws_track.receive_json()
            assert ws_evt["event"] == "token_called"

            # Complete the counter's called token so next one can be called
            client.post(f"/api/v1/tokens/{called_tok['token_id']}/complete")
            ws_comp = ws_track.receive_json()
            assert ws_comp["event"] == "token_completed"

            if ws_comp["token"]["queue_position"] == 1:
                assert ws_comp["turn_approaching"] is True
                assert any(
                    n["event_type"] == "turn_approaching"
                    for n in ws_comp["notifications"]
                )
                break

        # Now call t3 -> visitor notified immediately over WS that token is Called
        call_t3 = client.post(
            "/api/v1/venues/venue-hub/queues/Banking Services/call-next"
        )
        assert call_t3.status_code == 200
        assert call_t3.json()["token_id"] == t3_id

        ws_t3_called = ws_track.receive_json()
        assert ws_t3_called["event"] == "token_called"
        assert ws_t3_called["token"]["status"] == "Called"
        assert ws_t3_called["token"]["counter_code"] is not None
        assert any(
            n["event_type"] == "token_called" for n in ws_t3_called["notifications"]
        )

        # Recall t3 -> generates token_recalled notification without duplicating called_0
        recall_resp = client.post(f"/api/v1/tokens/{t3_id}/recall")
        assert recall_resp.status_code == 200
        ws_recalled = ws_track.receive_json()
        assert ws_recalled["event"] == "token_recalled"
        assert any(
            n["event_type"] == "token_recalled" for n in ws_recalled["notifications"]
        )

        # Complete t3 -> completion status & notification streamed over WS
        done_resp = client.post(f"/api/v1/tokens/{t3_id}/complete")
        assert done_resp.status_code == 200
        ws_done = ws_track.receive_json()
        assert ws_done["event"] == "token_completed"
        assert ws_done["token"]["status"] == "Completed"
        assert any(
            n["event_type"] == "token_completed" for n in ws_done["notifications"]
        )

    # Mark notifications read
    mark_resp = client.post(f"/api/v1/tokens/{t3_id}/notifications/read-all")
    assert mark_resp.status_code == 200
    assert mark_resp.json()["marked_count"] >= 1

    post_read = client.get(f"/api/v1/tokens/{t3_id}/track").json()
    assert post_read["unread_count"] == 0
    assert post_read["token"]["status"] == "Completed"

    # Optional future extensions (SMS & WhatsApp) stay disabled by default & preview cleanly
    ch_resp = client.get("/api/v1/notifications/channels")
    assert ch_resp.status_code == 200
    channels = {c["channel"]: c for c in ch_resp.json()}
    assert channels["in_app"]["enabled"] is True
    assert channels["browser_push"]["enabled"] is True
    assert channels["sms"]["is_future_extension"] is True
    assert channels["sms"]["enabled"] is False
    assert channels["whatsapp"]["is_future_extension"] is True
    assert channels["whatsapp"]["enabled"] is False

    sms_preview = client.post(
        "/api/v1/notifications/extensions/preview",
        json={"token_id": t3_id, "channel": "sms"},
    )
    assert sms_preview.status_code == 200
    assert sms_preview.json()["status"] == "optional_future_extension"
    assert t3_id in sms_preview.json()["rendered_message"]


def test_auth_hashing_sessions_logout_and_rbac(client_and_sessionmaker):
    import secrets
    from app.models.user import User

    admin_client, SessionFactory = client_and_sessionmaker
    anon_client = TestClient(app)

    # 1. Protected endpoints reject unauthenticated requests with 401
    for method, path, body in [
        ("GET", "/api/v1/auth/me", None),
        ("GET", "/api/v1/auth/users", None),
        ("GET", "/api/v1/venues/venue-hub/tokens", None),
        ("GET", "/api/v1/venues/venue-hub/analytics/summary", None),
        ("GET", "/api/v1/venues/venue-hub/optimization", None),
        ("POST", "/api/v1/ml/retrain", None),
        ("POST", "/api/v1/counters/cnt-hub-1/call-next", None),
        ("PATCH", "/api/v1/venues/venue-hub", {"sla_wait_minutes": 18}),
    ]:
        res = anon_client.request(method, path, json=body)
        assert res.status_code == 401, f"Expected 401 for {method} {path}, got {res.status_code}"

    # Public kiosk token generation and token tracker remain accessible
    kiosk_tok = anon_client.post(
        "/api/v1/tokens",
        json={
            "venue_id": "venue-hub",
            "visitor_name": "Public Kiosk Guest",
            "service_category": "General Enquiry",
        },
    )
    assert kiosk_tok.status_code == 201
    track_pub = anon_client.get(f"/api/v1/tokens/{kiosk_tok.json()['token_id']}/track")
    assert track_pub.status_code == 200

    # 2. Input validation & password hashing checks
    weak_pw_res = admin_client.post(
        "/api/v1/auth/users",
        json={
            "username": "weakuser",
            "full_name": "Weak Pw",
            "role": "queue_manager",
            "password": "short",
        },
    )
    assert weak_pw_res.status_code == 422

    mgr_pw = f"Mgr2026!{secrets.token_hex(4)}"
    op1_pw = f"Op2026!{secrets.token_hex(4)}"

    mgr_create = admin_client.post(
        "/api/v1/auth/users",
        json={
            "username": "qm_ravi",
            "full_name": "Ravi Queue Manager",
            "role": "queue_manager",
            "password": mgr_pw,
        },
    )
    assert mgr_create.status_code == 201
    assert "password_hash" not in mgr_create.json()

    # Counter Operator must have assigned counter
    op_missing_cnt = admin_client.post(
        "/api/v1/auth/users",
        json={
            "username": "op_nocnt",
            "full_name": "Unassigned Op",
            "role": "counter_operator",
            "password": op1_pw,
        },
    )
    assert op_missing_cnt.status_code == 422

    op_create = admin_client.post(
        "/api/v1/auth/users",
        json={
            "username": "op_desk1",
            "full_name": "Ananya Operator",
            "role": "counter_operator",
            "assigned_counter_id": "cnt-hub-1",
            "password": op1_pw,
        },
    )
    assert op_create.status_code == 201

    # Verify passwords in SQLite are salted hashes, NEVER plain text
    db = SessionFactory()
    try:
        mgr_row = db.query(User).filter(User.username == "qm_ravi").first()
        op_row = db.query(User).filter(User.username == "op_desk1").first()
        assert mgr_row is not None and op_row is not None
        assert mgr_row.password_hash.startswith("pbkdf2_sha256$")
        assert mgr_pw not in mgr_row.password_hash
        assert op1_pw not in op_row.password_hash
    finally:
        db.close()

    # 3. Wrong password -> 401
    bad_login = anon_client.post(
        "/api/v1/auth/login",
        json={"username": "qm_ravi", "password": "WrongPassword99"},
    )
    assert bad_login.status_code == 401

    # 4. Login Queue Manager -> test allowed & forbidden endpoints
    mgr_login = anon_client.post(
        "/api/v1/auth/login",
        json={"username": "qm_ravi", "password": mgr_pw},
    )
    assert mgr_login.status_code == 200
    mgr_headers = {"Authorization": f"Bearer {mgr_login.json()['access_token']}"}

    assert anon_client.get("/api/v1/venues/venue-hub/analytics/summary", headers=mgr_headers).status_code == 200
    assert anon_client.get("/api/v1/venues/venue-hub/optimization", headers=mgr_headers).status_code == 200
    assert anon_client.get("/api/v1/auth/users", headers=mgr_headers).status_code == 403
    assert anon_client.post("/api/v1/ml/retrain", headers=mgr_headers).status_code == 403
    assert anon_client.patch("/api/v1/venues/venue-hub", json={"sla_wait_minutes": 20}, headers=mgr_headers).status_code == 403
    assert anon_client.post("/api/v1/iot/simulator/tick", headers=mgr_headers).status_code == 403

    # 5. Login Counter Operator (assigned to cnt-hub-1) -> scoped permissions
    op_login = anon_client.post(
        "/api/v1/auth/login",
        json={"username": "op_desk1", "password": op1_pw},
    )
    assert op_login.status_code == 200
    op_headers = {"Authorization": f"Bearer {op_login.json()['access_token']}"}

    # Complete existing token on cnt-hub-1 (allowed) and call next on cnt-hub-1 (allowed)
    comp_own = anon_client.post("/api/v1/counters/cnt-hub-1/complete", headers=op_headers)
    assert comp_own.status_code == 200
    call_own = anon_client.post("/api/v1/counters/cnt-hub-1/call-next", headers=op_headers)
    assert call_own.status_code == 200
    called_id = call_own.json()["token_id"]

    # Recall own assigned token (allowed) and toggle own counter status (allowed)
    assert anon_client.post(f"/api/v1/tokens/{called_id}/recall", headers=op_headers).status_code == 200
    assert anon_client.patch("/api/v1/counters/cnt-hub-1/status", json={"status": "online"}, headers=op_headers).status_code == 200

    # Forbidden for Counter Operator: operating OTHER counter (cnt-hub-2), analytics, optimization, creating counters, canceling
    assert anon_client.post("/api/v1/counters/cnt-hub-2/complete", headers=op_headers).status_code == 403
    assert anon_client.patch("/api/v1/counters/cnt-hub-2/status", json={"status": "paused"}, headers=op_headers).status_code == 403
    assert anon_client.get("/api/v1/venues/venue-hub/analytics/summary", headers=op_headers).status_code == 403
    assert anon_client.get("/api/v1/venues/venue-hub/optimization", headers=op_headers).status_code == 403
    assert anon_client.post(
        "/api/v1/counters",
        json={
            "venue_id": "venue-hub",
            "code": "DESK-99",
            "name": "Unauthorized Counter",
            "operator_name": "Test",
            "service_types": ["GEN"],
        },
        headers=op_headers,
    ).status_code == 403
    assert anon_client.post(f"/api/v1/tokens/{called_id}/cancel", headers=op_headers).status_code == 403

    # 6. Logout immediately revokes active session token -> subsequent calls return 401
    logout_res = anon_client.post("/api/v1/auth/logout", headers=op_headers)
    assert logout_res.status_code == 200
    assert logout_res.json()["logged_out"] is True
    assert anon_client.get("/api/v1/auth/me", headers=op_headers).status_code == 401
    assert anon_client.post("/api/v1/counters/cnt-hub-1/complete", headers=op_headers).status_code == 401

    # 7. Bootstrap endpoint is locked (409 Conflict) once admin user exists
    boot_status = anon_client.get("/api/v1/auth/bootstrap-status")
    assert boot_status.status_code == 200
    assert boot_status.json()["needs_bootstrap"] is False
    boot_blocked = anon_client.post(
        "/api/v1/auth/bootstrap",
        json={
            "username": "rogueadmin",
            "full_name": "Rogue",
            "password": f"Rogue123!{secrets.token_hex(4)}",
        },
    )
    assert boot_blocked.status_code == 409


def test_auth_initial_bootstrap_on_empty_users_table(tmp_path):
    import secrets
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    db_file = tmp_path / "boot_smartq.db"
    engine = create_engine(
        f"sqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False},
        future=True,
    )
    LocalSession = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
    Base.metadata.create_all(bind=engine)
    ensure_schema_migrations(engine)

    def override_boot_db():
        db = LocalSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_boot_db
    try:
        with TestClient(app) as boot_client:
            st1 = boot_client.get("/api/v1/auth/bootstrap-status")
            assert st1.status_code == 200
            assert st1.json()["needs_bootstrap"] is True

            admin_pw = f"Boot123!{secrets.token_hex(4)}"
            res = boot_client.post(
                "/api/v1/auth/bootstrap",
                json={
                    "username": "rootadmin",
                    "full_name": "Root Admin",
                    "password": admin_pw,
                },
            )
            assert res.status_code == 201
            token = res.json()["access_token"]
            assert res.json()["user"]["role"] == "super_admin"

            st2 = boot_client.get("/api/v1/auth/bootstrap-status")
            assert st2.json()["needs_bootstrap"] is False

            # Returned token immediately accesses Super Admin endpoints
            me = boot_client.get(
                "/api/v1/auth/me",
                headers={"Authorization": f"Bearer {token}"},
            )
            assert me.status_code == 200
            assert me.json()["username"] == "rootadmin"
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_comprehensive_analytics_filters_and_csv_export(client_and_sessionmaker):
    from datetime import timedelta
    from app.models.service_log import ServiceLog
    from app.models.token import Token
    from app.utils.time_utils import utc_now

    test_client, SessionFactory = client_and_sessionmaker
    now = utc_now()

    # Create controlled historical tokens across today, 3 days ago, and 12 days ago
    db = SessionFactory()
    try:
        t_today_done = Token(
            token_id="ANA-001",
            venue_id="venue-hub",
            counter_id="cnt-hub-1",
            counter_code="DESK-01",
            visitor_name="Today Completed",
            phone_masked="Walk-in",
            service_category="General Enquiry",
            service_code="GEN",
            priority="standard",
            status="Completed",
            source="kiosk",
            estimated_wait_min=5.0,
            actual_wait_min=4.0,
            created_at=now.replace(hour=10, minute=0, second=0, microsecond=0),
            called_at=now.replace(hour=10, minute=4, second=0, microsecond=0),
            completed_at=now.replace(hour=10, minute=9, second=0, microsecond=0),
        )
        t_3d_cancelled = Token(
            token_id="ANA-002",
            venue_id="venue-hub",
            visitor_name="Three Days Cancelled",
            phone_masked="Mobile",
            service_category="Banking Services",
            service_code="BNK",
            priority="standard",
            status="Cancelled",
            source="mobile",
            estimated_wait_min=7.0,
            created_at=now - timedelta(days=3),
        )
        t_12d_done = Token(
            token_id="ANA-003",
            venue_id="venue-hub",
            counter_id="cnt-hub-2",
            counter_code="BNK-01",
            visitor_name="Twelve Days Completed",
            phone_masked="Kiosk",
            service_category="Banking Services",
            service_code="BNK",
            priority="priority",
            status="Completed",
            source="kiosk",
            estimated_wait_min=8.0,
            actual_wait_min=11.0,
            created_at=now - timedelta(days=12),
            called_at=now - timedelta(days=12) + timedelta(minutes=11),
            completed_at=now - timedelta(days=12) + timedelta(minutes=19),
        )
        db.add_all([t_today_done, t_3d_cancelled, t_12d_done])
        db.add(
            ServiceLog(
                venue_id="venue-hub",
                counter_id="cnt-hub-1",
                token_id="ANA-001",
                service_code="GEN",
                priority="standard",
                queue_length_at_issue=3,
                active_counters_at_issue=2,
                sensor_occupancy_at_issue=22,
                actual_wait_min=4.0,
                service_duration_min=5.0,
                logged_at=now,
            )
        )
        db.commit()
    finally:
        db.close()

    # 1. Today filter: excludes 3-day and 12-day tokens
    today_res = test_client.get(
        "/api/v1/venues/venue-hub/analytics/dashboard?range_preset=today"
    )
    assert today_res.status_code == 200
    d_today = today_res.json()
    assert len(d_today["visitors_per_day"]) == 1
    assert d_today["completed_tokens"] >= 1
    assert d_today["average_wait_min"] > 0
    assert d_today["average_service_min"] > 0
    assert d_today["peak_hour_visitors"] >= 1
    assert len(d_today["counter_utilization"]) >= 1
    assert len(d_today["congestion_history"]) >= 1

    # 2. 7d filter: includes 3-day cancelled token, excludes 12-day token
    seven_res = test_client.get(
        "/api/v1/venues/venue-hub/analytics/dashboard?range_preset=7d"
    )
    assert seven_res.status_code == 200
    d_7 = seven_res.json()
    assert len(d_7["visitors_per_day"]) == 7
    assert d_7["total_visitors_in_range"] > d_today["total_visitors_in_range"]
    assert d_7["cancelled_tokens"] >= 1
    assert len(d_7["visitors_per_week"]) >= 1

    # 3. 30d filter: includes 12-day token too
    thirty_res = test_client.get(
        "/api/v1/venues/venue-hub/analytics/dashboard?range_preset=30d"
    )
    assert thirty_res.status_code == 200
    d_30 = thirty_res.json()
    assert len(d_30["visitors_per_day"]) == 30
    assert d_30["total_visitors_in_range"] >= d_7["total_visitors_in_range"] + 1

    # 4. Custom date range isolating the 12-days-ago token & invalid custom range validation (422)
    d12_str = (now - timedelta(days=12)).date().isoformat()
    custom_res = test_client.get(
        f"/api/v1/venues/venue-hub/analytics/dashboard?range_preset=custom&start_date={d12_str}&end_date={d12_str}"
    )
    assert custom_res.status_code == 200
    d_custom = custom_res.json()
    assert d_custom["total_visitors_in_range"] == 1
    assert d_custom["completed_tokens"] == 1
    assert d_custom["cancelled_tokens"] == 0
    assert d_custom["average_wait_min"] == 11.0
    assert d_custom["average_service_min"] == 8.0

    bad_custom = test_client.get(
        "/api/v1/venues/venue-hub/analytics/dashboard?range_preset=custom&start_date=2026-12-20&end_date=2026-12-10"
    )
    assert bad_custom.status_code == 422

    # 5. CSV Report Download contains real DB rows & metrics
    csv_res = test_client.get(
        "/api/v1/venues/venue-hub/analytics/export?range_preset=30d"
    )
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.headers["content-type"]
    assert "smartq-analytics-venue-hub-30d.csv" in csv_res.headers["content-disposition"]
    csv_text = csv_res.text
    assert "SmartQ Operational Analytics Report" in csv_text
    assert "ANA-001" in csv_text
    assert "ANA-002" in csv_text
    assert "ANA-003" in csv_text








