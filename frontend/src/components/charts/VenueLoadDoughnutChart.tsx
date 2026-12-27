import React from 'react';
import { Doughnut } from 'react-chartjs-2';
import { BASE_TOOLTIP_STYLE } from './chartSetup';
import { VenueAnalytics } from '../../types';

interface VenueLoadDoughnutChartProps {
  analytics: VenueAnalytics;
}

export const VenueLoadDoughnutChart: React.FC<VenueLoadDoughnutChartProps> = ({ analytics }) => {
  const total = analytics.serviceDistribution.reduce((sum, item) => sum + item.count, 0);

  const data = {
    labels: analytics.serviceDistribution.map((s) => s.label),
    datasets: [
      {
        data: analytics.serviceDistribution.map((s) => s.count),
        backgroundColor: analytics.serviceDistribution.map((s) => s.color),
        borderWidth: 2,
        borderColor: '#FFFFFF',
        hoverOffset: 6,
      },
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '68%',
    plugins: {
      legend: {
        display: false,
      },
      tooltip: BASE_TOOLTIP_STYLE,
    },
  };

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row">
      <div className="relative h-48 w-48 shrink-0">
        <Doughnut data={data} options={options} />
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-2xl font-bold text-navy-900 tabular-nums">{total}</span>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Total Load
          </span>
        </div>
      </div>

      <div className="w-full space-y-2.5">
        {analytics.serviceDistribution.map((item) => {
          const pct = total > 0 ? Math.round((item.count / total) * 100) : 0;
          return (
            <div key={item.label} className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                <span className="font-medium text-slate-700">{item.label}</span>
              </div>
              <div className="font-mono font-semibold text-navy-900 tabular-nums">
                {item.count} <span className="text-slate-400">({pct}%)</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
