from datetime import datetime
from typing import Dict, List, Literal, Optional

from pydantic import BaseModel


AnalyticsRangeLiteral = Literal["today", "7d", "30d", "custom"]


class AnalyticsSummaryResponse(BaseModel):
    venue_id: str
    total_visitors_today: int
    waiting_count: int
    serving_count: int
    completed_count: int
    cancelled_count: int
    average_wait_min: float
    status_breakdown: Dict[str, int]
    category_breakdown: Dict[str, int]


class DailyVisitorMetric(BaseModel):
    date: str
    label: str
    visitors: int
    completed: int
    cancelled: int
    ir_entries: int
    avg_wait_min: float
    avg_service_min: float


class WeeklyVisitorMetric(BaseModel):
    week_key: str
    label: str
    visitors: int
    completed: int
    cancelled: int
    avg_wait_min: float


class PeakHourMetric(BaseModel):
    hour: int
    label: str
    visitors: int
    ir_entries: int
    is_peak: bool


class CounterUtilizationMetric(BaseModel):
    counter_id: str
    counter_code: str
    counter_name: str
    status: str
    tokens_handled: int
    completed_tokens: int
    skipped_tokens: int
    avg_service_min: float
    utilization_pct: float


class CongestionHistoryPoint(BaseModel):
    label: str
    congestion_score: int
    congestion_level: Literal["Low", "Medium", "High", "Critical"]
    peak_density_pct: int
    queue_depth: int


class CategoryPerformanceMetric(BaseModel):
    service_code: str
    service_category: str
    total_tokens: int
    completed_tokens: int
    cancelled_tokens: int
    avg_wait_min: float
    avg_service_min: float
    sla_compliance_pct: float


class AnalyticsDashboardResponse(BaseModel):
    venue_id: str
    venue_name: str
    range_preset: AnalyticsRangeLiteral
    start_date: str
    end_date: str
    generated_at: datetime

    # Core 8 KPI metrics computed strictly from SQLite database records
    total_visitors_in_range: int
    visitors_today: int
    visitors_this_week: int
    avg_visitors_per_day: float
    average_wait_min: float
    average_service_min: float
    peak_hour_label: str
    peak_hour_visitors: int
    overall_counter_utilization_pct: float
    completed_tokens: int
    cancelled_tokens: int
    skipped_tokens: int
    waiting_tokens: int
    serving_tokens: int
    completion_rate_pct: float
    cancellation_rate_pct: float
    sla_compliance_pct: float
    service_log_samples: int

    # Detailed interactive chart series
    visitors_per_day: List[DailyVisitorMetric]
    visitors_per_week: List[WeeklyVisitorMetric]
    peak_visiting_hours: List[PeakHourMetric]
    counter_utilization: List[CounterUtilizationMetric]
    congestion_history: List[CongestionHistoryPoint]
    category_breakdown: Dict[str, int]
    status_breakdown: Dict[str, int]
    category_performance: List[CategoryPerformanceMetric]
