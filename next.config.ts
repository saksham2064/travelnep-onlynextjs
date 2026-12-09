import type { NextConfig } from 'next';

function getAppUrlHostname(): string[] {
  const raw = process.env.APP_URL;
  if (!raw) return [];
  try {
    return [new URL(raw).hostname.toLowerCase()];
  } catch {
    return [];
  }
}

const isAiStudioPreviewBuild =
  !process.env.VERCEL &&
  !process.env.VERCEL_ENV &&
  (/^ais-(dev|pre)-/i.test((process.env.K_SERVICE || '').trim()) ||
    /\/\/ais-(dev|pre)-[^/]+\.run\.app/i.test((process.env.APP_URL || '').trim()));

const nextConfig: NextConfig = {
  poweredByHeader: false,
  env: {
    NEXT_PUBLIC_AISTUDIO_PREVIEW: isAiStudioPreviewBuild ? '1' : '',
  },
  allowedDevOrigins: [
    ...getAppUrlHostname(),
    '**.run.app',
    '**.googleusercontent.com',
    'aistudio.google.com',
    '**.aistudio.google.com',
    '127.0.0.1',
    'localhost',
  ],
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
      },
    ],
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(self)',
          },
        ],
      },
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ];
  },
};

export default nextConfig;
