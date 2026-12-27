from collections import defaultdict
from contextlib import contextmanager
import json
import threading
from typing import Any, Dict, Iterator, List, Optional, Tuple

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.counter import Counter
from app.models.sensor_event import SensorEvent
from app.models.service_log import ServiceLog
from app.models.token import Token
from app.models.venue import Venue
from app.schemas.counter import CounterResponse
from app.schemas.token import (
    SERVICE_CATEGORY_CATALOG,
    SERVICE_CODE_TO_NAME,
    ServiceQueueSnapshot,
    TokenCreateRequest,
    TokenResponse,
    TokenStatusLiteral,
    TokenStatusUpdateRequest,
    TokenUpdateRequest,
)
from app.utils.time_utils import ensure_utc, utc_now


PRIORITY_RANK: Dict[str, int] = {
    "emergency": 3,
    "priority": 2,
    "standard": 1,
}

_LOCK_REGISTRY_GUARD = threading.Lock()
_VENUE_LOCKS: Dict[str, threading.RLock] = {}


def _get_venue_lock(venue_id: str) -> threading.RLock:
    with _LOCK_REGISTRY_GUARD:
        lock = _VENUE_LOCKS.get(venue_id)
        if lock is None:
            lock = threading.RLock()
            _VENUE_LOCKS[venue_id] = lock
        return lock


@contextmanager
def venue_transaction(db: Session, venue_id: str) -> Iterator[None]:
    """Serialize queue mutations per venue and wrap SQLite writes in an atomic transaction."""
    lock = _get_venue_lock(venue_id)
    with lock:
        is_sqlite = db.bind is not None and db.bind.dialect.name == "sqlite"
        if db.in_transaction():
            db.rollback()
        if is_sqlite:
            db.execute(text("BEGIN IMMEDIATE"))
        try:
            yield
            db.commit()
        except Exception:
            db.rollback()
            raise


def resolve_service_meta(service_input: str) -> dict:
    """Resolve either full service category name or short service code."""
    cleaned = service_input.strip()
    if cleaned in SERVICE_CATEGORY_CATALOG:
        return SERVICE_CATEGORY_CATALOG[cleaned]

    upper = cleaned.upper()
    if upper in SERVICE_CODE_TO_NAME:
        return SERVICE_CATEGORY_CATALOG[SERVICE_CODE_TO_NAME[upper]]

    for name, meta in SERVICE_CATEGORY_CATALOG.items():
        if name.lower() == cleaned.lower():
            return meta

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=(
            f"Unsupported service category '{service_input}'. "
            f"Supported categories: {', '.join(SERVICE_CATEGORY_CATALOG.keys())}"
        ),
    )


def _next_token_id_for_prefix(db: Session, prefix: str, offset: int = 0) -> str:
    """Compute the next sequential unique token ID for a service prefix (e.g., GEN-102)."""
    existing_ids = db.query(Token.token_id).filter(Token.token_id.like(f"{prefix}-%")).all()
    max_num = 100
    for (tok_id,) in existing_ids:
        tail = tok_id.rsplit("-", 1)[-1]
        if tail.isdigit():
            max_num = max(max_num, int(tail))
    return f"{prefix}-{max_num + 1 + offset:03d}"


def compute_queue_positions(tokens: List[Token]) -> Dict[int, int]:
    """Compute independent 1-based queue positions per (venue_id, service_code) queue."""
    buckets: Dict[Tuple[str, str], List[Token]] = defaultdict(list)
    for tok in tokens:
        if tok.status == "Waiting":
            buckets[(tok.venue_id, tok.service_code)].append(tok)

    positions: Dict[int, int] = {}
    for bucket_tokens in buckets.values():
        bucket_tokens.sort(
            key=lambda t: (
                -PRIORITY_RANK.get(t.priority, 1),
                ensure_utc(t.created_at) or utc_now(),
                t.id,
            )
        )
        for idx, tok in enumerate(bucket_tokens):
            positions[tok.id] = idx + 1
    return positions


def _capable_online_counter_count(db: Session, venue_id: str, service_code: str) -> int:
    counters = db.query(Counter).filter(Counter.venue_id == venue_id).all()
    capable_online = 0
    for cnt in counters:
        try:
            supported = json.loads(cnt.service_types_json)
        except json.JSONDecodeError:
            supported = []
        if cnt.status == "online" and service_code in supported:
            capable_online += 1
    return capable_online


def estimate_wait_time(
    db: Session,
    venue_id: str,
    service_meta: dict,
    priority: str,
    queue_pos_for_service: int,
) -> float:
    """Estimate waiting time using the backend ML / baseline prediction service."""
    from app.services.ml_inference_service import predict_wait_for_venue

    pred = predict_wait_for_venue(
        db=db,
        venue_id=venue_id,
        service_category=service_meta["code"],
        priority=priority,
        current_queue_length=max(0, queue_pos_for_service - 1),
    )
    return float(pred.predicted_wait_min)


def _recalculate_service_queue_waits(db: Session, venue_id: str, service_code: str) -> None:
    """Recalculate estimated wait time for all Waiting tokens in one service category queue."""
    service_meta = resolve_service_meta(service_code)
    waiting = (
        db.query(Token)
        .filter(
            Token.venue_id == venue_id,
            Token.service_code == service_code,
            Token.status == "Waiting",
        )
        .all()
    )
    waiting.sort(
        key=lambda t: (
            -PRIORITY_RANK.get(t.priority, 1),
            ensure_utc(t.created_at) or utc_now(),
            t.id,
        )
    )
    for idx, tok in enumerate(waiting, start=1):
        tok.estimated_wait_min = estimate_wait_time(
            db=db,
            venue_id=venue_id,
            service_meta=service_meta,
            priority=tok.priority,
            queue_pos_for_service=idx,
        )


def serialize_token(token: Token, positions: Dict[int, int]) -> TokenResponse:
    """Convert Token ORM instance to TokenResponse with live queue_position."""
    return TokenResponse(
        id=token.id,
        token_id=token.token_id,
        venue_id=token.venue_id,
        counter_id=token.counter_id,
        counter_code=token.counter_code,
        visitor_name=token.visitor_name,
        phone_masked=token.phone_masked,
        service_category=token.service_category,
        service_code=token.service_code,
        priority=token.priority,  # type: ignore[arg-type]
        status=token.status,  # type: ignore[arg-type]
        source=token.source,  # type: ignore[arg-type]
        stage=token.stage,
        total_stages=token.total_stages,
        queue_position=positions.get(token.id, 0),
        estimated_wait_min=token.estimated_wait_min,
        actual_wait_min=token.actual_wait_min,
        recall_count=token.recall_count,
        last_recalled_at=ensure_utc(token.last_recalled_at),
        created_at=ensure_utc(token.created_at) or utc_now(),
        called_at=ensure_utc(token.called_at),
        completed_at=ensure_utc(token.completed_at),
        notes=token.notes,
    )


def serialize_counter(counter: Counter) -> CounterResponse:
    try:
        service_types = json.loads(counter.service_types_json)
    except json.JSONDecodeError:
        service_types = []

    return CounterResponse(
        id=counter.id,
        venue_id=counter.venue_id,
        code=counter.code,
        name=counter.name,
        operator_name=counter.operator_name,
        operator_initials=counter.operator_initials,
        service_types=service_types,
        status=counter.status,  # type: ignore[arg-type]
        current_token_id=counter.current_token_id,
        current_token_number=counter.current_token_number,
        served_today=counter.served_today,
        avg_handle_min=counter.avg_handle_min,
        efficiency_pct=counter.efficiency_pct,
        active_since=ensure_utc(counter.active_since) or utc_now(),
    )


def list_tokens_for_venue(
    db: Session,
    venue_id: Optional[str] = None,
    status_filter: Optional[str] = None,
    service_filter: Optional[str] = None,
    search: Optional[str] = None,
) -> List[TokenResponse]:
    """List persisted tokens with per-category queue positions."""
    query = db.query(Token)
    if venue_id:
        query = query.filter(Token.venue_id == venue_id)

    all_tokens = query.order_by(Token.created_at.desc(), Token.id.desc()).all()
    positions = compute_queue_positions(all_tokens)

    results: List[TokenResponse] = []
    search_lower = search.strip().lower() if search else None

    for tok in all_tokens:
        if status_filter and status_filter.lower() != "all":
            if tok.status.lower() != status_filter.lower():
                continue
        if service_filter and service_filter.lower() != "all":
            if (
                tok.service_code.lower() != service_filter.lower()
                and tok.service_category.lower() != service_filter.lower()
            ):
                continue
        if search_lower:
            if (
                search_lower not in tok.token_id.lower()
                and search_lower not in tok.visitor_name.lower()
                and search_lower not in tok.phone_masked.lower()
            ):
                continue
        results.append(serialize_token(tok, positions))

    return results


def get_service_queues_snapshot(db: Session, venue_id: str) -> List[ServiceQueueSnapshot]:
    """Return independent queue state for every service category in a venue."""
    venue = db.query(Venue).filter(Venue.id == venue_id).first()
    if venue is None:
        raise HTTPException(status_code=404, detail=f"Venue '{venue_id}' not found.")

    venue_tokens = db.query(Token).filter(Token.venue_id == venue_id).all()
    positions = compute_queue_positions(venue_tokens)

    snapshots: List[ServiceQueueSnapshot] = []
    for svc_name, meta in SERVICE_CATEGORY_CATALOG.items():
        code = meta["code"]
        svc_tokens = [t for t in venue_tokens if t.service_code == code]
        waiting = [t for t in svc_tokens if t.status == "Waiting"]
        waiting.sort(key=lambda t: positions.get(t.id, 9999))

        serving = [t for t in svc_tokens if t.status in ("Serving", "Called")]
        serving.sort(
            key=lambda t: ensure_utc(t.called_at) or ensure_utc(t.created_at) or utc_now(),
            reverse=True,
        )

        active_cnt = _capable_online_counter_count(db, venue_id, code)
        avg_wait = (
            round(sum(t.estimated_wait_min for t in waiting) / len(waiting), 1)
            if waiting
            else float(meta["avg_service_min"])
        )

        snapshots.append(
            ServiceQueueSnapshot(
                service_code=code,
                service_category=svc_name,
                waiting_count=len(waiting),
                active_counters_count=active_cnt,
                average_wait_min=avg_wait,
                currently_serving=[serialize_token(t, positions) for t in serving],
                waiting_tokens=[serialize_token(t, positions) for t in waiting],
            )
        )

    return snapshots


def build_venue_ws_payload(
    db: Session,
    venue_id: str,
    event: str,
    token: Optional[TokenResponse] = None,
    counter: Optional[CounterResponse] = None,
) -> Dict[str, Any]:
    """Build synchronized WebSocket broadcast payload from committed database state."""
    from app.services.notification_service import sync_venue_notifications

    venue = db.query(Venue).filter(Venue.id == venue_id).first()
    tokens_resp = list_tokens_for_venue(db, venue_id=venue_id)
    notifications_resp = sync_venue_notifications(db, venue_id, tokens_resp)
    counters_orm = (
        db.query(Counter).filter(Counter.venue_id == venue_id).order_by(Counter.code.asc()).all()
    )
    counters_resp = [serialize_counter(c) for c in counters_orm]
    queues_resp = get_service_queues_snapshot(db, venue_id)
    currently_serving = [t for t in tokens_resp if t.status in ("Serving", "Called")]

    return {
        "event": event,
        "venue_id": venue_id,
        "total_visitors_today": venue.total_visitors_today if venue else 0,
        "token": token.model_dump(mode="json") if token else None,
        "counter": counter.model_dump(mode="json") if counter else None,
        "tokens": [t.model_dump(mode="json") for t in tokens_resp],
        "counters": [c.model_dump(mode="json") for c in counters_resp],
        "queues": [q.model_dump(mode="json") for q in queues_resp],
        "currently_serving": [t.model_dump(mode="json") for t in currently_serving],
        "notifications": [n.model_dump(mode="json") for n in notifications_resp],
    }


def create_token(db: Session, payload: TokenCreateRequest) -> TokenResponse:
    """Create a unique queue token inside a DB transaction and recalculate queue waits."""
    service_meta = resolve_service_meta(payload.service_category)
    priority = payload.priority or service_meta["default_priority"]
    if service_meta["name"] == "Priority Services" and priority == "standard":
        priority = "priority"

    with venue_transaction(db, payload.venue_id):
        venue = db.query(Venue).filter(Venue.id == payload.venue_id).first()
        if venue is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Venue '{payload.venue_id}' not found.",
            )

        if payload.token_id:
            existing = db.query(Token).filter(Token.token_id == payload.token_id).first()
            if existing is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Duplicate token ID '{payload.token_id}' already exists.",
                )

        candidate_token_id = payload.token_id or _next_token_id_for_prefix(
            db, service_meta["prefix"]
        )

        token = Token(
            token_id=candidate_token_id,
            venue_id=venue.id,
            visitor_name=payload.visitor_name,
            phone_masked=payload.phone_masked or "Walk-in / Kiosk",
            service_category=service_meta["name"],
            service_code=service_meta["code"],
            priority=priority,
            status="Waiting",
            source=payload.source,
            stage=1,
            total_stages=int(service_meta["stages"]),
            estimated_wait_min=float(service_meta["avg_service_min"]),
            created_at=utc_now(),
            notes=payload.notes,
        )
        try:
            db.add(token)
            db.flush()
        except IntegrityError as exc:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Duplicate token ID '{candidate_token_id}' already exists.",
            ) from exc

        venue.total_visitors_today += 1
        _recalculate_service_queue_waits(db, venue.id, service_meta["code"])
        db.flush()
        created_id = token.id

    fresh_tokens = db.query(Token).filter(Token.venue_id == payload.venue_id).all()
    positions = compute_queue_positions(fresh_tokens)
    created_tok = db.query(Token).filter(Token.id == created_id).one()
    return serialize_token(created_tok, positions)


def get_token_by_identifier(db: Session, identifier: str) -> Token:
    """Lookup token by numeric id or string token_id (e.g. GEN-101)."""
    cleaned = identifier.strip()
    token: Optional[Token] = None
    if cleaned.isdigit():
        token = db.query(Token).filter(Token.id == int(cleaned)).first()
    if token is None:
        token = db.query(Token).filter(Token.token_id == cleaned.upper()).first()
    if token is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Token '{cleaned}' not found.",
        )
    return token


def _clear_counter_if_linked(db: Session, token_id: int, increment_served: bool = False) -> None:
    linked_counters = db.query(Counter).filter(Counter.current_token_id == token_id).all()
    for cnt in linked_counters:
        cnt.current_token_id = None
        cnt.current_token_number = None
        if increment_served:
            cnt.served_today += 1


def _assert_counter_can_call(db: Session, counter: Counter) -> None:
    if counter.status != "online":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Counter {counter.code} is {counter.status}. Set it online before calling.",
        )
    if counter.current_token_id is not None:
        active_tok = db.query(Token).filter(Token.id == counter.current_token_id).first()
        if active_tok and active_tok.status in ("Called", "Serving"):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Counter {counter.code} already has active token {active_tok.token_id} "
                    f"({active_tok.status}). Complete or skip it before calling the next token."
                ),
            )
        # Clean stale counter pointer if token was already closed externally
        counter.current_token_id = None
        counter.current_token_number = None


def call_next_token_for_counter(
    db: Session, counter_id: str, service_category: Optional[str] = None
) -> Tuple[Counter, TokenResponse]:
    """Transactionally call the next Waiting token for a counter (optionally scoped to one category)."""
    lookup = db.query(Counter).filter(Counter.id == counter_id).first()
    if lookup is None:
        raise HTTPException(status_code=404, detail=f"Counter '{counter_id}' not found.")

    venue_id = lookup.venue_id
    target_service_code: Optional[str] = None
    if service_category:
        target_service_code = resolve_service_meta(service_category)["code"]

    with venue_transaction(db, venue_id):
        counter = db.query(Counter).filter(Counter.id == counter_id).one()
        _assert_counter_can_call(db, counter)

        try:
            supported_services = set(json.loads(counter.service_types_json))
        except json.JSONDecodeError:
            supported_services = set()

        if target_service_code and target_service_code not in supported_services:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Counter {counter.code} does not support '{service_category}'. "
                    f"Supported: {', '.join(sorted(supported_services))}"
                ),
            )

        allowed_codes = {target_service_code} if target_service_code else supported_services
        waiting_tokens = (
            db.query(Token)
            .filter(
                Token.venue_id == counter.venue_id,
                Token.status == "Waiting",
                Token.service_code.in_(allowed_codes),
            )
            .all()
        )
        if not waiting_tokens:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"No waiting tokens in {', '.join(sorted(allowed_codes))} queue.",
            )

        waiting_tokens.sort(
            key=lambda t: (
                -PRIORITY_RANK.get(t.priority, 1),
                ensure_utc(t.created_at) or utc_now(),
                t.id,
            )
        )
        next_tok = waiting_tokens[0]
        if next_tok.status != "Waiting":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Token {next_tok.token_id} was already claimed.",
            )

        now = utc_now()
        created_utc = ensure_utc(next_tok.created_at) or now
        next_tok.status = "Called"
        next_tok.counter_id = counter.id
        next_tok.counter_code = counter.code
        next_tok.called_at = now
        next_tok.actual_wait_min = round(max(0.2, (now - created_utc).total_seconds() / 60.0), 1)

        counter.current_token_id = next_tok.id
        counter.current_token_number = next_tok.token_id

        _recalculate_service_queue_waits(db, venue_id, next_tok.service_code)
        db.flush()
        called_tok_id = next_tok.id

    fresh_counter = db.query(Counter).filter(Counter.id == counter_id).one()
    fresh_tokens = db.query(Token).filter(Token.venue_id == venue_id).all()
    positions = compute_queue_positions(fresh_tokens)
    called_tok = db.query(Token).filter(Token.id == called_tok_id).one()
    return fresh_counter, serialize_token(called_tok, positions)


def call_next_in_service_queue(
    db: Session,
    venue_id: str,
    service_category: str,
    counter_id: Optional[str] = None,
) -> Tuple[Counter, TokenResponse]:
    """Call next Waiting token from a specific service category queue using an idle online counter."""
    meta = resolve_service_meta(service_category)
    service_code = meta["code"]

    if counter_id:
        return call_next_token_for_counter(db, counter_id, service_category=meta["name"])

    venue_counters = (
        db.query(Counter)
        .filter(Counter.venue_id == venue_id, Counter.status == "online")
        .order_by(Counter.code.asc())
        .all()
    )
    eligible_counters: List[Counter] = []
    for cnt in venue_counters:
        try:
            supported = set(json.loads(cnt.service_types_json))
        except json.JSONDecodeError:
            supported = set()
        if service_code in supported:
            eligible_counters.append(cnt)

    if not eligible_counters:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"No online counters are configured for {meta['name']}.",
        )

    idle_counter = next((c for c in eligible_counters if c.current_token_id is None), None)
    if idle_counter is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"All online counters for {meta['name']} are currently busy. "
                "Complete or skip an active token before calling the next."
            ),
        )

    return call_next_token_for_counter(db, idle_counter.id, service_category=meta["name"])


def recall_token(db: Session, identifier: str) -> TokenResponse:
    """Recall a Called or Serving token inside a DB transaction and increment recall_count."""
    lookup = get_token_by_identifier(db, identifier)
    with venue_transaction(db, lookup.venue_id):
        token = get_token_by_identifier(db, identifier)
        if token.status not in ("Called", "Serving"):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Cannot recall token {token.token_id} in '{token.status}' status. "
                    "Only Called or Serving tokens can be recalled."
                ),
            )
        token.recall_count += 1
        token.last_recalled_at = utc_now()
        db.flush()
        tok_id = token.id
        venue_id = token.venue_id

    fresh_tokens = db.query(Token).filter(Token.venue_id == venue_id).all()
    positions = compute_queue_positions(fresh_tokens)
    tok = db.query(Token).filter(Token.id == tok_id).one()
    return serialize_token(tok, positions)


def recall_counter_token(db: Session, counter_id: str) -> TokenResponse:
    """Recall the active Called/Serving token assigned to a specific counter."""
    counter = db.query(Counter).filter(Counter.id == counter_id).first()
    if counter is None:
        raise HTTPException(status_code=404, detail=f"Counter '{counter_id}' not found.")
    if not counter.current_token_id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Counter {counter.code} has no active token to recall.",
        )
    return recall_token(db, str(counter.current_token_id))


def update_token_status(
    db: Session, identifier: str, payload: TokenStatusUpdateRequest
) -> TokenResponse:
    """Transactionally transition token status and update counter + category queue positions."""
    lookup = get_token_by_identifier(db, identifier)
    venue_id = lookup.venue_id
    new_status: TokenStatusLiteral = payload.status

    with venue_transaction(db, venue_id):
        token = get_token_by_identifier(db, identifier)
        now = utc_now()

        if payload.notes is not None:
            token.notes = payload.notes.strip() or None

        if new_status in ("Called", "Serving"):
            if token.status in ("Completed", "Skipped", "Cancelled"):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Token {token.token_id} is already {token.status} and cannot be called.",
                )
            if new_status == "Called" and token.status == "Called" and not payload.counter_id:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Token {token.token_id} is already Called. Use Recall to re-announce.",
                )

            if payload.counter_id:
                counter = db.query(Counter).filter(Counter.id == payload.counter_id).first()
                if counter is None:
                    raise HTTPException(status_code=404, detail="Counter not found.")
                if (
                    counter.current_token_id is not None
                    and counter.current_token_id != token.id
                ):
                    _assert_counter_can_call(db, counter)
                token.counter_id = counter.id
                token.counter_code = counter.code
                counter.current_token_id = token.id
                counter.current_token_number = token.token_id

            if new_status == "Serving" and not token.counter_id and not payload.counter_id:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Token {token.token_id} must be assigned to a counter before Serving.",
                )

            if token.called_at is None:
                token.called_at = now
            created_utc = ensure_utc(token.created_at) or now
            if token.actual_wait_min is None:
                token.actual_wait_min = round(
                    max(0.2, (now - created_utc).total_seconds() / 60.0), 1
                )
            token.status = new_status

        elif new_status == "Completed":
            if token.status in ("Completed", "Skipped", "Cancelled"):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Token {token.token_id} is already {token.status}.",
                )
            if new_status == "Serving" and not token.counter_id and not payload.counter_id:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Token {token.token_id} must be assigned to a counter before Serving.",
                )

            if token.called_at is None:
                token.called_at = now
            token.completed_at = now
            created_utc = ensure_utc(token.created_at) or now
            called_utc = ensure_utc(token.called_at) or now
            if token.actual_wait_min is None:
                token.actual_wait_min = round(
                    max(0.2, (called_utc - created_utc).total_seconds() / 60.0), 1
                )
            service_dur = round(max(0.5, (now - called_utc).total_seconds() / 60.0), 1)
            token.status = "Completed"

            _clear_counter_if_linked(db, token.id, increment_served=True)

            waiting_count = (
                db.query(Token)
                .filter(
                    Token.venue_id == token.venue_id,
                    Token.service_code == token.service_code,
                    Token.status == "Waiting",
                )
                .count()
            )
            online_counters = max(
                1, _capable_online_counter_count(db, token.venue_id, token.service_code)
            )
            sensors = db.query(SensorEvent).filter(SensorEvent.venue_id == token.venue_id).all()
            sensor_occ = sum(max(0, s.net_occupancy) for s in sensors)
            db.add(
                ServiceLog(
                    venue_id=token.venue_id,
                    counter_id=token.counter_id or "manual",
                    token_id=token.token_id,
                    service_code=token.service_code,
                    priority=token.priority,
                    queue_length_at_issue=waiting_count,
                    active_counters_at_issue=online_counters,
                    sensor_occupancy_at_issue=sensor_occ,
                    actual_wait_min=token.actual_wait_min,
                    service_duration_min=service_dur,
                    logged_at=now,
                )
            )

        elif new_status in ("Skipped", "Cancelled"):
            if token.status in ("Completed", "Skipped", "Cancelled"):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Token {token.token_id} is already {token.status}.",
                )
            token.status = new_status
            _clear_counter_if_linked(db, token.id, increment_served=False)

        elif new_status == "Waiting":
            token.status = "Waiting"
            _clear_counter_if_linked(db, token.id, increment_served=False)
            token.counter_id = None
            token.counter_code = None
            token.called_at = None
            token.completed_at = None

        _recalculate_service_queue_waits(db, venue_id, token.service_code)
        db.flush()
        updated_id = token.id

    fresh_tokens = db.query(Token).filter(Token.venue_id == venue_id).all()
    positions = compute_queue_positions(fresh_tokens)
    updated_tok = db.query(Token).filter(Token.id == updated_id).one()
    return serialize_token(updated_tok, positions)


def update_token_fields(db: Session, identifier: str, payload: TokenUpdateRequest) -> TokenResponse:
    """Transactionally update token priority, operational notes, or transfer service category."""
    lookup = get_token_by_identifier(db, identifier)
    venue_id = lookup.venue_id

    with venue_transaction(db, venue_id):
        token = get_token_by_identifier(db, identifier)
        old_service_code = token.service_code

        if payload.priority is not None:
            token.priority = payload.priority
        if payload.notes is not None:
            token.notes = payload.notes.strip() or None
        if payload.service_category is not None:
            if token.status in ("Completed", "Skipped", "Cancelled"):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Cannot transfer token {token.token_id} in '{token.status}' status.",
                )
            meta = resolve_service_meta(payload.service_category)
            token.service_category = meta["name"]
            token.service_code = meta["code"]
            token.status = "Waiting"
            _clear_counter_if_linked(db, token.id, increment_served=True)
            token.counter_id = None
            token.counter_code = None
            token.stage = min(max(token.total_stages, int(meta["stages"])), token.stage + 1)

        if payload.stage is not None:
            token.stage = payload.stage

        _recalculate_service_queue_waits(db, venue_id, old_service_code)
        if token.service_code != old_service_code:
            _recalculate_service_queue_waits(db, venue_id, token.service_code)
        db.flush()
        updated_id = token.id

    fresh_tokens = db.query(Token).filter(Token.venue_id == venue_id).all()
    positions = compute_queue_positions(fresh_tokens)
    updated_tok = db.query(Token).filter(Token.id == updated_id).one()
    return serialize_token(updated_tok, positions)


def complete_counter_current_token(db: Session, counter_id: str) -> Tuple[Counter, Optional[TokenResponse]]:
    """Mark the token currently assigned to this counter as Completed."""
    counter = db.query(Counter).filter(Counter.id == counter_id).first()
    if counter is None:
        raise HTTPException(status_code=404, detail=f"Counter '{counter_id}' not found.")
    if not counter.current_token_id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Counter {counter.code} has no active token to complete.",
        )

    tok_resp = update_token_status(
        db,
        str(counter.current_token_id),
        TokenStatusUpdateRequest(status="Completed"),
    )
    fresh_counter = db.query(Counter).filter(Counter.id == counter_id).one()
    return fresh_counter, tok_resp


def skip_counter_current_token(db: Session, counter_id: str) -> Tuple[Counter, Optional[TokenResponse]]:
    """Skip the token currently assigned to this counter and free the counter."""
    counter = db.query(Counter).filter(Counter.id == counter_id).first()
    if counter is None:
        raise HTTPException(status_code=404, detail=f"Counter '{counter_id}' not found.")
    if not counter.current_token_id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Counter {counter.code} has no active token to skip.",
        )

    tok_resp = update_token_status(
        db,
        str(counter.current_token_id),
        TokenStatusUpdateRequest(status="Skipped"),
    )
    fresh_counter = db.query(Counter).filter(Counter.id == counter_id).one()
    return fresh_counter, tok_resp
