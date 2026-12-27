from datetime import datetime, timezone
from typing import Optional
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base


class SensorEvent(Base):
    """ESP32 IR footfall and HC-SR04 ultrasonic occupancy telemetry node state."""

    __tablename__ = "sensor_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    venue_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("venues.id", ondelete="CASCADE"), index=True, nullable=False
    )
    device_id: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    zone_id: Mapped[str] = mapped_column(String(64), nullable=False)
    zone_name: Mapped[str] = mapped_column(String(120), nullable=False)
    sensor_type: Mapped[str] = mapped_column(
        String(80), nullable=False, default="ESP32 + Dual IR + Ultrasonic"
    )
    source_mode: Mapped[str] = mapped_column(String(20), nullable=False, default="simulation")
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="Online")
    error_message: Mapped[Optional[str]] = mapped_column(String(240), nullable=True)

    ir_in_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    ir_out_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    net_occupancy: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    arrival_rate_5m: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    ultrasonic_distance_cm: Mapped[float] = mapped_column(Float, nullable=False, default=80.0)
    lane_occupied: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    queue_density_pct: Mapped[int] = mapped_column(Integer, nullable=False, default=30)
    rssi_dbm: Mapped[int] = mapped_column(Integer, nullable=False, default=-55)
    firmware_version: Mapped[str] = mapped_column(String(32), nullable=False, default="v2.4.1-sim")
    uptime_hours: Mapped[float] = mapped_column(Float, nullable=False, default=24.0)
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    venue = relationship("Venue", back_populates="sensor_events")


class SensorEventLog(Base):
    """Historical log of individual IR entry/exit, fault, and status events."""

    __tablename__ = "sensor_event_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    venue_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("venues.id", ondelete="CASCADE"), index=True, nullable=False
    )
    device_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    sensor_type: Mapped[str] = mapped_column(String(80), nullable=False)
    source_mode: Mapped[str] = mapped_column(String(20), nullable=False, default="simulation")
    event_type: Mapped[str] = mapped_column(String(32), nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="Online")
    in_delta: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    out_delta: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    occupancy_after: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    ultrasonic_distance_cm: Mapped[float] = mapped_column(Float, nullable=False, default=80.0)
    queue_density_pct: Mapped[int] = mapped_column(Integer, nullable=False, default=30)
    message: Mapped[Optional[str]] = mapped_column(String(240), nullable=True)
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        index=True,
        nullable=False,
    )
