from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field


class MLPredictionRequest(BaseModel):
    venue_id: str = "venue-hub"
    service_category: Optional[str] = "GEN"
    priority: Literal["standard", "priority", "emergency"] = "standard"
    people_waiting: Optional[int] = Field(default=None, ge=0, le=500)
    active_counters: Optional[int] = Field(default=None, ge=1, le=100)
    avg_service_time_min: Optional[float] = Field(default=None, ge=0.5, le=120.0)
    current_queue_length: Optional[int] = Field(default=None, ge=0, le=500)
    hour_of_day: Optional[int] = Field(default=None, ge=0, le=23)
    day_of_week: Optional[int] = Field(default=None, ge=0, le=6)
    historical_avg_wait_min: Optional[float] = Field(default=None, ge=0.5, le=180.0)


class MLFeaturesUsed(BaseModel):
    people_waiting: int
    active_counters: int
    avg_service_time_min: float
    current_queue_length: int
    hour_of_day: int
    day_of_week: int
    historical_avg_wait_min: float
    service_code: str
    priority: str


class MLPredictionResponse(BaseModel):
    venue_id: str
    predicted_wait_min: float
    actual_avg_wait_min: float
    ml_model_estimate_min: float
    baseline_wait_min: float
    uncertainty_margin_min: float
    confidence_interval_min: List[float]
    confidence_pct: int
    congestion_level: str
    model_status: Literal["experimental", "calibrated"]
    is_experimental: bool
    prediction_method: str
    model_name: str
    real_samples_count: int
    min_real_samples_required: int
    mae_minutes: Optional[float] = None
    rmse_minutes: Optional[float] = None
    r2_score: Optional[float] = None
    status_note: str
    features_used: MLFeaturesUsed


class MLModelStatusResponse(BaseModel):
    model_name: str
    model_maturity: Literal["experimental", "calibrated"]
    is_experimental: bool
    data_regime: str
    real_samples_count: int
    min_real_samples_required: int
    total_training_rows: int
    mae_minutes: Optional[float] = None
    rmse_minutes: Optional[float] = None
    r2_score: Optional[float] = None
    surge_accuracy_pct: Optional[float] = None
    trained_at: Optional[str] = None
    candidate_benchmarks: Dict[str, Dict[str, float]] = {}
