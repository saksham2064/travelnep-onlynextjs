import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeDailyClaim,
  computeFreeFirstDeduction,
  CREDIT_COSTS,
  DAILY_BONUS_CREDITS,
  DAILY_CLAIM_COOLDOWN_MS,
  detectBillingRegion,
  FREE_BUCKET_CAP,
  isSubscriptionActive,
  PRICING_TABLE,
  WELCOME_CREDITS,
} from '../src/lib/billing.ts';
import { GuestQuotaStore } from '../src/server/creditService.ts';

test('credit policy constants enforce 15 welcome, +3 daily, and 100 free cap', () => {
  assert.equal(WELCOME_CREDITS, 15);
  assert.equal(DAILY_BONUS_CREDITS, 3);
  assert.equal(FREE_BUCKET_CAP, 100);
});

test('computeFreeFirstDeduction spends free credits before paid credits', () => {
  // Pure free deduction
  const r1 = computeFreeFirstDeduction(10, 500, 3);
  assert.equal(r1.ok, true);
  assert.equal(r1.fromFree, 3);
  assert.equal(r1.fromPaid, 0);
  assert.equal(r1.nextFree, 7);
  assert.equal(r1.nextPaid, 500);
  assert.equal(r1.nextTotal, 507);

  // Split across free + paid
  const r2 = computeFreeFirstDeduction(2, 500, 5);
  assert.equal(r2.ok, true);
  assert.equal(r2.fromFree, 2);
  assert.equal(r2.fromPaid, 3);
  assert.equal(r2.nextFree, 0);
  assert.equal(r2.nextPaid, 497);
  assert.equal(r2.nextTotal, 497);

  // Insufficient balance rejected
  const r3 = computeFreeFirstDeduction(1, 2, 5);
  assert.equal(r3.ok, false);
  assert.equal(r3.available, 3);
  assert.equal(r3.nextFree, 1);
  assert.equal(r3.nextPaid, 2);

  // 0-cost no-op deduction and Gemini-only credit schedule
  const r4 = computeFreeFirstDeduction(0, 0, 0);
  assert.equal(r4.ok, true);
  assert.equal(r4.cost, 0);
  assert.equal('ollama' in CREDIT_COSTS, false);
});

test('computeDailyClaim enforces 24h cooldown, +3 daily allowance, and 100-credit free bucket cap', () => {
  const now = 1_800_000_000_000;

  const cooldown = computeDailyClaim(15, now - DAILY_CLAIM_COOLDOWN_MS + 60_000, now);
  assert.equal(cooldown.eligible, false);
  assert.equal(cooldown.reason, 'cooldown');
  assert.equal(cooldown.added, 0);

  const normal = computeDailyClaim(15, now - DAILY_CLAIM_COOLDOWN_MS - 1000, now);
  assert.equal(normal.eligible, true);
  assert.equal(normal.added, 3);
  assert.equal(normal.nextFree, 18);

  const capped = computeDailyClaim(99, now - DAILY_CLAIM_COOLDOWN_MS - 1000, now);
  assert.equal(capped.eligible, true);
  assert.equal(capped.added, 1);
  assert.equal(capped.nextFree, FREE_BUCKET_CAP);

  const full = computeDailyClaim(100, now - DAILY_CLAIM_COOLDOWN_MS - 1000, now);
  assert.equal(full.eligible, false);
  assert.equal(full.reason, 'bucket_full');
  assert.equal(full.added, 0);
});

test('isSubscriptionActive checks pro tier and future expiry strictly', () => {
  const now = 1_800_000_000_000;
  assert.equal(isSubscriptionActive('pro', now + 86_400_000, now), true);
  assert.equal(isSubscriptionActive('pro', now - 1000, now), false);
  assert.equal(isSubscriptionActive('pro', null, now), false);
  assert.equal(isSubscriptionActive('free', now + 86_400_000, now), false);
});

test('detectBillingRegion follows 4-signal priority order', () => {
  assert.equal(detectBillingRegion({ visitorType: 'domestic' }).currency, 'NPR');
  assert.equal(detectBillingRegion({ visitorType: 'international', country: 'USA' }).currency, 'USD');
  assert.equal(detectBillingRegion({ headerCountry: 'NP' }).currency, 'NPR');
  assert.equal(detectBillingRegion({ headerCountry: 'DE' }).currency, 'USD');
  assert.equal(detectBillingRegion({ timezone: 'Asia/Kathmandu' }).currency, 'NPR');
  assert.equal(detectBillingRegion({ locale: 'ne-NP' }).currency, 'NPR');
  assert.equal(detectBillingRegion({}).currency, 'USD');

  assert.equal(PRICING_TABLE.NPR.amountMinor, 449);
  assert.equal(PRICING_TABLE.USD.amountMinor, 1999);
});

test('GuestQuotaStore allows 3 free actions per 24h window, supports reserve/refund/idempotency, then resets', () => {
  const store = new GuestQuotaStore(3, 1000, 'test-salt');
  const t0 = 10_000;
  assert.equal(store.getRemaining('203.0.113.10', t0), 3);

  // Reserve + refund once only
  const r1 = store.reserve('203.0.113.10', 'req-1', t0);
  assert.equal(r1.ok, true);
  assert.equal(r1.remaining, 2);
  assert.ok(r1.reservationId);

  // Duplicate idempotency key rejected
  const dup = store.reserve('203.0.113.10', 'req-1', t0 + 10);
  assert.equal(dup.ok, false);
  assert.equal(dup.duplicate, true);
  assert.equal(dup.remaining, 2);

  // Refund restores quota once; second refund is a no-op
  const ref1 = store.refund('203.0.113.10', r1.reservationId!, t0 + 20);
  assert.deepEqual(ref1, { refunded: true, remaining: 3 });
  const ref2 = store.refund('203.0.113.10', r1.reservationId!, t0 + 30);
  assert.deepEqual(ref2, { refunded: false, remaining: 3 });

  assert.deepEqual(store.consume('203.0.113.10', t0 + 50), { ok: true, remaining: 2 });
  assert.deepEqual(store.consume('203.0.113.10', t0 + 100), { ok: true, remaining: 1 });
  assert.deepEqual(store.consume('203.0.113.10', t0 + 200), { ok: true, remaining: 0 });
  assert.deepEqual(store.consume('203.0.113.10', t0 + 300), { ok: false, remaining: 0 });

  // Resets after window
  assert.equal(store.getRemaining('203.0.113.10', t0 + 1001), 3);
  assert.deepEqual(store.consume('203.0.113.10', t0 + 1001), { ok: true, remaining: 2 });
});

test('sample payment QR image asset exists in public/images/', () => {
  const qrPath = path.resolve(process.cwd(), 'public/images/sample-payment-qr.png');
  assert.ok(fs.existsSync(qrPath), 'Expected public/images/sample-payment-qr.png to exist');
  assert.ok(fs.statSync(qrPath).size > 500, 'QR image file should be non-empty');
});
