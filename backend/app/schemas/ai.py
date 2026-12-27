from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, Field


AIModeLiteral = Literal["operations_insights", "visitor_support"]
AIFocusLiteral = Literal["general", "bottlenecks", "staffing", "iot"]
AIProviderLiteral = Literal["gemini", "local_fallback"]


class AIChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=2000)


class AIStatusResponse(BaseModel):
    configured: bool
    provider: str
    model: str
    endpoint_ready: bool
    capabilities: List[str]
    note: str


class AIOperationsInsightRequest(BaseModel):
    question: str = Field(..., min_length=2, max_length=1500)
    focus: AIFocusLiteral = "general"
    history: List[AIChatMessage] = Field(default_factory=list, max_length=12)


class AIVisitorSupportRequest(BaseModel):
    question: str = Field(..., min_length=2, max_length=1500)
    token_id: Optional[str] = Field(default=None, max_length=40)
    history: List[AIChatMessage] = Field(default_factory=list, max_length=12)


class AIContextSnapshot(BaseModel):
    venue_id: str
    venue_name: str
    waiting_count: int
    active_counters: int
    total_counters: int
    predicted_wait_min: float
    actual_avg_wait_min: float
    congestion_level: str
    net_occupancy: int
    tracked_token_id: Optional[str] = None
    tracked_token_status: Optional[str] = None


class AIChatResponse(BaseModel):
    answer: str
    provider: AIProviderLiteral
    model: str
    mode: AIModeLiteral
    configured: bool
    fallback_reason: Optional[str] = None
    generated_at: datetime
    context_snapshot: AIContextSnapshot
    suggested_prompts: List[str]
