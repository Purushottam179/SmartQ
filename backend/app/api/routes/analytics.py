from collections import Counter as PyCounter
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.models.token import Token
from app.models.user import User
from app.models.venue import Venue
from app.schemas.analytics import (
    AnalyticsDashboardResponse,
    AnalyticsRangeLiteral,
    AnalyticsSummaryResponse,
)
from app.services.analytics_service import (
    build_analytics_dashboard,
    generate_analytics_csv_report,
)
from app.services.auth_service import require_roles

router = APIRouter(tags=["Analytics"])


@router.get("/venues/{venue_id}/analytics/summary", response_model=AnalyticsSummaryResponse)
def get_venue_analytics_summary(
    venue_id: str,
    _user: User = Depends(require_roles("super_admin", "queue_manager")),
    db: Session = Depends(get_db),
) -> AnalyticsSummaryResponse:
    """Compute live database summary counts by status and service category."""
    venue = db.query(Venue).filter(Venue.id == venue_id).first()
    if venue is None:
        raise HTTPException(status_code=404, detail="Venue not found.")

    tokens = db.query(Token).filter(Token.venue_id == venue_id).all()
    status_counts = PyCounter(t.status for t in tokens)
    category_counts = PyCounter(t.service_category for t in tokens)

    waiting_tokens = [t for t in tokens if t.status == "Waiting"]
    avg_wait = (
        round(sum(t.estimated_wait_min for t in waiting_tokens) / len(waiting_tokens), 1)
        if waiting_tokens
        else 0.0
    )

    return AnalyticsSummaryResponse(
        venue_id=venue_id,
        total_visitors_today=venue.total_visitors_today,
        waiting_count=status_counts.get("Waiting", 0),
        serving_count=status_counts.get("Serving", 0) + status_counts.get("Called", 0),
        completed_count=status_counts.get("Completed", 0),
        cancelled_count=status_counts.get("Cancelled", 0),
        average_wait_min=avg_wait,
        status_breakdown=dict(status_counts),
        category_breakdown=dict(category_counts),
    )


@router.get("/venues/{venue_id}/analytics/dashboard", response_model=AnalyticsDashboardResponse)
def get_venue_analytics_dashboard(
    venue_id: str,
    range_preset: AnalyticsRangeLiteral = Query(default="7d"),
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
    _user: User = Depends(require_roles("super_admin", "queue_manager")),
    db: Session = Depends(get_db),
) -> AnalyticsDashboardResponse:
    """Return comprehensive database-driven analytics for today, 7d, 30d, or custom dates."""
    return build_analytics_dashboard(
        db=db,
        venue_id=venue_id,
        range_preset=range_preset,
        start_date=start_date,
        end_date=end_date,
    )


@router.get("/venues/{venue_id}/analytics/export")
def export_venue_analytics_csv(
    venue_id: str,
    range_preset: AnalyticsRangeLiteral = Query(default="7d"),
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
    _user: User = Depends(require_roles("super_admin", "queue_manager")),
    db: Session = Depends(get_db),
) -> Response:
    """Export real database analytics KPIs, timeseries, and token ledger as CSV."""
    csv_body = generate_analytics_csv_report(
        db=db,
        venue_id=venue_id,
        range_preset=range_preset,
        start_date=start_date,
        end_date=end_date,
    )
    filename = f"smartq-analytics-{venue_id}-{range_preset}.csv"
    return Response(
        content=csv_body,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
