import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  MONTHS_SHORT,
  NEPAL_LOCALE,
  NEPAL_TIMEZONE,
  SEED_DESTINATIONS,
  compareStringsDeterministic,
  formatCurrency,
  formatNepalDate,
  formatNepalDateTime,
  formatNumber,
  getNepalCurrentMonth,
} from '../src/data/nepalData.ts';

test('getNepalCurrentMonth resolves exact month in Asia/Kathmandu (+05:45) regardless of UTC day boundary', () => {
  assert.equal(NEPAL_TIMEZONE, 'Asia/Kathmandu');
  assert.equal(NEPAL_LOCALE, 'en-US');

  // 2026-11-30 18:00 UTC == 2026-11-30 23:45 NPT -> Nov
  assert.equal(getNepalCurrentMonth(new Date('2026-11-30T18:00:00.000Z')), 'Nov');
  // 2026-11-30 18:30 UTC == 2026-12-01 00:15 NPT -> Dec (even while UTC & US are still in Nov)
  assert.equal(getNepalCurrentMonth(new Date('2026-11-30T18:30:00.000Z')), 'Dec');
  // September must always normalize to 'Sep' (never 'Sept')
  assert.equal(getNepalCurrentMonth(new Date('2026-09-15T12:00:00.000Z')), 'Sep');
  // Verify all 12 months map cleanly to MONTHS_SHORT
  for (let m = 0; m < 12; m++) {
    const isoMonth = String(m + 1).padStart(2, '0');
    assert.equal(
      getNepalCurrentMonth(new Date(`2026-${isoMonth}-15T06:00:00.000Z`)),
      MONTHS_SHORT[m]
    );
  }
  // Invalid date falls back safely
  assert.equal(getNepalCurrentMonth('not-a-date'), 'Dec');
});

test('formatNumber, formatCurrency, and Nepal date formatters pin locale and timezone deterministically', () => {
  assert.equal(formatNumber(8848), '8,848');
  assert.equal(formatNumber(3440), '3,440');
  assert.equal(formatNumber(822), '822');
  assert.equal(formatNumber(NaN), '0');

  assert.equal(formatCurrency(4200, 'NPR'), 'NPR 4,200');
  assert.equal(formatCurrency(13500, 'USD'), '$100');

  // Same UTC instant formatted consistently in Asia/Kathmandu
  assert.equal(formatNepalDate('2026-11-30T18:30:00.000Z'), 'Dec 1, 2026');
  assert.match(formatNepalDateTime('2026-11-30T18:30:00.000Z'), /^Dec 1, 2026/);
});

test('compareStringsDeterministic sorts province and destination names identically across environments', () => {
  const raw = ['Sudurpashchim', 'Bagmati', 'Koshi', 'Gandaki', 'Madhesh', 'Karnali', 'Lumbini'];
  const sorted = [...raw].sort(compareStringsDeterministic);
  assert.deepEqual(sorted, [
    'Bagmati',
    'Gandaki',
    'Karnali',
    'Koshi',
    'Lumbini',
    'Madhesh',
    'Sudurpashchim',
  ]);

  // Verify SEED_DESTINATIONS order is already deterministic
  const regions = Array.from(new Set(SEED_DESTINATIONS.map((d) => d.region))).sort(
    compareStringsDeterministic
  );
  assert.ok(regions.length >= 7);
});

test('HomeView, HomePage, and DestinationDetailView contain zero unpinned locale/month hydration hazards', () => {
  const homeViewSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/views/HomeView.tsx'),
    'utf-8'
  );
  const detailViewSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/views/DestinationDetailView.tsx'),
    'utf-8'
  );
  const homePageSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/page.tsx'),
    'utf-8'
  );

  // Zero bare .toLocaleString() without explicit locale argument
  assert.equal(
    /\.toLocaleString\(\s*\)/.test(homeViewSrc),
    false,
    'HomeView must not contain unpinned .toLocaleString()'
  );
  assert.equal(
    /\.toLocaleString\(\s*\)/.test(detailViewSrc),
    false,
    'DestinationDetailView must not contain unpinned .toLocaleString()'
  );

  // Zero bare .sort() or unpinned .localeCompare(b)
  assert.equal(
    /\.sort\(\s*\)/.test(homeViewSrc),
    false,
    'HomeView must not contain bare .sort()'
  );
  assert.equal(
    /\.localeCompare\([^,)]+\)/.test(homeViewSrc),
    false,
    'HomeView must not contain unpinned .localeCompare()'
  );

  // Zero hardcoded Dec state + useEffect mount flip
  assert.equal(
    /useState<[^>]*>\(\s*'Dec'\s*\)/.test(homeViewSrc),
    false,
    'HomeView must not hardcode Dec month before mount'
  );
  assert.equal(
    /new Date\(\)\.getMonth\(\)/.test(homeViewSrc),
    false,
    'HomeView must not compute currentMonth from local browser timezone'
  );
  assert.equal(
    /suppressHydrationWarning/.test(homeViewSrc) || /suppressHydrationWarning/.test(detailViewSrc),
    false,
    'Must fix hydration mismatches instead of suppressing warnings'
  );

  // Server page passes initialMonth dynamically in Asia/Kathmandu
  assert.match(homePageSrc, /dynamic\s*=\s*'force-dynamic'/);
  assert.match(homePageSrc, /getNepalCurrentMonth\(\)/);
  assert.match(homePageSrc, /<HomeView\s+initialMonth=\{getNepalCurrentMonth\(\)\}\s*\/>/);
});
