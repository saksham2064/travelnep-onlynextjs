import { getNepalCurrentMonth } from '../data/nepalData.ts';
import { HomeView } from '../views/HomeView.tsx';

export const dynamic = 'force-dynamic';

export default function HomePage() {
  return <HomeView initialMonth={getNepalCurrentMonth()} />;
}
