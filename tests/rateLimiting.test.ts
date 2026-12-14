import test from 'node:test';
import assert from 'node:assert/strict';
import { POST as signPost } from '../src/app/api/v1/cloudinary/sign/route.ts';
import { GET as weatherGet } from '../src/app/api/v1/weather/route.ts';
import { GET as healthGet } from '../src/app/api/v1/health/route.ts';
import { GET as destinationsGet } from '../src/app/api/v1/destinations/route.ts';
import { GET as destinationDetailGet } from '../src/app/api/v1/destinations/[slug]/route.ts';
import { POST as estimatePost } from '../src/app/api/v1/estimates/cost-time/route.ts';
import { GET as billingRegionGet } from '../src/app/api/v1/billing/region/route.ts';
import { handleAccountDeleteRequest } from '../src/server/accountDeletionService.ts';
import {
  handleAnalyzeFilePost,
  handleAssistantPost,
  handleItineraryPost,
} from '../src/server/aiHandlers.ts';
import { getHeaderCountry } from '../src/server/apiHelpers.ts';
import { handleCloudinaryDeleteRequest } from '../src/server/cloudinaryService.ts';
import {
  GuestQuotaStore,
  checkAiCreditGate,
  getClientIp,
  type VerifiedFirebaseUser,
} from '../src/server/creditService.ts';
import {
  InMemoryRateLimitStore,
  type RateLimitStore,
  __resetDefaultRateLimitStoresForTest,
  createIpRateLimiter,
  createUidRateLimiter,
  extractTrustedClientIp,
  parseAndNormalizeIp,
  resolveTrustedProxyMode,
} from '../src/server/rateLimit.ts';

function makeReq(
  url: string,
  options: { method?: string; headers?: Record<string, string>; body?: unknown } = {}
): Request {
  return new Request(url, {
    method: options.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers ?? {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
}

function makeVerifiedUser(uid: string): VerifiedFirebaseUser {
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    uid,
    email: `${uid}@example.com`,
    emailVerified: true,
    name: `User ${uid}`,
    rawToken: `tok-${uid}`,
    isBootstrapAdmin: false,
    authTime: nowSec - 10,
    iat: nowSec - 10,
  };
}

test('extractTrustedClientIp ignores spoofed forwarding headers across Vercel, Cloud Run, and direct modes', () => {
  // 1. Direct ('none') mode ignores ALL forwarding headers completely
  const rDirectA = makeReq('https://example.com/api/v1/ai/assistant', {
    headers: {
      'x-forwarded-for': '198.51.100.1',
      'x-real-ip': '198.51.100.2',
      forwarded: 'for=198.51.100.3',
      'cf-connecting-ip': '198.51.100.4',
      'x-vercel-forwarded-for': '198.51.100.5',
    },
  });
  const rDirectB = makeReq('https://example.com/api/v1/ai/assistant', {
    headers: {
      'x-forwarded-for': '203.0.113.99',
      'x-real-ip': '203.0.113.88',
    },
  });
  assert.equal(extractTrustedClientIp(rDirectA, { trustedProxyMode: 'none' }), 'ip:untrusted-direct');
  assert.equal(extractTrustedClientIp(rDirectB, { trustedProxyMode: 'none' }), 'ip:untrusted-direct');

  // 2. Vercel mode: trusts Edge-set x-vercel-forwarded-for or x-real-ip with x-vercel-id;
  // rejects bare client-supplied x-forwarded-for / x-real-ip without Vercel Edge markers
  const rVercel = makeReq('https://nepal.vercel.app/api/v1/health', {
    headers: {
      'x-forwarded-for': '4.4.4.4, 8.8.8.8',
      'x-vercel-forwarded-for': '203.0.113.44',
      'x-vercel-id': 'iad1::abc123',
    },
  });
  assert.equal(extractTrustedClientIp(rVercel, { trustedProxyMode: 'vercel' }), '203.0.113.44');

  const rVercelWithIdRealIp = makeReq('https://nepal.vercel.app/api/v1/health', {
    headers: {
      'x-forwarded-for': '4.4.4.4',
      'x-real-ip': '203.0.113.45',
      'x-vercel-id': 'sin1::xyz',
    },
  });
  assert.equal(
    extractTrustedClientIp(rVercelWithIdRealIp, { trustedProxyMode: 'vercel' }),
    '203.0.113.45'
  );

  const rVercelSpoofNoEdgeMarker = makeReq('https://nepal.vercel.app/api/v1/health', {
    headers: {
      'x-forwarded-for': '4.4.4.4',
      'x-real-ip': '203.0.113.44',
    },
  });
  assert.equal(
    extractTrustedClientIp(rVercelSpoofNoEdgeMarker, { trustedProxyMode: 'vercel' }),
    'ip:unknown'
  );

  // 3. Cloud Run mode: GFE appends true peer IP at the rightmost position; attacker spoofs leftmost
  const rCloudRun1 = makeReq('https://ais-dev-123.run.app/api/v1/ai/assistant', {
    headers: { 'x-forwarded-for': '1.2.3.4, 5.6.7.8, 198.51.100.77' },
  });
  const rCloudRun2 = makeReq('https://ais-dev-123.run.app/api/v1/ai/assistant', {
    headers: { 'x-forwarded-for': '9.9.9.9, 198.51.100.77' },
  });
  assert.equal(extractTrustedClientIp(rCloudRun1, { trustedProxyMode: 'cloudrun' }), '198.51.100.77');
  assert.equal(extractTrustedClientIp(rCloudRun2, { trustedProxyMode: 'cloudrun' }), '198.51.100.77');

  // Auto-detection from runtime platform signals
  assert.equal(resolveTrustedProxyMode({ VERCEL: '1' } as unknown as NodeJS.ProcessEnv), 'vercel');
  assert.equal(
    resolveTrustedProxyMode({ VERCEL_ENV: 'production' } as unknown as NodeJS.ProcessEnv),
    'vercel'
  );
  assert.equal(
    resolveTrustedProxyMode({ K_SERVICE: 'ais-dev-xyz' } as unknown as NodeJS.ProcessEnv),
    'cloudrun'
  );
  assert.equal(resolveTrustedProxyMode({} as unknown as NodeJS.ProcessEnv), 'none');
});

test('missing/malformed IP values, leading-zero IPv4, ports, IPv4-mapped IPv6, and IPv6 /64 rotation normalize safely', () => {
  // Missing or malformed headers in proxy modes never reflect raw strings or bypass into fresh keys
  for (const badHeader of [
    '',
    'not-an-ip',
    '127.0.0.1;drop',
    '010.0.0.1',
    '999.999.999.999',
    'a'.repeat(300),
  ]) {
    const req = makeReq('https://nepal.vercel.app', {
      headers: badHeader ? { 'x-vercel-forwarded-for': badHeader } : {},
    });
    assert.equal(extractTrustedClientIp(req, { trustedProxyMode: 'vercel' }), 'ip:unknown');
  }

  // Port stripping and canonicalization
  assert.equal(parseAndNormalizeIp('203.0.113.5:54321'), '203.0.113.5');
  assert.equal(parseAndNormalizeIp('[203.0.113.5]:443'), null);
  assert.equal(parseAndNormalizeIp('010.0.0.1'), null);
  assert.equal(parseAndNormalizeIp('::ffff:203.0.113.5'), '203.0.113.5');
  assert.equal(parseAndNormalizeIp('0:0:0:0:0:ffff:cb00:7105'), '203.0.113.5');

  // IPv6 /64 prefix canonicalization blocks /128 rotation bypass
  const v6a = parseAndNormalizeIp('2001:db8:abcd:1::1');
  const v6b = parseAndNormalizeIp('[2001:0db8:abcd:0001:dead:beef:cafe:9999]:8080');
  assert.equal(v6a, '2001:0db8:abcd:0001::/64');
  assert.equal(v6b, '2001:0db8:abcd:0001::/64');
  assert.equal(v6a, v6b);

  // Country header hardening rejects spoofable x-country-code and invalid codes
  const countryReq = makeReq('https://nepal.vercel.app/api/v1/billing/region', {
    headers: {
      'x-country-code': 'NP',
      'x-vercel-ip-country': 'XX',
      'cf-ipcountry': 'NP',
    },
  });
  assert.equal(getHeaderCountry(countryReq, 'none'), '');
  assert.equal(getHeaderCountry(countryReq, 'vercel'), '');
  assert.equal(
    getHeaderCountry(
      makeReq('https://nepal.vercel.app/api/v1/billing/region', {
        headers: { 'x-vercel-ip-country': 'np' },
      }),
      'vercel'
    ),
    'NP'
  );
});

test('spoofing headers or omitting IP headers cannot bypass GuestQuotaStore 3-action limit via checkAiCreditGate', async () => {
  const prevVercel = process.env.VERCEL;
  process.env.VERCEL = '1';

  try {
    const guestStore = new GuestQuotaStore(3, 86_400_000, 'spoof-test-salt');
    // Attacker spoofs X-Forwarded-For / X-Real-IP while Vercel Edge supplies true client IP
    for (let i = 1; i <= 3; i++) {
      const req = makeReq('https://nepal.vercel.app/api/v1/ai/assistant', {
        method: 'POST',
        headers: {
          'x-forwarded-for': `10.10.10.${i}`,
          'x-real-ip': `172.16.0.${i}`,
          'x-vercel-forwarded-for': '198.51.100.88',
        },
        body: { messages: [{ role: 'user', content: 'Hi' }] },
      });
      assert.equal(getClientIp(req), '198.51.100.88');
      const gate = await checkAiCreditGate(req, { cost: 1, featureName: 'Assistant' }, { guestStore });
      assert.equal(gate.ok, true);
      if (gate.ok) {
        await gate.gate.commit();
      }
    }

    // 4th attempt with different spoofed XFF is STILL blocked
    const req4 = makeReq('https://nepal.vercel.app/api/v1/ai/assistant', {
      method: 'POST',
      headers: {
        'x-forwarded-for': '203.0.113.250',
        'x-vercel-forwarded-for': '198.51.100.88',
      },
      body: { messages: [{ role: 'user', content: 'Hi again' }] },
    });
    const gate4 = await checkAiCreditGate(req4, { cost: 1, featureName: 'Assistant' }, { guestStore });
    assert.equal(gate4.ok, false);
    if (!gate4.ok) {
      assert.equal(gate4.status, 402);
      assert.equal(gate4.body.code, 'GUEST_LIMIT_REACHED');
    }

    // Missing IP headers fall into shared 'ip:unknown' bucket and are ALSO capped at 3 uses
    const missingGuestStore = new GuestQuotaStore(3, 86_400_000, 'missing-ip-salt');
    for (let i = 0; i < 3; i++) {
      const g = await checkAiCreditGate(
        makeReq('https://nepal.vercel.app/api/v1/ai/assistant', { method: 'POST' }),
        { cost: 1, featureName: 'Assistant' },
        { guestStore: missingGuestStore }
      );
      assert.equal(g.ok, true);
      if (g.ok) await g.gate.commit();
    }
    const missing4 = await checkAiCreditGate(
      makeReq('https://nepal.vercel.app/api/v1/ai/assistant', { method: 'POST' }),
      { cost: 1, featureName: 'Assistant' },
      { guestStore: missingGuestStore }
    );
    assert.equal(missing4.ok, false);
  } finally {
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
  }
});

test('rate-limited and fail-closed requests NEVER reserve or deduct AI credits or guest quota', async () => {
  const prevEnv = {
    VERCEL: process.env.VERCEL,
    VERCEL_ENV: process.env.VERCEL_ENV,
    VERCEL_URL: process.env.VERCEL_URL,
    K_SERVICE: process.env.K_SERVICE,
    APP_URL: process.env.APP_URL,
    NEXT_PUBLIC_AISTUDIO_PREVIEW: process.env.NEXT_PUBLIC_AISTUDIO_PREVIEW,
  };
  delete process.env.VERCEL;
  delete process.env.VERCEL_ENV;
  delete process.env.VERCEL_URL;
  delete process.env.K_SERVICE;
  delete process.env.APP_URL;
  delete process.env.NEXT_PUBLIC_AISTUDIO_PREVIEW;

  try {
    const store = new InMemoryRateLimitStore();
    const ipLimiter = createIpRateLimiter({ id: 'ai-test-ip', maxRequests: 2, windowMs: 60_000, store });
    const uidLimiter = createUidRateLimiter({ id: 'ai-test-uid', maxRequests: 2, windowMs: 60_000, store });
    const guestStore = new GuestQuotaStore(3, 86_400_000, 'no-deduct-test');

    let geminiCalls = 0;
    const mockGenerate = (async () => {
      geminiCalls += 1;
      return {
        response: { text: 'Kathmandu is lovely.', functionCalls: [], candidates: [] },
        modelUsed: 'gemini-test',
      };
    }) as never;

    const mockCatalog = async () => ({
      destinations: [],
      businesses: [],
      reports: [],
      status: {
        destinations: 'fallback_error' as const,
        businesses: 'fallback_error' as const,
        reports: 'fallback_error' as const,
        isAllLive: false,
        anyLive: false,
        loadedAt: Date.now(),
      },
    });

    // 1. Pre-auth IP rate limit protects guest quota from deduction on 429
    for (let i = 0; i < 2; i++) {
      const res = await handleAssistantPost(
        makeReq('https://example.com/api/v1/ai/assistant', {
          method: 'POST',
          headers: { 'x-forwarded-for': `198.51.100.${i + 10}` },
          body: { messages: [{ role: 'user', content: 'Hello Nepal' }] },
        }),
        {
          ipRateLimiter: ipLimiter,
          userRateLimiter: uidLimiter,
          creditDeps: { guestStore },
          loadLiveCatalog: mockCatalog,
          generateContent: mockGenerate,
        }
      );
      assert.equal(res.status, 200);
    }

    assert.equal(guestStore.getRemaining('ip:untrusted-direct'), 1);

    const throttledGuest = await handleAssistantPost(
      makeReq('https://example.com/api/v1/ai/assistant', {
        method: 'POST',
        headers: { 'x-forwarded-for': '8.8.4.4' },
        body: { messages: [{ role: 'user', content: 'Bypass?' }] },
      }),
      {
        ipRateLimiter: ipLimiter,
        userRateLimiter: uidLimiter,
        creditDeps: { guestStore },
        loadLiveCatalog: mockCatalog,
        generateContent: mockGenerate,
      }
    );
    assert.equal(throttledGuest.status, 429);
    assert.ok(throttledGuest.headers.get('Retry-After'));
    assert.equal(throttledGuest.headers.get('X-RateLimit-Remaining'), '0');
    const errBody = (await throttledGuest.json()) as { code: string; error: string };
    assert.equal(errBody.code, 'RATE_LIMITED');
    assert.equal(errBody.error.includes('8.8.4.4'), false);
    assert.equal(errBody.error.includes('untrusted-direct'), false);
    assert.equal(geminiCalls, 2);
    assert.equal(guestStore.getRemaining('ip:untrusted-direct'), 1, 'Guest quota must not be deducted on 429');

    // 2. Post-auth UID rate limit inside checkAiCreditGate returns 429 BEFORE touching Firestore wallet
    let walletFetchCalls = 0;
    const userStore = new InMemoryRateLimitStore();
    const strictUidLimiter = createUidRateLimiter({
      id: 'ai-uid-strict',
      maxRequests: 1,
      windowMs: 60_000,
      store: userStore,
    });
    const generousIpLimiter = createIpRateLimiter({
      id: 'ai-ip-generous',
      maxRequests: 50,
      windowMs: 60_000,
      store: userStore,
    });

    const userA = makeVerifiedUser('uid_alice');
    assert.equal(await strictUidLimiter(userA.uid), null);

    const gateBlocked = await checkAiCreditGate(
      makeReq('https://example.com/api/v1/ai/itinerary', {
        method: 'POST',
        headers: { Authorization: `Bearer ${userA.rawToken}` },
      }),
      {
        cost: 3,
        featureName: 'Full AI Itinerary Generation',
        checkUserRateLimit: strictUidLimiter,
      },
      {
        verifyIdToken: async () => userA,
        fetchImpl: (async () => {
          walletFetchCalls += 1;
          throw new Error('Firestore should not be called when UID rate limit triggers');
        }) as typeof fetch,
      }
    );
    assert.equal(gateBlocked.ok, false);
    if (!gateBlocked.ok) {
      assert.equal(gateBlocked.status, 429);
      assert.equal(gateBlocked.body.code, 'RATE_LIMITED');
    }
    assert.equal(walletFetchCalls, 0, '429 must never call reserveUserCreditsAtomic or touch wallet');

    // Meanwhile userB behind the SAME shared NAT IP is NOT blocked by userA's UID limit
    const userB = makeVerifiedUser('uid_bob');
    assert.equal(
      await generousIpLimiter(makeReq('https://example.com/api/v1/ai/itinerary', { method: 'POST' })),
      null
    );
    assert.equal(await strictUidLimiter(userB.uid), null);

    // 3. Unavailable external RateLimitStore fails closed with 503 and ZERO credit deduction
    const brokenExternalStore: RateLimitStore = {
      backend: 'external',
      consume() {
        throw new Error('External store connection refused');
      },
    };
    const failClosedUidLimiter = createUidRateLimiter({
      id: 'ai-uid-fail-closed',
      maxRequests: 15,
      windowMs: 60_000,
      store: brokenExternalStore,
    });
    const failClosedIpLimiter = createIpRateLimiter({
      id: 'general-fail-closed',
      maxRequests: 90,
      windowMs: 60_000,
      store: brokenExternalStore,
    });

    const generalUnavailable = await failClosedIpLimiter(makeReq('https://example.com/api/v1/health'));
    assert.ok(generalUnavailable);
    assert.equal(generalUnavailable.status, 503);

    const gateUnavailable = await checkAiCreditGate(
      makeReq('https://example.com/api/v1/ai/assistant', {
        method: 'POST',
        headers: { Authorization: `Bearer ${userB.rawToken}` },
      }),
      {
        cost: 1,
        featureName: 'Cloud AI Assistant',
        checkUserRateLimit: failClosedUidLimiter,
      },
      {
        verifyIdToken: async () => userB,
        fetchImpl: (async () => {
          walletFetchCalls += 1;
          throw new Error('Firestore should not be called on 503');
        }) as typeof fetch,
      }
    );
    assert.equal(gateUnavailable.ok, false);
    if (!gateUnavailable.ok) {
      assert.equal(gateUnavailable.status, 503);
      assert.equal(gateUnavailable.body.code, 'RATE_LIMIT_UNAVAILABLE');
    }
    assert.equal(walletFetchCalls, 0);
  } finally {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test('InMemoryRateLimitStore uses exact sliding window (blocks boundary bursts) and bounded LRU eviction', () => {
  const store = new InMemoryRateLimitStore({ maxEntries: 100 });
  const windowMs = 60_000;

  // Send 2 requests right at the end of minute 1 (t = 59_900ms)
  assert.equal(store.consume('k1', 2, windowMs, 59_900).allowed, true);
  assert.equal(store.consume('k1', 2, windowMs, 59_950).allowed, true);

  // Immediately across a 60s clock boundary (t = 60_100ms), sliding window STILL blocks!
  const boundaryBurst = store.consume('k1', 2, windowMs, 60_100);
  assert.equal(boundaryBurst.allowed, false);
  assert.equal(boundaryBurst.remaining, 0);
  assert.equal(boundaryBurst.retryAfterSec, 60);

  // Once t >= 59_900 + 60_000, the first slot expires cleanly
  const afterSlide = store.consume('k1', 2, windowMs, 119_901);
  assert.equal(afterSlide.allowed, true);
  assert.equal(afterSlide.remaining, 0);

  // Bounded capacity prevents OOM under high key cardinality
  for (let i = 0; i < 250; i++) {
    store.consume(`flood:${i}`, 5, windowMs, 120_000);
  }
  assert.ok(store.size <= 100, `Expected store.size <= 100, got ${store.size}`);
});

test('all sensitive, AI, media, weather, and public endpoints enforce rate limits under Vercel headers and missing IPs', async () => {
  __resetDefaultRateLimitStoresForTest();
  const prevVercel = process.env.VERCEL;
  process.env.VERCEL = '1';

  try {
    // 1. Account delete enforces strict 5/15min limit (even when rotating X-Forwarded-For!)
    const user = makeVerifiedUser('del_user_1');
    for (let i = 1; i <= 5; i++) {
      const res = await handleAccountDeleteRequest(
        makeReq('https://nepal.vercel.app/api/v1/account/delete', {
          method: 'POST',
          headers: {
            'x-forwarded-for': `10.0.0.${i}`,
            'x-vercel-forwarded-for': '198.51.100.200',
          },
          body: { confirmText: 'NOPE' },
        }),
        { requireUser: async () => user }
      );
      assert.equal(res.status, 400);
    }
    const del6 = await handleAccountDeleteRequest(
      makeReq('https://nepal.vercel.app/api/v1/account/delete', {
        method: 'POST',
        headers: {
          'x-forwarded-for': '203.0.113.99',
          'x-vercel-forwarded-for': '198.51.100.200',
        },
        body: { confirmText: 'DELETE' },
      }),
      { requireUser: async () => user }
    );
    assert.equal(del6.status, 429);

    // 2. Missing IP headers on Vercel receive stricter half-limit cap on expensive AI (5 instead of 10)
    for (let i = 1; i <= 5; i++) {
      const res = await handleItineraryPost(
        makeReq('https://nepal.vercel.app/api/v1/ai/itinerary', {
          method: 'POST',
          body: {}, // missing Vercel IP headers -> ip:unknown -> capped at 5
        })
      );
      assert.equal(res.status, 400);
    }
    const missingIpBlocked = await handleItineraryPost(
      makeReq('https://nepal.vercel.app/api/v1/ai/itinerary', {
        method: 'POST',
        body: {},
      })
    );
    assert.equal(missingIpBlocked.status, 429);

    // Verified Vercel IP receives full 10/min expensive AI limit across itinerary + analyze-file
    for (let i = 1; i <= 10; i++) {
      const res = await handleItineraryPost(
        makeReq('https://nepal.vercel.app/api/v1/ai/itinerary', {
          method: 'POST',
          headers: {
            'x-forwarded-for': `10.1.0.${i}`,
            'x-vercel-forwarded-for': '198.51.100.201',
          },
          body: {},
        })
      );
      assert.equal(res.status, 400);
    }
    const itin11 = await handleItineraryPost(
      makeReq('https://nepal.vercel.app/api/v1/ai/itinerary', {
        method: 'POST',
        headers: {
          'x-forwarded-for': '9.9.9.9',
          'x-vercel-forwarded-for': '198.51.100.201',
        },
        body: {},
      })
    );
    assert.equal(itin11.status, 429);

    const file11 = await handleAnalyzeFilePost(
      makeReq('https://nepal.vercel.app/api/v1/ai/analyze-file', {
        method: 'POST',
        headers: { 'x-vercel-forwarded-for': '198.51.100.201' },
        body: {},
      })
    );
    assert.equal(file11.status, 429);

    // 3. Cloudinary delete enforces 20/min IP & 15/min UID
    for (let i = 1; i <= 15; i++) {
      const res = await handleCloudinaryDeleteRequest(
        makeReq('https://nepal.vercel.app/api/v1/cloudinary/delete', {
          method: 'POST',
          headers: { 'x-vercel-forwarded-for': '198.51.100.202' },
          body: {},
        }),
        { requireUser: async () => makeVerifiedUser('media_uid_1') }
      );
      assert.equal(res.status, 400);
    }
    const media16 = await handleCloudinaryDeleteRequest(
      makeReq('https://nepal.vercel.app/api/v1/cloudinary/delete', {
        method: 'POST',
        headers: { 'x-vercel-forwarded-for': '198.51.100.203' }, // different IP, same UID
        body: {},
      }),
      { requireUser: async () => makeVerifiedUser('media_uid_1') }
    );
    assert.equal(media16.status, 429);

    // Cloudinary sign shares media IP limiter
    for (let i = 1; i <= 20; i++) {
      const res = await signPost(
        makeReq('https://nepal.vercel.app/api/v1/cloudinary/sign', {
          method: 'POST',
          headers: { 'x-vercel-forwarded-for': '198.51.100.204' },
          body: {},
        })
      );
      assert.equal(res.status, 401);
    }
    const sign21 = await signPost(
      makeReq('https://nepal.vercel.app/api/v1/cloudinary/sign', {
        method: 'POST',
        headers: { 'x-vercel-forwarded-for': '198.51.100.204' },
        body: {},
      })
    );
    assert.equal(sign21.status, 429);

    // 4. Weather endpoint enforces 45/min
    for (let i = 0; i < 45; i++) {
      const res = await weatherGet(
        makeReq('https://nepal.vercel.app/api/v1/weather?lat=10&lng=10', {
          headers: { 'x-vercel-forwarded-for': '198.51.100.205' },
        })
      );
      assert.equal(res.status, 400);
    }
    const weather46 = await weatherGet(
      makeReq('https://nepal.vercel.app/api/v1/weather?lat=10&lng=10', {
        headers: { 'x-vercel-forwarded-for': '198.51.100.205' },
      })
    );
    assert.equal(weather46.status, 429);

    // 5. Public read endpoints share 90/min general limit cleanly
    for (let i = 0; i < 90; i++) {
      const r = await healthGet(
        makeReq('https://nepal.vercel.app/api/v1/health', {
          headers: { 'x-vercel-forwarded-for': '198.51.100.206' },
        })
      );
      assert.equal(r.status, 200);
    }
    const pub91List = await destinationsGet(
      makeReq('https://nepal.vercel.app/api/v1/destinations', {
        headers: { 'x-vercel-forwarded-for': '198.51.100.206' },
      })
    );
    assert.equal(pub91List.status, 429);

    const pub92Slug = await destinationDetailGet(
      makeReq('https://nepal.vercel.app/api/v1/destinations/pokhara-phewa-lake', {
        headers: { 'x-vercel-forwarded-for': '198.51.100.206' },
      }),
      { params: Promise.resolve({ slug: 'pokhara-phewa-lake' }) }
    );
    assert.equal(pub92Slug.status, 429);

    const pub93Est = await estimatePost(
      makeReq('https://nepal.vercel.app/api/v1/estimates/cost-time', {
        method: 'POST',
        headers: { 'x-vercel-forwarded-for': '198.51.100.206' },
        body: {},
      })
    );
    assert.equal(pub93Est.status, 429);

    const pub94Billing = await billingRegionGet(
      makeReq('https://nepal.vercel.app/api/v1/billing/region', {
        headers: { 'x-vercel-forwarded-for': '198.51.100.206' },
      })
    );
    assert.equal(pub94Billing.status, 429);
  } finally {
    __resetDefaultRateLimitStoresForTest();
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
  }
});
