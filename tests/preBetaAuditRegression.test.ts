import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { handleDestinationsGet } from '../src/app/api/v1/destinations/route.ts';
import { handleDestinationDetailGet } from '../src/app/api/v1/destinations/[slug]/route.ts';
import { GET as healthGet } from '../src/app/api/v1/health/route.ts';
import robots from '../src/app/robots.ts';
import sitemap from '../src/app/sitemap.ts';
import { SEED_DESTINATIONS } from '../src/data/nepalData.ts';
import {
  handleAnalyzeFilePost,
  handleAssistantPost,
  handleAssistantStreamPost,
  handleItineraryPost,
  handleRecommendationsPost,
} from '../src/server/aiHandlers.ts';
import { GuestQuotaStore, type VerifiedFirebaseUser } from '../src/server/creditService.ts';
import type { LiveCatalogSnapshot } from '../src/server/liveCatalogService.ts';
import type { Business, ConditionReport, Destination } from '../src/types/index.ts';

function makeMockCatalog(): LiveCatalogSnapshot {
  const basePokhara = SEED_DESTINATIONS.find((d) => d.slug === 'pokhara-phewa-lake')!;
  const customDest: Destination = {
    ...basePokhara,
    slug: 'tansen-palpa-hill',
    name: 'Tansen Hill Town',
    region: 'Lumbini',
    province: 'Lumbini Province',
    district: 'Palpa',
    tagline: 'Newari architecture and Himalayan ridges in Palpa',
    shortDescription: 'Historic hilltop town overlooking Kali Gandaki.',
    nearbySlugs: ['POKHARA-PHEWA-LAKE'],
    featured: true,
    popularityScore: 99,
  };
  const customBiz: Business = {
    id: 'biz_tansen_inn_1',
    ownerId: 'owner_1',
    name: 'Srinagar Hill Lodge',
    category: 'Hotel',
    region: 'Lumbini',
    destinationSlug: 'tansen-palpa-hill',
    description: 'Hilltop lodge near Tansen bazaar.',
    priceRange: 'mid-range',
    minPriceNpr: 2500,
    maxPriceNpr: 5500,
    contactPhone: '+977-75-520100',
    whatsapp: '',
    bookingUrl: '',
    bookingInstructions: 'Call ahead during peak autumn weekends.',
    openingHours: '06:00-22:00',
    facilities: ['Wi-Fi', 'Hot shower'],
    services: ['Rooms', 'Breakfast'],
    lat: 27.867,
    lng: 83.546,
    imageUrl: '',
    availabilityNote: 'Open year-round',
    verificationStatus: 'verified',
    isVerified: true,
    viewCount: 0,
    enquiryCount: 0,
  };
  const customReport: ConditionReport = {
    id: 'rep_tansen_road_1',
    reporterId: 'u_rep_1',
    reporterType: 'tourist',
    category: 'road_blockage',
    targetSlug: 'tansen-palpa-hill',
    locationName: 'Siddhartha Highway',
    description: 'Single-lane clearing near Bartung; expect 20-minute delays.',
    status: 'verified',
    confidence: 'community',
    adminNotes: 'Verified via traveler update.',
  };
  return {
    destinations: [...SEED_DESTINATIONS, customDest],
    businesses: [customBiz],
    reports: [customReport],
    status: {
      destinations: 'live',
      businesses: 'live',
      reports: 'live',
      isAllLive: true,
      anyLive: true,
      loadedAt: Date.now(),
    },
  };
}

test('1. Destination REST routes serve live merged Firestore catalog, verified businesses, and active reports', async () => {
  const mockCatalog = makeMockCatalog();
  const loadCatalog = async () => mockCatalog;

  const listRes = await handleDestinationsGet(
    new Request('https://example.com/api/v1/destinations?q=Tansen'),
    { loadCatalog, skipRateLimit: true }
  );
  assert.equal(listRes.status, 200);
  const listJson = (await listRes.json()) as {
    total: number;
    items: Array<{ destination: Destination }>;
    dataSourceStatus: { isAllLive: boolean };
  };
  assert.equal(listJson.dataSourceStatus.isAllLive, true);
  assert.ok(listJson.items.some((i) => i.destination.slug === 'tansen-palpa-hill'));

  const detailRes = await handleDestinationDetailGet(
    new Request('https://example.com/api/v1/destinations/tansen-palpa-hill'),
    'tansen-palpa-hill',
    { loadCatalog, skipRateLimit: true }
  );
  assert.equal(detailRes.status, 200);
  const detailJson = (await detailRes.json()) as {
    destination: Destination;
    nearby: Destination[];
    businesses: Business[];
    reports: ConditionReport[];
  };
  assert.equal(detailJson.destination.slug, 'tansen-palpa-hill');
  assert.ok(detailJson.nearby.some((n) => n.slug === 'pokhara-phewa-lake'));
  assert.equal(detailJson.businesses.length, 1);
  assert.equal(detailJson.businesses[0].id, 'biz_tansen_inn_1');
  assert.equal(detailJson.reports.length, 1);
  assert.equal(detailJson.reports[0].id, 'rep_tansen_road_1');

  const badSlugRes = await handleDestinationDetailGet(
    new Request('https://example.com/api/v1/destinations/invalid!slug'),
    'invalid!slug',
    { loadCatalog, skipRateLimit: true }
  );
  assert.equal(badSlugRes.status, 400);

  const missingRes = await handleDestinationDetailGet(
    new Request('https://example.com/api/v1/destinations/does-not-exist'),
    'does-not-exist',
    { loadCatalog, skipRateLimit: true }
  );
  assert.equal(missingRes.status, 404);
});

test('2. Public /api/v1/health endpoint does not expose internal AI provider or model identifiers', async () => {
  const res = await healthGet(new Request('https://example.com/api/v1/health'));
  assert.equal(res.status, 200);
  const json = (await res.json()) as Record<string, unknown>;
  assert.equal(json.status, 'ok');
  assert.equal(typeof json.travelAssistanceConfigured, 'boolean');
  assert.equal(json.aiProvider, undefined);
  assert.equal(json.primaryCloudModel, undefined);
  assert.equal(json.geminiConfigured, undefined);
  assert.equal(/gemini/i.test(JSON.stringify(json)), false);
});

test('3. Transient settlement failure refunds reserved credit cleanly when zero AI output is delivered', async () => {
  process.env.NEXT_PUBLIC_FIREBASE_API_KEY = 'AIzaTestKey123456';
  process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN = 'test-proj.firebaseapp.com';
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = 'test-proj';
  process.env.NEXT_PUBLIC_FIREBASE_APP_ID = '1:123:web:abc';

  const testUser: VerifiedFirebaseUser = {
    uid: 'user_transient_settle_1',
    email: 'settle-test@example.com',
    emailVerified: true,
    name: 'Settle Tester',
    rawToken: 'valid-mock-token-settle',
    isBootstrapAdmin: false,
  };

  interface WalletState {
    free: number;
    paid: number;
    total: number;
    updateTime: string;
  }
  interface ResState {
    cost: number;
    from_free: number;
    from_paid: number;
    status: 'reserved' | 'settled' | 'refunded';
    updateTime: string;
  }

  let tick = 1;
  const nextTs = () => `2026-12-14T00:00:${String(tick++).padStart(2, '0')}.000Z`;
  let wallet: WalletState = { free: 15, paid: 0, total: 15, updateTime: nextTs() };
  const reservations = new Map<string, ResState>();

  // Simulate Firestore REST where reservation create & refund succeed, while settle :commit returns transient 503
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = (init?.method || 'GET').toUpperCase();

    if (method === 'GET' && url.includes('/reservations/')) {
      const id = decodeURIComponent(url.split('/reservations/')[1]?.split('?')[0] || '');
      const r = reservations.get(id);
      if (!r) return new Response('Not found', { status: 404 });
      return new Response(
        JSON.stringify({
          updateTime: r.updateTime,
          fields: {
            user_id: { stringValue: testUser.uid },
            cost: { integerValue: String(r.cost) },
            from_free: { integerValue: String(r.from_free) },
            from_paid: { integerValue: String(r.from_paid) },
            status: { stringValue: r.status },
          },
        }),
        { status: 200 }
      );
    }

    if (method === 'GET' && url.includes('/user_wallets/')) {
      return new Response(
        JSON.stringify({
          updateTime: wallet.updateTime,
          fields: {
            user_id: { stringValue: testUser.uid },
            plan_tier: { stringValue: 'pro' },
            region_currency: { stringValue: 'USD' },
            free_credits_balance: { integerValue: String(wallet.free) },
            paid_credits_balance: { integerValue: String(wallet.paid) },
            credits_balance: { integerValue: String(wallet.total) },
            subscription_expires_at: { timestampValue: '2027-01-01T00:00:00.000Z' },
          },
        }),
        { status: 200 }
      );
    }

    if (method === 'POST' && url.endsWith(':commit')) {
      const body = JSON.parse(String(init?.body || '{}')) as {
        writes?: Array<{
          update?: { name?: string; fields?: Record<string, { stringValue?: string; integerValue?: string }> };
          currentDocument?: { exists?: boolean };
        }>;
      };
      const writes = body.writes || [];
      const isSettleOnly =
        writes.length === 1 &&
        writes[0].update?.name?.includes('/reservations/') &&
        writes[0].update?.fields?.status?.stringValue === 'settled';
      if (isSettleOnly) {
        return new Response('Transient 503 during settlement', { status: 503 });
      }

      for (const w of writes) {
        const name = w.update?.name || '';
        const f = w.update?.fields || {};
        if (name.includes('/reservations/')) {
          const id = decodeURIComponent(name.split('/reservations/')[1] || '');
          const prev = reservations.get(id);
          if (!prev) {
            reservations.set(id, {
              cost: Number(f.cost?.integerValue || 0),
              from_free: Number(f.from_free?.integerValue || 0),
              from_paid: Number(f.from_paid?.integerValue || 0),
              status: (f.status?.stringValue as ResState['status']) || 'reserved',
              updateTime: nextTs(),
            });
          } else {
            reservations.set(id, {
              ...prev,
              status: (f.status?.stringValue as ResState['status']) || prev.status,
              updateTime: nextTs(),
            });
          }
        } else if (name.includes('/user_wallets/')) {
          const nextFree = Number(f.free_credits_balance?.integerValue ?? wallet.free);
          const nextPaid = Number(f.paid_credits_balance?.integerValue ?? wallet.paid);
          wallet = {
            free: nextFree,
            paid: nextPaid,
            total: nextFree + nextPaid,
            updateTime: nextTs(),
          };
        }
      }
      return new Response(JSON.stringify({ writeResults: writes.map(() => ({})) }), { status: 200 });
    }

    return new Response('Not found', { status: 404 });
  }) as typeof fetch;

  const creditDeps = {
    fetchImpl,
    verifyIdToken: async () => testUser,
    checkIsAdmin: async () => false,
    guestStore: new GuestQuotaStore(3, 86_400_000, 'settle-refund-test'),
    backoffMs: async () => {},
  };

  // A. Streaming route: transient settle 503 before emitting tokens -> refunded cleanly
  const streamRes = await handleAssistantStreamPost(
    new Request('https://example.com/api/v1/ai/assistant/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${testUser.rawToken}` },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Pokhara weather?' }] }),
    }),
    {
      creditDeps,
      skipRateLimit: true,
      generateContentStream: async () => {
        async function* gen() {
          yield { text: 'Token should not emit on failed settle' };
        }
        return { modelUsed: 'gemini-2.5-flash', stream: gen() as never };
      },
    }
  );
  const events = (await streamRes.text())
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as Record<string, unknown>);
  assert.equal(events.filter((e) => e.type === 'token').length, 0);
  const streamCredits = events.find((e) => e.type === 'credits');
  assert.equal(streamCredits?.refunded, true);
  assert.equal(streamCredits?.creditsRemaining, 15);
  assert.equal(wallet.total, 15);

  // B. Non-streaming assistant route
  const assistRes = await handleAssistantPost(
    new Request('https://example.com/api/v1/ai/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${testUser.rawToken}` },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Kathmandu tips?' }] }),
    }),
    {
      creditDeps,
      skipRateLimit: true,
      generateContent: async () => ({
        modelUsed: 'gemini-2.5-flash',
        response: { text: 'Carry cash.' } as never,
      }),
    }
  );
  assert.equal(assistRes.status, 409);
  const assistJson = (await assistRes.json()) as { credits?: { refunded?: boolean; creditsRemaining?: number } };
  assert.equal(assistJson.credits?.refunded, true);
  assert.equal(assistJson.credits?.creditsRemaining, 15);
  assert.equal(wallet.total, 15);

  // C. Itinerary, recommendations, analyze-file routes
  const itinRes = await handleItineraryPost(
    new Request('https://example.com/api/v1/ai/itinerary', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${testUser.rawToken}` },
      body: JSON.stringify({
        title: 'Pokhara',
        startLocation: 'Kathmandu',
        destinationSlugs: ['pokhara-phewa-lake'],
        startDate: '2026-10-10',
        endDate: '2026-10-11',
        daysCount: 1,
      }),
    }),
    {
      creditDeps,
      skipRateLimit: true,
      generateContent: async () => ({
        modelUsed: 'gemini-2.5-flash',
        response: {
          text: JSON.stringify({
            days: [
              {
                dayNumber: 1,
                date: '2026-10-10',
                title: 'Day 1',
                destinationSlug: 'pokhara-phewa-lake',
                accommodationArea: 'Lakeside',
                transportSuggestion: 'Bus',
                estimatedTravelTime: '6h',
                estimatedDayCostNpr: 4000,
                practicalNotes: 'Warm jacket',
                uncertaintyNote: 'Verify',
                activities: [],
              },
            ],
          }),
        } as never,
      }),
    }
  );
  assert.equal(itinRes.status, 409);
  assert.equal(wallet.total, 15);

  const recsRes = await handleRecommendationsPost(
    new Request('https://example.com/api/v1/ai/recommendations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${testUser.rawToken}` },
      body: JSON.stringify({ query: 'lake', region: 'Gandaki' }),
    }),
    {
      creditDeps,
      skipRateLimit: true,
      generateContent: async () => ({
        modelUsed: 'gemini-2.5-flash',
        response: { text: JSON.stringify({ summary: 'Ok', explanations: [] }) } as never,
      }),
    }
  );
  assert.equal(recsRes.status, 409);
  assert.equal(wallet.total, 15);

  const fileRes = await handleAnalyzeFilePost(
    new Request('https://example.com/api/v1/ai/analyze-file', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${testUser.rawToken}` },
      body: JSON.stringify({
        fileName: 'notes.txt',
        content: 'Day 1 Kathmandu, Day 2 Pokhara, Day 3 Chitwan',
      }),
    }),
    {
      creditDeps,
      skipRateLimit: true,
      generateContent: async () => ({
        modelUsed: 'gemini-2.5-flash',
        response: { text: 'Analysis' } as never,
      }),
    }
  );
  assert.equal(fileRes.status, 409);
  assert.equal(wallet.total, 15);

  for (const r of reservations.values()) {
    assert.equal(r.status, 'refunded');
  }
});

test('4. Service Worker avoids precaching redirecting /offline route, and robots/sitemap are launch-ready', async () => {
  const swText = fs.readFileSync(path.resolve(process.cwd(), 'public/sw.js'), 'utf-8');
  assert.equal(swText.includes("'/offline'"), false);
  assert.ok(swText.includes("caches.match('/')"));

  const robotsMeta = robots();
  const rules = Array.isArray(robotsMeta.rules) ? robotsMeta.rules : [robotsMeta.rules];
  assert.ok(rules.some((r) => Array.isArray(r.disallow) && r.disallow.includes('/admin') && r.disallow.includes('/api/')));
  assert.match(String(robotsMeta.sitemap), /\/sitemap\.xml$/);

  const sitemapEntries = await sitemap();
  assert.ok(sitemapEntries.some((e) => e.url.endsWith('/stories')));
  assert.ok(sitemapEntries.some((e) => e.url.endsWith('/stories/muktinath-temple-travel-guide')));
  assert.ok(sitemapEntries.some((e) => e.url.endsWith('/destinations/pokhara-phewa-lake')));
});

test('5. Listener safety, PII redaction, offline queue sync, and form prefill guards hold in source', () => {
  const firebaseSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/firebase.ts'), 'utf-8');
  assert.equal(/email:\s*auth\.currentUser/.test(firebaseSrc), false);
  assert.equal(/email:\s*provider\.email/.test(firebaseSrc), false);

  const appCtxSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/context/AppContext.tsx'), 'utf-8');
  const walletCtxSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/context/WalletContext.tsx'), 'utf-8');
  // None of the onSnapshot error listeners should invoke throwing handleFirestoreError
  const appOnSnapshotPart = appCtxSrc.slice(
    appCtxSrc.indexOf('// Public catalog reads'),
    appCtxSrc.indexOf('// Merge Firestore destinations')
  );
  assert.equal(appOnSnapshotPart.includes('handleFirestoreError('), false);
  const walletOnSnapshotPart = walletCtxSrc.slice(
    walletCtxSrc.indexOf('// Real-time wallet'),
    walletCtxSrc.indexOf('const performWalletInit')
  );
  assert.equal(walletOnSnapshotPart.includes('handleFirestoreError('), false);
  assert.ok(appCtxSrc.includes('deleteQueuedAction('));
  assert.ok(appCtxSrc.includes("window.addEventListener('online'"));
  assert.ok(appCtxSrc.includes('trips.some((t) => t.id === id)'));

  for (const rel of ['src/views/ContactView.tsx', 'src/views/FeedbackView.tsx', 'src/views/StoryDetailView.tsx']) {
    const src = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf-8');
    assert.ok(src.includes('useRef'), `${rel} must guard one-time prefill with useRef`);
  }
});
