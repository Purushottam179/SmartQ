import { MLModelStatusData, MLPredictionData, PriorityLevel } from '../types';
import { apiRequest } from './apiClient';

interface BackendMLPredictionResponse {
  venue_id: string;
  predicted_wait_min: number;
  actual_avg_wait_min: number;
  ml_model_estimate_min: number;
  baseline_wait_min: number;
  uncertainty_margin_min: number;
  confidence_interval_min: [number, number];
  confidence_pct: number;
  congestion_level: string;
  model_status: 'experimental' | 'calibrated';
  is_experimental: boolean;
  prediction_method: string;
  model_name: string;
  real_samples_count: number;
  min_real_samples_required: number;
  mae_minutes: number | null;
  rmse_minutes: number | null;
  r2_score: number | null;
  status_note: string;
}

interface BackendMLModelStatusResponse {
  model_name: string;
  model_maturity: 'experimental' | 'calibrated';
  is_experimental: boolean;
  data_regime: string;
  real_samples_count: number;
  min_real_samples_required: number;
  total_training_rows: number;
  mae_minutes: number | null;
  rmse_minutes: number | null;
  r2_score: number | null;
  surge_accuracy_pct: number | null;
  trained_at: string | null;
}

function mapPrediction(raw: BackendMLPredictionResponse): MLPredictionData {
  return {
    venueId: raw.venue_id,
    predictedWaitMin: raw.predicted_wait_min,
    actualAvgWaitMin: raw.actual_avg_wait_min,
    mlModelEstimateMin: raw.ml_model_estimate_min,
    baselineWaitMin: raw.baseline_wait_min,
    uncertaintyMarginMin: raw.uncertainty_margin_min,
    confidenceIntervalMin: raw.confidence_interval_min,
    confidencePct: raw.confidence_pct,
    congestionLevel: raw.congestion_level,
    modelStatus: raw.model_status,
    isExperimental: raw.is_experimental,
    predictionMethod: raw.prediction_method,
    modelName: raw.model_name,
    realSamplesCount: raw.real_samples_count,
    minRealSamplesRequired: raw.min_real_samples_required,
    maeMinutes: raw.mae_minutes,
    rmseMinutes: raw.rmse_minutes,
    r2Score: raw.r2_score,
    statusNote: raw.status_note,
  };
}

function mapStatus(raw: BackendMLModelStatusResponse): MLModelStatusData {
  return {
    modelName: raw.model_name,
    modelMaturity: raw.model_maturity,
    isExperimental: raw.is_experimental,
    dataRegime: raw.data_regime,
    realSamplesCount: raw.real_samples_count,
    minRealSamplesRequired: raw.min_real_samples_required,
    totalTrainingRows: raw.total_training_rows,
    maeMinutes: raw.mae_minutes,
    rmseMinutes: raw.rmse_minutes,
    r2Score: raw.r2_score,
    surgeAccuracyPct: raw.surge_accuracy_pct,
    trainedAt: raw.trained_at,
  };
}

export interface CustomMLPredictionInput {
  venue_id: string;
  service_category?: string;
  priority?: PriorityLevel;
  people_waiting?: number;
  active_counters?: number;
  avg_service_time_min?: number;
  current_queue_length?: number;
  hour_of_day?: number;
  day_of_week?: number;
  historical_avg_wait_min?: number;
}

export const mlService = {
  getVenuePrediction: async (
    venueId: string,
    serviceCategory = 'GEN',
    priority: PriorityLevel = 'standard'
  ): Promise<MLPredictionData> => {
    const data = await apiRequest<BackendMLPredictionResponse>(
      `/venues/${encodeURIComponent(venueId)}/ml/predict?service_category=${encodeURIComponent(
        serviceCategory
      )}&priority=${priority}`
    );
    return mapPrediction(data);
  },

  predictCustom: async (payload: CustomMLPredictionInput): Promise<MLPredictionData> => {
    const data = await apiRequest<BackendMLPredictionResponse>('/ml/predict', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return mapPrediction(data);
  },

  getStatus: async (): Promise<MLModelStatusData> => {
    const data = await apiRequest<BackendMLModelStatusResponse>('/ml/status');
    return mapStatus(data);
  },

  retrain: async (): Promise<MLModelStatusData> => {
    const data = await apiRequest<BackendMLModelStatusResponse>('/ml/retrain', {
      method: 'POST',
    });
    return mapStatus(data);
  },
};
