from typing import List

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.models.sensor_event import SensorEvent
from app.models.user import User
from app.schemas.telemetry import (
    IoTNodeResponse,
    ManualSensorActionRequest,
    MqttBridgeStatusResponse,
    SensorEventLogResponse,
    SimulatorConfigRequest,
    SimulatorStatusResponse,
    TelemetryIngestRequest,
)
from app.services.auth_service import require_iot_ingest_or_admin, require_roles
from app.services.iot_simulator_service import (
    apply_manual_sensor_action,
    build_iot_ws_payload,
    list_venue_nodes,
    list_venue_sensor_logs,
    process_telemetry_ingest,
    simulate_tick_for_venue,
    simulator_state,
    update_simulator_config,
)
from app.services.mqtt_service import mqtt_bridge
from app.services.ws_manager import ws_manager

router = APIRouter(tags=["IoT Telemetry & Simulator"])


@router.get("/iot/mqtt/status", response_model=MqttBridgeStatusResponse)
def get_mqtt_bridge_status(
    _user: User = Depends(require_roles("super_admin", "queue_manager")),
) -> MqttBridgeStatusResponse:
    """Return live status and counters of the backend MQTT subscriber bridge."""
    return mqtt_bridge.status_snapshot()


@router.get("/venues/{venue_id}/iot/status", response_model=List[IoTNodeResponse])
def get_venue_iot_status(
    venue_id: str,
    _user: User = Depends(require_roles("super_admin", "queue_manager")),
    db: Session = Depends(get_db),
) -> List[IoTNodeResponse]:
    """Return latest sensor telemetry snapshots for a venue."""
    return list_venue_nodes(db, venue_id)


@router.get("/venues/{venue_id}/iot/logs", response_model=List[SensorEventLogResponse])
def get_venue_iot_logs(
    venue_id: str,
    limit: int = Query(default=30, ge=1, le=100),
    _user: User = Depends(require_roles("super_admin", "queue_manager")),
    db: Session = Depends(get_db),
) -> List[SensorEventLogResponse]:
    """Return recent persisted IR entry/exit and status events for a venue."""
    return list_venue_sensor_logs(db, venue_id, limit=limit)


@router.post("/iot/telemetry", response_model=IoTNodeResponse)
async def ingest_telemetry(
    payload: TelemetryIngestRequest,
    _auth: None = Depends(require_iot_ingest_or_admin),
    db: Session = Depends(get_db),
) -> IoTNodeResponse:
    """Ingest ESP32 hardware or external simulator telemetry and broadcast via WebSocket."""
    node_resp, _log = process_telemetry_ingest(db, payload)
    ws_payload = build_iot_ws_payload(db, node_resp.venue_id)
    await ws_manager.broadcast_event(node_resp.venue_id, ws_payload)
    return node_resp


@router.get("/iot/simulator", response_model=SimulatorStatusResponse)
def get_simulator_status(
    _user: User = Depends(require_roles("super_admin", "queue_manager")),
) -> SimulatorStatusResponse:
    """Return current virtual IoT simulator configuration & mode."""
    return simulator_state.to_response()


@router.post("/iot/simulator/config", response_model=SimulatorStatusResponse)
async def configure_simulator(
    payload: SimulatorConfigRequest,
    _admin: User = Depends(require_roles("super_admin")),
    db: Session = Depends(get_db),
) -> SimulatorStatusResponse:
    """Super Admin only: switch simulation vs hardware mode or configure interval."""
    updated = update_simulator_config(db, payload)
    ws_payload = build_iot_ws_payload(db, payload.venue_id)
    await ws_manager.broadcast_event(payload.venue_id, ws_payload)
    return updated


@router.post("/iot/simulator/tick", response_model=List[IoTNodeResponse])
async def trigger_simulator_tick(
    venue_id: str = Query(default="venue-hub"),
    _admin: User = Depends(require_roles("super_admin")),
    db: Session = Depends(get_db),
) -> List[IoTNodeResponse]:
    """Super Admin only: manually trigger one simulated entry/exit tick."""
    nodes = simulate_tick_for_venue(db, venue_id)
    ws_payload = build_iot_ws_payload(db, venue_id)
    await ws_manager.broadcast_event(venue_id, ws_payload)
    return nodes


@router.post("/iot/devices/{device_id}/action", response_model=IoTNodeResponse)
async def trigger_manual_sensor_action(
    device_id: str,
    payload: ManualSensorActionRequest,
    _admin: User = Depends(require_roles("super_admin")),
    db: Session = Depends(get_db),
) -> IoTNodeResponse:
    """Simulate +Entry, -Exit, Surge, Reset, or Online/Offline/Error status on a sensor."""
    node_resp, _log = apply_manual_sensor_action(db, device_id, payload)
    ws_payload = build_iot_ws_payload(db, node_resp.venue_id)
    await ws_manager.broadcast_event(node_resp.venue_id, ws_payload)
    return node_resp
