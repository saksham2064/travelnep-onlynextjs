import type { MetadataRoute } from 'next';
import { resolveSiteBaseUrl } from '../lib/communityPersistence.ts';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = resolveSiteBaseUrl();
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/admin', '/api/'],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
