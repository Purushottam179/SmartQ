import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Title,
  Tooltip,
} from 'chart.js';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

export const BASE_TOOLTIP_STYLE = {
  backgroundColor: '#0A1628',
  titleColor: '#F8FAFC',
  bodyColor: '#CBD5E1',
  borderColor: '#1E3A5F',
  borderWidth: 1,
  padding: 10,
  cornerRadius: 10,
};
