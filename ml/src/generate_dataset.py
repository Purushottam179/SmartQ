"""Dataset generation & historical SQLite ServiceLog extraction for SmartQ ML."""

from __future__ import annotations

import math
from pathlib import Path
import sqlite3
from typing import Tuple

import numpy as np
import pandas as pd


ML_DIR = Path(__file__).resolve().parents[1]
RAW_DATA_PATH = ML_DIR / "data" / "raw" / "synthetic_queue_history.csv"
PROCESSED_DATA_PATH = ML_DIR / "data" / "processed" / "training_dataset.csv"
DEFAULT_SQLITE_PATH = ML_DIR.parent / "backend" / "smartq.db"

SERVICE_DEFAULTS = {
    "GEN": 4.5,
    "BNK": 6.0,
    "DOC": 7.5,
    "SUP": 5.5,
    "PRI": 4.0,
}

PRIORITY_MULTIPLIER = {
    "emergency": 0.35,
    "priority": 0.65,
    "standard": 1.0,
}


def generate_synthetic_dataset(
    n_samples: int = 2400,
    seed: int = 42,
    save_path: Path = RAW_DATA_PATH,
) -> pd.DataFrame:
    """Generate realistic multi-service queue telemetry & waiting-time training data."""
    rng = np.random.default_rng(seed)

    service_codes = rng.choice(["GEN", "BNK", "DOC", "SUP", "PRI"], size=n_samples, p=[0.28, 0.25, 0.18, 0.17, 0.12])
    priorities = []
    for sc in service_codes:
        if sc == "PRI":
            priorities.append(rng.choice(["priority", "emergency"], p=[0.75, 0.25]))
        else:
            priorities.append(rng.choice(["standard", "priority", "emergency"], p=[0.80, 0.16, 0.04]))
    priorities = np.array(priorities)

    hours = rng.integers(8, 21, size=n_samples)
    days_of_week = rng.integers(0, 7, size=n_samples)

    # Diurnal rush pattern: morning (10-12) and afternoon (15-17) peaks
    rush_factor = np.array(
        [
            1.0
            + 0.35 * math.exp(-((h - 11.0) ** 2) / 3.5)
            + 0.25 * math.exp(-((h - 16.0) ** 2) / 3.5)
            for h in hours
        ]
    )
    weekend_factor = np.where(days_of_week >= 5, 0.85, 1.05)

    active_counters = rng.integers(1, 6, size=n_samples)
    current_queue_length = np.clip(
        np.round(rng.poisson(lam=5.5 * rush_factor * weekend_factor)), 0, 35
    ).astype(int)

    # People waiting includes physical walk-in crowd measured by IR sensors
    walkin_extra = np.clip(rng.poisson(lam=3.0 * rush_factor), 0, 25)
    people_waiting = current_queue_length + walkin_extra

    avg_service_time_min = np.array(
        [round(SERVICE_DEFAULTS[sc] * rng.uniform(0.88, 1.15), 2) for sc in service_codes]
    )

    # Historical rolling average wait reflects recent queue conditions
    base_expected = np.array(
        [
            ((ql + 0.6) * avg_t * PRIORITY_MULTIPLIER[p]) / max(1, cnt)
            for ql, avg_t, p, cnt in zip(
                current_queue_length, avg_service_time_min, priorities, active_counters
            )
        ]
    )
    historical_avg_wait_min = np.clip(
        np.round(base_expected * rng.uniform(0.82, 1.18) + rng.normal(0.5, 0.8, size=n_samples), 2),
        1.0,
        90.0,
    )

    # Ground-truth actual waiting time incorporates physical crowding, rush hours, and counter capacity
    physical_pressure = 1.0 + 0.014 * np.maximum(0, people_waiting - current_queue_length)
    actual_wait_min = np.clip(
        np.round(
            (0.68 * base_expected * physical_pressure * (0.9 + 0.1 * rush_factor))
            + (0.32 * historical_avg_wait_min)
            + rng.normal(0.0, 0.9, size=n_samples),
            2,
        ),
        0.8,
        120.0,
    )

    # Congestion label derived from queue saturation & physical crowding
    load_ratio = people_waiting / np.maximum(1, active_counters)
    congestion_level = np.where(
        (load_ratio >= 5.5) | (actual_wait_min >= 18.0),
        "High",
        np.where((load_ratio >= 2.8) | (actual_wait_min >= 10.0), "Moderate", "Optimal"),
    )

    df = pd.DataFrame(
        {
            "people_waiting": people_waiting,
            "active_counters": active_counters,
            "avg_service_time_min": avg_service_time_min,
            "current_queue_length": current_queue_length,
            "hour_of_day": hours,
            "day_of_week": days_of_week,
            "historical_avg_wait_min": historical_avg_wait_min,
            "service_code": service_codes,
            "priority": priorities,
            "actual_wait_min": actual_wait_min,
            "congestion_level": congestion_level,
            "data_origin": "synthetic",
        }
    )

    save_path.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(save_path, index=False)
    return df


def extract_real_service_logs(sqlite_path: Path = DEFAULT_SQLITE_PATH) -> pd.DataFrame:
    """Extract real completed token records from SQLite service_logs when available."""
    if not sqlite_path.exists():
        return pd.DataFrame()

    conn = sqlite3.connect(str(sqlite_path))
    try:
        tables = {
            row[0]
            for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
        }
        if "service_logs" not in tables:
            return pd.DataFrame()

        query = """
            SELECT
                service_code,
                priority,
                queue_length_at_issue AS current_queue_length,
                active_counters_at_issue AS active_counters,
                sensor_occupancy_at_issue,
                actual_wait_min,
                service_duration_min AS avg_service_time_min,
                logged_at
            FROM service_logs
            WHERE actual_wait_min IS NOT NULL
            ORDER BY logged_at ASC
        """
        raw = pd.read_sql_query(query, conn)
    finally:
        conn.close()

    if raw.empty:
        return raw

    logged_dt = pd.to_datetime(raw["logged_at"], utc=True, errors="coerce").fillna(
        pd.Timestamp.utcnow()
    )
    raw["hour_of_day"] = logged_dt.dt.hour.astype(int)
    raw["day_of_week"] = logged_dt.dt.dayofweek.astype(int)
    raw["people_waiting"] = np.maximum(
        raw["current_queue_length"].astype(int),
        raw["sensor_occupancy_at_issue"].fillna(0).astype(int),
    )
    raw["avg_service_time_min"] = raw["avg_service_time_min"].fillna(5.5).clip(lower=1.0)
    # Expanding historical mean (shifted by 1 to avoid target leakage)
    expanding_hist = raw["actual_wait_min"].expanding().mean().shift(1)
    raw["historical_avg_wait_min"] = expanding_hist.fillna(raw["actual_wait_min"].mean()).round(2)

    load_ratio = raw["people_waiting"] / np.maximum(1, raw["active_counters"])
    raw["congestion_level"] = np.where(
        (load_ratio >= 5.5) | (raw["actual_wait_min"] >= 18.0),
        "High",
        np.where((load_ratio >= 2.8) | (raw["actual_wait_min"] >= 10.0), "Moderate", "Optimal"),
    )
    raw["data_origin"] = "real"

    cols = [
        "people_waiting",
        "active_counters",
        "avg_service_time_min",
        "current_queue_length",
        "hour_of_day",
        "day_of_week",
        "historical_avg_wait_min",
        "service_code",
        "priority",
        "actual_wait_min",
        "congestion_level",
        "data_origin",
    ]
    return raw[cols]


def load_combined_training_data(
    sqlite_path: Path = DEFAULT_SQLITE_PATH,
    min_real_samples: int = 30,
) -> Tuple[pd.DataFrame, int, str]:
    """Combine real SQLite ServiceLogs with synthetic bootstrap data when real data is scarce."""
    real_df = extract_real_service_logs(sqlite_path)
    real_count = len(real_df)

    if real_count >= min_real_samples:
        PROCESSED_DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
        real_df.to_csv(PROCESSED_DATA_PATH, index=False)
        return real_df, real_count, "calibrated_historical"

    synth_df = (
        pd.read_csv(RAW_DATA_PATH)
        if RAW_DATA_PATH.exists()
        else generate_synthetic_dataset()
    )
    if real_count > 0:
        # Upweight real completed logs 3x while retaining experimental bootstrap status
        combined = pd.concat([synth_df, real_df, real_df, real_df], ignore_index=True)
    else:
        combined = synth_df

    PROCESSED_DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
    combined.to_csv(PROCESSED_DATA_PATH, index=False)
    return combined, real_count, "experimental_bootstrap"


if __name__ == "__main__":
    df_synth = generate_synthetic_dataset()
    print(f"Generated {len(df_synth)} synthetic training rows -> {RAW_DATA_PATH}")
