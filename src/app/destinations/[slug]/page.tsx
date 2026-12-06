import type { Metadata } from 'next';
import { SEED_DESTINATIONS } from '../../../data/nepalData.ts';
import { DestinationDetailView } from '../../../views/DestinationDetailView.tsx';

export function generateStaticParams() {
  return SEED_DESTINATIONS.map((d) => ({ slug: d.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const dest = SEED_DESTINATIONS.find((d) => d.slug === slug);
  if (!dest) {
    return { title: 'Destination Guide' };
  }
  return {
    title: dest.name,
    description: dest.shortDescription,
    openGraph: {
      title: `${dest.name} · Nepal Companion`,
      description: dest.shortDescription,
    },
  };
}

export default async function DestinationPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <DestinationDetailView slug={decodeURIComponent(slug)} />;
}
