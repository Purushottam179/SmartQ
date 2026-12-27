"""Train and evaluate Scikit-learn regression models for SmartQ waiting-time prediction."""

from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any, Dict

import joblib
import numpy as np
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, r2_score, root_mean_squared_error
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline

from features import build_preprocessor, engineer_feature_frame
from generate_dataset import DEFAULT_SQLITE_PATH, load_combined_training_data


ML_DIR = Path(__file__).resolve().parents[1]
ARTIFACTS_DIR = ML_DIR / "artifacts"
WAIT_MODEL_PATH = ARTIFACTS_DIR / "wait_time_model.joblib"
METADATA_PATH = ARTIFACTS_DIR / "model_metadata.json"

MIN_REAL_SAMPLES_FOR_CALIBRATED = 30


def train_and_save_wait_time_model(
    sqlite_path: Path = DEFAULT_SQLITE_PATH,
    min_real_samples: int = MIN_REAL_SAMPLES_FOR_CALIBRATED,
) -> Dict[str, Any]:
    """Train candidate Scikit-learn regressors, evaluate MAE & RMSE, and persist best pipeline."""
    df, real_count, data_regime = load_combined_training_data(
        sqlite_path=sqlite_path,
        min_real_samples=min_real_samples,
    )

    X_features = engineer_feature_frame(df)
    y = df["actual_wait_min"].astype(float).values

    X_train, X_test, y_train, y_test = train_test_split(
        X_features, y, test_size=0.2, random_state=42
    )

    candidates = {
        "RandomForestRegressor": RandomForestRegressor(
            n_estimators=120,
            max_depth=12,
            min_samples_leaf=3,
            random_state=42,
            n_jobs=-1,
        ),
        "GradientBoostingRegressor": GradientBoostingRegressor(
            n_estimators=140,
            learning_rate=0.06,
            max_depth=4,
            random_state=42,
        ),
        "Ridge": Ridge(alpha=1.0),
    }

    best_name = ""
    best_pipeline: Pipeline | None = None
    best_metrics: Dict[str, float] = {}
    all_candidate_metrics: Dict[str, Dict[str, float]] = {}

    for name, estimator in candidates.items():
        pipe = Pipeline(
            steps=[
                ("preprocessor", build_preprocessor()),
                ("regressor", estimator),
            ]
        )
        pipe.fit(X_train, y_train)
        preds = pipe.predict(X_test)

        mae = float(mean_absolute_error(y_test, preds))
        rmse = float(root_mean_squared_error(y_test, preds))
        r2 = float(r2_score(y_test, preds))
        residual_std = float(np.std(y_test - preds))

        metrics = {
            "mae": round(mae, 3),
            "rmse": round(rmse, 3),
            "r2": round(r2, 3),
            "residual_std": round(residual_std, 3),
        }
        all_candidate_metrics[name] = metrics

        if not best_metrics or rmse < best_metrics["rmse"]:
            best_name = name
            best_pipeline = pipe
            best_metrics = metrics

    assert best_pipeline is not None

    # Also train a companion RandomForest uncertainty estimator if another regressor won
    # so per-prediction variance can always be estimated deterministically without randomness.
    if best_name == "RandomForestRegressor":
        uncertainty_pipeline = best_pipeline
    else:
        uncertainty_pipeline = Pipeline(
            steps=[
                ("preprocessor", build_preprocessor()),
                (
                    "regressor",
                    RandomForestRegressor(
                        n_estimators=80,
                        max_depth=10,
                        min_samples_leaf=3,
                        random_state=42,
                        n_jobs=-1,
                    ),
                ),
            ]
        )
        uncertainty_pipeline.fit(X_train, y_train)

    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump(
        {
            "model_name": best_name,
            "pipeline": best_pipeline,
            "uncertainty_pipeline": uncertainty_pipeline,
        },
        WAIT_MODEL_PATH,
    )

    is_experimental = real_count < min_real_samples
    metadata: Dict[str, Any] = {
        "model_name": best_name,
        "model_maturity": "experimental" if is_experimental else "calibrated",
        "is_experimental": is_experimental,
        "data_regime": data_regime,
        "real_samples_count": int(real_count),
        "min_real_samples_required": int(min_real_samples),
        "total_training_rows": int(len(df)),
        "mae_minutes": best_metrics["mae"],
        "rmse_minutes": best_metrics["rmse"],
        "r2_score": best_metrics["r2"],
        "residual_std_minutes": best_metrics["residual_std"],
        "candidate_benchmarks": all_candidate_metrics,
        "trained_at": datetime.now(timezone.utc).isoformat(),
    }

    with open(METADATA_PATH, "w", encoding="utf-8") as fh:
        json.dump(metadata, fh, indent=2)

    return metadata


if __name__ == "__main__":
    result = train_and_save_wait_time_model()
    print(json.dumps(result, indent=2))
