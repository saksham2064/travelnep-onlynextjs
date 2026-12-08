import type { Metadata } from 'next';
import { ExploreView } from '../../views/ExploreView.tsx';

export const metadata: Metadata = {
  title: 'Explore Destinations',
  description: 'Search and filter curated Nepal destinations across mountains, lakes, heritage valleys, and wildlife reserves.',
};

export default async function ExplorePage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    region?: string;
    budget?: string;
    category?: string;
    month?: string;
    maxDays?: string;
  }>;
}) {
  const sp = await searchParams;
  const budget =
    sp.budget === 'budget' || sp.budget === 'mid-range' || sp.budget === 'luxury'
      ? sp.budget
      : undefined;
  const parsedMaxDays = typeof sp.maxDays === 'string' ? Number(sp.maxDays) : NaN;
  const maxDays =
    Number.isFinite(parsedMaxDays) && parsedMaxDays > 0 ? Math.floor(parsedMaxDays) : undefined;

  return (
    <ExploreView
      initialQuery={typeof sp.q === 'string' ? sp.q : undefined}
      initialRegion={typeof sp.region === 'string' ? sp.region : undefined}
      initialBudget={budget}
      initialCategory={typeof sp.category === 'string' ? sp.category : undefined}
      initialMonth={typeof sp.month === 'string' ? sp.month : undefined}
      initialMaxDays={maxDays}
    />
  );
}
