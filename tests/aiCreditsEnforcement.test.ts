import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkAiCreditGate,
  GuestQuotaStore,
  initializeWalletRest,
  type VerifiedFirebaseUser,
} from '../src/server/creditService.ts';
import {
  handleAnalyzeFilePost,
  handleAssistantPost,
  handleAssistantStreamPost,
  handleItineraryPost,
  handleRecommendationsPost,
} from '../src/server/aiHandlers.ts';
import { computeDailyClaim, FREE_BUCKET_CAP, WELCOME_CREDITS } from '../src/lib/billing.ts';

interface StoredWallet {
  updateTime: string;
  version: number;
  plan_tier: 'free' | 'pro';
  region_currency: 'USD' | 'NPR';
  free_credits_balance: number;
  paid_credits_balance: number;
  credits_balance: number;
  last_daily_claim: string;
  subscription_expires_at: string | null;
  last_tx_id?: string;
}

interface StoredReservation {
  updateTime: string;
  version: number;
  user_id: string;
  cost: number;
  from_free: number;
  from_paid: number;
  status: 'reserved' | 'settled' | 'refunded';
  feature: string;
}

/**
 * Stateful in-memory Firestore REST simulator that enforces:
 * - currentDocument.exists === false preconditions (409 ALREADY_EXISTS)
 * - currentDocument.updateTime optimistic concurrency preconditions (412 FAILED_PRECONDITION)
 * - Atomic multi-write :commit semantics
 * - Injectable failure hooks on reserve/settle/refund commits
 */
class MockFirestoreRestStore {
  wallets = new Map<string, StoredWallet>();
  reservations = new Map<string, StoredReservation>();
  commitCount = 0;
  failNextReserveCommits = 0;
  failAllReserveCommits = false;
  failAllRefundCommits = false;
  throwNetworkOnCommit = false;
  private tick = 1;

  private nextTs(): string {
    const t = this.tick++;
    return `2026-12-11T00:00:${String(t).padStart(2, '0')}.000Z`;
  }

  seedWallet(
    uid: string,
    opts: Partial<{
      free: number;
      paid: number;
      plan_tier: 'free' | 'pro';
      subscription_expires_at: string | null;
    }> = {}
  ) {
    const free = opts.free ?? WELCOME_CREDITS;
    const paid = opts.paid ?? 0;
    this.wallets.set(uid, {
      updateTime: this.nextTs(),
      version: 1,
      plan_tier: opts.plan_tier ?? 'free',
      region_currency: 'USD',
      free_credits_balance: free,
      paid_credits_balance: paid,
      credits_balance: free + paid,
      last_daily_claim: '2026-12-10T00:00:00.000Z',
      subscription_expires_at: opts.subscription_expires_at ?? null,
    });
  }

  createFetch(): typeof fetch {
    return (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method || 'GET').toUpperCase();

      if (method === 'GET' && url.includes('/reservations/')) {
        const match = url.match(/\/user_wallets\/([^/]+)\/reservations\/([^/?]+)/);
        const uid = decodeURIComponent(match?.[1] || '');
        const resId = decodeURIComponent(match?.[2] || '');
        const resDoc = this.reservations.get(`${uid}/${resId}`);
        if (!resDoc) return new Response('Not found', { status: 404 });
        return new Response(
          JSON.stringify({
            updateTime: resDoc.updateTime,
            fields: {
              user_id: { stringValue: resDoc.user_id },
              cost: { integerValue: String(resDoc.cost) },
              from_free: { integerValue: String(resDoc.from_free) },
              from_paid: { integerValue: String(resDoc.from_paid) },
              status: { stringValue: resDoc.status },
              feature: { stringValue: resDoc.feature },
            },
          }),
          { status: 200 }
        );
      }

      if (method === 'GET' && url.includes('/user_wallets/')) {
        const match = url.match(/\/user_wallets\/([^/?]+)/);
        const uid = decodeURIComponent(match?.[1] || '');
        const w = this.wallets.get(uid);
        if (!w) return new Response('Not found', { status: 404 });
        return new Response(
          JSON.stringify({
            updateTime: w.updateTime,
            fields: {
              user_id: { stringValue: uid },
              plan_tier: { stringValue: w.plan_tier },
              region_currency: { stringValue: w.region_currency },
              free_credits_balance: { integerValue: String(w.free_credits_balance) },
              paid_credits_balance: { integerValue: String(w.paid_credits_balance) },
              credits_balance: { integerValue: String(w.credits_balance) },
              subscription_expires_at: w.subscription_expires_at
                ? { timestampValue: w.subscription_expires_at }
                : { nullValue: null },
            },
          }),
          { status: 200 }
        );
      }

      if (method === 'POST' && url.endsWith(':commit')) {
        this.commitCount += 1;
        if (this.throwNetworkOnCommit) {
          throw new TypeError('fetch failed: simulated network outage');
        }
        const body = JSON.parse(String(init?.body || '{}')) as {
          writes?: Array<{
            update?: { name?: string; fields?: Record<string, { stringValue?: string; integerValue?: string }> };
            currentDocument?: { exists?: boolean; updateTime?: string };
          }>;
        };
        const writes = body.writes || [];
        const isReservationCreate = writes.some(
          (w) => w.update?.name?.includes('/reservations/') && w.currentDocument?.exists === false
        );
        const isRefundCommit = writes.some(
          (w) =>
            w.update?.name?.includes('/reservations/') &&
            w.update?.fields?.status?.stringValue === 'refunded'
        );

        if (isReservationCreate && (this.failAllReserveCommits || this.failNextReserveCommits > 0)) {
          if (this.failNextReserveCommits > 0) this.failNextReserveCommits -= 1;
          return new Response('Simulated Firestore commit error', { status: 500 });
        }

        if (isRefundCommit && this.failAllRefundCommits) {
          return new Response('Simulated Firestore refund commit error', { status: 500 });
        }

        // Phase 1: Verify ALL preconditions atomically before mutating any doc
        for (const w of writes) {
          const name = w.update?.name || '';
          const pre = w.currentDocument;
          if (name.includes('/reservations/')) {
            const m = name.match(/\/user_wallets\/([^/]+)\/reservations\/([^/]+)$/);
            const key = `${decodeURIComponent(m?.[1] || '')}/${decodeURIComponent(m?.[2] || '')}`;
            const existing = this.reservations.get(key);
            if (pre?.exists === false && existing) {
              return new Response('Reservation already exists', { status: 409 });
            }
            if (pre?.exists === true && !existing) {
              return new Response('Reservation missing', { status: 404 });
            }
            if (pre?.updateTime && (!existing || existing.updateTime !== pre.updateTime)) {
              return new Response('Reservation stale updateTime', { status: 412 });
            }
          } else if (name.includes('/user_wallets/')) {
            const m = name.match(/\/user_wallets\/([^/]+)$/);
            const uid = decodeURIComponent(m?.[1] || '');
            const existing = this.wallets.get(uid);
            if (pre?.exists === false && existing) {
              return new Response('Wallet already exists', { status: 409 });
            }
            if (pre?.exists === true && !existing) {
              return new Response('Wallet missing', { status: 404 });
            }
            if (pre?.updateTime && (!existing || existing.updateTime !== pre.updateTime)) {
              return new Response('Wallet stale updateTime', { status: 412 });
            }
          }
        }

        // Phase 2: Apply ALL writes atomically
        for (const w of writes) {
          const name = w.update?.name || '';
          const f = w.update?.fields || {};
          if (name.includes('/reservations/')) {
            const m = name.match(/\/user_wallets\/([^/]+)\/reservations\/([^/]+)$/);
            const uid = decodeURIComponent(m?.[1] || '');
            const resId = decodeURIComponent(m?.[2] || '');
            const key = `${uid}/${resId}`;
            const prev = this.reservations.get(key);
            if (!prev) {
              this.reservations.set(key, {
                updateTime: this.nextTs(),
                version: 1,
                user_id: f.user_id?.stringValue || uid,
                cost: Number(f.cost?.integerValue || 0),
                from_free: Number(f.from_free?.integerValue || 0),
                from_paid: Number(f.from_paid?.integerValue || 0),
                status: (f.status?.stringValue as StoredReservation['status']) || 'reserved',
                feature: f.feature?.stringValue || 'AI',
              });
            } else {
              // Enforce reservation terminal state rule
              if (prev.status !== 'reserved') {
                return new Response('Reservation already finalized', { status: 403 });
              }
              this.reservations.set(key, {
                ...prev,
                updateTime: this.nextTs(),
                version: prev.version + 1,
                status: (f.status?.stringValue as StoredReservation['status']) || prev.status,
              });
            }
          } else if (name.includes('/user_wallets/')) {
            const m = name.match(/\/user_wallets\/([^/]+)$/);
            const uid = decodeURIComponent(m?.[1] || '');
            const prev = this.wallets.get(uid);
            const nextFree = f.free_credits_balance
              ? Number(f.free_credits_balance.integerValue)
              : prev?.free_credits_balance ?? WELCOME_CREDITS;
            const nextPaid = f.paid_credits_balance
              ? Number(f.paid_credits_balance.integerValue)
              : prev?.paid_credits_balance ?? 0;
            const nextTotal = f.credits_balance
              ? Number(f.credits_balance.integerValue)
              : nextFree + nextPaid;
            if (nextFree < 0 || nextPaid < 0 || nextFree > FREE_BUCKET_CAP || nextTotal !== nextFree + nextPaid) {
              return new Response('Wallet invariant violated', { status: 403 });
            }
            this.wallets.set(uid, {
              updateTime: this.nextTs(),
              version: (prev?.version ?? 0) + 1,
              plan_tier: (f.plan_tier?.stringValue as 'free' | 'pro') ?? prev?.plan_tier ?? 'free',
              region_currency:
                (f.region_currency?.stringValue as 'USD' | 'NPR') ?? prev?.region_currency ?? 'USD',
              free_credits_balance: nextFree,
              paid_credits_balance: nextPaid,
              credits_balance: nextTotal,
              last_daily_claim: prev?.last_daily_claim ?? '2026-12-11T00:00:00.000Z',
              subscription_expires_at: prev?.subscription_expires_at ?? null,
              last_tx_id: f.last_tx_id?.stringValue ?? prev?.last_tx_id,
            });
          }
        }

        return new Response(JSON.stringify({ writeResults: writes.map(() => ({})) }), { status: 200 });
      }

      return new Response('Unhandled mock route', { status: 404 });
    }) as typeof fetch;
  }
}

const TEST_USER: VerifiedFirebaseUser = {
  uid: 'user_credit_tester_1',
  email: 'traveler@example.com',
  emailVerified: true,
  name: 'Traveler',
  rawToken: 'valid-firebase-id-token-mock-1234567890',
  isBootstrapAdmin: false,
};

function setupTestEnv(): void {
  process.env.NEXT_PUBLIC_FIREBASE_API_KEY = 'AIzaTestKey123456';
  process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN = 'test-proj.firebaseapp.com';
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = 'test-proj';
  process.env.NEXT_PUBLIC_FIREBASE_APP_ID = '1:123:web:abc';
  delete process.env.VERCEL;
  delete process.env.K_SERVICE;
}

function makeCreditDeps(store: MockFirestoreRestStore, guestStore?: GuestQuotaStore) {
  return {
    fetchImpl: store.createFetch(),
    verifyIdToken: async () => TEST_USER,
    checkIsAdmin: async () => false,
    guestStore: guestStore ?? new GuestQuotaStore(3, 86_400_000, 'test-salt'),
    backoffMs: async () => {},
  };
}

function makeAssistantReq(body: unknown, headers: Record<string, string> = {}) {
  return new Request('https://example.com/api/v1/ai/assistant', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${TEST_USER.rawToken}`,
      'x-forwarded-for': '198.51.100.77',
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

function makeItineraryReq(body: unknown, headers: Record<string, string> = {}) {
  return new Request('https://example.com/api/v1/ai/itinerary', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${TEST_USER.rawToken}`,
      'x-forwarded-for': '198.51.100.78',
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

const VALID_ITINERARY_BODY = {
  title: 'Pokhara Escape',
  startLocation: 'Kathmandu',
  destinationSlugs: ['pokhara-phewa-lake'],
  startDate: '2026-10-10',
  endDate: '2026-10-12',
  daysCount: 3,
  travelers: 2,
  budgetTier: 'mid-range',
};

const VALID_ITINERARY_AI_JSON = JSON.stringify({
  planningNote: 'Pack layers for early morning Sarangkot sunrise.',
  days: [
    {
      dayNumber: 1,
      date: '2026-10-10',
      title: 'Kathmandu to Pokhara',
      destinationSlug: 'pokhara-phewa-lake',
      accommodationArea: 'Lakeside',
      transportSuggestion: 'Tourist bus',
      estimatedTravelTime: '7 hours',
      estimatedDayCostNpr: 6000,
      practicalNotes: 'Carry cash',
      uncertaintyNote: 'Verify road condition before departure',
      activities: [
        { timeOfDay: 'Morning', title: 'Depart Kathmandu', description: 'Prithvi Highway drive', estimatedCostNpr: 2500 },
        { timeOfDay: 'Afternoon', title: 'Lakeside walk', description: 'Check in near Phewa Lake', estimatedCostNpr: 2000 },
        { timeOfDay: 'Evening', title: 'Dinner by the lake', description: 'Local thali', estimatedCostNpr: 1500 },
      ],
    },
  ],
});

test('1. Concurrent requests cannot overspend the same credit balance (optimistic locking + retries)', async () => {
  setupTestEnv();
  const store = new MockFirestoreRestStore();
  store.seedWallet(TEST_USER.uid, { free: 6, paid: 0 });
  const creditDeps = makeCreditDeps(store);

  let aiCalls = 0;
  const mockAi = async () => {
    aiCalls += 1;
    await new Promise((r) => setTimeout(r, 10));
    return {
      modelUsed: 'gemini-2.5-flash',
      response: { text: VALID_ITINERARY_AI_JSON } as never,
    };
  };

  // Fire 4 concurrent 3-credit requests against a 6-credit wallet
  const responses = await Promise.all(
    [1, 2, 3, 4].map(() =>
      handleItineraryPost(makeItineraryReq(VALID_ITINERARY_BODY), {
        creditDeps,
        generateContent: mockAi,
        skipRateLimit: true,
      })
    )
  );

  const statuses = responses.map((r) => r.status).sort();
  assert.deepEqual(statuses, [200, 200, 402, 402]);
  assert.equal(aiCalls, 2, 'AI must execute strictly twice, never for blocked requests');
  assert.equal(store.wallets.get(TEST_USER.uid)?.credits_balance, 0);

  // Concurrent guest quota check: 1 remaining try, 3 concurrent requests -> strictly 1 succeeds
  const guestStore = new GuestQuotaStore(3, 86_400_000, 'concurrent-guest');
  guestStore.consume('198.51.100.88');
  guestStore.consume('198.51.100.88');
  let guestAiCalls = 0;
  const guestResults = await Promise.all(
    [1, 2, 3].map(() =>
      handleAssistantPost(
        new Request('https://example.com/api/v1/ai/assistant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.88' },
          body: JSON.stringify({ messages: [{ role: 'user', content: 'Pokhara weather tips?' }] }),
        }),
        {
          creditDeps: { ...creditDeps, guestStore },
          generateContent: async () => {
            guestAiCalls += 1;
            return { modelUsed: 'gemini-2.5-flash', response: { text: 'Pack a rain jacket.' } as never };
          },
          skipRateLimit: true,
        }
      )
    )
  );
  assert.deepEqual(guestResults.map((r) => r.status).sort(), [200, 402, 402]);
  assert.equal(guestAiCalls, 1);
  assert.equal(guestStore.getRemaining('198.51.100.88'), 0);
});

test('2. Commit failure fails closed (HTTP 503) and NEVER invokes AI across all AI routes', async () => {
  setupTestEnv();
  const store = new MockFirestoreRestStore();
  store.seedWallet(TEST_USER.uid, { free: 15, paid: 0, plan_tier: 'pro', subscription_expires_at: '2027-01-01T00:00:00.000Z' });
  store.failAllReserveCommits = true;
  const creditDeps = makeCreditDeps(store);

  let aiInvocations = 0;
  const failIfCalled = async () => {
    aiInvocations += 1;
    throw new Error('AI MUST NOT BE CALLED WHEN CREDIT RESERVATION FAILS');
  };

  const r1 = await handleAssistantPost(
    makeAssistantReq({ messages: [{ role: 'user', content: 'Hi' }] }),
    { creditDeps, generateContent: failIfCalled, skipRateLimit: true }
  );
  assert.equal(r1.status, 503);
  assert.equal((await r1.json()).code, 'CREDIT_RESERVATION_FAILED');

  const r2 = await handleItineraryPost(makeItineraryReq(VALID_ITINERARY_BODY), {
    creditDeps,
    generateContent: failIfCalled,
    skipRateLimit: true,
  });
  assert.equal(r2.status, 503);
  assert.equal((await r2.json()).code, 'CREDIT_RESERVATION_FAILED');

  const r3 = await handleRecommendationsPost(
    new Request('https://example.com/api/v1/ai/recommendations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${TEST_USER.rawToken}`,
      },
      body: JSON.stringify({ query: 'lake', region: 'Gandaki' }),
    }),
    { creditDeps, generateContent: failIfCalled, skipRateLimit: true }
  );
  assert.equal(r3.status, 503);
  assert.equal((await r3.json()).code, 'CREDIT_RESERVATION_FAILED');

  const r4 = await handleAnalyzeFilePost(
    new Request('https://example.com/api/v1/ai/analyze-file', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${TEST_USER.rawToken}`,
      },
      body: JSON.stringify({
        fileName: 'notes.txt',
        content: 'Day 1 Kathmandu, Day 2 Pokhara, Day 3 Chitwan',
      }),
    }),
    { creditDeps, generateContent: failIfCalled, skipRateLimit: true }
  );
  assert.equal(r4.status, 503);
  assert.equal((await r4.json()).code, 'CREDIT_RESERVATION_FAILED');

  const r5 = await handleAssistantStreamPost(
    makeAssistantReq({ messages: [{ role: 'user', content: 'Hi stream' }] }),
    { creditDeps, generateContentStream: failIfCalled as never, skipRateLimit: true }
  );
  assert.equal(r5.status, 503);
  assert.equal((await r5.json()).code, 'CREDIT_RESERVATION_FAILED');

  // Network exception during :commit must also fail closed
  store.failAllReserveCommits = false;
  store.throwNetworkOnCommit = true;
  const rNet = await handleAssistantPost(
    makeAssistantReq({ messages: [{ role: 'user', content: 'Hi' }] }),
    { creditDeps, generateContent: failIfCalled, skipRateLimit: true }
  );
  assert.equal(rNet.status, 503);
  assert.equal(aiInvocations, 0);
  assert.equal(store.wallets.get(TEST_USER.uid)?.credits_balance, 15);
});

test('3. Generation failure reliably refunds reserved credits once (non-stream and stream)', async () => {
  setupTestEnv();
  const store = new MockFirestoreRestStore();
  store.seedWallet(TEST_USER.uid, { free: 15, paid: 0 });
  const creditDeps = makeCreditDeps(store);

  let balanceSeenDuringAi = -1;
  const failingItineraryRes = await handleItineraryPost(makeItineraryReq(VALID_ITINERARY_BODY), {
    creditDeps,
    generateContent: async () => {
      balanceSeenDuringAi = store.wallets.get(TEST_USER.uid)?.credits_balance ?? -1;
      throw new Error('503 Gemini upstream timeout');
    },
    skipRateLimit: true,
  });

  assert.equal(balanceSeenDuringAi, 12, 'Credits must already be reserved (15 -> 12) while AI runs');
  assert.equal(failingItineraryRes.status, 503);
  const body = (await failingItineraryRes.json()) as { error: string; credits?: { refunded?: boolean; creditsRemaining?: number } };
  assert.equal(body.credits?.refunded, true);
  assert.equal(body.credits?.creditsRemaining, 15);
  assert.equal(store.wallets.get(TEST_USER.uid)?.credits_balance, 15);

  const [resEntry] = Array.from(store.reservations.values());
  assert.equal(resEntry.status, 'refunded');

  // Streaming failure before tokens emit must refund & emit refunded credits event
  const streamRes = await handleAssistantStreamPost(
    makeAssistantReq({ messages: [{ role: 'user', content: 'Will fail mid-stream' }] }),
    {
      creditDeps,
      generateContentStream: async () => {
        assert.equal(store.wallets.get(TEST_USER.uid)?.credits_balance, 14);
        async function* emptyFailingGen() {
          throw new Error('503 Stream failed');
          yield { text: '' };
        }
        return { modelUsed: 'gemini-2.5-flash', stream: emptyFailingGen() as never };
      },
      skipRateLimit: true,
    }
  );
  assert.equal(streamRes.status, 200);
  const streamText = await streamRes.text();
  const events = streamText
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as Record<string, unknown>);
  const creditEv = events.find((e) => e.type === 'credits');
  assert.ok(creditEv, 'Expected credits refund event on stream failure');
  assert.equal(creditEv?.refunded, true);
  assert.equal(creditEv?.creditsRemaining, 15);
  assert.equal(store.wallets.get(TEST_USER.uid)?.credits_balance, 15);
});

test('4. Refund failure does not crash, mask original AI error, or misreport refunded=true', async () => {
  setupTestEnv();
  const store = new MockFirestoreRestStore();
  store.seedWallet(TEST_USER.uid, { free: 15, paid: 0 });
  store.failAllRefundCommits = true;
  const creditDeps = makeCreditDeps(store);

  const res = await handleAssistantPost(
    makeAssistantReq({ messages: [{ role: 'user', content: 'Trigger error + refund failure' }] }),
    {
      creditDeps,
      generateContent: async () => {
        throw new Error('429 RESOURCE_EXHAUSTED quota hit');
      },
      skipRateLimit: true,
    }
  );

  assert.equal(res.status, 429);
  const json = (await res.json()) as { error: string; credits?: { refunded?: boolean } };
  assert.match(json.error, /busy|rate limit|wait/i);
  assert.equal(json.credits?.refunded, false);
});

test('5. Insufficient balance and non-Pro Pro-only gate reject before Firestore writes or AI execution', async () => {
  setupTestEnv();
  const store = new MockFirestoreRestStore();
  store.seedWallet(TEST_USER.uid, { free: 2, paid: 0, plan_tier: 'free' });
  const creditDeps = makeCreditDeps(store);

  let aiCalls = 0;
  const res = await handleItineraryPost(makeItineraryReq(VALID_ITINERARY_BODY), {
    creditDeps,
    generateContent: async () => {
      aiCalls += 1;
      return { modelUsed: 'gemini-2.5-flash', response: { text: VALID_ITINERARY_AI_JSON } as never };
    },
    skipRateLimit: true,
  });

  assert.equal(res.status, 402);
  const body = (await res.json()) as { code: string; required: number; available: number };
  assert.equal(body.code, 'INSUFFICIENT_CREDITS');
  assert.equal(body.required, 3);
  assert.equal(body.available, 2);
  assert.equal(store.commitCount, 0, 'Must not touch Firestore :commit when balance is insufficient');
  assert.equal(aiCalls, 0);

  // Free user with plenty of credits still blocked by requirePro on analyze-file
  store.seedWallet(TEST_USER.uid, { free: 25, paid: 0, plan_tier: 'free' });
  const proRes = await handleAnalyzeFilePost(
    new Request('https://example.com/api/v1/ai/analyze-file', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${TEST_USER.rawToken}`,
      },
      body: JSON.stringify({
        fileName: 'plan.md',
        content: 'Kathmandu -> Lukla -> Namche Bazaar itinerary notes',
      }),
    }),
    {
      creditDeps,
      generateContent: async () => {
        aiCalls += 1;
        return { modelUsed: 'gemini-2.5-flash', response: { text: 'ok' } as never };
      },
      skipRateLimit: true,
    }
  );
  assert.equal(proRes.status, 402);
  assert.equal((await proRes.json()).code, 'PRO_REQUIRED');
  assert.equal(aiCalls, 0);

  // Invalid file payload returns 400 BEFORE gating / reserving
  const badPayloadRes = await handleAnalyzeFilePost(
    new Request('https://example.com/api/v1/ai/analyze-file', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${TEST_USER.rawToken}`,
      },
      body: JSON.stringify({ fileName: 'bad.exe', content: 'hi' }),
    }),
    { creditDeps, skipRateLimit: true }
  );
  assert.equal(badPayloadRes.status, 400);
});

test('6. Duplicate requests and repeated commit/refund calls never duplicate deductions or refunds', async () => {
  setupTestEnv();
  const store = new MockFirestoreRestStore();
  store.seedWallet(TEST_USER.uid, { free: 15, paid: 0 });
  const creditDeps = makeCreditDeps(store);

  let aiCalls = 0;
  // Two concurrent requests sharing the same Idempotency-Key
  const [first, second] = await Promise.all([
    handleAssistantPost(
      makeAssistantReq(
        { messages: [{ role: 'user', content: 'Best season for Mustang?' }] },
        { 'Idempotency-Key': 'idem-key-mustang-1' }
      ),
      {
        creditDeps,
        generateContent: async () => {
          aiCalls += 1;
          await new Promise((r) => setTimeout(r, 15));
          return { modelUsed: 'gemini-2.5-flash', response: { text: 'Autumn (Oct-Nov) is ideal.' } as never };
        },
        skipRateLimit: true,
      }
    ),
    handleAssistantPost(
      makeAssistantReq(
        { messages: [{ role: 'user', content: 'Best season for Mustang?' }] },
        { 'Idempotency-Key': 'idem-key-mustang-1' }
      ),
      {
        creditDeps,
        generateContent: async () => {
          aiCalls += 1;
          return { modelUsed: 'gemini-2.5-flash', response: { text: 'Autumn (Oct-Nov) is ideal.' } as never };
        },
        skipRateLimit: true,
      }
    ),
  ]);

  assert.deepEqual([first.status, second.status].sort(), [200, 409]);
  assert.equal(aiCalls, 1);
  assert.equal(store.wallets.get(TEST_USER.uid)?.credits_balance, 14);

  // Sequential replay with the same Idempotency-Key is also blocked as 409 DUPLICATE_REQUEST
  const replay = await handleAssistantPost(
    makeAssistantReq(
      { messages: [{ role: 'user', content: 'Best season for Mustang?' }] },
      { 'Idempotency-Key': 'idem-key-mustang-1' }
    ),
    {
      creditDeps,
      generateContent: async () => {
        aiCalls += 1;
        return { modelUsed: 'gemini-2.5-flash', response: { text: 'Should not run' } as never };
      },
      skipRateLimit: true,
    }
  );
  assert.equal(replay.status, 409);
  assert.equal((await replay.json()).code, 'DUPLICATE_REQUEST');
  assert.equal(aiCalls, 1);
  assert.equal(store.wallets.get(TEST_USER.uid)?.credits_balance, 14);

  // Calling commit() twice and refund() after settle must never double-deduct or refund settled tx
  const gateRes = await checkAiCreditGate(
    makeAssistantReq({ messages: [{ role: 'user', content: 'Single check' }] }),
    { cost: 1, featureName: 'Double-Call Guard' },
    creditDeps
  );
  assert.equal(gateRes.ok, true);
  if (gateRes.ok) {
    assert.equal(store.wallets.get(TEST_USER.uid)?.credits_balance, 13);
    const c1 = await gateRes.gate.commit();
    const c2 = await gateRes.gate.commit();
    const refAfterCommit = await gateRes.gate.refund();
    assert.equal(c1.deducted, 1);
    assert.equal(c2.deducted, 0);
    assert.equal(c2.deduplicated, true);
    assert.equal(refAfterCommit.refunded, false);
    assert.equal(store.wallets.get(TEST_USER.uid)?.credits_balance, 13);
  }

  // Calling refund() twice on an un-committed reservation refunds strictly once
  const gateRefundRes = await checkAiCreditGate(
    makeAssistantReq({ messages: [{ role: 'user', content: 'Double refund guard' }] }),
    { cost: 3, featureName: 'Double-Refund Guard' },
    creditDeps
  );
  assert.equal(gateRefundRes.ok, true);
  if (gateRefundRes.ok) {
    assert.equal(store.wallets.get(TEST_USER.uid)?.credits_balance, 10);
    const rf1 = await gateRefundRes.gate.refund();
    const rf2 = await gateRefundRes.gate.refund();
    assert.equal(rf1.refunded, true);
    assert.equal(rf2.refunded, false);
    assert.equal(store.wallets.get(TEST_USER.uid)?.credits_balance, 13);
  }
});

test('7. Successful AI generation + 15 welcome bonus granted once + +3 daily allowance capped at 100', async () => {
  setupTestEnv();
  const store = new MockFirestoreRestStore();
  const fetchImpl = store.createFetch();
  const creditDeps = makeCreditDeps(store);

  // Welcome bonus: 15 granted on creation, second init does NOT grant another 15
  const init1 = await initializeWalletRest(TEST_USER, 'USD', fetchImpl);
  assert.equal(init1.free_credits_balance, 15);
  assert.equal(init1.credits_balance, 15);

  // Simulate user spends 1 credit during successful assistant generation
  let balanceDuringAi = -1;
  const okRes = await handleAssistantPost(
    makeAssistantReq({ messages: [{ role: 'user', content: 'Tell me about Pokhara' }] }),
    {
      creditDeps,
      generateContent: async () => {
        balanceDuringAi = store.wallets.get(TEST_USER.uid)?.credits_balance ?? -1;
        return {
          modelUsed: 'gemini-2.5-flash',
          response: { text: 'Pokhara sits beside Phewa Lake with Annapurna views.' } as never,
        };
      },
      skipRateLimit: true,
    }
  );
  assert.equal(okRes.status, 200);
  assert.equal(balanceDuringAi, 14, 'Credit must be deducted before AI generates response');
  const okJson = (await okRes.json()) as { reply: string; credits: { deducted: number; creditsRemaining: number } };
  assert.equal(okJson.credits.deducted, 1);
  assert.equal(okJson.credits.creditsRemaining, 14);
  assert.equal(store.wallets.get(TEST_USER.uid)?.credits_balance, 14);

  const reservations = Array.from(store.reservations.values());
  assert.equal(reservations.length, 1);
  assert.equal(reservations[0].status, 'settled');

  // Re-initializing existing wallet keeps existing 14 credits instead of resetting to 15
  const init2 = await initializeWalletRest(TEST_USER, 'USD', fetchImpl);
  assert.equal(init2.credits_balance, 14);

  // Daily allowance check: +3 up to 100
  const claim98 = computeDailyClaim(98, 1_000, 1_000 + 86_400_000);
  assert.equal(claim98.eligible, true);
  assert.equal(claim98.added, 2);
  assert.equal(claim98.nextFree, 100);
});

test('8. Signed-in credit gate retries transient Firestore read/init failures and 412 race', async () => {
  setupTestEnv();
  const store = new MockFirestoreRestStore();
  const baseFetch = store.createFetch();

  let walletGetAttempts = 0;
  let walletInitAttempts = 0;

  const flakyFetch: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = (init?.method || 'GET').toUpperCase();

    if (method === 'GET' && url.includes('/user_wallets/') && !url.includes('/reservations/')) {
      walletGetAttempts += 1;
      if (walletGetAttempts === 1) {
        return new Response('Transient upstream 503', { status: 503 });
      }
    }

    if (method === 'POST' && url.endsWith(':commit')) {
      const parsed = JSON.parse(String(init?.body || '{}')) as {
        writes?: Array<{ update?: { name?: string } }>;
      };
      const isWalletInit = parsed.writes?.every(
        (w) => w.update?.name?.includes('/user_wallets/') && !w.update?.name?.includes('/reservations/')
      );
      if (isWalletInit) {
        walletInitAttempts += 1;
        if (walletInitAttempts === 1) {
          throw new TypeError('Simulated transient socket timeout during wallet init');
        }
        if (walletInitAttempts === 2) {
          // Simulate concurrent client init completing right before server commit (412 race)
          store.seedWallet(TEST_USER.uid, { free: 15, paid: 0 });
          return new Response('Precondition failed (already exists)', { status: 412 });
        }
      }
    }

    return baseFetch(input, init);
  };

  const res = await handleAssistantPost(
    makeAssistantReq({ messages: [{ role: 'user', content: 'Plan Bandipur overnight' }] }),
    {
      creditDeps: {
        ...makeCreditDeps(store),
        fetchImpl: flakyFetch,
      },
      generateContent: async () => ({
        modelUsed: 'gemini-2.5-flash',
        response: { text: 'Spend an evening on Bandipur bazaar ridge.' } as never,
      }),
      skipRateLimit: true,
    }
  );

  assert.equal(res.status, 200);
  const body = (await res.json()) as { reply: string; credits: { deducted: number; creditsRemaining: number } };
  assert.match(body.reply, /Bandipur/);
  assert.equal(body.credits.deducted, 1);
  assert.equal(body.credits.creditsRemaining, 14);
  assert.equal(store.wallets.get(TEST_USER.uid)?.credits_balance, 14);
});

test('9. Firestore 401 during wallet read or reserve returns 401 AUTH_INVALID instead of 503', async () => {
  setupTestEnv();
  const store = new MockFirestoreRestStore();
  const auth401Fetch: typeof fetch = async () =>
    new Response(JSON.stringify({ error: { code: 401, message: 'Invalid credentials' } }), {
      status: 401,
    });

  const gateRes = await checkAiCreditGate(
    makeAssistantReq({ messages: [{ role: 'user', content: 'Hello Nepal' }] }),
    { cost: 1, featureName: 'Travel Assistance' },
    {
      ...makeCreditDeps(store),
      fetchImpl: auth401Fetch,
    }
  );

  assert.equal(gateRes.ok, false);
  if (!gateRes.ok) {
    assert.equal(gateRes.status, 401);
    assert.equal(gateRes.body.code, 'AUTH_INVALID');
  }
});

