from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, Field, field_validator


CounterStatusLiteral = Literal["online", "paused", "offline"]


class CounterCreateRequest(BaseModel):
    venue_id: str = "venue-hub"
    code: str = Field(min_length=1, max_length=32)
    name: str = Field(min_length=1, max_length=120)
    operator_name: str = Field(min_length=1, max_length=120)
    service_types: List[str] = Field(min_length=1)

    @field_validator("code", "name", "operator_name")
    @classmethod
    def ensure_trimmed_non_empty(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Counter fields must not be blank.")
        return cleaned


class CounterStatusUpdateRequest(BaseModel):
    status: CounterStatusLiteral


class CounterResponse(BaseModel):
    id: str
    venue_id: str
    code: str
    name: str
    operator_name: str
    operator_initials: str
    service_types: List[str]
    status: CounterStatusLiteral
    current_token_id: Optional[int]
    current_token_number: Optional[str]
    served_today: int
    avg_handle_min: float
    efficiency_pct: int
    active_since: datetime
