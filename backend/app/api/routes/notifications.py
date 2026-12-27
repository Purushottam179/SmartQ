from typing import List

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.schemas.notification import (
    ExtensionDispatchPreviewRequest,
    ExtensionDispatchPreviewResponse,
    MarkNotificationsReadResponse,
    NotificationChannelStatus,
    TokenTrackingResponse,
    VisitorNotificationResponse,
)
from app.services.notification_service import (
    get_notification_channel_statuses,
    get_notifications_for_token,
    get_token_tracking_snapshot,
    mark_token_notifications_read,
    preview_extension_dispatch,
)
from app.services.queue_service import get_token_by_identifier

router = APIRouter(tags=["Visitor Notifications & Tracking"])


@router.get("/tokens/{token_identifier}/track", response_model=TokenTrackingResponse)
def track_token(
    token_identifier: str, db: Session = Depends(get_db)
) -> TokenTrackingResponse:
    """Retrieve live queue position, estimated wait, and notification feed for a token."""
    return get_token_tracking_snapshot(db, token_identifier)


@router.get(
    "/tokens/{token_identifier}/notifications",
    response_model=List[VisitorNotificationResponse],
)
def list_token_notifications(
    token_identifier: str, db: Session = Depends(get_db)
) -> List[VisitorNotificationResponse]:
    """List persisted in-app notifications for a specific token."""
    # Ensure notifications are evaluated for current queue state before returning
    snapshot = get_token_tracking_snapshot(db, token_identifier)
    return get_notifications_for_token(db, snapshot.token.token_id)


@router.post(
    "/tokens/{token_identifier}/notifications/read-all",
    response_model=MarkNotificationsReadResponse,
)
def mark_all_token_notifications_read(
    token_identifier: str, db: Session = Depends(get_db)
) -> MarkNotificationsReadResponse:
    """Mark all in-app notifications for a token as read."""
    tok_id, count = mark_token_notifications_read(db, token_identifier)
    return MarkNotificationsReadResponse(token_id=tok_id, marked_count=count)


@router.get("/notifications/channels", response_model=List[NotificationChannelStatus])
def list_notification_channels() -> List[NotificationChannelStatus]:
    """Inspect active notification channels and optional SMS/WhatsApp extension hooks."""
    return get_notification_channel_statuses()


@router.post(
    "/notifications/extensions/preview",
    response_model=ExtensionDispatchPreviewResponse,
)
def preview_optional_extension(
    payload: ExtensionDispatchPreviewRequest,
    db: Session = Depends(get_db),
) -> ExtensionDispatchPreviewResponse:
    """Preview an optional future SMS/WhatsApp payload for a tracked token."""
    # Ensure token existence is checked via notification service
    _ = get_token_by_identifier(db, payload.token_id)
    return preview_extension_dispatch(db, payload)
