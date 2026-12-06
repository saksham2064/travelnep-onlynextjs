import type { Metadata } from 'next';
import { SEED_BUSINESSES } from '../../../data/nepalData.ts';
import { BusinessDetailView } from '../../../views/BusinessDetailView.tsx';

export function generateStaticParams() {
  return SEED_BUSINESSES.map((b) => ({ id: b.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const decoded = decodeURIComponent(id);
  const biz = SEED_BUSINESSES.find((b) => b.id === decoded);
  if (!biz) {
    return {
      title: 'Business Details',
      description: 'Explore verified local business details, rates, hours, amenities, map location, and traveler reviews across Nepal.',
    };
  }
  return {
    title: biz.name,
    description: `${biz.category} in ${biz.region} — ${biz.description.slice(0, 150)}`,
    openGraph: {
      title: `${biz.name} · Nepal Companion`,
      description: biz.description.slice(0, 160),
    },
  };
}

export default async function BusinessDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <BusinessDetailView id={decodeURIComponent(id)} />;
}
