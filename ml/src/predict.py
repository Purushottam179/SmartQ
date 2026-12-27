"""Shared inference module loading saved Scikit-learn artifacts with baseline safety."""

from __future__ import annotations

import json
import logging
from pathlib import Path
import sys
from typing import Any, Dict, Optional

import joblib
import numpy as np
import pandas as pd

SRC_DIR = Path(__file__).resolve().parent
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from features import engineer_feature_frame


logger = logging.getLogger("smartq.ml")
ML_DIR = Path(__file__).resolve().parents[1]
ARTIFACTS_DIR = ML_DIR / "artifacts"
WAIT_MODEL_PATH = ARTIFACTS_DIR / "wait_time_model.joblib"
SURGE_MODEL_PATH = ARTIFACTS_DIR / "surge_classifier.joblib"
METADATA_PATH = ARTIFACTS_DIR / "model_metadata.json"

PRIORITY_DISCOUNT = {
    "emergency": 0.35,
    "priority": 0.65,
    "standard": 1.0,
}


class WaitTimePredictor:
    """Loads persisted Scikit-learn models and provides deterministic wait-time forecasts."""

    def __init__(self) -> None:
        self.wait_bundle: Optional[Dict[str, Any]] = None
        self.surge_pipeline: Any = None
        self.metadata: Dict[str, Any] = {}
        self._rebuild_attempted: bool = False
        self.reload()

    def _try_load_artifacts(self) -> bool:
        """Load persisted joblib bundles; returns False if an artifact is missing or incompatible."""
        load_failed = False

        if WAIT_MODEL_PATH.exists():
            try:
                self.wait_bundle = joblib.load(WAIT_MODEL_PATH)
            except Exception as exc:
                logger.warning("Failed to load wait_time_model.joblib (%s); rebuilding.", exc)
                self.wait_bundle = None
                load_failed = True
        else:
            self.wait_bundle = None

        if SURGE_MODEL_PATH.exists():
            try:
                self.surge_pipeline = joblib.load(SURGE_MODEL_PATH)
            except Exception as exc:
                logger.warning("Failed to load surge_classifier.joblib (%s); rebuilding.", exc)
                self.surge_pipeline = None
                load_failed = True
        else:
            self.surge_pipeline = None

        if METADATA_PATH.exists():
            try:
                with open(METADATA_PATH, "r", encoding="utf-8") as fh:
                    self.metadata = json.load(fh)
            except Exception:
                self.metadata = {}
        else:
            self.metadata = {}

        return not load_failed

    def _rebuild_compatible_artifacts(self) -> None:
        """Retrain models in the current Python/scikit-learn environment after a pickle mismatch."""
        try:
            from train_surge_classifier import train_and_save_surge_classifier
            from train_wait_time import train_and_save_wait_time_model

            train_and_save_wait_time_model()
            train_and_save_surge_classifier()
        except Exception as exc:
            logger.warning("Auto-retrain fallback skipped (%s); using queueing baseline.", exc)

    def reload(self) -> None:
        ok = self._try_load_artifacts()
        if not ok and not self._rebuild_attempted:
            self._rebuild_attempted = True
            self._rebuild_compatible_artifacts()
            self._try_load_artifacts()

    @staticmethod
    def baseline_estimate(
        people_waiting: int,
        active_counters: int,
        avg_service_time_min: float,
        current_queue_length: int,
        historical_avg_wait_min: float,
        priority: str = "standard",
    ) -> float:
        """Deterministic queueing-theory baseline when real historical data is insufficient."""
        counters = max(1, active_counters)
        p_factor = PRIORITY_DISCOUNT.get(priority.lower(), 1.0)
        walkin_pressure = 1.0 + 0.015 * max(0, people_waiting - current_queue_length)
        queue_term = ((max(0, current_queue_length) + 0.7) * avg_service_time_min * p_factor * walkin_pressure) / counters
        blended = 0.72 * queue_term + 0.28 * max(1.0, historical_avg_wait_min)
        return round(max(1.0, blended), 1)

    @staticmethod
    def baseline_congestion(
        people_waiting: int,
        active_counters: int,
        predicted_wait_min: float,
    ) -> str:
        load_ratio = people_waiting / max(1, active_counters)
        if load_ratio >= 5.5 or predicted_wait_min >= 18.0:
            return "High"
        if load_ratio >= 2.8 or predicted_wait_min >= 10.0:
            return "Moderate"
        return "Optimal"

    def predict(
        self,
        *,
        people_waiting: int,
        active_counters: int,
        avg_service_time_min: float,
        current_queue_length: int,
        hour_of_day: int,
        day_of_week: int,
        historical_avg_wait_min: float,
        service_code: str = "GEN",
        priority: str = "standard",
        real_samples_count: Optional[int] = None,
    ) -> Dict[str, Any]:
        """Return deterministic ML or baseline prediction with uncertainty range and congestion."""
        baseline_wait = self.baseline_estimate(
            people_waiting=people_waiting,
            active_counters=active_counters,
            avg_service_time_min=avg_service_time_min,
            current_queue_length=current_queue_length,
            historical_avg_wait_min=historical_avg_wait_min,
            priority=priority,
        )

        effective_real_count = (
            real_samples_count
            if real_samples_count is not None
            else int(self.metadata.get("real_samples_count", 0))
        )
        min_required = int(self.metadata.get("min_real_samples_required", 30))
        is_experimental = effective_real_count < min_required or self.wait_bundle is None

        ml_estimate = baseline_wait
        ensemble_std = float(self.metadata.get("rmse_minutes", 1.5))

        if self.wait_bundle is not None:
            try:
                raw_df = pd.DataFrame(
                    [
                        {
                            "people_waiting": people_waiting,
                            "active_counters": max(1, active_counters),
                            "avg_service_time_min": avg_service_time_min,
                            "current_queue_length": current_queue_length,
                            "hour_of_day": hour_of_day,
                            "day_of_week": day_of_week,
                            "historical_avg_wait_min": historical_avg_wait_min,
                            "service_code": service_code,
                            "priority": priority,
                        }
                    ]
                )
                X = engineer_feature_frame(raw_df)
                pipeline = self.wait_bundle["pipeline"]
                ml_estimate = round(max(1.0, float(pipeline.predict(X)[0])), 1)

                unc_pipe = self.wait_bundle.get("uncertainty_pipeline")
                if unc_pipe is not None:
                    transformed = unc_pipe.named_steps["preprocessor"].transform(X)
                    rf = unc_pipe.named_steps["regressor"]
                    if hasattr(rf, "estimators_"):
                        tree_preds = np.array([tree.predict(transformed)[0] for tree in rf.estimators_])
                        ensemble_std = float(np.std(tree_preds))
            except Exception as exc:
                logger.warning("ML regressor predict fallback triggered (%s); using baseline.", exc)
                ml_estimate = baseline_wait

        # Use queueing baseline as primary operational prediction until >= 30 real records exist
        predicted_wait = baseline_wait if is_experimental else ml_estimate

        rmse_floor = float(self.metadata.get("rmse_minutes", 1.4))
        uncertainty_margin = round(max(0.8, min(12.0, max(ensemble_std * 1.28, rmse_floor * 0.85))), 1)
        if is_experimental:
            uncertainty_margin = round(max(uncertainty_margin, 1.5), 1)

        low_min = round(max(0.5, predicted_wait - uncertainty_margin), 1)
        high_min = round(predicted_wait + uncertainty_margin, 1)

        r2 = float(self.metadata.get("r2_score", 0.88))
        rel_unc = uncertainty_margin / max(2.0, predicted_wait)
        raw_conf = (72.0 if is_experimental else 94.0 * max(0.65, min(1.0, r2 + 0.05))) - rel_unc * 18.0
        confidence_pct = int(max(45, min(97, round(raw_conf))))

        congestion_level = self.baseline_congestion(
            people_waiting=people_waiting,
            active_counters=active_counters,
            predicted_wait_min=predicted_wait,
        )
        if self.surge_pipeline is not None and not is_experimental:
            try:
                raw_df = pd.DataFrame(
                    [
                        {
                            "people_waiting": people_waiting,
                            "active_counters": max(1, active_counters),
                            "avg_service_time_min": avg_service_time_min,
                            "current_queue_length": current_queue_length,
                            "hour_of_day": hour_of_day,
                            "day_of_week": day_of_week,
                            "historical_avg_wait_min": historical_avg_wait_min,
                            "service_code": service_code,
                            "priority": priority,
                        }
                    ]
                )
                X = engineer_feature_frame(raw_df)
                congestion_level = str(self.surge_pipeline.predict(X)[0])
            except Exception as exc:
                logger.warning("ML surge classifier fallback triggered (%s).", exc)

        return {
            "predicted_wait_min": predicted_wait,
            "ml_model_estimate_min": ml_estimate,
            "baseline_wait_min": baseline_wait,
            "uncertainty_margin_min": uncertainty_margin,
            "confidence_interval_min": [low_min, high_min],
            "confidence_pct": confidence_pct,
            "congestion_level": congestion_level,
            "model_status": "experimental" if is_experimental else "calibrated",
            "is_experimental": is_experimental,
            "prediction_method": (
                "baseline_with_experimental_ml" if is_experimental else "sklearn_regressor"
            ),
            "model_name": self.metadata.get("model_name", "BaselineHeuristic"),
            "real_samples_count": effective_real_count,
            "min_real_samples_required": min_required,
            "mae_minutes": self.metadata.get("mae_minutes"),
            "rmse_minutes": self.metadata.get("rmse_minutes"),
            "r2_score": self.metadata.get("r2_score"),
        }
