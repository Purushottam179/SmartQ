import React from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Cpu,
  FlaskConical,
  Power,
  Radar,
  Radio,
  Wifi,
} from 'lucide-react';
import { IoTNode, SensorStatus } from '../../types';
import { formatClockTime, formatElapsedSince } from '../../utils/formatters';
import { StatusBadge } from '../common/StatusBadge';

interface SensorStatusGridProps {
  nodes: IoTNode[];
  onSensorAction?: (
    deviceId: string,
    action: 'entry' | 'exit' | 'status' | 'surge' | 'reset',
    options?: { count?: number; status?: SensorStatus; errorMessage?: string }
  ) => void;
}

export const SensorStatusGrid: React.FC<SensorStatusGridProps> = ({
  nodes,
  onSensorAction,
}) => {
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      {nodes.map((node) => {
        const tone =
          node.status === 'Online' ? 'emerald' : node.status === 'Offline' ? 'neutral' : 'rose';
        const isSimulated = node.sourceMode === 'simulation';

        return (
          <div
            key={node.id}
            className={`rounded-2xl border bg-white p-5 shadow-card transition-all hover:shadow-card-hover ${
              node.status === 'Error'
                ? 'border-rose-300 ring-1 ring-rose-200'
                : node.status === 'Offline'
                  ? 'border-slate-300 opacity-90'
                  : 'border-slate-200/90 hover:border-slate-300'
            }`}
          >
            {/* Header: Device ID, Sensor Type, Mode Pill & Connection Status */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                    node.status === 'Error'
                      ? 'bg-rose-600 text-white'
                      : node.status === 'Offline'
                        ? 'bg-slate-200 text-slate-500'
                        : 'bg-navy-900 text-sky-300'
                  }`}
                >
                  <Cpu className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-extrabold text-navy-900">
                      {node.deviceId}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                        isSimulated
                          ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
                          : 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                      }`}
                    >
                      {isSimulated ? (
                        <>
                          <FlaskConical className="h-3 w-3" />
                          Simulated
                        </>
                      ) : (
                        <>
                          <Radio className="h-3 w-3" />
                          ESP32 Hardware
                        </>
                      )}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs font-semibold text-slate-700">{node.sensorType}</p>
                  <p className="text-[11px] text-slate-400">
                    {node.zoneName} ({node.zoneId})
                  </p>
                </div>
              </div>

              <StatusBadge
                label={node.status}
                tone={tone}
                pulse={node.status === 'Online'}
              />
            </div>

            {/* Diagnostic Banner on Error or Offline */}
            {node.status !== 'Online' && (
              <div
                className={`mt-3 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
                  node.status === 'Error'
                    ? 'border-rose-200 bg-rose-50 text-rose-800'
                    : 'border-slate-200 bg-slate-100 text-slate-700'
                }`}
              >
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  {node.errorMessage ||
                    (node.status === 'Offline'
                      ? 'Device offline — awaiting heartbeat.'
                      : 'Sensor fault detected.')}
                </span>
              </div>
            )}

            {/* Required Metrics: Current Occupancy, Entry Count, Exit Count */}
            <div className="mt-4 grid grid-cols-3 gap-3">
              <div className="rounded-xl border border-slate-200/70 bg-navy-900 p-3 text-white">
                <p className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                  Current Occupancy
                </p>
                <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums">
                  {node.netOccupancy}
                </p>
                <p className="text-[10px] text-slate-300">Persons in zone</p>
              </div>

              <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/70 p-3">
                <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  Entry Count
                </p>
                <p className="mt-1 font-mono text-2xl font-extrabold text-emerald-900 tabular-nums">
                  {node.irInCount}
                </p>
                <p className="text-[10px] text-emerald-700">Total IR In</p>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3">
                <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <ArrowDownRight className="h-3.5 w-3.5" />
                  Exit Count
                </p>
                <p className="mt-1 font-mono text-2xl font-extrabold text-navy-900 tabular-nums">
                  {node.irOutCount}
                </p>
                <p className="text-[10px] text-slate-500">Total IR Out</p>
              </div>
            </div>

            {/* Last Received Data & Ultrasonic Telemetry */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/60 px-3.5 py-2.5 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <Radar className="h-3.5 w-3.5 text-sky-600" />
                Ultrasonic:{' '}
                <strong className="font-mono text-navy-900">
                  {node.ultrasonicDistanceCm} cm
                </strong>{' '}
                ({node.queueDensityPct}% density)
              </span>
              <span className="inline-flex items-center gap-1 font-mono">
                <Wifi className="h-3.5 w-3.5 text-slate-400" />
                {node.rssiDbm} dBm
              </span>
              <span>
                Last received:{' '}
                <strong className="font-mono text-navy-900">
                  {formatClockTime(node.lastHeartbeat)}
                </strong>{' '}
                ({formatElapsedSince(node.lastHeartbeat)})
              </span>
            </div>

            {/* Interactive Simulator / Diagnostic Controls */}
            {onSensorAction && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={node.status !== 'Online'}
                    onClick={() => onSensorAction(node.deviceId, 'entry', { count: 1 })}
                    className="inline-flex items-center gap-1 rounded-lg bg-navy-900 px-2.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-navy-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                  >
                    +1 Enter
                  </button>
                  <button
                    type="button"
                    disabled={node.status !== 'Online' || node.netOccupancy === 0}
                    onClick={() => onSensorAction(node.deviceId, 'exit', { count: 1 })}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    -1 Leave
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  {(['Online', 'Offline', 'Error'] as SensorStatus[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() =>
                        onSensorAction(node.deviceId, 'status', {
                          status: st,
                          errorMessage:
                            st === 'Error'
                              ? 'IR Beam Obstruction / Read Timeout'
                              : st === 'Offline'
                                ? 'ESP32 Heartbeat Disconnected'
                                : undefined,
                        })
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                        node.status === st
                          ? st === 'Online'
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : st === 'Error'
                              ? 'border-rose-600 bg-rose-600 text-white'
                              : 'border-slate-700 bg-slate-700 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <Power className="h-2.5 w-2.5" />
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
