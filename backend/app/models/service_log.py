from datetime import datetime, timezone
from sqlalchemy import DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.database import Base


class ServiceLog(Base):
    """Historical service completion record used for analytics and Scikit-learn training."""

    __tablename__ = "service_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    venue_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("venues.id", ondelete="CASCADE"), index=True, nullable=False
    )
    counter_id: Mapped[str] = mapped_column(String(64), nullable=False)
    token_id: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    service_code: Mapped[str] = mapped_column(String(16), nullable=False)
    priority: Mapped[str] = mapped_column(String(20), nullable=False)
    queue_length_at_issue: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    active_counters_at_issue: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    sensor_occupancy_at_issue: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    actual_wait_min: Mapped[float] = mapped_column(Float, nullable=False, default=5.0)
    service_duration_min: Mapped[float] = mapped_column(Float, nullable=False, default=5.0)
    logged_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
