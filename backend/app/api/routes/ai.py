from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.models.user import User
from app.schemas.ai import (
    AIChatResponse,
    AIOperationsInsightRequest,
    AIStatusResponse,
    AIVisitorSupportRequest,
)
from app.services.ai_service import (
    generate_operations_insights,
    generate_visitor_support_reply,
    get_ai_integration_status,
)
from app.services.auth_service import require_roles

router = APIRouter(tags=["AI Copilot & Visitor Support"])


@router.get("/ai/status", response_model=AIStatusResponse)
def read_ai_status() -> AIStatusResponse:
    """Return non-secret Gemini API integration status."""
    return get_ai_integration_status()


@router.post("/venues/{venue_id}/ai/insights", response_model=AIChatResponse)
async def ask_operations_insights(
    venue_id: str,
    payload: AIOperationsInsightRequest,
    _user: User = Depends(require_roles("super_admin", "queue_manager")),
    db: Session = Depends(get_db),
) -> AIChatResponse:
    """Super Admin / Queue Manager: natural-language operational queue insights."""
    return await generate_operations_insights(
        db,
        venue_id=venue_id,
        question=payload.question,
        focus=payload.focus,
        history=payload.history,
    )


@router.post("/venues/{venue_id}/ai/visitor-support", response_model=AIChatResponse)
async def ask_visitor_support(
    venue_id: str,
    payload: AIVisitorSupportRequest,
    db: Session = Depends(get_db),
) -> AIChatResponse:
    """Public visitor support concierge grounded in safe venue & optional token status."""
    return await generate_visitor_support_reply(
        db,
        venue_id=venue_id,
        question=payload.question,
        token_id=payload.token_id,
        history=payload.history,
    )
