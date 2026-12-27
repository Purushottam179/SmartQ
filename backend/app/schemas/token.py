from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, Field, field_validator


ServiceCategoryLiteral = Literal[
    "General Enquiry",
    "Banking Services",
    "Document Verification",
    "Customer Support",
    "Priority Services",
]

TokenStatusLiteral = Literal[
    "Waiting",
    "Called",
    "Serving",
    "Completed",
    "Skipped",
    "Cancelled",
]

PriorityLiteral = Literal["emergency", "priority", "standard"]
CheckInSourceLiteral = Literal["kiosk", "mobile", "reception", "walk-in"]


SERVICE_CATEGORY_CATALOG = {
    "General Enquiry": {
        "code": "GEN",
        "name": "General Enquiry",
        "prefix": "GEN",
        "avg_service_min": 4.5,
        "sla_target_min": 12,
        "stages": 1,
        "default_priority": "standard",
    },
    "Banking Services": {
        "code": "BNK",
        "name": "Banking Services",
        "prefix": "BNK",
        "avg_service_min": 6.0,
        "sla_target_min": 15,
        "stages": 1,
        "default_priority": "standard",
    },
    "Document Verification": {
        "code": "DOC",
        "name": "Document Verification",
        "prefix": "DOC",
        "avg_service_min": 7.5,
        "sla_target_min": 18,
        "stages": 2,
        "default_priority": "standard",
    },
    "Customer Support": {
        "code": "SUP",
        "name": "Customer Support",
        "prefix": "SUP",
        "avg_service_min": 5.5,
        "sla_target_min": 14,
        "stages": 1,
        "default_priority": "standard",
    },
    "Priority Services": {
        "code": "PRI",
        "name": "Priority Services",
        "prefix": "PRI",
        "avg_service_min": 4.0,
        "sla_target_min": 8,
        "stages": 1,
        "default_priority": "priority",
    },
}

SERVICE_CODE_TO_NAME = {meta["code"]: name for name, meta in SERVICE_CATEGORY_CATALOG.items()}


class TokenCreateRequest(BaseModel):
    venue_id: str = Field(default="venue-hub")
    visitor_name: str = Field(min_length=1, max_length=120)
    phone_masked: Optional[str] = Field(default="Walk-in / Kiosk", max_length=64)
    service_category: str = Field(description="Service category name or code")
    priority: Optional[PriorityLiteral] = None
    source: CheckInSourceLiteral = "kiosk"
    notes: Optional[str] = Field(default=None, max_length=500)
    token_id: Optional[str] = Field(
        default=None,
        max_length=32,
        description="Optional explicit token ID; rejected with 409 if duplicate.",
    )

    @field_validator("visitor_name")
    @classmethod
    def validate_visitor_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Visitor name must not be empty.")
        return cleaned

    @field_validator("token_id")
    @classmethod
    def normalize_token_id(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip().upper()
        return cleaned or None


class TokenStatusUpdateRequest(BaseModel):
    status: TokenStatusLiteral
    counter_id: Optional[str] = None
    notes: Optional[str] = Field(default=None, max_length=500)


class TokenUpdateRequest(BaseModel):
    priority: Optional[PriorityLiteral] = None
    notes: Optional[str] = Field(default=None, max_length=500)
    service_category: Optional[str] = None
    stage: Optional[int] = None


class CallNextRequest(BaseModel):
    service_category: Optional[str] = None
    counter_id: Optional[str] = None


class TokenResponse(BaseModel):
    id: int
    token_id: str
    venue_id: str
    counter_id: Optional[str]
    counter_code: Optional[str]
    visitor_name: str
    phone_masked: str
    service_category: str
    service_code: str
    priority: PriorityLiteral
    status: TokenStatusLiteral
    source: CheckInSourceLiteral
    stage: int
    total_stages: int
    queue_position: int
    estimated_wait_min: float
    actual_wait_min: Optional[float]
    recall_count: int = 0
    last_recalled_at: Optional[datetime] = None
    created_at: datetime
    called_at: Optional[datetime]
    completed_at: Optional[datetime]
    notes: Optional[str]


class ServiceQueueSnapshot(BaseModel):
    service_code: str
    service_category: str
    waiting_count: int
    active_counters_count: int
    average_wait_min: float
    currently_serving: List[TokenResponse]
    waiting_tokens: List[TokenResponse]
