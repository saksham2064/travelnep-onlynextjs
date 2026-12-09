import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateTransparentCostEstimate,
  estimateIntercityTravelHours,
  INTEREST_OPTIONS,
  safeExternalUrl,
  searchAndRankDestinations,
  SEED_BUSINESSES,
  SEED_DESTINATIONS,
  toCloudinaryDestinationImageUrl,
} from '../src/data/nepalData.ts';

test('catalog contains 115 unique curated destinations across all 7 provinces inside Nepal bounds', () => {
  assert.ok(SEED_DESTINATIONS.length >= 100, `Expected 100+ destinations, got ${SEED_DESTINATIONS.length}`);
  assert.equal(SEED_DESTINATIONS.length, 115);

  const slugs = new Set(SEED_DESTINATIONS.map((d) => d.slug));
  assert.equal(slugs.size, SEED_DESTINATIONS.length);

  const names = new Set(SEED_DESTINATIONS.map((d) => d.name.trim().toLowerCase()));
  assert.equal(names.size, SEED_DESTINATIONS.length);

  const provinces = new Set(SEED_DESTINATIONS.map((d) => d.province).filter(Boolean));
  for (const requiredProvince of [
    'Koshi Province',
    'Madhesh Province',
    'Bagmati Province',
    'Gandaki Province',
    'Lumbini Province',
    'Karnali Province',
    'Sudurpashchim Province',
  ]) {
    assert.ok(provinces.has(requiredProvince as never), `Missing province ${requiredProvince}`);
  }

  for (const d of SEED_DESTINATIONS) {
    assert.ok(d.lat >= 26 && d.lat <= 31, `${d.slug} lat ${d.lat} out of Nepal bounds`);
    assert.ok(d.lng >= 80 && d.lng <= 89, `${d.slug} lng ${d.lng} out of Nepal bounds`);
    assert.ok(d.minDailyNpr > 0 && d.maxDailyNpr >= d.minDailyNpr, `${d.slug} invalid daily NPR`);
    assert.ok(d.recommendedDays >= 1, `${d.slug} invalid recommendedDays`);
    assert.ok(d.bestMonths.length > 0, `${d.slug} missing bestMonths`);
    assert.ok(d.lastVerifiedAt.length >= 8, `${d.slug} missing lastVerifiedAt`);
    assert.match(
      d.imageUrl,
      /^https:\/\/res\.cloudinary\.com\/lzwfpvjr\/image\/upload\/f_auto\/q_auto\/[a-z0-9]+\.png$/,
      `${d.slug} imageUrl does not follow Cloudinary convention: ${d.imageUrl}`
    );
    assert.ok(d.budgetBreakdown?.budgetNprRange, `${d.slug} missing budgetBreakdown`);
    assert.ok(d.accessInfo?.nearestHub, `${d.slug} missing accessInfo`);
    assert.ok(d.practicalGuide?.requiredPermits, `${d.slug} missing practicalGuide`);
    for (const near of d.nearbySlugs) {
      assert.ok(slugs.has(near), `${d.slug} has broken nearbySlug "${near}"`);
    }
  }

  assert.equal(
    toCloudinaryDestinationImageUrl('Pokhara & Phewa Lake'),
    'https://res.cloudinary.com/lzwfpvjr/image/upload/f_auto/q_auto/pokharaandphewalake.png'
  );
  assert.equal(
    toCloudinaryDestinationImageUrl('Gosaikunda Lake'),
    'https://res.cloudinary.com/lzwfpvjr/image/upload/f_auto/q_auto/gosaikundalake.png'
  );
  assert.equal(
    toCloudinaryDestinationImageUrl('Everest Base Camp'),
    'https://res.cloudinary.com/lzwfpvjr/image/upload/f_auto/q_auto/everestbasecamp.png'
  );
  assert.equal(
    toCloudinaryDestinationImageUrl('Rara Lake'),
    'https://res.cloudinary.com/lzwfpvjr/image/upload/f_auto/q_auto/raralake.png'
  );
  assert.equal(
    toCloudinaryDestinationImageUrl('Annapurna Base Camp'),
    'https://res.cloudinary.com/lzwfpvjr/image/upload/f_auto/q_auto/annapurnabasecamp.png'
  );

  assert.equal(INTEREST_OPTIONS.length, 20);
});

test('one-word synonym search finds relevant Nepal destinations', () => {
  for (const term of ['Snow', 'Cheap', 'Family', 'Culture', 'Lake', 'Wildlife']) {
    const results = searchAndRankDestinations(SEED_DESTINATIONS, { query: term });
    assert.ok(results.length > 0, `Expected results for synonym query "${term}"`);
  }

  const snowSlugs = searchAndRankDestinations(SEED_DESTINATIONS, { query: 'Snow' }).map(
    (r) => r.destination.slug
  );
  assert.ok(
    snowSlugs.some((s) => s.includes('everest') || s.includes('mustang') || s.includes('langtang')),
    'Snow search should surface high-Himalaya destinations'
  );
});

test('deterministic filters and sorts behave predictably', () => {
  const asc = searchAndRankDestinations(SEED_DESTINATIONS, { sortBy: 'cost_asc' });
  for (let i = 1; i < asc.length; i++) {
    assert.ok(asc[i].destination.minDailyNpr >= asc[i - 1].destination.minDailyNpr);
  }

  const desc = searchAndRankDestinations(SEED_DESTINATIONS, { sortBy: 'cost_desc' });
  for (let i = 1; i < desc.length; i++) {
    assert.ok(desc[i].destination.maxDailyNpr <= desc[i - 1].destination.maxDailyNpr);
  }

  const ratings = searchAndRankDestinations(SEED_DESTINATIONS, { sortBy: 'rating' });
  for (let i = 1; i < ratings.length; i++) {
    assert.ok(ratings[i].destination.rating <= ratings[i - 1].destination.rating);
  }
});

test('cost estimator is strictly monotonic (budget < midRange < luxury)', () => {
  const scenarios = [
    { destinationSlugs: ['pokhara-phewa-lake'], days: 3, travelers: 1 },
    {
      destinationSlugs: ['kathmandu-bhaktapur-valley', 'pokhara-phewa-lake', 'chitwan-national-park'],
      days: 7,
      travelers: 2,
      includeGuide: true,
      includeDomesticFlight: true,
    },
    { destinationSlugs: ['everest-khumbu-namche'], days: 12, travelers: 4, includeGuide: true },
  ];

  for (const s of scenarios) {
    const est = calculateTransparentCostEstimate(s);
    assert.ok(est.budget.totalNpr > 0);
    assert.ok(
      est.budget.totalNpr < est.midRange.totalNpr,
      `Expected budget (${est.budget.totalNpr}) < midRange (${est.midRange.totalNpr})`
    );
    assert.ok(
      est.midRange.totalNpr < est.luxury.totalNpr,
      `Expected midRange (${est.midRange.totalNpr}) < luxury (${est.luxury.totalNpr})`
    );
    assert.equal(est.tiers.length, 3);
  }
});

test('intercity travel duration returns realistic curated and fallback estimates', () => {
  const ktmPkr = estimateIntercityTravelHours('kathmandu', 'pokhara-phewa-lake');
  assert.ok(ktmPkr.overlandHoursMin >= 5 && ktmPkr.overlandHoursMax <= 12);
  assert.equal(ktmPkr.flightMinutes, 25);

  const fallback = estimateIntercityTravelHours('ilam-tea-gardens', 'rara-lake-mugu');
  assert.ok(fallback.overlandHoursMin >= 1 && fallback.overlandHoursMax >= fallback.overlandHoursMin);
  assert.ok(fallback.approxDistanceKm > 200);
});

test('seed businesses are verified and safeExternalUrl blocks javascript: URLs', () => {
  assert.ok(SEED_BUSINESSES.length >= 6);
  for (const b of SEED_BUSINESSES) {
    assert.equal(b.isVerified, true);
    assert.equal(b.verificationStatus, 'verified');
    assert.ok(b.lat >= 26 && b.lat <= 31);
    assert.ok(b.lng >= 80 && b.lng <= 89);
  }

  assert.equal(safeExternalUrl('https://res.cloudinary.com/demo/image.jpg'), 'https://res.cloudinary.com/demo/image.jpg');
  assert.equal(safeExternalUrl('/images/sample-payment-qr.png'), '/images/sample-payment-qr.png');
  assert.equal(safeExternalUrl('javascript:alert(1)'), null);
  assert.equal(safeExternalUrl('data:text/html,<script>alert(1)</script>'), null);
});
