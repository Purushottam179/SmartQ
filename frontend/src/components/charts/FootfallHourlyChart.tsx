import React from 'react';
import { Bar } from 'react-chartjs-2';
import { BASE_TOOLTIP_STYLE } from './chartSetup';
import { VenueAnalytics } from '../../types';

interface FootfallHourlyChartProps {
  analytics: VenueAnalytics;
}

export const FootfallHourlyChart: React.FC<FootfallHourlyChartProps> = ({ analytics }) => {
  const data = {
    labels: analytics.hourlyLabels,
    datasets: [
      {
        label: 'IR Sensor Footfall (Physical)',
        data: analytics.irFootfall,
        backgroundColor: '#0F1E36',
        borderRadius: 6,
        barPercentage: 0.72,
      },
      {
        label: 'Digital Tokens Issued',
        data: analytics.digitalTokens,
        backgroundColor: '#38BDF8',
        borderRadius: 6,
        barPercentage: 0.72,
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
        ticks: { color: '#64748B', font: { size: 11 } },
      },
    },
  };

  return (
    <div className="h-[270px] w-full">
      <Bar data={data} options={options} />
    </div>
  );
};
