from contextlib import contextmanager
from typing import Iterator

from fastapi import APIRouter, HTTPException, Query, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session

from app.db.database import SessionLocal, get_db
from app.services.notification_service import get_token_tracking_snapshot
from app.services.queue_service import build_venue_ws_payload
from app.services.ws_manager import ws_manager

router = APIRouter(tags=["WebSockets"])


@contextmanager
def _short_ws_db_session(websocket: WebSocket) -> Iterator[Session]:
    """Open a short-lived DB session respecting dependency_overrides (e.g., pytest)."""
    override = websocket.app.dependency_overrides.get(get_db)
    if override is not None:
        gen = override()
        db = next(gen)
        try:
            yield db
        finally:
            try:
                next(gen)
            except StopIteration:
                pass
    else:
        db = SessionLocal()
        try:
            yield db
        finally:
            db.close()


@router.websocket("/ws/queue")
async def queue_updates_ws(
    websocket: WebSocket,
    venue_id: str = Query(default="venue-hub"),
) -> None:
    """Real-time WebSocket stream pushing queue state updates to dashboards & displays."""
    await ws_manager.connect(websocket, venue_id)
    try:
        with _short_ws_db_session(websocket) as db:
            initial_payload = build_venue_ws_payload(db, venue_id, event="queue_synced")
            await websocket.send_json(initial_payload)
    except Exception:
        ws_manager.disconnect(websocket, venue_id)
        return

    try:
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket, venue_id)
    except Exception:
        ws_manager.disconnect(websocket, venue_id)


@router.websocket("/ws/track/{token_identifier}")
async def track_token_ws(
    websocket: WebSocket,
    token_identifier: str,
) -> None:
    """Dedicated real-time WebSocket stream pushing live status & notifications for a single token."""
    venue_id = None
    canonical_token_id = None

    try:
        with _short_ws_db_session(websocket) as db:
            snapshot = get_token_tracking_snapshot(db, token_identifier)
            venue_id = snapshot.venue_id
            canonical_token_id = snapshot.token.token_id
            initial_payload = snapshot.model_dump(mode="json")
    except HTTPException as exc:
        await websocket.accept()
        await websocket.send_json({"event": "token_not_found", "detail": exc.detail})
        await websocket.close(code=1008)
        return

    assert venue_id is not None and canonical_token_id is not None
    await ws_manager.connect_token(websocket, venue_id, canonical_token_id)

    try:
        await websocket.send_json(
            {
                "event": "tracking_synced",
                **initial_payload,
            }
        )
    except Exception:
        ws_manager.disconnect_token(websocket, venue_id, canonical_token_id)
        return

    try:
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        ws_manager.disconnect_token(websocket, venue_id, canonical_token_id)
    except Exception:
        ws_manager.disconnect_token(websocket, venue_id, canonical_token_id)
