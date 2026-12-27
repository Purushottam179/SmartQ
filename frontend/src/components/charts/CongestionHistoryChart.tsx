import React from 'react';
import { Line } from 'react-chartjs-2';
import { BASE_TOOLTIP_STYLE } from './chartSetup';
import { CongestionHistoryPoint } from '../../types';

interface CongestionHistoryChartProps {
  points: CongestionHistoryPoint[];
}

export const CongestionHistoryChart: React.FC<CongestionHistoryChartProps> = ({
  points,
}) => {
  const data = {
    labels: points.map((p) => p.label),
    datasets: [
      {
        label: 'Congestion Score (0-100)',
        data: points.map((p) => p.congestionScore),
        borderColor: '#F43F5E',
        backgroundColor: 'rgba(244, 63, 94, 0.14)',
        borderWidth: 2.5,
        pointRadius: 3.5,
        pointHoverRadius: 5,
        fill: true,
        tension: 0.35,
      },
      {
        label: 'Sensor Lane Density (%)',
        data: points.map((p) => p.peakDensityPct),
        borderColor: '#0EA5E9',
        backgroundColor: 'rgba(14, 165, 233, 0.08)',
        borderWidth: 2,
        borderDash: [4, 4],
        pointRadius: 2.5,
        fill: false,
        tension: 0.35,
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
        max: 100,
        grid: { color: '#F1F5F9' },
        ticks: { color: '#64748B', font: { size: 11 } },
      },
    },
  };

  return (
    <div className="h-[260px] w-full">
      <Line data={data} options={options} />
    </div>
  );
};
