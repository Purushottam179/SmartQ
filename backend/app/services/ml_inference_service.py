from datetime import datetime
import json
from pathlib import Path
import sys
from typing import Any, Dict, Optional

from sqlalchemy.orm import Session

from app.core.logging import logger
from app.models.counter import Counter
from app.models.sensor_event import SensorEvent
from app.models.service_log import ServiceLog
from app.models.token import Token
from app.models.venue import Venue
from app.schemas.ml import MLFeaturesUsed, MLModelStatusResponse, MLPredictionResponse


PROJECT_ROOT = Path(__file__).resolve().parents[3]
ML_SRC_DIR = PROJECT_ROOT / "ml" / "src"
if str(ML_SRC_DIR) not in sys.path:
    sys.path.insert(0, str(ML_SRC_DIR))

from predict import WaitTimePredictor  # type: ignore[import-not-found]
from train_surge_classifier import train_and_save_surge_classifier  # type: ignore[import-not-found]
from train_wait_time import (  # type: ignore[import-not-found]
    MIN_REAL_SAMPLES_FOR_CALIBRATED,
    train_and_save_wait_time_model,
)


_predictor = WaitTimePredictor()


def _resolve_service_defaults(venue: Optional[Venue], service_input: Optional[str]) -> tuple[str, float]:
    code = (service_input or "GEN").strip().upper()
    default_avg = {"GEN": 4.5, "BNK": 6.0, "DOC": 7.5, "SUP": 5.5, "PRI": 4.0}.get(code, 5.5)
    if venue is None:
        return code, default_avg

    try:
        services = json.loads(venue.services_json)
    except json.JSONDecodeError:
        services = []

    for svc in services:
        if svc.get("code", "").upper() == code or svc.get("name", "").lower() == (service_input or "").lower():
            return str(svc["code"]).upper(), float(svc.get("avg_service_min", default_avg))
    return code, default_avg


def get_actual_average_wait(db: Session, venue_id: Optional[str] = None) -> tuple[float, int]:
    """Return actual rolling average wait time (min) and count of real ServiceLog records."""
    total_real_logs = db.query(ServiceLog).count()

    log_query = db.query(ServiceLog)
    if venue_id:
        log_query = log_query.filter(ServiceLog.venue_id == venue_id)
    logs = log_query.order_by(ServiceLog.logged_at.desc()).limit(50).all()
    if logs:
        avg = sum(float(row.actual_wait_min) for row in logs) / len(logs)
        return round(avg, 1), total_real_logs

    # Fallback to completed tokens in DB if ServiceLog hasn't accumulated rows yet
    tok_query = db.query(Token).filter(Token.actual_wait_min.isnot(None))
    if venue_id:
        tok_query = tok_query.filter(Token.venue_id == venue_id)
    completed = tok_query.order_by(Token.created_at.desc()).limit(30).all()
    if completed:
        avg = sum(float(t.actual_wait_min or 0.0) for t in completed) / len(completed)
        return round(max(1.0, avg), 1), total_real_logs

    return 5.2, total_real_logs


def predict_wait_for_venue(
    db: Session,
    *,
    venue_id: str,
    service_category: Optional[str] = None,
    priority: str = "standard",
    people_waiting: Optional[int] = None,
    active_counters: Optional[int] = None,
    avg_service_time_min: Optional[float] = None,
    current_queue_length: Optional[int] = None,
    hour_of_day: Optional[int] = None,
    day_of_week: Optional[int] = None,
    historical_avg_wait_min: Optional[float] = None,
) -> MLPredictionResponse:
    """Predict waiting time using live queue/IoT/historical context + Scikit-learn model."""
    venue = db.query(Venue).filter(Venue.id == venue_id).first()
    svc_code, svc_avg_min = _resolve_service_defaults(venue, service_category)

    # Live counters count
    if active_counters is None:
        counters = db.query(Counter).filter(Counter.venue_id == venue_id, Counter.status == "online").all()
        capable = 0
        for c in counters:
            try:
                supported = json.loads(c.service_types_json)
            except json.JSONDecodeError:
                supported = []
            if svc_code in supported:
                capable += 1
        eff_counters = max(1, capable if capable > 0 else len(counters))
    else:
        eff_counters = max(1, active_counters)

    # Live queue length
    if current_queue_length is None:
        eff_queue_len = (
            db.query(Token)
            .filter(
                Token.venue_id == venue_id,
                Token.service_code == svc_code,
                Token.status == "Waiting",
            )
            .count()
        )
    else:
        eff_queue_len = max(0, current_queue_length)

    # Live people waiting (physical IR occupancy + waiting tokens)
    if people_waiting is None:
        total_waiting_tokens = (
            db.query(Token).filter(Token.venue_id == venue_id, Token.status == "Waiting").count()
        )
        sensors = db.query(SensorEvent).filter(SensorEvent.venue_id == venue_id).all()
        ir_occ = sum(max(0, s.net_occupancy) for s in sensors)
        eff_people_waiting = max(total_waiting_tokens, ir_occ)
    else:
        eff_people_waiting = max(0, people_waiting)

    actual_avg_wait, real_count = get_actual_average_wait(db, venue_id=venue_id)
    eff_hist_wait = (
        round(historical_avg_wait_min, 2)
        if historical_avg_wait_min is not None
        else actual_avg_wait
    )
    eff_avg_service = round(avg_service_time_min, 2) if avg_service_time_min is not None else svc_avg_min

    now_local = datetime.now()
    eff_hour = hour_of_day if hour_of_day is not None else now_local.hour
    eff_dow = day_of_week if day_of_week is not None else now_local.weekday()

    pred = _predictor.predict(
        people_waiting=eff_people_waiting,
        active_counters=eff_counters,
        avg_service_time_min=eff_avg_service,
        current_queue_length=eff_queue_len,
        hour_of_day=eff_hour,
        day_of_week=eff_dow,
        historical_avg_wait_min=eff_hist_wait,
        service_code=svc_code,
        priority=priority,
        real_samples_count=real_count,
    )

    if pred["is_experimental"]:
        note = (
            f"Experimental model ({real_count}/{pred['min_real_samples_required']} real completed "
            "ServiceLog records collected) — using queueing baseline alongside experimental ML until sufficient historical data is gathered."
        )
    else:
        note = (
            f"Calibrated {pred['model_name']} trained on {real_count} historical ServiceLog records."
        )

    return MLPredictionResponse(
        venue_id=venue_id,
        predicted_wait_min=pred["predicted_wait_min"],
        actual_avg_wait_min=actual_avg_wait,
        ml_model_estimate_min=pred["ml_model_estimate_min"],
        baseline_wait_min=pred["baseline_wait_min"],
        uncertainty_margin_min=pred["uncertainty_margin_min"],
        confidence_interval_min=pred["confidence_interval_min"],
        confidence_pct=pred["confidence_pct"],
        congestion_level=pred["congestion_level"],
        model_status=pred["model_status"],
        is_experimental=pred["is_experimental"],
        prediction_method=pred["prediction_method"],
        model_name=pred["model_name"],
        real_samples_count=real_count,
        min_real_samples_required=pred["min_real_samples_required"],
        mae_minutes=pred["mae_minutes"],
        rmse_minutes=pred["rmse_minutes"],
        r2_score=pred["r2_score"],
        status_note=note,
        features_used=MLFeaturesUsed(
            people_waiting=eff_people_waiting,
            active_counters=eff_counters,
            avg_service_time_min=eff_avg_service,
            current_queue_length=eff_queue_len,
            hour_of_day=eff_hour,
            day_of_week=eff_dow,
            historical_avg_wait_min=eff_hist_wait,
            service_code=svc_code,
            priority=priority,
        ),
    )


def get_ml_model_status(db: Session) -> MLModelStatusResponse:
    """Return current ML artifact evaluation metrics and real historical sample sufficiency."""
    real_count = db.query(ServiceLog).count()
    meta: Dict[str, Any] = _predictor.metadata or {}
    is_exp = real_count < MIN_REAL_SAMPLES_FOR_CALIBRATED

    return MLModelStatusResponse(
        model_name=str(meta.get("model_name", "RandomForestRegressor")),
        model_maturity="experimental" if is_exp else "calibrated",
        is_experimental=is_exp,
        data_regime=str(meta.get("data_regime", "experimental_bootstrap")),
        real_samples_count=real_count,
        min_real_samples_required=int(
            meta.get("min_real_samples_required", MIN_REAL_SAMPLES_FOR_CALIBRATED)
        ),
        total_training_rows=int(meta.get("total_training_rows", 0)),
        mae_minutes=meta.get("mae_minutes"),
        rmse_minutes=meta.get("rmse_minutes"),
        r2_score=meta.get("r2_score"),
        surge_accuracy_pct=meta.get("surge_accuracy_pct"),
        trained_at=meta.get("trained_at"),
        candidate_benchmarks=meta.get("candidate_benchmarks", {}),
    )


def retrain_ml_models(db: Session) -> MLModelStatusResponse:
    """Retrain Scikit-learn models incorporating latest SQLite historical ServiceLogs."""
    bind = db.get_bind()
    sqlite_path = Path(str(bind.url.database)) if getattr(bind.url, "database", None) else None
    if sqlite_path and str(sqlite_path) != ":memory:" and sqlite_path.exists():
        meta = train_and_save_wait_time_model(sqlite_path=sqlite_path)
        train_and_save_surge_classifier(sqlite_path=sqlite_path)
    else:
        meta = train_and_save_wait_time_model()
        train_and_save_surge_classifier()

    _predictor.reload()
    logger.info(
        "SmartQ ML models retrained: %s (%s, MAE=%.3f, RMSE=%.3f)",
        meta["model_name"],
        meta["model_maturity"],
        meta["mae_minutes"],
        meta["rmse_minutes"],
    )
    return get_ml_model_status(db)
