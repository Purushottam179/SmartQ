from datetime import datetime, timezone
from typing import Optional
from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base


class Token(Base):
    """Digital queue token persisted in SQLite with a strictly unique token_id."""

    __tablename__ = "tokens"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    token_id: Mapped[str] = mapped_column(String(32), unique=True, index=True, nullable=False)
    venue_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("venues.id", ondelete="CASCADE"), index=True, nullable=False
    )
    counter_id: Mapped[Optional[str]] = mapped_column(
        String(64), ForeignKey("counters.id", ondelete="SET NULL"), nullable=True
    )
    counter_code: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)

    visitor_name: Mapped[str] = mapped_column(String(120), nullable=False)
    phone_masked: Mapped[str] = mapped_column(String(64), nullable=False, default="Walk-in / Kiosk")
    service_category: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    service_code: Mapped[str] = mapped_column(String(16), index=True, nullable=False)
    priority: Mapped[str] = mapped_column(String(20), nullable=False, default="standard")
    status: Mapped[str] = mapped_column(String(20), index=True, nullable=False, default="Waiting")
    source: Mapped[str] = mapped_column(String(24), nullable=False, default="kiosk")
    stage: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    total_stages: Mapped[int] = mapped_column(Integer, nullable=False, default=1)

    estimated_wait_min: Mapped[float] = mapped_column(Float, nullable=False, default=5.0)
    actual_wait_min: Mapped[Optional[float]] = mapped_column(Float, nullable=True)

    recall_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    last_recalled_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        index=True,
        nullable=False,
    )
    called_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    venue = relationship("Venue", back_populates="tokens")
