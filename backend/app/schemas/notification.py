from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel

from app.schemas.token import TokenResponse


NotificationSeverityLiteral = Literal["info", "warning", "success"]
NotificationChannelLiteral = Literal["in_app", "browser_push", "sms", "whatsapp"]


class VisitorNotificationResponse(BaseModel):
    id: int
    token_id: str
    venue_id: str
    event_type: str
    severity: NotificationSeverityLiteral
    title: str
    message: str
    channel: str
    is_read: bool
    created_at: datetime


class NotificationChannelStatus(BaseModel):
    channel: NotificationChannelLiteral
    label: str
    enabled: bool
    is_future_extension: bool
    status: str
    description: str


class TokenTrackingResponse(BaseModel):
    token: TokenResponse
    venue_id: str
    venue_name: str
    venue_location: str
    people_ahead: int
    turn_approaching: bool
    approaching_threshold_positions: int
    currently_serving_token: Optional[str] = None
    currently_serving_counter: Optional[str] = None
    notifications: List[VisitorNotificationResponse]
    unread_count: int
    channels: List[NotificationChannelStatus]


class MarkNotificationsReadResponse(BaseModel):
    token_id: str
    marked_count: int


class ExtensionDispatchPreviewRequest(BaseModel):
    token_id: str
    channel: Literal["sms", "whatsapp"]
    custom_message: Optional[str] = None


class ExtensionDispatchPreviewResponse(BaseModel):
    channel: Literal["sms", "whatsapp"]
    enabled: bool
    status: str
    recipient_hint: str
    rendered_message: str
    note: str
