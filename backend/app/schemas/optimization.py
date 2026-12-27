from typing import List, Literal, Optional

from pydantic import BaseModel


CongestionTierLiteral = Literal["Low", "Medium", "High", "Critical"]

RecommendationActionType = Literal[
    "activate_counter",
    "assign_compatible_token",
    "prioritize_long_wait",
    "rebalance_notice",
]


class CounterOptimizationMetric(BaseModel):
    counter_id: str
    counter_code: str
    counter_name: str
    operator_name: str
    status: str
    service_types: List[str]
    current_token_number: Optional[str] = None
    served_today: int
    compatible_waiting_count: int
    allocated_load_count: int
    utilization_pct: float
    is_congested: bool
    is_inactive: bool
    inactive_reason: Optional[str] = None


class LongWaitTokenAlert(BaseModel):
    token_id: str
    visitor_name: str
    service_category: str
    service_code: str
    priority: str
    queue_position: int
    elapsed_wait_min: float
    estimated_wait_min: float
    sla_target_min: int
    excess_min: float
    severity: CongestionTierLiteral


class DistributionProposal(BaseModel):
    token_id: str
    visitor_name: str
    service_category: str
    service_code: str
    priority: str
    queue_position: int
    recommended_counter_id: str
    recommended_counter_code: str
    reason: str


class OptimizationRecommendation(BaseModel):
    id: str
    action_type: RecommendationActionType
    severity: CongestionTierLiteral
    title: str
    message: str
    target_counter_id: Optional[str] = None
    target_counter_code: Optional[str] = None
    target_token_id: Optional[str] = None
    service_code: Optional[str] = None
    requires_confirmation: bool = True


class OptimizationReportResponse(BaseModel):
    venue_id: str
    congestion_level: CongestionTierLiteral
    congestion_score: int
    overall_utilization_pct: float
    waiting_total: int
    online_counters: int
    total_counters: int
    inactive_counters_count: int
    congested_counters_count: int
    auto_apply_enabled: bool = False
    counter_metrics: List[CounterOptimizationMetric]
    long_waiting_tokens: List[LongWaitTokenAlert]
    proposed_distributions: List[DistributionProposal]
    recommendations: List[OptimizationRecommendation]


class ApplyRecommendationRequest(BaseModel):
    action_type: RecommendationActionType
    target_counter_id: Optional[str] = None
    target_token_id: Optional[str] = None
    service_code: Optional[str] = None
    call_next_after_activate: bool = False


class ApplyRecommendationResponse(BaseModel):
    applied: bool
    message: str
    report: OptimizationReportResponse
