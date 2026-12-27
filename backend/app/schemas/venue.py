from typing import List, Optional

from pydantic import BaseModel, Field


class ServiceConfigSchema(BaseModel):
    code: str
    name: str
    prefix: str
    avg_service_min: float
    sla_target_min: int
    stages: int


class VenueResponse(BaseModel):
    id: str
    code: str
    name: str
    short_name: str
    domain: str
    location: str
    sla_wait_minutes: int
    max_zone_capacity: int
    total_visitors_today: int
    yesterday_visitors: int
    services: List[ServiceConfigSchema]


class VenueUpdateRequest(BaseModel):
    sla_wait_minutes: Optional[int] = Field(default=None, ge=3, le=120)
    max_zone_capacity: Optional[int] = Field(default=None, ge=10, le=1000)


class VenueSettingsSchema(BaseModel):
    auto_routing_enabled: bool = True
    ml_wait_prediction_enabled: bool = True
    priority_weighting_multiplier: float = Field(default=2.0, ge=1.0, le=5.0)
    surge_threshold_pct: int = Field(default=75, ge=40, le=99)
    sla_warning_ratio_pct: int = Field(default=85, ge=50, le=100)
    audio_announcements_enabled: bool = True
    browser_notifications_enabled: bool = True
    turn_approaching_positions: int = Field(default=2, ge=1, le=10)
    sms_extension_enabled: bool = False
    whatsapp_extension_enabled: bool = False
    kiosk_qr_enabled: bool = True
    mqtt_broker_url: str = Field(default="mqtt://127.0.0.1:1883", min_length=3, max_length=200)
    mqtt_topic_prefix: str = Field(default="smartq", min_length=1, max_length=64)
    telemetry_interval_sec: int = Field(default=3, ge=2, le=60)
    polling_interval_sec: int = Field(default=4, ge=2, le=60)
    auto_scale_suggestion_enabled: bool = True
    ai_insights_enabled: bool = True
    ai_visitor_support_enabled: bool = True


class VenueSettingsUpdateRequest(BaseModel):
    auto_routing_enabled: Optional[bool] = None
    ml_wait_prediction_enabled: Optional[bool] = None
    priority_weighting_multiplier: Optional[float] = Field(default=None, ge=1.0, le=5.0)
    surge_threshold_pct: Optional[int] = Field(default=None, ge=40, le=99)
    sla_warning_ratio_pct: Optional[int] = Field(default=None, ge=50, le=100)
    audio_announcements_enabled: Optional[bool] = None
    browser_notifications_enabled: Optional[bool] = None
    turn_approaching_positions: Optional[int] = Field(default=None, ge=1, le=10)
    sms_extension_enabled: Optional[bool] = None
    whatsapp_extension_enabled: Optional[bool] = None
    kiosk_qr_enabled: Optional[bool] = None
    mqtt_broker_url: Optional[str] = Field(default=None, min_length=3, max_length=200)
    mqtt_topic_prefix: Optional[str] = Field(default=None, min_length=1, max_length=64)
    telemetry_interval_sec: Optional[int] = Field(default=None, ge=2, le=60)
    polling_interval_sec: Optional[int] = Field(default=None, ge=2, le=60)
    auto_scale_suggestion_enabled: Optional[bool] = None
    ai_insights_enabled: Optional[bool] = None
    ai_visitor_support_enabled: Optional[bool] = None
