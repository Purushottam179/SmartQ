import React from 'react';
import { Bar } from 'react-chartjs-2';
import { BASE_TOOLTIP_STYLE } from './chartSetup';
import { DailyVisitorMetric, WeeklyVisitorMetric } from '../../types';

interface VisitorsTrendChartProps {
  mode: 'daily' | 'weekly';
  daily: DailyVisitorMetric[];
  weekly: WeeklyVisitorMetric[];
}

export const VisitorsTrendChart: React.FC<VisitorsTrendChartProps> = ({
  mode,
  daily,
  weekly,
}) => {
  const labels =
    mode === 'daily' ? daily.map((d) => d.label) : weekly.map((w) => w.label);
  const totalData =
    mode === 'daily' ? daily.map((d) => d.visitors) : weekly.map((w) => w.visitors);
  const completedData =
    mode === 'daily' ? daily.map((d) => d.completed) : weekly.map((w) => w.completed);
  const cancelledData =
    mode === 'daily' ? daily.map((d) => d.cancelled) : weekly.map((w) => w.cancelled);

  const data = {
    labels,
    datasets: [
      {
        label: 'Total Tokens',
        data: totalData,
        backgroundColor: '#0F1E36',
        borderRadius: 6,
        maxBarThickness: 26,
      },
      {
        label: 'Completed',
        data: completedData,
        backgroundColor: '#10B981',
        borderRadius: 6,
        maxBarThickness: 26,
      },
      {
        label: 'Cancelled',
        data: cancelledData,
        backgroundColor: '#F43F5E',
        borderRadius: 6,
        maxBarThickness: 26,
      },
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      mode: 'index' as const,
      intersect: false,
    },
    plugins: {
      legend: {
        position: 'top' as const,
        align: 'end' as const,
        labels: {
          usePointStyle: true,
          boxWidth: 8,
          color: '#475569',
          font: { size: 11, weight: 600 },
        },
      },
      tooltip: BASE_TOOLTIP_STYLE,
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: { color: '#64748B', font: { size: 11 } },
      },
      y: {
        beginAtZero: true,
        grid: { color: '#F1F5F9' },
        ticks: { precision: 0, color: '#64748B', font: { size: 11 } },
      },
    },
  };

  return (
    <div className="h-[260px] w-full">
      <Bar data={data} options={options} />
    </div>
  );
};
