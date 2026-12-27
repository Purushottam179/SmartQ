import React from 'react';
import { Bar } from 'react-chartjs-2';
import { BASE_TOOLTIP_STYLE } from './chartSetup';
import { CounterUtilizationMetric } from '../../types';

interface CounterUtilizationChartProps {
  counters: CounterUtilizationMetric[];
}

export const CounterUtilizationChart: React.FC<CounterUtilizationChartProps> = ({
  counters,
}) => {
  const data = {
    labels: counters.map((c) => `${c.counterCode}`),
    datasets: [
      {
        label: 'Utilization (%)',
        data: counters.map((c) => c.utilizationPct),
        backgroundColor: counters.map((c) =>
          c.utilizationPct >= 80
            ? '#F43F5E'
            : c.utilizationPct >= 55
              ? '#F59E0B'
              : c.status === 'offline'
                ? '#94A3B8'
                : '#0EA5E9'
        ),
        borderRadius: 6,
        maxBarThickness: 24,
      },
    ],
  };

  const options = {
    indexAxis: 'y' as const,
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: BASE_TOOLTIP_STYLE,
    },
    scales: {
      x: {
        beginAtZero: true,
        max: 100,
        grid: { color: '#F1F5F9' },
        ticks: {
          color: '#64748B',
          font: { size: 11 },
          callback: (val: string | number) => `${val}%`,
        },
      },
      y: {
        grid: { display: false },
        ticks: { color: '#0F1E36', font: { size: 11, weight: 700 } },
      },
    },
  };

  return (
    <div className="h-[260px] w-full">
      <Bar data={data} options={options} />
    </div>
  );
};
