import React from 'react';
import { Line } from 'react-chartjs-2';
import { BASE_TOOLTIP_STYLE } from './chartSetup';
import { VenueAnalytics } from '../../types';

interface WaitTimeTrendChartProps {
  analytics: VenueAnalytics;
  slaTargetMin: number;
}

export const WaitTimeTrendChart: React.FC<WaitTimeTrendChartProps> = ({
  analytics,
  slaTargetMin,
}) => {
  const data = {
    labels: analytics.hourlyLabels,
    datasets: [
      {
        label: 'ML Predicted Wait (min)',
        data: analytics.predictedWaitTrend,
        borderColor: '#0EA5E9',
        backgroundColor: 'rgba(14, 165, 233, 0.12)',
        borderWidth: 2.5,
        pointRadius: 3.5,
        pointHoverRadius: 5,
        pointBackgroundColor: '#0EA5E9',
        fill: true,
        tension: 0.36,
      },
      {
        label: 'Actual Recorded Wait (min)',
        data: analytics.actualWaitTrend,
        borderColor: '#0F1E36',
        backgroundColor: 'rgba(15, 30, 54, 0.04)',
        borderWidth: 2.2,
        borderDash: [5, 4],
        pointRadius: 3,
        pointHoverRadius: 5,
        pointBackgroundColor: '#0F1E36',
        fill: false,
        tension: 0.36,
      },
      {
        label: `SLA Target (${slaTargetMin}m)`,
        data: analytics.hourlyLabels.map(() => slaTargetMin),
        borderColor: '#F43F5E',
        borderWidth: 1.4,
        borderDash: [3, 4],
        pointRadius: 0,
        fill: false,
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
        ticks: {
          color: '#64748B',
          font: { size: 11 },
          callback: (val: string | number) => `${val}m`,
        },
      },
    },
  };

  return (
    <div className="h-[270px] w-full">
      <Line data={data} options={options} />
    </div>
  );
};
