import type { MetadataRoute } from 'next';
import { resolveSiteBaseUrl } from '../lib/communityPersistence.ts';
import { loadLiveCatalog } from '../server/liveCatalogService.ts';
import { loadPublishedStoriesServer } from '../server/storiesService.ts';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = resolveSiteBaseUrl();
  const [catalog, stories] = await Promise.all([
    loadLiveCatalog().catch(() => null),
    loadPublishedStoriesServer().catch(() => []),
  ]);

  const staticPaths = [
    '',
    '/explore',
    '/planner',
    '/directory',
    '/assistant',
    '/stories',
    '/contact',
    '/feedback',
  ];

  const entries: MetadataRoute.Sitemap = staticPaths.map((p) => ({
    url: `${baseUrl}${p || '/'}`,
    changeFrequency: p === '' || p === '/explore' || p === '/stories' ? 'weekly' : 'monthly',
    priority: p === '' ? 1.0 : p === '/explore' || p === '/stories' ? 0.85 : 0.7,
  }));

  if (catalog) {
    for (const dest of catalog.destinations) {
      entries.push({
        url: `${baseUrl}/destinations/${encodeURIComponent(dest.slug)}`,
        changeFrequency: 'weekly',
        priority: 0.8,
      });
    }
  }

  for (const story of stories) {
    entries.push({
      url: `${baseUrl}/stories/${encodeURIComponent(story.slug)}`,
      lastModified: story.publishedAt,
      changeFrequency: 'monthly',
      priority: 0.75,
    });
  }

  return entries;
}
