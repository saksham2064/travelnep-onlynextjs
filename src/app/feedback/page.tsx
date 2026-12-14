import type { Metadata } from 'next';
import { resolveSiteBaseUrl, sanitizePlainText } from '../../lib/communityPersistence.ts';
import { FeedbackView } from '../../views/FeedbackView.tsx';

export const dynamic = 'force-dynamic';

const PAGE_TITLE = 'Feedback';
const PAGE_DESCRIPTION =
  'Share bug reports, feature suggestions, or travel information corrections with the Nepal Companion team.';

export async function generateMetadata(): Promise<Metadata> {
  const baseUrl = resolveSiteBaseUrl();
  const canonicalUrl = `${baseUrl}/feedback`;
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
      card: 'summary',
      title: `${PAGE_TITLE} · Nepal Companion`,
      description: PAGE_DESCRIPTION,
    },
  };
}

export default async function FeedbackPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const resolved = await searchParams;
  const pageRef =
    typeof resolved?.page === 'string' ? sanitizePlainText(resolved.page, 200, false) : '';
  return <FeedbackView initialPageReference={pageRef} />;
}
