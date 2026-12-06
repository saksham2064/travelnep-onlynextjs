import type { Metadata } from 'next';
import { PlannerView } from '../../views/PlannerView.tsx';

export const metadata: Metadata = {
  title: 'AI Trip Planner',
  description: 'Build day-by-day Nepal itineraries with realistic transit times, transparent NPR budgets, and route maps.',
};

export default async function PlannerPage({
  searchParams,
}: {
  searchParams: Promise<{ add?: string }>;
}) {
  const sp = await searchParams;
  return <PlannerView addSlug={typeof sp.add === 'string' ? sp.add : undefined} />;
}
