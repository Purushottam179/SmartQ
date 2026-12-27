"""Shared Scikit-learn feature engineering & preprocessing for training-serving parity."""

from __future__ import annotations

import math
from typing import List

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler


NUMERIC_FEATURES: List[str] = [
    "people_waiting",
    "active_counters",
    "avg_service_time_min",
    "current_queue_length",
    "historical_avg_wait_min",
    "hour_sin",
    "hour_cos",
    "dow_sin",
    "dow_cos",
    "is_weekend",
    "load_per_counter",
]

CATEGORICAL_FEATURES: List[str] = [
    "service_code",
    "priority",
]

MODEL_INPUT_COLUMNS: List[str] = NUMERIC_FEATURES + CATEGORICAL_FEATURES


def engineer_feature_frame(df: pd.DataFrame) -> pd.DataFrame:
    """Transform raw queue & temporal inputs into deterministic ML features."""
    out = pd.DataFrame(index=df.index)

    people_waiting = pd.to_numeric(df["people_waiting"], errors="coerce").fillna(0).clip(lower=0)
    active_counters = pd.to_numeric(df["active_counters"], errors="coerce").fillna(1).clip(lower=1)
    avg_service = (
        pd.to_numeric(df["avg_service_time_min"], errors="coerce").fillna(5.5).clip(lower=0.5)
    )
    queue_len = pd.to_numeric(df["current_queue_length"], errors="coerce").fillna(0).clip(lower=0)
    hist_wait = (
        pd.to_numeric(df["historical_avg_wait_min"], errors="coerce")
        .fillna(avg_service)
        .clip(lower=0.5)
    )

    hour = pd.to_numeric(df["hour_of_day"], errors="coerce").fillna(12).mod(24)
    dow = pd.to_numeric(df["day_of_week"], errors="coerce").fillna(2).mod(7)

    out["people_waiting"] = people_waiting.astype(float)
    out["active_counters"] = active_counters.astype(float)
    out["avg_service_time_min"] = avg_service.astype(float)
    out["current_queue_length"] = queue_len.astype(float)
    out["historical_avg_wait_min"] = hist_wait.astype(float)
    out["hour_sin"] = np.sin(2.0 * math.pi * hour / 24.0)
    out["hour_cos"] = np.cos(2.0 * math.pi * hour / 24.0)
    out["dow_sin"] = np.sin(2.0 * math.pi * dow / 7.0)
    out["dow_cos"] = np.cos(2.0 * math.pi * dow / 7.0)
    out["is_weekend"] = (dow >= 5).astype(float)
    out["load_per_counter"] = queue_len / active_counters

    out["service_code"] = df["service_code"].fillna("GEN").astype(str).str.upper()
    out["priority"] = df["priority"].fillna("standard").astype(str).str.lower()
    return out[MODEL_INPUT_COLUMNS]


def build_preprocessor() -> ColumnTransformer:
    """Create the Scikit-learn preprocessing pipeline (imputation + scaling + one-hot)."""
    numeric_transformer = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
        ]
    )

    categorical_transformer = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("encoder", OneHotEncoder(handle_unknown="ignore")),
        ]
    )

    return ColumnTransformer(
        transformers=[
            ("num", numeric_transformer, NUMERIC_FEATURES),
            ("cat", categorical_transformer, CATEGORICAL_FEATURES),
        ]
    )
