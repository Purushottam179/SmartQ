from datetime import datetime, timezone
from typing import Optional
from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base


class Counter(Base):
    """Service counter desk handling one or more service categories."""

    __tablename__ = "counters"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    venue_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("venues.id", ondelete="CASCADE"), index=True, nullable=False
    )
    code: Mapped[str] = mapped_column(String(32), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    operator_name: Mapped[str] = mapped_column(String(120), nullable=False)
    operator_initials: Mapped[str] = mapped_column(String(8), nullable=False)
    service_types_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="online")
    current_token_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    current_token_number: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    served_today: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    avg_handle_min: Mapped[float] = mapped_column(Float, nullable=False, default=5.5)
    efficiency_pct: Mapped[int] = mapped_column(Integer, nullable=False, default=94)
    active_since: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    venue = relationship("Venue", back_populates="counters")
