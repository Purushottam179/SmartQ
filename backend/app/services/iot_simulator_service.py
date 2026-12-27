import asyncio
from datetime import datetime
import random
from typing import Dict, List, Optional, Tuple

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.core.logging import logger
from app.db.database import SessionLocal
from app.models.sensor_event import SensorEvent, SensorEventLog
from app.models.venue import Venue
from app.schemas.telemetry import (
    IoTNodeResponse,
    ManualSensorActionRequest,
    SensorEventLogResponse,
    SensorSourceModeLiteral,
    SensorStatusLiteral,
    SimulatorConfigRequest,
    SimulatorStatusResponse,
    TelemetryIngestRequest,
)
from app.services.ws_manager import ws_manager
from app.utils.time_utils import ensure_utc, utc_now


class IoTSimulatorState:
    """In-process state for configurable virtual ESP32 + IR people-counting simulation."""

    def __init__(self) -> None:
        self.mode: SensorSourceModeLiteral = "simulation"
        self.running: bool = True
        self.interval_sec: float = 3.0
        self.active_venue_id: str = "venue-hub"
        self.total_simulated_events: int = 0
        self.last_tick_at: Optional[datetime] = None

    def to_response(self) -> SimulatorStatusResponse:
        return SimulatorStatusResponse(
            mode=self.mode,
            running=self.running,
            interval_sec=self.interval_sec,
            total_simulated_events=self.total_simulated_events,
            last_tick_at=self.last_tick_at,
        )


simulator_state = IoTSimulatorState()


def serialize_sensor_node(node: SensorEvent) -> IoTNodeResponse:
    return IoTNodeResponse(
        id=str(node.id),
        device_id=node.device_id,
        venue_id=node.venue_id,
        zone_name=node.zone_name,
        zone_id=node.zone_id,
        sensor_type=node.sensor_type,
        source_mode=node.source_mode,  # type: ignore[arg-type]
        status=node.status,  # type: ignore[arg-type]
        error_message=node.error_message,
        ir_in_count=node.ir_in_count,
        ir_out_count=node.ir_out_count,
        net_occupancy=node.net_occupancy,
        arrival_rate_per_5min=node.arrival_rate_5m,
        ultrasonic_distance_cm=node.ultrasonic_distance_cm,
        lane_occupied=node.lane_occupied,
        queue_density_pct=node.queue_density_pct,
        rssi_dbm=node.rssi_dbm,
        firmware_version=node.firmware_version,
        uptime_hours=node.uptime_hours,
        last_heartbeat=ensure_utc(node.recorded_at) or utc_now(),
    )


def serialize_sensor_log(log: SensorEventLog) -> SensorEventLogResponse:
    return SensorEventLogResponse(
        id=log.id,
        venue_id=log.venue_id,
        device_id=log.device_id,
        sensor_type=log.sensor_type,
        source_mode=log.source_mode,  # type: ignore[arg-type]
        event_type=log.event_type,
        status=log.status,  # type: ignore[arg-type]
        in_delta=log.in_delta,
        out_delta=log.out_delta,
        occupancy_after=log.occupancy_after,
        ultrasonic_distance_cm=log.ultrasonic_distance_cm,
        queue_density_pct=log.queue_density_pct,
        message=log.message,
        recorded_at=ensure_utc(log.recorded_at) or utc_now(),
    )


def list_venue_nodes(db: Session, venue_id: str) -> List[IoTNodeResponse]:
    nodes = (
        db.query(SensorEvent)
        .filter(SensorEvent.venue_id == venue_id)
        .order_by(SensorEvent.id.asc())
        .all()
    )
    return [serialize_sensor_node(n) for n in nodes]


def list_venue_sensor_logs(
    db: Session, venue_id: str, limit: int = 30
) -> List[SensorEventLogResponse]:
    logs = (
        db.query(SensorEventLog)
        .filter(SensorEventLog.venue_id == venue_id)
        .order_by(SensorEventLog.recorded_at.desc(), SensorEventLog.id.desc())
        .limit(limit)
        .all()
    )
    return [serialize_sensor_log(item) for item in logs]


def _append_sensor_log(
    db: Session,
    node: SensorEvent,
    event_type: str,
    in_delta: int,
    out_delta: int,
    message: Optional[str] = None,
) -> SensorEventLog:
    entry = SensorEventLog(
        venue_id=node.venue_id,
        device_id=node.device_id,
        sensor_type=node.sensor_type,
        source_mode=node.source_mode,
        event_type=event_type,
        status=node.status,
        in_delta=in_delta,
        out_delta=out_delta,
        occupancy_after=node.net_occupancy,
        ultrasonic_distance_cm=node.ultrasonic_distance_cm,
        queue_density_pct=node.queue_density_pct,
        message=message,
        recorded_at=node.recorded_at,
    )
    db.add(entry)
    db.flush()
    return entry


def process_telemetry_ingest(
    db: Session, payload: TelemetryIngestRequest
) -> Tuple[IoTNodeResponse, SensorEventLogResponse]:
    """Persist incoming ESP32 hardware or virtual simulator telemetry and log event."""
    venue = db.query(Venue).filter(Venue.code == payload.venue_code).first()
    if venue is None:
        raise HTTPException(status_code=404, detail=f"Venue code '{payload.venue_code}' not found.")

    node = db.query(SensorEvent).filter(SensorEvent.device_id == payload.device_id).first()
    now = ensure_utc(payload.timestamp) or utc_now()

    in_delta = max(0, payload.ir_in_delta)
    out_delta = max(0, payload.ir_out_delta)

    if node is None:
        initial_occ = (
            payload.net_occupancy
            if payload.net_occupancy is not None
            else max(0, in_delta - out_delta)
        )
        node = SensorEvent(
            venue_id=venue.id,
            device_id=payload.device_id,
            zone_id=payload.zone_id,
            zone_name=payload.zone_name or payload.zone_id.replace("-", " ").title(),
            sensor_type=payload.sensor_type,
            source_mode=payload.source_mode,
            status=payload.status,
            error_message=payload.error_message,
            ir_in_count=in_delta,
            ir_out_count=out_delta,
            net_occupancy=initial_occ,
            arrival_rate_5m=max(0, in_delta * 2),
            ultrasonic_distance_cm=payload.ultrasonic_distance_cm,
            lane_occupied=payload.lane_occupied,
            queue_density_pct=payload.queue_density_pct,
            rssi_dbm=payload.rssi_dbm,
            firmware_version=payload.firmware_version,
            uptime_hours=round(payload.uptime_sec / 3600.0, 2) if payload.uptime_sec else 0.1,
            recorded_at=now,
        )
        db.add(node)
    else:
        effective_out = min(out_delta, node.net_occupancy + in_delta)
        out_delta = effective_out
        node.ir_in_count += in_delta
        node.ir_out_count += effective_out
        if in_delta > 0 or out_delta > 0:
            node.net_occupancy = max(0, node.net_occupancy + in_delta - effective_out)

        node.sensor_type = payload.sensor_type
        node.source_mode = payload.source_mode
        node.status = payload.status
        node.error_message = payload.error_message

        # Update ultrasonic/density dynamically from occupancy when hardware uses IR-only mode
        if payload.ultrasonic_distance_cm == 80.0 and payload.queue_density_pct == 30:
            density, dist_cm, lane_occ = _compute_ultrasonic_from_occupancy(
                node.net_occupancy, max(20, venue.max_zone_capacity)
            )
            node.queue_density_pct = density
            node.ultrasonic_distance_cm = dist_cm
            node.lane_occupied = lane_occ
        else:
            node.ultrasonic_distance_cm = payload.ultrasonic_distance_cm
            node.lane_occupied = payload.lane_occupied
            node.queue_density_pct = payload.queue_density_pct

        node.rssi_dbm = payload.rssi_dbm
        node.firmware_version = payload.firmware_version
        if payload.uptime_sec is not None:
            node.uptime_hours = round(payload.uptime_sec / 3600.0, 2)
        node.arrival_rate_5m = max(1, min(60, node.arrival_rate_5m + in_delta - (1 if out_delta > 0 else 0)))
        node.recorded_at = now

    if payload.status == "Error":
        event_type = payload.event_type or "ERROR"
        msg = payload.error_message or "Sensor read timeout / IR beam obstruction"
    elif payload.status == "Offline":
        event_type = payload.event_type or "OFFLINE"
        msg = payload.error_message or "Device heartbeat missed"
    elif in_delta > 0 and out_delta > 0:
        event_type = "ENTRY_EXIT"
        msg = f"+{in_delta} entered, -{out_delta} exited"
    elif in_delta > 0:
        event_type = "ENTRY"
        msg = f"+{in_delta} visitor(s) entered waiting area"
    elif out_delta > 0:
        event_type = "EXIT"
        msg = f"-{out_delta} visitor(s) left waiting area"
    else:
        event_type = payload.event_type or "HEARTBEAT"
        msg = (
            "Sensor health recovered"
            if event_type == "HEALTH_RECOVERED"
            else "Periodic device heartbeat"
        )

    log_row = _append_sensor_log(db, node, event_type, in_delta, out_delta, msg)
    db.commit()
    db.refresh(node)
    db.refresh(log_row)

    return serialize_sensor_node(node), serialize_sensor_log(log_row)


def _compute_ultrasonic_from_occupancy(occupancy: int, max_capacity: int) -> Tuple[int, float, bool]:
    ratio = min(1.0, occupancy / max(1, max_capacity))
    density = int(min(98, max(10, round(ratio * 100))))
    distance_cm = round(max(14.0, min(160.0, 155.0 - density * 1.38)), 1)
    lane_occupied = distance_cm < 110.0
    return density, distance_cm, lane_occupied


def simulate_tick_for_venue(db: Session, venue_id: str) -> List[IoTNodeResponse]:
    """Generate one realistic IR entry/exit simulation tick for Online simulation nodes."""
    venue = db.query(Venue).filter(Venue.id == venue_id).first()
    if venue is None:
        return []

    nodes = (
        db.query(SensorEvent)
        .filter(
            SensorEvent.venue_id == venue_id,
            SensorEvent.source_mode == "simulation",
        )
        .order_by(SensorEvent.id.asc())
        .all()
    )
    if not nodes:
        return []

    now = utc_now()
    updated_any = False

    for node in nodes:
        if node.status != "Online":
            continue

        in_delta = random.choices([0, 1, 2, 3], weights=[0.25, 0.45, 0.22, 0.08])[0]
        max_possible_exit = node.net_occupancy + in_delta
        out_raw = random.choices([0, 1, 2], weights=[0.35, 0.45, 0.20])[0]
        out_delta = min(out_raw, max_possible_exit)

        node.ir_in_count += in_delta
        node.ir_out_count += out_delta
        node.net_occupancy = max(0, node.net_occupancy + in_delta - out_delta)

        density, dist_cm, lane_occ = _compute_ultrasonic_from_occupancy(
            node.net_occupancy, max(20, venue.max_zone_capacity // max(1, len(nodes)))
        )
        node.queue_density_pct = density
        node.ultrasonic_distance_cm = dist_cm
        node.lane_occupied = lane_occ
        node.arrival_rate_5m = max(1, min(40, node.arrival_rate_5m + in_delta - (1 if out_delta > 0 else 0)))
        node.recorded_at = now
        node.error_message = None

        if in_delta > 0 or out_delta > 0:
            evt = "ENTRY_EXIT" if (in_delta > 0 and out_delta > 0) else ("ENTRY" if in_delta > 0 else "EXIT")
            _append_sensor_log(
                db,
                node,
                evt,
                in_delta,
                out_delta,
                f"Simulated +{in_delta} entry / -{out_delta} exit (Occ: {node.net_occupancy})",
            )
            simulator_state.total_simulated_events += 1
            updated_any = True

    if updated_any:
        simulator_state.last_tick_at = now
        db.commit()
        for node in nodes:
            db.refresh(node)

    return [serialize_sensor_node(n) for n in nodes]


def apply_manual_sensor_action(
    db: Session, device_id: str, payload: ManualSensorActionRequest
) -> Tuple[IoTNodeResponse, SensorEventLogResponse]:
    """Apply a manual entry/exit/fault/offline/surge/reset action to a sensor node."""
    node = db.query(SensorEvent).filter(SensorEvent.device_id == device_id).first()
    if node is None:
        raise HTTPException(status_code=404, detail=f"Sensor device '{device_id}' not found.")

    venue = db.query(Venue).filter(Venue.id == node.venue_id).first()
    cap = venue.max_zone_capacity if venue else 60
    now = utc_now()

    in_delta = 0
    out_delta = 0
    event_type = "HEARTBEAT"
    message = "Updated sensor state"

    if payload.action == "entry":
        if node.status != "Online":
            raise HTTPException(
                status_code=409,
                detail=f"Device {device_id} is {node.status}. Set it Online before recording entries.",
            )
        in_delta = payload.count
        node.ir_in_count += in_delta
        node.net_occupancy += in_delta
        event_type = "ENTRY"
        message = f"+{in_delta} visitor(s) entered via IR gate"
    elif payload.action == "exit":
        if node.status != "Online":
            raise HTTPException(
                status_code=409,
                detail=f"Device {device_id} is {node.status}. Set it Online before recording exits.",
            )
        out_delta = min(payload.count, node.net_occupancy)
        node.ir_out_count += out_delta
        node.net_occupancy = max(0, node.net_occupancy - out_delta)
        event_type = "EXIT"
        message = f"-{out_delta} visitor(s) exited via IR gate"
    elif payload.action == "surge":
        node.status = "Online"
        node.error_message = None
        in_delta = max(12, payload.count)
        node.ir_in_count += in_delta
        node.net_occupancy += in_delta
        event_type = "SURGE"
        message = f"Crowd burst simulated (+{in_delta} entries)"
    elif payload.action == "reset":
        node.status = "Online"
        node.error_message = None
        node.net_occupancy = 16
        event_type = "RESET"
        message = "Reset sensor baseline to optimal occupancy"
    elif payload.action == "status":
        next_status: SensorStatusLiteral = payload.status or "Online"
        node.status = next_status
        if next_status == "Error":
            node.error_message = payload.error_message or "IR Beam Obstruction / Sensor Timeout"
            event_type = "ERROR"
            message = node.error_message
        elif next_status == "Offline":
            node.error_message = payload.error_message or "ESP32 Wi-Fi / MQTT connection lost"
            event_type = "OFFLINE"
            message = node.error_message
        else:
            node.error_message = None
            event_type = "ONLINE"
            message = "Sensor restored Online"

    density, dist_cm, lane_occ = _compute_ultrasonic_from_occupancy(node.net_occupancy, max(20, cap))
    node.queue_density_pct = density
    node.ultrasonic_distance_cm = dist_cm
    node.lane_occupied = lane_occ
    node.recorded_at = now

    log_row = _append_sensor_log(db, node, event_type, in_delta, out_delta, message)
    db.commit()
    db.refresh(node)
    db.refresh(log_row)

    return serialize_sensor_node(node), serialize_sensor_log(log_row)


def build_iot_ws_payload(db: Session, venue_id: str) -> Dict[str, object]:
    return {
        "event": "iot_telemetry",
        "venue_id": venue_id,
        "nodes": [n.model_dump(mode="json") for n in list_venue_nodes(db, venue_id)],
        "sensor_logs": [l.model_dump(mode="json") for l in list_venue_sensor_logs(db, venue_id, 25)],
        "simulator": simulator_state.to_response().model_dump(mode="json"),
    }


def update_simulator_config(
    db: Session, payload: SimulatorConfigRequest
) -> SimulatorStatusResponse:
    """Switch between Simulation Mode and Real Hardware Mode, or adjust tick interval."""
    simulator_state.active_venue_id = payload.venue_id
    if payload.mode is not None:
        simulator_state.mode = payload.mode
        if payload.mode == "hardware":
            simulator_state.running = False
    if payload.running is not None:
        simulator_state.running = payload.running if simulator_state.mode == "simulation" else False
    if payload.interval_sec is not None:
        simulator_state.interval_sec = payload.interval_sec

    # Reflect mode clearly on simulated nodes when switching modes
    if payload.mode is not None:
        nodes = (
            db.query(SensorEvent)
            .filter(SensorEvent.venue_id == payload.venue_id)
            .all()
        )
        for node in nodes:
            if not node.device_id.startswith("HW-"):
                node.source_mode = payload.mode
                node.firmware_version = (
                    "v2.4.1-esp32" if payload.mode == "hardware" else "v2.4.1-sim"
                )
        db.commit()

    return simulator_state.to_response()


async def run_iot_simulator_loop() -> None:
    """Background asyncio task generating simulated IR footfall events at configured intervals."""
    logger.info("SmartQ virtual IoT simulator loop initialized.")
    while True:
        try:
            await asyncio.sleep(max(1.0, simulator_state.interval_sec))
            if simulator_state.mode != "simulation" or not simulator_state.running:
                continue

            db = SessionLocal()
            try:
                venue_id = simulator_state.active_venue_id
                simulate_tick_for_venue(db, venue_id)
                ws_payload = build_iot_ws_payload(db, venue_id)
                await ws_manager.broadcast_event(venue_id, ws_payload)
            finally:
                db.close()
        except asyncio.CancelledError:
            logger.info("SmartQ virtual IoT simulator loop stopped.")
            break
        except Exception as exc:
            logger.warning("IoT simulator tick skipped: %s", exc)
