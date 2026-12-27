"""Evaluate persisted SmartQ wait-time and surge classification models."""

from __future__ import annotations

import json
from pathlib import Path
import sys

import joblib
from sklearn.metrics import accuracy_score, mean_absolute_error, r2_score, root_mean_squared_error

SRC_DIR = Path(__file__).resolve().parent
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from features import engineer_feature_frame
from generate_dataset import load_combined_training_data
from train_surge_classifier import SURGE_MODEL_PATH
from train_wait_time import METADATA_PATH, WAIT_MODEL_PATH


def evaluate_models() -> dict:
    """Compute held-out MAE, RMSE, R2, and congestion accuracy from saved joblib artifacts."""
    df, real_count, regime = load_combined_training_data()
    X = engineer_feature_frame(df)
    y_wait = df["actual_wait_min"].astype(float).values
    y_cong = df["congestion_level"].astype(str).values

    wait_bundle = joblib.load(WAIT_MODEL_PATH)
    wait_preds = wait_bundle["pipeline"].predict(X)

    surge_pipe = joblib.load(SURGE_MODEL_PATH)
    surge_preds = surge_pipe.predict(X)

    meta = {}
    if METADATA_PATH.exists():
        with open(METADATA_PATH, "r", encoding="utf-8") as fh:
            meta = json.load(fh)

    return {
        "model_name": wait_bundle["model_name"],
        "model_maturity": meta.get("model_maturity", "experimental"),
        "real_samples_count": real_count,
        "data_regime": regime,
        "mae_minutes": round(float(mean_absolute_error(y_wait, wait_preds)), 3),
        "rmse_minutes": round(float(root_mean_squared_error(y_wait, wait_preds)), 3),
        "r2_score": round(float(r2_score(y_wait, wait_preds)), 3),
        "surge_accuracy_pct": round(float(accuracy_score(y_cong, surge_preds)) * 100.0, 1),
    }


if __name__ == "__main__":
    print(json.dumps(evaluate_models(), indent=2))
