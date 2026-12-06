import type { Metadata } from 'next';
import { ExploreView } from '../../views/ExploreView.tsx';

export const metadata: Metadata = {
  title: 'Explore Destinations',
  description: 'Search and filter curated Nepal destinations across mountains, lakes, heritage valleys, and wildlife reserves.',
};

export default async function ExplorePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const sp = await searchParams;
  return <ExploreView initialQuery={typeof sp.q === 'string' ? sp.q : undefined} />;
}
