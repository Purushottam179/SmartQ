from datetime import datetime, timezone
from sqlalchemy import DateTime, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base


class Venue(Base):
    """Configured service venue (Multi-Service Hub, Hospital, Bank, Railway, Govt)."""

    __tablename__ = "venues"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    code: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    short_name: Mapped[str] = mapped_column(String(80), nullable=False)
    domain: Mapped[str] = mapped_column(String(32), nullable=False, default="government")
    location: Mapped[str] = mapped_column(String(160), nullable=False)
    sla_wait_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=15)
    max_zone_capacity: Mapped[int] = mapped_column(Integer, nullable=False, default=80)
    total_visitors_today: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    yesterday_visitors: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    services_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    settings_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    counters = relationship("Counter", back_populates="venue", cascade="all, delete-orphan")
    tokens = relationship("Token", back_populates="venue", cascade="all, delete-orphan")
    sensor_events = relationship(
        "SensorEvent", back_populates="venue", cascade="all, delete-orphan"
    )
