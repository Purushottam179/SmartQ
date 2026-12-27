"""Train Scikit-learn RandomForestClassifier for queue congestion level detection."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Dict

import joblib
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline

from features import build_preprocessor, engineer_feature_frame
from generate_dataset import DEFAULT_SQLITE_PATH, load_combined_training_data


ML_DIR = Path(__file__).resolve().parents[1]
ARTIFACTS_DIR = ML_DIR / "artifacts"
SURGE_MODEL_PATH = ARTIFACTS_DIR / "surge_classifier.joblib"
METADATA_PATH = ARTIFACTS_DIR / "model_metadata.json"


def train_and_save_surge_classifier(
    sqlite_path: Path = DEFAULT_SQLITE_PATH,
) -> Dict[str, float]:
    """Train RandomForestClassifier to classify Optimal / Moderate / High congestion."""
    df, _, _ = load_combined_training_data(sqlite_path=sqlite_path)
    X_features = engineer_feature_frame(df)
    y = df["congestion_level"].astype(str).values

    X_train, X_test, y_train, y_test = train_test_split(
        X_features, y, test_size=0.2, random_state=42, stratify=y
    )

    clf_pipeline = Pipeline(
        steps=[
            ("preprocessor", build_preprocessor()),
            (
                "classifier",
                RandomForestClassifier(
                    n_estimators=100,
                    max_depth=10,
                    random_state=42,
                    n_jobs=-1,
                ),
            ),
        ]
    )
    clf_pipeline.fit(X_train, y_train)
    preds = clf_pipeline.predict(X_test)

    acc = float(accuracy_score(y_test, preds))
    f1 = float(f1_score(y_test, preds, average="weighted"))

    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump(clf_pipeline, SURGE_MODEL_PATH)

    if METADATA_PATH.exists():
        with open(METADATA_PATH, "r", encoding="utf-8") as fh:
            meta = json.load(fh)
        meta["surge_accuracy_pct"] = round(acc * 100.0, 1)
        meta["surge_f1_weighted"] = round(f1, 3)
        with open(METADATA_PATH, "w", encoding="utf-8") as fh:
            json.dump(meta, fh, indent=2)

    return {"accuracy": round(acc, 4), "f1_weighted": round(f1, 4)}


if __name__ == "__main__":
    metrics = train_and_save_surge_classifier()
    print(json.dumps(metrics, indent=2))
