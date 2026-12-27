import json
from typing import List, Optional
from uuid import uuid4

from fastapi import APIRouter, Body, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.models.counter import Counter
from app.models.user import User
from app.models.venue import Venue
from app.schemas.counter import (
    CounterCreateRequest,
    CounterResponse,
    CounterStatusUpdateRequest,
)
from app.schemas.token import CallNextRequest, TokenResponse
from app.services.auth_service import assert_counter_access, require_roles
from app.services.queue_service import (
    build_venue_ws_payload,
    call_next_token_for_counter,
    complete_counter_current_token,
    recall_counter_token,
    resolve_service_meta,
    serialize_counter,
    skip_counter_current_token,
)
from app.services.ws_manager import ws_manager
from app.utils.time_utils import utc_now

router = APIRouter(tags=["Counters"])


@router.get("/venues/{venue_id}/counters", response_model=List[CounterResponse])
def list_counters_for_venue(
    venue_id: str, db: Session = Depends(get_db)
) -> List[CounterResponse]:
    """List counters assigned to a venue."""
    counters = (
        db.query(Counter)
        .filter(Counter.venue_id == venue_id)
        .order_by(Counter.code.asc())
        .all()
    )
    return [serialize_counter(c) for c in counters]


@router.post("/counters", response_model=CounterResponse, status_code=status.HTTP_201_CREATED)
async def create_counter(
    payload: CounterCreateRequest,
    _manager: User = Depends(require_roles("super_admin", "queue_manager")),
    db: Session = Depends(get_db),
) -> CounterResponse:
    """Provision a new service counter for a venue and broadcast via WebSocket."""
    venue = db.query(Venue).filter(Venue.id == payload.venue_id).first()
    if venue is None:
        raise HTTPException(status_code=404, detail="Venue not found.")

    normalized_code = payload.code.strip().upper()
    existing_cnt = (
        db.query(Counter)
        .filter(Counter.venue_id == venue.id, Counter.code == normalized_code)
        .first()
    )
    if existing_cnt is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Counter code '{normalized_code}' already exists in {venue.short_name}.",
        )

    normalized_codes = [resolve_service_meta(item)["code"] for item in payload.service_types]
    initials = (
        "".join(part[0].upper() for part in payload.operator_name.split() if part)[:2]
        or "OP"
    )

    counter = Counter(
        id=f"cnt-{uuid4().hex[:8]}",
        venue_id=venue.id,
        code=payload.code.strip().upper(),
        name=payload.name.strip(),
        operator_name=payload.operator_name.strip(),
        operator_initials=initials,
        service_types_json=json.dumps(normalized_codes),
        status="online",
        served_today=0,
        avg_handle_min=5.5,
        efficiency_pct=95,
        active_since=utc_now(),
    )
    db.add(counter)
    db.commit()
    db.refresh(counter)
    counter_resp = serialize_counter(counter)
    ws_payload = build_venue_ws_payload(
        db, venue.id, event="counter_updated", counter=counter_resp
    )
    await ws_manager.broadcast_event(venue.id, ws_payload)
    return counter_resp


@router.patch("/counters/{counter_id}/status", response_model=CounterResponse)
async def update_counter_status(
    counter_id: str,
    payload: CounterStatusUpdateRequest,
    current_user: User = Depends(
        require_roles("super_admin", "queue_manager", "counter_operator")
    ),
    db: Session = Depends(get_db),
) -> CounterResponse:
    """Toggle counter availability (assigned counter only for Counter Operators)."""
    counter = assert_counter_access(db, current_user, counter_id)
    counter.status = payload.status
    db.commit()
    db.refresh(counter)
    counter_resp = serialize_counter(counter)
    ws_payload = build_venue_ws_payload(
        db, counter.venue_id, event="counter_updated", counter=counter_resp
    )
    await ws_manager.broadcast_event(counter.venue_id, ws_payload)
    return counter_resp


@router.post("/counters/{counter_id}/call-next", response_model=TokenResponse)
async def call_next(
    counter_id: str,
    payload: Optional[CallNextRequest] = Body(default=None),
    current_user: User = Depends(
        require_roles("super_admin", "queue_manager", "counter_operator")
    ),
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Call the next Waiting token for this counter and broadcast via WebSocket."""
    assert_counter_access(db, current_user, counter_id)
    counter, token_resp = call_next_token_for_counter(
        db, counter_id, service_category=payload.service_category if payload else None
    )
    ws_payload = build_venue_ws_payload(
        db,
        counter.venue_id,
        event="token_called",
        token=token_resp,
        counter=serialize_counter(counter),
    )
    await ws_manager.broadcast_event(counter.venue_id, ws_payload)
    return token_resp


@router.post("/counters/{counter_id}/recall", response_model=TokenResponse)
async def recall_at_counter(
    counter_id: str,
    current_user: User = Depends(
        require_roles("super_admin", "queue_manager", "counter_operator")
    ),
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Recall the currently active token at this counter and broadcast via WebSocket."""
    assert_counter_access(db, current_user, counter_id)
    token_resp = recall_counter_token(db, counter_id)
    counter = db.query(Counter).filter(Counter.id == counter_id).one()
    ws_payload = build_venue_ws_payload(
        db,
        counter.venue_id,
        event="token_recalled",
        token=token_resp,
        counter=serialize_counter(counter),
    )
    await ws_manager.broadcast_event(counter.venue_id, ws_payload)
    return token_resp


@router.post("/counters/{counter_id}/complete", response_model=CounterResponse)
async def complete_current(
    counter_id: str,
    current_user: User = Depends(
        require_roles("super_admin", "queue_manager", "counter_operator")
    ),
    db: Session = Depends(get_db),
) -> CounterResponse:
    """Complete the active token at this counter and broadcast via WebSocket."""
    assert_counter_access(db, current_user, counter_id)
    counter, token_resp = complete_counter_current_token(db, counter_id)
    counter_resp = serialize_counter(counter)
    ws_payload = build_venue_ws_payload(
        db,
        counter.venue_id,
        event="token_completed",
        token=token_resp,
        counter=counter_resp,
    )
    await ws_manager.broadcast_event(counter.venue_id, ws_payload)
    return counter_resp


@router.post("/counters/{counter_id}/skip", response_model=CounterResponse)
async def skip_current(
    counter_id: str,
    current_user: User = Depends(
        require_roles("super_admin", "queue_manager", "counter_operator")
    ),
    db: Session = Depends(get_db),
) -> CounterResponse:
    """Skip the active token at this counter, free the desk, and broadcast via WebSocket."""
    assert_counter_access(db, current_user, counter_id)
    counter, token_resp = skip_counter_current_token(db, counter_id)
    counter_resp = serialize_counter(counter)
    ws_payload = build_venue_ws_payload(
        db,
        counter.venue_id,
        event="token_skipped",
        token=token_resp,
        counter=counter_resp,
    )
    await ws_manager.broadcast_event(counter.venue_id, ws_payload)
    return counter_resp
