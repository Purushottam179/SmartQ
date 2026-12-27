from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.models.user import User
from app.schemas.optimization import (
    ApplyRecommendationRequest,
    ApplyRecommendationResponse,
    OptimizationReportResponse,
)
from app.services.auth_service import require_roles
from app.services.queue_service import build_venue_ws_payload
from app.services.routing_service import (
    apply_admin_recommendation,
    generate_optimization_report,
)
from app.services.ws_manager import ws_manager

router = APIRouter(tags=["Queue Optimization"])


@router.get(
    "/venues/{venue_id}/optimization",
    response_model=OptimizationReportResponse,
)
def get_venue_optimization_report(
    venue_id: str,
    _user: User = Depends(require_roles("super_admin", "queue_manager")),
    db: Session = Depends(get_db),
) -> OptimizationReportResponse:
    """
    Generate a read-only intelligent queue optimization analysis for a venue.

    Never mutates queue assignments or counter states automatically; all
    recommendations require explicit administrator confirmation via POST /apply.
    """
    return generate_optimization_report(db, venue_id)


@router.post(
    "/venues/{venue_id}/optimization/apply",
    response_model=ApplyRecommendationResponse,
)
async def confirm_and_apply_optimization(
    venue_id: str,
    payload: ApplyRecommendationRequest,
    _user: User = Depends(require_roles("super_admin", "queue_manager")),
    db: Session = Depends(get_db),
) -> ApplyRecommendationResponse:
    """
    Execute an administrator-confirmed optimization action and broadcast updated
    queue/counter state via WebSockets.
    """
    result = apply_admin_recommendation(db, venue_id, payload)
    if result.applied:
        ws_payload = build_venue_ws_payload(db, venue_id, event="queue_updated")
        await ws_manager.broadcast_event(venue_id, ws_payload)
    return result
