# SmartQ Machine Learning Pipeline (Scikit-learn)

SmartQ includes an end-to-end Scikit-learn waiting-time regression and surge classification pipeline under [ml/src/](../ml/src/) integrated with the FastAPI backend via [ml_inference_service.py](../backend/app/services/ml_inference_service.py).

---

## 1. Engineered Features (`ml/src/features.py`)

Both offline training and online FastAPI inference share `engineer_feature_frame()` and `build_preprocessor()` (`ColumnTransformer` with `StandardScaler` + `SimpleImputer` + `OneHotEncoder`) to prevent training-serving skew:

| Feature | Type | Description |
| :--- | :--- | :--- |
| `people_waiting` | Numeric | Effective crowd load (max of waiting tokens and IR occupancy) |
| `active_counters` | Numeric | Number of `online` counters supporting the service category |
| `avg_service_time_min` | Numeric | Mean service duration per visitor for the category |
| `current_queue_length` | Numeric | Active `Waiting` tokens ahead in that category queue |
| `historical_avg_wait_min` | Numeric | Rolling historical mean wait time from SQLite `ServiceLog` |
| `hour_sin`, `hour_cos` | Cyclical | Periodic encoding of hour-of-day (`0–23`) |
| `dow_sin`, `dow_cos`, `is_weekend` | Cyclical/Bool | Day-of-week (`0–6`) temporal features |
| `load_per_counter` | Ratio | Derived `current_queue_length / active_counters` intensity |
| `service_code`, `priority` | Categorical | Service category (`GEN`/`BNK`/`DOC`/`SUP`/`PRI`) & priority tier |

---

## 2. Candidate Training, Evaluation & Current Benchmarks

[train_wait_time.py](../ml/src/train_wait_time.py) compares three candidate Scikit-learn regressors on an 80/20 split using **MAE** and **RMSE**, persisting the lowest-RMSE pipeline alongside a companion `RandomForestRegressor` uncertainty estimator to [ml/artifacts/wait_time_model.joblib](../ml/artifacts/wait_time_model.joblib).

Logged metrics from [ml/artifacts/model_metadata.json](../ml/artifacts/model_metadata.json) (2,400 bootstrap training rows):

| Candidate Model | MAE (min) | RMSE (min) | R² | Notes |
| :--- | :---: | :---: | :---: | :--- |
| **`RandomForestRegressor`** | **1.002** | **1.718** | **0.990** | Selected regression artifact |
| `GradientBoostingRegressor` | 0.946 | 1.754 | 0.989 | Evaluated benchmark |
| `Ridge` | 0.933 | 1.866 | 0.988 | Linear baseline benchmark |

Companion surge classification ([train_surge_classifier.py](../ml/src/train_surge_classifier.py)) achieved **`91.2%` test accuracy** (`0.913` weighted F1) across `Optimal`, `Moderate`, and `High` congestion states.

---

## 3. Experimental vs Calibrated Maturity Guardrail

To prevent misleading predictions before sufficient real operational logs exist:
- **Experimental Regime (`< 30` real `ServiceLog` rows):** API responses explicitly mark `is_experimental: true` (`model_status: "experimental"`) and use the deterministic queueing baseline (`baseline_with_experimental_ml`) while surfacing both the baseline and experimental ML estimate + confidence interval (`±uncertainty_margin_min`).
- **Calibrated Regime (`>= 30` real `ServiceLog` rows):** Once enough completed token logs accumulate in SQLite, triggering retraining (`POST /api/v1/ml/retrain` or running `ml/src/train_wait_time.py`) graduates the model to `is_experimental: false` (`prediction_method: "sklearn_regressor"`).
