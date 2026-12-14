import type { Metadata } from 'next';
import { resolveSiteBaseUrl } from '../../lib/communityPersistence.ts';
import { loadPublishedStoriesServer } from '../../server/storiesService.ts';
import { StoriesView } from '../../views/StoriesView.tsx';

export const dynamic = 'force-dynamic';

const PAGE_TITLE = 'Travel Stories';
const PAGE_DESCRIPTION =
  'In-depth Nepal travel guides, sacred Himalayan destination stories, seasonal route insights, and altitude preparation by Nepal Companion.';

export async function generateMetadata(): Promise<Metadata> {
  const baseUrl = resolveSiteBaseUrl();
  const canonicalUrl = `${baseUrl}/stories`;
  return {
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title: `${PAGE_TITLE} · Nepal Companion`,
      description: PAGE_DESCRIPTION,
      type: 'website',
      url: canonicalUrl,
    },
    twitter: {
      card: 'summary_large_image',
      title: `${PAGE_TITLE} · Nepal Companion`,
      description: PAGE_DESCRIPTION,
    },
  };
}

export default async function StoriesPage() {
  const initialStories = await loadPublishedStoriesServer();
  return <StoriesView initialStories={initialStories} />;
}
