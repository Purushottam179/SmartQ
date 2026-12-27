from datetime import datetime
import math
from typing import Any, Dict, Literal, Optional

from pydantic import BaseModel, Field, field_validator


SensorStatusLiteral = Literal["Online", "Offline", "Error"]
SensorSourceModeLiteral = Literal["simulation", "hardware"]


class IoTNodeResponse(BaseModel):
    id: str
    device_id: str
    venue_id: str
    zone_name: str
    zone_id: str
    sensor_type: str
    source_mode: SensorSourceModeLiteral
    status: SensorStatusLiteral
    error_message: Optional[str] = None
    ir_in_count: int
    ir_out_count: int
    net_occupancy: int
    arrival_rate_per_5min: int
    ultrasonic_distance_cm: float
    lane_occupied: bool
    queue_density_pct: int
    rssi_dbm: int
    firmware_version: str
    uptime_hours: float
    last_heartbeat: datetime


class SensorEventLogResponse(BaseModel):
    id: int
    venue_id: str
    device_id: str
    sensor_type: str
    source_mode: SensorSourceModeLiteral
    event_type: str
    status: SensorStatusLiteral
    in_delta: int
    out_delta: int
    occupancy_after: int
    ultrasonic_distance_cm: float
    queue_density_pct: int
    message: Optional[str] = None
    recorded_at: datetime


class TelemetryIngestRequest(BaseModel):
    device_id: str = Field(min_length=2, max_length=64)
    venue_code: str = Field(min_length=2, max_length=64)
    zone_id: str = Field(min_length=1, max_length=64)
    zone_name: Optional[str] = None
    sensor_type: str = "ESP32 + Dual IR Obstacle"
    source_mode: SensorSourceModeLiteral = "hardware"
    event_type: Optional[str] = None
    status: SensorStatusLiteral = "Online"
    error_message: Optional[str] = None
    ir_in_delta: int = Field(default=0, ge=0, le=500)
    ir_out_delta: int = Field(default=0, ge=0, le=500)
    net_occupancy: Optional[int] = Field(default=None, ge=0, le=5000)
    ultrasonic_distance_cm: float = Field(default=80.0, ge=2.0, le=400.0)
    lane_occupied: bool = False
    queue_density_pct: int = Field(default=30, ge=0, le=100)
    rssi_dbm: int = Field(default=-55, ge=-120, le=0)
    uptime_sec: Optional[int] = Field(default=None, ge=0)
    firmware_version: str = "v2.5.0-esp32"
    timestamp: Optional[datetime] = None

    @field_validator("device_id", "venue_code", "zone_id")
    @classmethod
    def ensure_non_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Identifier field must not be blank.")
        return cleaned

    @field_validator("ultrasonic_distance_cm")
    @classmethod
    def ensure_finite_distance(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("ultrasonic_distance_cm must be a finite number.")
        return value


class MqttIncomingMessageSchema(BaseModel):
    """Strict Pydantic validation contract for incoming ESP32 MQTT messages."""

    device_id: str = Field(min_length=2, max_length=64)
    venue_code: Optional[str] = Field(default=None, max_length=64)
    zone_id: Optional[str] = Field(default=None, max_length=64)
    zone_name: Optional[str] = Field(default=None, max_length=120)
    sensor_type: str = Field(default="ESP32 + Dual IR Obstacle", max_length=80)
    source_mode: SensorSourceModeLiteral = "hardware"
    event_type: Literal[
        "ENTRY",
        "EXIT",
        "ENTRY_EXIT",
        "HEARTBEAT",
        "STATUS",
        "ERROR",
        "HEALTH_RECOVERED",
        "TELEMETRY",
    ] = "TELEMETRY"
    status: SensorStatusLiteral = "Online"
    error_message: Optional[str] = Field(default=None, max_length=240)
    ir_in_delta: int = Field(default=0, ge=0, le=500)
    ir_out_delta: int = Field(default=0, ge=0, le=500)
    net_occupancy: Optional[int] = Field(default=None, ge=0)
    ir: Optional[Dict[str, Any]] = None
    ultrasonic: Optional[Dict[str, Any]] = None
    sensor_health: Optional[Dict[str, Any]] = None
    rssi_dbm: int = Field(default=-55, ge=-120, le=0)
    free_heap_bytes: Optional[int] = Field(default=None, ge=0)
    uptime_sec: Optional[int] = Field(default=None, ge=0)
    firmware_version: str = Field(default="v2.5.0-esp32", max_length=32)
    timestamp: Optional[datetime] = None

    @field_validator("device_id")
    @classmethod
    def clean_device_id(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("device_id must not be blank")
        return cleaned


class MqttBridgeStatusResponse(BaseModel):
    enabled: bool
    connected: bool
    broker_host: str
    broker_port: int
    subscribed_topic: str
    messages_received: int
    validation_errors: int
    last_message_at: Optional[datetime] = None
    last_error: Optional[str] = None


class SimulatorConfigRequest(BaseModel):
    venue_id: str = "venue-hub"
    mode: Optional[SensorSourceModeLiteral] = None
    running: Optional[bool] = None
    interval_sec: Optional[float] = Field(default=None, ge=1.0, le=60.0)


class SimulatorStatusResponse(BaseModel):
    mode: SensorSourceModeLiteral
    running: bool
    interval_sec: float
    total_simulated_events: int
    last_tick_at: Optional[datetime] = None


class ManualSensorActionRequest(BaseModel):
    action: Literal["entry", "exit", "status", "surge", "reset"]
    count: int = Field(default=1, ge=1, le=50)
    status: Optional[SensorStatusLiteral] = None
    error_message: Optional[str] = None
