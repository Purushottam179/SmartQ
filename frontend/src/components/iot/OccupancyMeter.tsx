import React from 'react';
import {
  Activity,
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  FlaskConical,
  Radar,
  Radio,
  Users,
} from 'lucide-react';
import { IoTNode, SensorSourceMode } from '../../types';
import { StatusBadge } from '../common/StatusBadge';

interface OccupancyMeterProps {
  nodes: IoTNode[];
  maxCapacity: number;
  surgeThresholdPct: number;
  sourceMode?: SensorSourceMode;
}

export const OccupancyMeter: React.FC<OccupancyMeterProps> = ({
  nodes,
  maxCapacity,
  surgeThresholdPct,
  sourceMode = 'simulation',
}) => {
  const totalOccupancy = nodes.reduce((sum, n) => sum + n.netOccupancy, 0);
  const totalEntries = nodes.reduce((sum, n) => sum + n.irInCount, 0);
  const totalExits = nodes.reduce((sum, n) => sum + n.irOutCount, 0);
  const occupancyPct = Math.min(100, Math.round((totalOccupancy / Math.max(1, maxCapacity)) * 100));
  const avgDensity =
    nodes.length > 0
      ? Math.round(nodes.reduce((sum, n) => sum + n.queueDensityPct, 0) / nodes.length)
      : 0;

  const isSurge = avgDensity >= surgeThresholdPct || occupancyPct >= surgeThresholdPct;
  const barColor = isSurge
    ? 'bg-gradient-to-r from-amber-500 to-rose-500'
    : avgDensity >= surgeThresholdPct - 20
      ? 'bg-gradient-to-r from-sky-500 to-amber-500'
      : 'bg-gradient-to-r from-navy-800 to-sky-500';

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-navy-900">Live Zone Occupancy (ESP32 + IR)</h3>
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                sourceMode === 'simulation'
                  ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
                  : 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
              }`}
            >
              {sourceMode === 'simulation' ? (
                <>
                  <FlaskConical className="h-3 w-3" />
                  Simulation
                </>
              ) : (
                <>
                  <Radio className="h-3 w-3" />
                  Real Hardware
                </>
              )}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            IR Entry ({totalEntries}) − IR Exit ({totalExits}) & Ultrasonic queue depth
          </p>
        </div>
        <StatusBadge
          label={isSurge ? 'Threshold Alert' : 'Within Capacity'}
          tone={isSurge ? 'rose' : 'emerald'}
          pulse={isSurge}
        />
      </div>

      {/* Entry / Exit / Live Occupancy Strip */}
      <div className="mt-4 grid grid-cols-3 gap-2.5">
        <div className="rounded-xl bg-navy-900 px-3 py-2.5 text-white">
          <p className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
            Live Occupancy
          </p>
          <p className="mt-0.5 font-mono text-xl font-extrabold tabular-nums">
            {totalOccupancy}{' '}
            <span className="text-[11px] font-normal text-slate-300">/ {maxCapacity}</span>
          </p>
        </div>
        <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3 py-2.5">
          <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-emerald-700">
            <ArrowUpRight className="h-3 w-3" />
            Entries
          </p>
          <p className="mt-0.5 font-mono text-xl font-extrabold text-emerald-900 tabular-nums">
            {totalEntries}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
          <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            <ArrowDownRight className="h-3 w-3" />
            Exits
          </p>
          <p className="mt-0.5 font-mono text-xl font-extrabold text-navy-900 tabular-nums">
            {totalExits}
          </p>
        </div>
      </div>

      {/* Main Capacity Progress Bar */}
      <div className="mt-4">
        <div className="mb-1.5 flex items-baseline justify-between text-xs">
          <span className="font-semibold text-slate-700">Capacity Utilization</span>
          <span className="font-mono font-bold text-navy-900 tabular-nums">{occupancyPct}%</span>
        </div>
        <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100 ring-1 ring-slate-200/60">
          <div
            className={`h-full rounded-full transition-all duration-500 ${barColor}`}
            style={{ width: `${occupancyPct}%` }}
          />
        </div>
      </div>

      {/* Per-Zone Breakdown */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {nodes.map((node) => {
          const zoneSurge = node.queueDensityPct >= surgeThresholdPct;
          return (
            <div
              key={node.id}
              className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-bold text-navy-900">{node.zoneName}</span>
                <span
                  className={`font-mono text-xs font-bold tabular-nums ${
                    node.status !== 'Online'
                      ? 'text-rose-600'
                      : zoneSurge
                        ? 'text-rose-600'
                        : 'text-sky-700'
                  }`}
                >
                  {node.status === 'Online' ? `${node.queueDensityPct}% density` : node.status}
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3.5 w-3.5 text-slate-400" />
                  Occ: <strong className="font-mono text-slate-800">{node.netOccupancy}</strong>
                </span>
                <span className="inline-flex items-center gap-1">
                  <Radar className="h-3.5 w-3.5 text-slate-400" />
                  <strong className="font-mono text-slate-800">
                    {node.ultrasonicDistanceCm} cm
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1">
                  {zoneSurge ? (
                    <AlertCircle className="h-3.5 w-3.5 text-rose-500" />
                  ) : (
                    <Activity className="h-3.5 w-3.5 text-emerald-500" />
                  )}
                  +{node.arrivalRatePer5Min}/5m
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
