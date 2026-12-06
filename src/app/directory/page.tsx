import type { Metadata } from 'next';
import { DirectoryView } from '../../views/DirectoryView.tsx';

export const metadata: Metadata = {
  title: 'Verified Business Directory',
  description: 'Browse admin-verified Nepal hotels, restaurants, trekking agencies, licensed guides, and transport operators.',
};

export default async function DirectoryPage({
  searchParams,
}: {
  searchParams: Promise<{ dest?: string }>;
}) {
  const sp = await searchParams;
  return (
    <DirectoryView initialDestinationSlug={typeof sp.dest === 'string' ? sp.dest : undefined} />
  );
}
