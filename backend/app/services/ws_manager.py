from collections import defaultdict
from datetime import datetime, timezone
from typing import Any, Dict, Set, Tuple

from fastapi import WebSocket

from app.core.config import settings
from app.core.logging import logger


class QueueWebSocketManager:
    """Manages connected WebSocket clients subscribed to venue queues or per-token tracking."""

    def __init__(self) -> None:
        self._connections_by_venue: Dict[str, Set[WebSocket]] = defaultdict(set)
        self._token_connections_by_venue: Dict[str, Set[Tuple[WebSocket, str]]] = defaultdict(
            set
        )

    async def connect(self, websocket: WebSocket, venue_id: str = "*") -> None:
        await websocket.accept()
        self._connections_by_venue[venue_id].add(websocket)
        logger.info("WebSocket client connected (venue=%s)", venue_id)

    def disconnect(self, websocket: WebSocket, venue_id: str = "*") -> None:
        self._connections_by_venue[venue_id].discard(websocket)
        if not self._connections_by_venue[venue_id]:
            self._connections_by_venue.pop(venue_id, None)

    async def connect_token(
        self, websocket: WebSocket, venue_id: str, token_id: str
    ) -> None:
        await websocket.accept()
        self._token_connections_by_venue[venue_id].add((websocket, token_id))
        logger.info("Token tracker WS connected (venue=%s, token=%s)", venue_id, token_id)

    def disconnect_token(
        self, websocket: WebSocket, venue_id: str, token_id: str
    ) -> None:
        bucket = self._token_connections_by_venue.get(venue_id)
        if bucket is not None:
            bucket.discard((websocket, token_id))
            if not bucket:
                self._token_connections_by_venue.pop(venue_id, None)

    async def broadcast_event(self, venue_id: str, payload: Dict[str, Any]) -> None:
        """Push queue state update to venue subscribers and per-token visitor trackers."""
        now_iso = datetime.now(timezone.utc).isoformat()
        message = {
            **payload,
            "venue_id": venue_id,
            "timestamp": now_iso,
        }
        targets = list(self._connections_by_venue.get(venue_id, set())) + list(
            self._connections_by_venue.get("*", set())
        )
        stale: list[tuple[str, WebSocket]] = []

        for ws in targets:
            try:
                await ws.send_json(message)
            except Exception:
                for key, bucket in self._connections_by_venue.items():
                    if ws in bucket:
                        stale.append((key, ws))

        for key, ws in stale:
            self.disconnect(ws, key)

        # Relay live per-token state & notifications to any /ws/track/{token_id} clients
        token_subs = list(self._token_connections_by_venue.get(venue_id, set()))
        if not token_subs:
            return

        tokens_list = payload.get("tokens") or []
        tokens_by_id = {t["token_id"]: t for t in tokens_list if "token_id" in t}
        all_notifications = payload.get("notifications") or []
        stale_tokens: list[tuple[str, WebSocket, str]] = []

        for ws, tracked_token_id in token_subs:
            tok_dict = tokens_by_id.get(tracked_token_id)
            if tok_dict is None:
                continue

            tok_notifs = [
                n for n in all_notifications if n.get("token_id") == tracked_token_id
            ]
            serving_cat = next(
                (
                    t
                    for t in tokens_list
                    if t.get("service_code") == tok_dict.get("service_code")
                    and t.get("status") in ("Called", "Serving")
                ),
                None,
            )
            pos = int(tok_dict.get("queue_position") or 0)
            est_wait = float(tok_dict.get("estimated_wait_min") or 0.0)
            status_val = tok_dict.get("status", "Waiting")
            people_ahead = max(0, pos - 1) if status_val == "Waiting" else 0
            turn_approaching = status_val == "Waiting" and (
                1 <= pos <= settings.TURN_APPROACHING_POSITION
                or (pos >= 1 and est_wait <= settings.TURN_APPROACHING_WAIT_MIN)
            )

            track_msg = {
                "event": payload.get("event", "queue_updated"),
                "venue_id": venue_id,
                "token": tok_dict,
                "people_ahead": people_ahead,
                "turn_approaching": turn_approaching,
                "currently_serving_token": (
                    serving_cat.get("token_id") if serving_cat else None
                ),
                "currently_serving_counter": (
                    serving_cat.get("counter_code") if serving_cat else None
                ),
                "notifications": tok_notifs,
                "unread_count": sum(1 for n in tok_notifs if not n.get("is_read")),
                "timestamp": now_iso,
            }
            try:
                await ws.send_json(track_msg)
            except Exception:
                stale_tokens.append((venue_id, ws, tracked_token_id))

        for v_id, ws, tok_id in stale_tokens:
            self.disconnect_token(ws, v_id, tok_id)


ws_manager = QueueWebSocketManager()
