const CACHE_NAME = 'nepal-companion-shell-v2';
const IMAGE_CACHE = 'nepal-companion-images-v2';
const SHELL_URLS = [
  '/',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/images/sample-payment-qr.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_URLS).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_NAME && k !== IMAGE_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Never cache API endpoints or cross-origin auth/Firestore calls
  if (
    url.pathname.startsWith('/api/') ||
    url.hostname.includes('googleapis.com') ||
    url.hostname.includes('firebaseio.com') ||
    url.hostname.includes('open-meteo.com')
  ) {
    return;
  }

  // Stale-while-revalidate for local images & Cloudinary photos
  if (
    req.destination === 'image' ||
    url.pathname.startsWith('/images/') ||
    url.hostname === 'res.cloudinary.com'
  ) {
    event.respondWith(
      caches.open(IMAGE_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const network = fetch(req)
          .then((res) => {
            if (res && res.ok) cache.put(req, res.clone());
            return res;
          })
          .catch(() => cached);
        return cached || network;
      })
    );
    return;
  }

  // Network-first for HTML navigations with clean shell fallback
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(req);
          if (cached) return cached;
          const rootShell = await caches.match('/');
          if (rootShell) return rootShell;
          return new Response(
            '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Nepal Companion</title></head><body style="font-family:system-ui,sans-serif;padding:2rem;max-width:34rem;margin:auto;color:#0f172a"><h1>You appear to be offline</h1><p>Reconnect to the internet and reload Nepal Companion to continue.</p></body></html>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        })
    );
    return;
  }

  // Cache-first for Next static assets and fonts
  if (url.pathname.startsWith('/_next/static/') || req.destination === 'font') {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const res = await fetch(req);
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      })
    );
  }
});
