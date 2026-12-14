import type { Metadata } from 'next';
import { resolveSiteBaseUrl } from '../../lib/communityPersistence.ts';
import { ContactView } from '../../views/ContactView.tsx';

export const dynamic = 'force-dynamic';

const PAGE_TITLE = 'Contact Us';
const PAGE_DESCRIPTION =
  'Reach the Nepal Companion team for destination questions, partner directory inquiries, or account support.';

export async function generateMetadata(): Promise<Metadata> {
  const baseUrl = resolveSiteBaseUrl();
  const canonicalUrl = `${baseUrl}/contact`;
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

export default function ContactPage() {
  return <ContactView />;
}
