import React from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Cpu,
  Flame,
  FlaskConical,
  PauseCircle,
  PlayCircle,
  Radio,
  RefreshCw,
  Terminal,
  Users,
  Zap,
} from 'lucide-react';
import { StatCard } from '../components/common/StatCard';
import { EmptyState } from '../components/common/StateFeedback';
import { OccupancyMeter } from '../components/iot/OccupancyMeter';
import { SensorStatusGrid } from '../components/iot/SensorStatusGrid';
import { useSmartQ } from '../context/SmartQContext';
import { formatClockTime } from '../utils/formatters';

const INTERVAL_OPTIONS = [1, 2, 3, 5, 10];

export const IoTMonitoringPage: React.FC = () => {
  const {
    currentUser,
    activeVenue,
    iotNodes,
    sensorLogs,
    simulatorStatus,
    mqttStatus,
    metrics,
    settings,
    configureSimulator,
    triggerSimulatorTick,
    sendSensorAction,
    triggerCrowdSurge,
    normalizeSensors,
  } = useSmartQ();

  const isSimMode = simulatorStatus.mode === 'simulation';
  const canControlIot = currentUser?.role === 'super_admin';
  const primaryNode = iotNodes[0];

  const sampleHardwarePayload = primaryNode
    ? {
        device_id: 'ESP32-HW-NODE-01',
        venue_code: activeVenue.code,
        zone_id: primaryNode.zoneId,
        sensor_type: 'ESP32 + Dual IR + Ultrasonic',
        source_mode: 'hardware',
        status: 'Online',
        ir_in_delta: 2,
        ir_out_delta: 1,
        net_occupancy: primaryNode.netOccupancy,
        ultrasonic_distance_cm: primaryNode.ultrasonicDistanceCm,
        lane_occupied: primaryNode.laneOccupied,
        queue_density_pct: primaryNode.queueDensityPct,
      }
    : null;

  return (
    <div className="space-y-6 animate-fade-in-up">
      {/* Mode Distinction Banner (Virtual Simulation Mode vs Real ESP32 Hardware Mode) */}
      <div
        className={`rounded-2xl border p-5 shadow-card transition-colors ${
          isSimMode
            ? 'border-amber-200 bg-gradient-to-r from-amber-50/90 via-white to-sky-50/70'
            : 'border-emerald-200 bg-gradient-to-r from-emerald-50/90 via-white to-navy-900/5'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                isSimMode ? 'bg-amber-500 text-white' : 'bg-emerald-600 text-white'
              }`}
            >
              {isSimMode ? (
                <FlaskConical className="h-5 w-5" />
              ) : (
                <Radio className="h-5 w-5" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider ${
                    isSimMode
                      ? 'bg-amber-500/15 text-amber-900 ring-1 ring-amber-400/40'
                      : 'bg-emerald-500/15 text-emerald-900 ring-1 ring-emerald-400/40'
                  }`}
                >
                  {isSimMode ? 'Virtual Simulation Mode' : 'Real ESP32 Hardware Mode'}
                </span>
                <span className="font-mono text-xs text-slate-500">
                  {isSimMode
                    ? `${simulatorStatus.totalSimulatedEvents} simulated events generated`
                    : 'Synthetic event loop stopped'}
                </span>
              </div>

              <h2 className="mt-1 text-base font-bold text-navy-900">
                {isSimMode
                  ? 'Virtual People-Counting Simulator Active (ESP32 + Dual IR Emulation)'
                  : 'Hardware Ingestion Active — Listening for Physical ESP32 Sensors'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                {isSimMode
                  ? 'Simulates visitors entering and leaving the waiting zone at configurable intervals. Switch to Hardware Mode anytime when real ESP32 devices are connected.'
                  : `Physical ESP32 nodes publish directly to MQTT (${settings.mqttTopicPrefix}/${activeVenue.code}/+/telemetry) or HTTP POST /api/v1/iot/telemetry.`}
              </p>
            </div>
          </div>

          {/* Mode Toggle Buttons (Super Admin only) */}
          {canControlIot ? (
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
              <button
                type="button"
                onClick={() => {
                  void configureSimulator({ mode: 'simulation', running: true });
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                  isSimMode
                    ? 'bg-amber-500 text-white shadow-sm'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                <FlaskConical className="h-3.5 w-3.5" />
                Simulation Mode
              </button>
              <button
                type="button"
                onClick={() => {
                  void configureSimulator({ mode: 'hardware', running: false });
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                  !isSimMode
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                <Radio className="h-3.5 w-3.5" />
                Real Hardware Mode
              </button>
            </div>
          ) : (
            <span className="rounded-xl border border-slate-200 bg-white/80 px-3 py-1.5 text-xs font-semibold text-slate-600">
              Read-Only Telemetry (Hardware control requires Super Admin)
            </span>
          )}
        </div>

        {/* Configurable Simulation Controls (Super Admin only) */}
        {isSimMode && canControlIot && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 pt-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  void configureSimulator({ running: !simulatorStatus.running });
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                  simulatorStatus.running
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {simulatorStatus.running ? (
                  <>
                    <PauseCircle className="h-4 w-4 text-emerald-600" />
                    Auto-Simulation: Running
                  </>
                ) : (
                  <>
                    <PlayCircle className="h-4 w-4 text-slate-500" />
                    Auto-Simulation: Paused
                  </>
                )}
              </button>

              <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs">
                <span className="font-semibold text-slate-600">Interval:</span>
                <select
                  value={simulatorStatus.intervalSec}
                  onChange={(e) => {
                    void configureSimulator({ intervalSec: Number(e.target.value) });
                  }}
                  aria-label="Simulation Interval"
                  className="bg-transparent font-mono font-bold text-navy-900 outline-none"
                >
                  {INTERVAL_OPTIONS.map((sec) => (
                    <option key={sec} value={sec}>
                      Every {sec}s
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => {
                  void triggerSimulatorTick();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs font-bold text-sky-800 hover:bg-sky-100"
              >
                <Zap className="h-3.5 w-3.5" />
                Generate Event Now
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={triggerCrowdSurge}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-rose-700"
              >
                <Flame className="h-3.5 w-3.5" />
                Simulate Surge
              </button>

              <button
                type="button"
                onClick={normalizeSensors}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reset Baseline
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Live Occupancy, Entry, Exit & Sensor Health KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          variant="navy"
          title="Current Occupancy"
          value={metrics.netPhysicalOccupancy}
          icon={Users}
          delta={`Capacity ${activeVenue.maxZoneCapacity}`}
          subtitle={isSimMode ? 'Simulated IR net headcount' : 'Live ESP32 IR net headcount'}
        />
        <StatCard
          title="Total Entry Count"
          value={metrics.totalEntriesToday.toLocaleString()}
          icon={ArrowUpRight}
          delta="IR In"
          deltaTone="positive"
          subtitle="Visitors entering waiting area"
        />
        <StatCard
          title="Total Exit Count"
          value={metrics.totalExitsToday.toLocaleString()}
          icon={ArrowDownRight}
          delta="IR Out"
          deltaTone="neutral"
          subtitle="Visitors leaving waiting area"
        />
        <StatCard
          title="Sensor Fleet Status"
          value={`${metrics.onlineSensors} Online`}
          icon={Cpu}
          delta={`${metrics.errorSensors} Error • ${metrics.offlineSensors} Offline`}
          deltaTone={metrics.errorSensors > 0 || metrics.offlineSensors > 0 ? 'negative' : 'positive'}
          subtitle={`${iotNodes.length} deployed node(s) in ${activeVenue.shortName}`}
        />
      </div>

      {/* Physical Occupancy Gauge */}
      <OccupancyMeter
        nodes={iotNodes}
        maxCapacity={activeVenue.maxZoneCapacity}
        surgeThresholdPct={settings.surgeThresholdPct}
        sourceMode={simulatorStatus.mode}
      />

      {/* Sensor Cards Grid (Device ID, Sensor Type, Status, Last Received, Occupancy, Entry, Exit) */}
      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-navy-900">
            Sensor Nodes ({iotNodes.length})
          </h3>
          <span className="text-xs text-slate-500">
            Test Online / Offline / Error states or manual entry & exit counts directly on any node
          </span>
        </div>
        <SensorStatusGrid
          nodes={iotNodes}
          onSensorAction={
            canControlIot
              ? (deviceId, action, opts) => {
                  void sendSensorAction(deviceId, action, opts);
                }
              : undefined
          }
        />
      </div>

      {/* Persisted Sensor Event Log + ESP32 Hardware Contract */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card xl:col-span-7">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2 text-xs font-bold text-navy-900">
              <Activity className="h-4 w-4 text-emerald-600" />
              Persisted Sensor Event Stream
            </div>
            <span className="font-mono text-[11px] text-slate-400">
              Latest {sensorLogs.length} events
            </span>
          </div>

          <div className="mt-3 max-h-72 space-y-2 overflow-y-auto scrollbar-thin pr-1">
            {sensorLogs.length === 0 ? (
              <EmptyState
                icon={Cpu}
                title="No telemetry events yet"
                description="Waiting for ESP32 MQTT messages or virtual simulator events."
                compact
              />
            ) : (
              sensorLogs.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2 font-mono text-[11px]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-slate-400">{formatClockTime(entry.recordedAt)}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                      entry.sourceMode === 'simulation'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {entry.sourceMode === 'simulation' ? 'SIM' : 'HW'}
                  </span>
                  <span className="truncate font-bold text-navy-900">{entry.deviceId}</span>
                  <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                    {entry.eventType}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-slate-600 tabular-nums">
                  <span>
                    In:<strong className="text-emerald-700">+{entry.inDelta}</strong> Out:
                    <strong className="text-slate-800">-{entry.outDelta}</strong>
                  </span>
                  <span>
                    Occ:<strong className="text-navy-900">{entry.occupancyAfter}</strong>
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-bold ${
                      entry.status === 'Error'
                        ? 'bg-rose-100 text-rose-700'
                        : entry.status === 'Offline'
                          ? 'bg-slate-200 text-slate-700'
                          : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {entry.status}
                  </span>
                </div>
              </div>
              ))
            )}
          </div>
        </div>

        {sampleHardwarePayload && (
          <div className="rounded-2xl border border-navy-800 bg-navy-950 p-5 text-slate-200 shadow-card xl:col-span-5">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2 text-xs font-bold text-sky-300">
                <Terminal className="h-4 w-4" />
                ESP32 MQTT Broker & Payload Contract
              </div>
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                  mqttStatus.connected
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-amber-500/20 text-amber-300'
                }`}
              >
                {mqttStatus.connected
                  ? `MQTT Connected (${mqttStatus.messagesReceived} rx)`
                  : 'Broker Standby'}
              </span>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/5 px-3 py-2 font-mono text-[11px] text-slate-300">
              <span>
                {mqttStatus.brokerHost}:{mqttStatus.brokerPort} • {mqttStatus.subscribedTopic}
              </span>
              <span>Errors: {mqttStatus.validationErrors}</span>
            </div>
            <p className="mt-2 text-[11px] text-slate-400">
              Physical ESP32 firmware (`iot/esp32/smartq_node`) publishes this schema over MQTT to
              `smartq/{activeVenue.code}/{primaryNode.zoneId}/events` and `/heartbeat`.
            </p>
            <pre className="mt-2 overflow-x-auto font-mono text-xs leading-relaxed text-sky-100">
              {JSON.stringify(sampleHardwarePayload, null, 2)}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
};
