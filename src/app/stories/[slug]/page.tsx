import type { Metadata } from 'next';
import { SEED_STORIES } from '../../../data/seedStories.ts';
import {
  normalizeStorySlug,
  resolveSiteBaseUrl,
  serializeJsonLdSafe,
} from '../../../lib/communityPersistence.ts';
import {
  loadApprovedCommentsForStoryServer,
  loadPublishedStoriesServer,
} from '../../../server/storiesService.ts';
import { StoryDetailView } from '../../../views/StoryDetailView.tsx';

export const dynamic = 'force-dynamic';

export function generateStaticParams() {
  return SEED_STORIES.filter((s) => s.status === 'published').map((s) => ({
    slug: s.slug,
  }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug: rawSlug } = await params;
  const slug = normalizeStorySlug(decodeURIComponent(rawSlug || ''));
  const stories = await loadPublishedStoriesServer();
  const story = stories.find((s) => s.slug === slug && s.status === 'published');

  if (!story) {
    return {
      title: 'Travel Story Not Found',
      robots: { index: false, follow: false },
    };
  }

  const baseUrl = resolveSiteBaseUrl();
  const canonicalUrl = `${baseUrl}/stories/${encodeURIComponent(story.slug)}`;
  const imageUrl = story.coverImageUrl.startsWith('/')
    ? `${baseUrl}${story.coverImageUrl}`
    : story.coverImageUrl;

  return {
    title: story.title,
    description: story.excerpt,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title: `${story.title} · Nepal Companion`,
      description: story.excerpt,
      type: 'article',
      publishedTime: story.publishedAt,
      authors: [story.authorName],
      url: canonicalUrl,
      images: imageUrl ? [{ url: imageUrl, alt: story.coverImageAlt || story.title }] : undefined,
    },
    twitter: {
      card: 'summary_large_image',
      title: `${story.title} · Nepal Companion`,
      description: story.excerpt,
      images: imageUrl ? [imageUrl] : undefined,
    },
  };
}

export default async function StoryDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug: rawSlug } = await params;
  const slug = normalizeStorySlug(decodeURIComponent(rawSlug || ''));
  const [stories, initialComments] = await Promise.all([
    loadPublishedStoriesServer(),
    loadApprovedCommentsForStoryServer(slug),
  ]);
  const story = stories.find((s) => s.slug === slug && s.status === 'published') ?? null;

  const baseUrl = resolveSiteBaseUrl();
  const articleJsonLd = story
    ? {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: story.title,
        description: story.excerpt,
        datePublished: story.publishedAt,
        author: {
          '@type': 'Organization',
          name: story.authorName || 'Nepal Companion',
        },
        publisher: {
          '@type': 'Organization',
          name: 'Nepal Companion',
        },
        mainEntityOfPage: `${baseUrl}/stories/${encodeURIComponent(story.slug)}`,
        ...(story.coverImageUrl
          ? {
              image: story.coverImageUrl.startsWith('/')
                ? `${baseUrl}${story.coverImageUrl}`
                : story.coverImageUrl,
            }
          : {}),
      }
    : null;

  return (
    <>
      {articleJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLdSafe(articleJsonLd) }}
        />
      )}
      <StoryDetailView
        slug={slug}
        initialStory={story}
        initialComments={initialComments}
      />
    </>
  );
}
