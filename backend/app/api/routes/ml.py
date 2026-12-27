from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.models.user import User
from app.schemas.ml import MLModelStatusResponse, MLPredictionRequest, MLPredictionResponse
from app.services.auth_service import require_roles
from app.services.ml_inference_service import (
    get_ml_model_status,
    predict_wait_for_venue,
    retrain_ml_models,
)

router = APIRouter(tags=["Machine Learning"])


@router.get("/ml/status", response_model=MLModelStatusResponse)
def ml_status(
    _user: User = Depends(require_roles("super_admin", "queue_manager")),
    db: Session = Depends(get_db),
) -> MLModelStatusResponse:
    """Return Scikit-learn model metrics (MAE, RMSE, R2), experimental status, and real sample count."""
    return get_ml_model_status(db)


@router.get("/venues/{venue_id}/ml/predict", response_model=MLPredictionResponse)
def predict_venue_wait_time(
    venue_id: str,
    service_category: Optional[str] = Query(default="GEN"),
    priority: str = Query(default="standard"),
    _user: User = Depends(require_roles("super_admin", "queue_manager")),
    db: Session = Depends(get_db),
) -> MLPredictionResponse:
    """Predict waiting time, confidence interval, and congestion level from live venue state."""
    return predict_wait_for_venue(
        db=db,
        venue_id=venue_id,
        service_category=service_category,
        priority=priority,
    )


@router.post("/ml/predict", response_model=MLPredictionResponse)
def predict_custom_wait_time(
    payload: MLPredictionRequest,
    _user: User = Depends(require_roles("super_admin", "queue_manager")),
    db: Session = Depends(get_db),
) -> MLPredictionResponse:
    """Predict waiting time for explicit or what-if queue, counter, temporal, and historical inputs."""
    return predict_wait_for_venue(
        db=db,
        venue_id=payload.venue_id,
        service_category=payload.service_category,
        priority=payload.priority,
        people_waiting=payload.people_waiting,
        active_counters=payload.active_counters,
        avg_service_time_min=payload.avg_service_time_min,
        current_queue_length=payload.current_queue_length,
        hour_of_day=payload.hour_of_day,
        day_of_week=payload.day_of_week,
        historical_avg_wait_min=payload.historical_avg_wait_min,
    )


@router.post("/ml/retrain", response_model=MLModelStatusResponse)
def retrain_models(
    _admin: User = Depends(require_roles("super_admin")),
    db: Session = Depends(get_db),
) -> MLModelStatusResponse:
    """Super Admin only: retrain Scikit-learn wait-time and congestion models."""
    return retrain_ml_models(db)
