from typing import List, Optional, Tuple

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.notification_event import NotificationEvent
from app.models.token import Token
from app.models.venue import Venue
from app.schemas.notification import (
    ExtensionDispatchPreviewRequest,
    ExtensionDispatchPreviewResponse,
    NotificationChannelStatus,
    TokenTrackingResponse,
    VisitorNotificationResponse,
)
from app.schemas.token import TokenResponse


class BaseNotificationExtension:
    """Extensible interface for optional outbound visitor notification channels."""

    channel: str = "unknown"
    label: str = "Extension"

    def is_configured(self) -> bool:
        return False

    def render_message(self, token: TokenResponse, custom_message: Optional[str] = None) -> str:
        if custom_message:
            return custom_message.strip()
        if token.status == "Called":
            return (
                f"SmartQ Alert: Token {token.token_id} called! "
                f"Please proceed to Counter {token.counter_code or 'Desk'} ({token.service_category})."
            )
        if token.status == "Completed":
            return (
                f"SmartQ: Service for Token {token.token_id} is completed. Thank you for visiting!"
            )
        if token.status == "Waiting" and token.queue_position <= settings.TURN_APPROACHING_POSITION:
            return (
                f"SmartQ Alert: Your turn for Token {token.token_id} is approaching "
                f"(Position #{token.queue_position}, ~{round(token.estimated_wait_min)}m wait)."
            )
        return (
            f"SmartQ Update: Token {token.token_id} status is {token.status} "
            f"(Queue Pos #{token.queue_position})."
        )


class SmsExtensionProvider(BaseNotificationExtension):
    """Optional future SMS gateway integration stub (e.g., Twilio / MSG91)."""

    channel = "sms"
    label = "SMS Gateway (Optional Extension)"

    def is_configured(self) -> bool:
        return bool(settings.SMS_EXTENSION_ENABLED and settings.SMS_WEBHOOK_URL)


class WhatsAppExtensionProvider(BaseNotificationExtension):
    """Optional future WhatsApp Business Cloud API extension stub."""

    channel = "whatsapp"
    label = "WhatsApp Business (Optional Extension)"

    def is_configured(self) -> bool:
        return bool(settings.WHATSAPP_EXTENSION_ENABLED and settings.WHATSAPP_WEBHOOK_URL)


_SMS_EXT = SmsExtensionProvider()
_WA_EXT = WhatsAppExtensionProvider()


def get_notification_channel_statuses() -> List[NotificationChannelStatus]:
    """Return active and optional-future-extension notification channel capabilities."""
    return [
        NotificationChannelStatus(
            channel="in_app",
            label="In-App Live Feed",
            enabled=True,
            is_future_extension=False,
            status="active",
            description="Real-time WebSocket and SQLite-persisted notifications inside SmartQ.",
        ),
        NotificationChannelStatus(
            channel="browser_push",
            label="Browser Push Notifications",
            enabled=True,
            is_future_extension=False,
            status="active",
            description="Native browser Notification API alerts when turn approaches or token is called.",
        ),
        NotificationChannelStatus(
            channel="sms",
            label="SMS Notifications",
            enabled=_SMS_EXT.is_configured(),
            is_future_extension=True,
            status="configured" if _SMS_EXT.is_configured() else "optional_future_extension",
            description="Optional future SMS gateway adapter (Twilio/MSG91 webhook) — disabled by default.",
        ),
        NotificationChannelStatus(
            channel="whatsapp",
            label="WhatsApp Alerts",
            enabled=_WA_EXT.is_configured(),
            is_future_extension=True,
            status="configured" if _WA_EXT.is_configured() else "optional_future_extension",
            description="Optional future WhatsApp Cloud API adapter — disabled by default.",
        ),
    ]


def serialize_notification(row: NotificationEvent) -> VisitorNotificationResponse:
    return VisitorNotificationResponse(
        id=row.id,
        token_id=row.token_id,
        venue_id=row.venue_id,
        event_type=row.event_type,
        severity=(
            row.severity
            if row.severity in ("info", "warning", "success")
            else "info"
        ),
        title=row.title,
        message=row.message,
        channel=row.channel,
        is_read=row.is_read,
        created_at=row.created_at,
    )


def _derive_expected_event_for_token(tok: TokenResponse) -> Optional[Tuple[str, str, str, str, str]]:
    """
    Determine whether a token's live state warrants generating a visitor notification.
    Returns (dedup_key, event_type, severity, title, message) or None.
    """
    if tok.status == "Waiting":
        approaching = (
            1 <= tok.queue_position <= settings.TURN_APPROACHING_POSITION
            or (
                tok.queue_position >= 1
                and tok.estimated_wait_min <= settings.TURN_APPROACHING_WAIT_MIN
            )
        )
        if approaching:
            return (
                "turn_approaching",
                "turn_approaching",
                "warning",
                f"Turn Approaching — {tok.token_id}",
                (
                    f"You are #{tok.queue_position} in line for {tok.service_category} "
                    f"(~{max(1, round(tok.estimated_wait_min))} min wait). Please move near the counters."
                ),
            )
        return None

    if tok.status == "Called":
        recalls = getattr(tok, "recall_count", 0) or 0
        if recalls > 0:
            return (
                f"called_{recalls}",
                "token_recalled",
                "success",
                f"Recall #{recalls}: Proceed to Counter {tok.counter_code or 'Desk'}",
                f"Token {tok.token_id} was recalled for {tok.service_category}. Please report to Counter {tok.counter_code or 'Desk'} now.",
            )
        return (
            "called_0",
            "token_called",
            "success",
            f"Your Turn! Counter {tok.counter_code or 'Desk'}",
            f"Token {tok.token_id} has been called for {tok.service_category}. Proceed to Counter {tok.counter_code or 'Desk'}.",
        )

    if tok.status == "Serving":
        return (
            "serving",
            "token_serving",
            "info",
            f"Now Serving — {tok.token_id}",
            f"Service is underway at Counter {tok.counter_code or 'Desk'} for {tok.service_category}.",
        )

    if tok.status == "Completed":
        return (
            "completed",
            "token_completed",
            "success",
            f"Service Completed — {tok.token_id}",
            f"Your {tok.service_category} visit is complete. Thank you for choosing SmartQ.",
        )

    if tok.status == "Skipped":
        return (
            "skipped",
            "token_skipped",
            "warning",
            f"Token Skipped — {tok.token_id}",
            f"Token {tok.token_id} was marked Skipped at Counter {tok.counter_code or 'Desk'}. Please check with reception.",
        )

    if tok.status == "Cancelled":
        return (
            "cancelled",
            "token_cancelled",
            "info",
            f"Token Cancelled — {tok.token_id}",
            f"Token {tok.token_id} has been cancelled and removed from the active queue.",
        )

    return None


def sync_venue_notifications(
    db: Session,
    venue_id: str,
    tokens_resp: Optional[List[TokenResponse]] = None,
) -> List[VisitorNotificationResponse]:
    """
    Evaluate queue tokens for a venue, persist any newly triggered visitor
    notifications (deduplicated by token_id + dedup_key), and return recent venue notifications.
    """
    if tokens_resp is None:
        from app.services.queue_service import list_tokens_for_venue

        tokens_resp = list_tokens_for_venue(db, venue_id=venue_id)

    existing_keys = {
        (row.token_id, row.dedup_key)
        for row in db.query(NotificationEvent.token_id, NotificationEvent.dedup_key)
        .filter(NotificationEvent.venue_id == venue_id)
        .all()
        if row.dedup_key is not None
    }

    pending_new: List[NotificationEvent] = []
    for tok in tokens_resp:
        derived = _derive_expected_event_for_token(tok)
        if derived is None:
            continue
        dedup_key, event_type, severity, title, message = derived
        if (tok.token_id, dedup_key) in existing_keys:
            continue
        existing_keys.add((tok.token_id, dedup_key))
        pending_new.append(
            NotificationEvent(
                token_id=tok.token_id,
                venue_id=venue_id,
                event_type=event_type,
                severity=severity,
                title=title,
                message=message,
                channel="in_app",
                dedup_key=dedup_key,
                is_read=False,
            )
        )

    if pending_new:
        try:
            db.add_all(pending_new)
            db.commit()
        except IntegrityError:
            db.rollback()

    rows = (
        db.query(NotificationEvent)
        .filter(NotificationEvent.venue_id == venue_id)
        .order_by(NotificationEvent.id.desc())
        .limit(80)
        .all()
    )
    return [serialize_notification(r) for r in rows]


def get_notifications_for_token(
    db: Session, token_id: str
) -> List[VisitorNotificationResponse]:
    rows = (
        db.query(NotificationEvent)
        .filter(NotificationEvent.token_id == token_id)
        .order_by(NotificationEvent.id.desc())
        .all()
    )
    return [serialize_notification(r) for r in rows]


def get_token_tracking_snapshot(db: Session, token_identifier: str) -> TokenTrackingResponse:
    """Build complete live tracking view + notifications for a visitor token."""
    from app.services.queue_service import (
        compute_queue_positions,
        get_token_by_identifier,
        list_tokens_for_venue,
        serialize_token,
    )

    tok_orm = get_token_by_identifier(db, token_identifier)
    venue = db.query(Venue).filter(Venue.id == tok_orm.venue_id).first()

    venue_tokens_orm = db.query(Token).filter(Token.venue_id == tok_orm.venue_id).all()
    positions = compute_queue_positions(venue_tokens_orm)
    tok_resp = serialize_token(tok_orm, positions)

    all_tokens_resp = list_tokens_for_venue(db, venue_id=tok_orm.venue_id)
    sync_venue_notifications(db, tok_orm.venue_id, all_tokens_resp)

    notifications = get_notifications_for_token(db, tok_resp.token_id)
    unread_count = sum(1 for n in notifications if not n.is_read)

    currently_serving_cat = next(
        (
            t
            for t in all_tokens_resp
            if t.service_code == tok_resp.service_code and t.status in ("Called", "Serving")
        ),
        None,
    )

    people_ahead = max(0, tok_resp.queue_position - 1) if tok_resp.status == "Waiting" else 0
    turn_approaching = tok_resp.status == "Waiting" and (
        1 <= tok_resp.queue_position <= settings.TURN_APPROACHING_POSITION
        or (
            tok_resp.queue_position >= 1
            and tok_resp.estimated_wait_min <= settings.TURN_APPROACHING_WAIT_MIN
        )
    )

    return TokenTrackingResponse(
        token=tok_resp,
        venue_id=tok_orm.venue_id,
        venue_name=venue.name if venue else "SmartQ Service Center",
        venue_location=venue.location if venue else "",
        people_ahead=people_ahead,
        turn_approaching=turn_approaching,
        approaching_threshold_positions=settings.TURN_APPROACHING_POSITION,
        currently_serving_token=currently_serving_cat.token_id if currently_serving_cat else None,
        currently_serving_counter=(
            currently_serving_cat.counter_code if currently_serving_cat else None
        ),
        notifications=notifications,
        unread_count=unread_count,
        channels=get_notification_channel_statuses(),
    )


def mark_token_notifications_read(db: Session, token_identifier: str) -> Tuple[str, int]:
    from app.services.queue_service import get_token_by_identifier

    tok_orm = get_token_by_identifier(db, token_identifier)
    unread_rows = (
        db.query(NotificationEvent)
        .filter(
            NotificationEvent.token_id == tok_orm.token_id,
            NotificationEvent.is_read.is_(False),
        )
        .all()
    )
    for row in unread_rows:
        row.is_read = True
    if unread_rows:
        db.commit()
    return tok_orm.token_id, len(unread_rows)


def preview_extension_dispatch(
    db: Session, payload: ExtensionDispatchPreviewRequest
) -> ExtensionDispatchPreviewResponse:
    """Preview formatted SMS or WhatsApp payload using optional extension providers."""
    snapshot = get_token_tracking_snapshot(db, payload.token_id)
    provider = _SMS_EXT if payload.channel == "sms" else _WA_EXT
    rendered = provider.render_message(snapshot.token, payload.custom_message)
    configured = provider.is_configured()

    return ExtensionDispatchPreviewResponse(
        channel=payload.channel,
        enabled=configured,
        status="ready" if configured else "optional_future_extension",
        recipient_hint=snapshot.token.phone_masked,
        rendered_message=rendered,
        note=(
            f"External {payload.channel.upper()} webhook active."
            if configured
            else f"{payload.channel.upper()} integration is an optional future extension. In-app & Browser notifications handle live delivery."
        ),
    )
