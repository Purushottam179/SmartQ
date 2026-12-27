import {
  IoTNode,
  MqttBridgeStatus,
  SensorEventLog,
  SensorSourceMode,
  SensorStatus,
  SimulatorStatus,
} from '../types';
import { apiRequest } from './apiClient';

export interface BackendIoTNode {
  id: string;
  device_id: string;
  venue_id: string;
  zone_name: string;
  zone_id: string;
  sensor_type: string;
  source_mode: SensorSourceMode;
  status: SensorStatus;
  error_message?: string | null;
  ir_in_count: number;
  ir_out_count: number;
  net_occupancy: number;
  arrival_rate_per_5min: number;
  ultrasonic_distance_cm: number;
  lane_occupied: boolean;
  queue_density_pct: number;
  rssi_dbm: number;
  firmware_version: string;
  uptime_hours: number;
  last_heartbeat: string;
}

export interface BackendSensorEventLog {
  id: number;
  venue_id: string;
  device_id: string;
  sensor_type: string;
  source_mode: SensorSourceMode;
  event_type: string;
  status: SensorStatus;
  in_delta: number;
  out_delta: number;
  occupancy_after: number;
  ultrasonic_distance_cm: number;
  queue_density_pct: number;
  message?: string | null;
  recorded_at: string;
}

export interface BackendSimulatorStatus {
  mode: SensorSourceMode;
  running: boolean;
  interval_sec: number;
  total_simulated_events: number;
  last_tick_at: string | null;
}

export interface BackendMqttBridgeStatus {
  enabled: boolean;
  connected: boolean;
  broker_host: string;
  broker_port: number;
  subscribed_topic: string;
  messages_received: number;
  validation_errors: number;
  last_message_at: string | null;
  last_error: string | null;
}

export function mapIoTNode(n: BackendIoTNode): IoTNode {
  return {
    id: n.id,
    deviceId: n.device_id,
    venueId: n.venue_id,
    zoneName: n.zone_name,
    zoneId: n.zone_id,
    sensorType: n.sensor_type ?? 'ESP32 + Dual IR + Ultrasonic',
    sourceMode: n.source_mode ?? 'simulation',
    status: n.status,
    errorMessage: n.error_message ?? null,
    irInCount: n.ir_in_count,
    irOutCount: n.ir_out_count,
    netOccupancy: n.net_occupancy,
    arrivalRatePer5Min: n.arrival_rate_per_5min,
    ultrasonicDistanceCm: n.ultrasonic_distance_cm,
    laneOccupied: n.lane_occupied,
    queueDensityPct: n.queue_density_pct,
    rssiDbm: n.rssi_dbm,
    firmwareVersion: n.firmware_version,
    uptimeHours: n.uptime_hours,
    lastHeartbeat: n.last_heartbeat,
  };
}

export function mapSensorLog(l: BackendSensorEventLog): SensorEventLog {
  return {
    id: l.id,
    venueId: l.venue_id,
    deviceId: l.device_id,
    sensorType: l.sensor_type,
    sourceMode: l.source_mode,
    eventType: l.event_type,
    status: l.status,
    inDelta: l.in_delta,
    outDelta: l.out_delta,
    occupancyAfter: l.occupancy_after,
    ultrasonicDistanceCm: l.ultrasonic_distance_cm,
    queueDensityPct: l.queue_density_pct,
    message: l.message ?? null,
    recordedAt: l.recorded_at,
  };
}

export function mapSimulatorStatus(s: BackendSimulatorStatus): SimulatorStatus {
  return {
    mode: s.mode,
    running: s.running,
    intervalSec: s.interval_sec,
    totalSimulatedEvents: s.total_simulated_events,
    lastTickAt: s.last_tick_at,
  };
}

export const iotService = {
  getNodesByVenue: async (venueId: string): Promise<IoTNode[]> => {
    const data = await apiRequest<BackendIoTNode[]>(`/venues/${venueId}/iot/status`);
    return data.map(mapIoTNode);
  },

  getLogsByVenue: async (venueId: string, limit = 30): Promise<SensorEventLog[]> => {
    const data = await apiRequest<BackendSensorEventLog[]>(
      `/venues/${venueId}/iot/logs?limit=${limit}`
    );
    return data.map(mapSensorLog);
  },

  getSimulatorStatus: async (): Promise<SimulatorStatus> => {
    const data = await apiRequest<BackendSimulatorStatus>('/iot/simulator');
    return mapSimulatorStatus(data);
  },

  getMqttStatus: async (): Promise<MqttBridgeStatus> => {
    const data = await apiRequest<BackendMqttBridgeStatus>('/iot/mqtt/status');
    return {
      enabled: data.enabled,
      connected: data.connected,
      brokerHost: data.broker_host,
      brokerPort: data.broker_port,
      subscribedTopic: data.subscribed_topic,
      messagesReceived: data.messages_received,
      validationErrors: data.validation_errors,
      lastMessageAt: data.last_message_at,
      lastError: data.last_error,
    };
  },

  configureSimulator: async (payload: {
    venue_id: string;
    mode?: SensorSourceMode;
    running?: boolean;
    interval_sec?: number;
  }): Promise<SimulatorStatus> => {
    const data = await apiRequest<BackendSimulatorStatus>('/iot/simulator/config', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return mapSimulatorStatus(data);
  },

  triggerSimulatorTick: async (venueId: string): Promise<IoTNode[]> => {
    const data = await apiRequest<BackendIoTNode[]>(
      `/iot/simulator/tick?venue_id=${encodeURIComponent(venueId)}`,
      { method: 'POST' }
    );
    return data.map(mapIoTNode);
  },

  sendDeviceAction: async (
    deviceId: string,
    payload: {
      action: 'entry' | 'exit' | 'status' | 'surge' | 'reset';
      count?: number;
      status?: SensorStatus;
      error_message?: string;
    }
  ): Promise<IoTNode> => {
    const data = await apiRequest<BackendIoTNode>(
      `/iot/devices/${encodeURIComponent(deviceId)}/action`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    return mapIoTNode(data);
  },
};
