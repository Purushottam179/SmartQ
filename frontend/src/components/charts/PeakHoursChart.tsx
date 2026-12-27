import React from 'react';
import { Bar } from 'react-chartjs-2';
import { BASE_TOOLTIP_STYLE } from './chartSetup';
import { PeakHourMetric } from '../../types';

interface PeakHoursChartProps {
  hours: PeakHourMetric[];
}

export const PeakHoursChart: React.FC<PeakHoursChartProps> = ({ hours }) => {
  const data = {
    labels: hours.map((h) => h.label),
    datasets: [
      {
        label: 'Digital Visitors',
        data: hours.map((h) => h.visitors),
        backgroundColor: hours.map((h) => (h.isPeak ? '#F43F5E' : '#0EA5E9')),
        borderRadius: 6,
        maxBarThickness: 22,
      },
      {
        label: 'IR Footfall Entries',
        data: hours.map((h) => h.irEntries),
        backgroundColor: 'rgba(15, 30, 54, 0.25)',
        borderRadius: 6,
        maxBarThickness: 22,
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
