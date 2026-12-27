from typing import List, Optional

from fastapi import APIRouter, Body, Depends, Query, status
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.models.token import Token
from app.models.user import User
from app.schemas.token import (
    CallNextRequest,
    ServiceQueueSnapshot,
    TokenCreateRequest,
    TokenResponse,
    TokenStatusUpdateRequest,
    TokenUpdateRequest,
)
from app.services.auth_service import assert_token_operation_access, require_roles
from app.services.queue_service import (
    build_venue_ws_payload,
    call_next_in_service_queue,
    compute_queue_positions,
    create_token,
    get_service_queues_snapshot,
    get_token_by_identifier,
    list_tokens_for_venue,
    recall_token,
    serialize_counter,
    serialize_token,
    update_token_fields,
    update_token_status,
)
from app.services.ws_manager import ws_manager

router = APIRouter(tags=["Tokens & Queues"])


@router.post("/tokens", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
async def generate_token(
    payload: TokenCreateRequest, db: Session = Depends(get_db)
) -> TokenResponse:
    """Generate a unique digital queue token, store in SQLite, and broadcast over WebSocket."""
    created = create_token(db, payload)
    ws_payload = build_venue_ws_payload(db, created.venue_id, event="token_created", token=created)
    await ws_manager.broadcast_event(created.venue_id, ws_payload)
    return created


@router.get("/tokens", response_model=List[TokenResponse])
def list_tokens(
    venue_id: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    service_category: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    _user: User = Depends(require_roles("super_admin", "queue_manager", "counter_operator")),
    db: Session = Depends(get_db),
) -> List[TokenResponse]:
    """List queue tokens with live per-category queue_position and estimated wait time."""
    return list_tokens_for_venue(
        db=db,
        venue_id=venue_id,
        status_filter=status_filter,
        service_filter=service_category,
        search=search,
    )


@router.get("/venues/{venue_id}/tokens", response_model=List[TokenResponse])
def list_venue_tokens(
    venue_id: str,
    status_filter: Optional[str] = Query(default=None, alias="status"),
    service_category: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    _user: User = Depends(require_roles("super_admin", "queue_manager", "counter_operator")),
    db: Session = Depends(get_db),
) -> List[TokenResponse]:
    """List queue tokens scoped to a specific venue."""
    return list_tokens_for_venue(
        db=db,
        venue_id=venue_id,
        status_filter=status_filter,
        service_filter=service_category,
        search=search,
    )


@router.get("/venues/{venue_id}/queues", response_model=List[ServiceQueueSnapshot])
def get_venue_category_queues(
    venue_id: str, db: Session = Depends(get_db)
) -> List[ServiceQueueSnapshot]:
    """Return independent queue snapshots for each service category."""
    return get_service_queues_snapshot(db, venue_id)


@router.post("/venues/{venue_id}/queues/{service_category}/call-next", response_model=TokenResponse)
async def call_next_in_category_queue(
    venue_id: str,
    service_category: str,
    payload: Optional[CallNextRequest] = Body(default=None),
    _manager: User = Depends(require_roles("super_admin", "queue_manager")),
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Call next Waiting token from a specific service category queue and broadcast via WS."""
    counter, called_tok = call_next_in_service_queue(
        db=db,
        venue_id=venue_id,
        service_category=service_category,
        counter_id=payload.counter_id if payload else None,
    )
    ws_payload = build_venue_ws_payload(
        db,
        venue_id,
        event="token_called",
        token=called_tok,
        counter=serialize_counter(counter),
    )
    await ws_manager.broadcast_event(venue_id, ws_payload)
    return called_tok


@router.get("/tokens/{token_identifier}", response_model=TokenResponse)
def get_token(token_identifier: str, db: Session = Depends(get_db)) -> TokenResponse:
    """Retrieve a single token by numeric ID or string Token ID (e.g. GEN-101)."""
    token = get_token_by_identifier(db, token_identifier)
    venue_tokens = db.query(Token).filter(Token.venue_id == token.venue_id).all()
    positions = compute_queue_positions(venue_tokens)
    return serialize_token(token, positions)


@router.post("/tokens/{token_identifier}/recall", response_model=TokenResponse)
async def recall_existing_token(
    token_identifier: str,
    current_user: User = Depends(
        require_roles("super_admin", "queue_manager", "counter_operator")
    ),
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Recall a Called or Serving token and broadcast announcement to all clients."""
    assert_token_operation_access(db, current_user, token_identifier)
    recalled = recall_token(db, token_identifier)
    ws_payload = build_venue_ws_payload(
        db, recalled.venue_id, event="token_recalled", token=recalled
    )
    await ws_manager.broadcast_event(recalled.venue_id, ws_payload)
    return recalled


@router.post("/tokens/{token_identifier}/complete", response_model=TokenResponse)
async def complete_existing_token(
    token_identifier: str,
    current_user: User = Depends(
        require_roles("super_admin", "queue_manager", "counter_operator")
    ),
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Mark a token as Completed and update queue positions + displays via WebSocket."""
    assert_token_operation_access(db, current_user, token_identifier)
    completed = update_token_status(
        db, token_identifier, TokenStatusUpdateRequest(status="Completed")
    )
    ws_payload = build_venue_ws_payload(
        db, completed.venue_id, event="token_completed", token=completed
    )
    await ws_manager.broadcast_event(completed.venue_id, ws_payload)
    return completed


@router.post("/tokens/{token_identifier}/skip", response_model=TokenResponse)
async def skip_existing_token(
    token_identifier: str,
    current_user: User = Depends(
        require_roles("super_admin", "queue_manager", "counter_operator")
    ),
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Mark a token as Skipped, free assigned counter, and broadcast updated positions."""
    assert_token_operation_access(db, current_user, token_identifier)
    skipped = update_token_status(
        db, token_identifier, TokenStatusUpdateRequest(status="Skipped")
    )
    ws_payload = build_venue_ws_payload(
        db, skipped.venue_id, event="token_skipped", token=skipped
    )
    await ws_manager.broadcast_event(skipped.venue_id, ws_payload)
    return skipped


@router.patch("/tokens/{token_identifier}/status", response_model=TokenResponse)
async def transition_token_status(
    token_identifier: str,
    payload: TokenStatusUpdateRequest,
    current_user: User = Depends(
        require_roles("super_admin", "queue_manager", "counter_operator")
    ),
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Update token status (Waiting, Called, Serving, Completed, Skipped, Cancelled) and broadcast."""
    assert_token_operation_access(db, current_user, token_identifier)
    updated = update_token_status(db, token_identifier, payload)
    event_map = {
        "Called": "token_called",
        "Serving": "token_serving",
        "Completed": "token_completed",
        "Skipped": "token_skipped",
        "Cancelled": "token_cancelled",
        "Waiting": "queue_updated",
    }
    ws_payload = build_venue_ws_payload(
        db,
        updated.venue_id,
        event=event_map.get(updated.status, "queue_updated"),
        token=updated,
    )
    await ws_manager.broadcast_event(updated.venue_id, ws_payload)
    return updated


@router.post("/tokens/{token_identifier}/cancel", response_model=TokenResponse)
async def cancel_token(
    token_identifier: str,
    _manager: User = Depends(require_roles("super_admin", "queue_manager")),
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Cancel a token, update remaining queue positions, and broadcast via WebSocket."""
    cancelled = update_token_status(
        db, token_identifier, TokenStatusUpdateRequest(status="Cancelled")
    )
    ws_payload = build_venue_ws_payload(
        db, cancelled.venue_id, event="token_cancelled", token=cancelled
    )
    await ws_manager.broadcast_event(cancelled.venue_id, ws_payload)
    return cancelled


@router.patch("/tokens/{token_identifier}", response_model=TokenResponse)
async def edit_token(
    token_identifier: str,
    payload: TokenUpdateRequest,
    _manager: User = Depends(require_roles("super_admin", "queue_manager")),
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Update token priority, operational notes, or service routing and broadcast."""
    updated = update_token_fields(db, token_identifier, payload)
    ws_payload = build_venue_ws_payload(db, updated.venue_id, event="queue_updated", token=updated)
    await ws_manager.broadcast_event(updated.venue_id, ws_payload)
    return updated
