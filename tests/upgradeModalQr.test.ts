import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  advancePaymentQrOnError,
  LOCAL_PAYMENT_QR_URL,
  PaymentQrImage,
  resolveInitialPaymentQrState,
} from '../src/components/UpgradeModal.tsx';

test('prefers NEXT_PUBLIC_SAMPLE_QR_IMAGE_URL when configured with a valid URL', () => {
  const configured = 'https://res.cloudinary.com/demo/image/upload/nepal-companion/billing/qr.png';
  const state = resolveInitialPaymentQrState(configured);

  assert.deepEqual(state, {
    configuredSrc: configured,
    activeSrc: configured,
    usedFallback: false,
    failed: false,
  });

  const html = renderToStaticMarkup(React.createElement(PaymentQrImage, { configuredUrl: configured }));
  assert.match(html, /<img\b/);
  assert.ok(html.includes(`src="${configured}"`));
  assert.match(html, /alt="Payment QR code"/);
});

test('falls back to local /images/sample-payment-qr.png when env var is missing, empty, whitespace, or unsafe', () => {
  for (const candidate of [
    undefined,
    null,
    '',
    '   ',
    'javascript:alert(1)',
    '//evil.example/qr.png',
  ]) {
    const state = resolveInitialPaymentQrState(candidate);
    assert.deepEqual(state, {
      configuredSrc: null,
      activeSrc: LOCAL_PAYMENT_QR_URL,
      usedFallback: true,
      failed: false,
    });
  }

  for (const emptyCandidate of [undefined, '']) {
    const html = renderToStaticMarkup(
      React.createElement(PaymentQrImage, { configuredUrl: emptyCandidate })
    );
    assert.match(html, /<img\b/);
    assert.ok(html.includes(`src="${LOCAL_PAYMENT_QR_URL}"`));
    assert.match(html, /alt="Payment QR code"/);
  }

  const localAssetPath = path.resolve(process.cwd(), 'public', 'images', 'sample-payment-qr.png');
  assert.ok(fs.existsSync(localAssetPath), 'Local fallback QR image must exist in public/images/');
});

test('falls back once to local asset when configured QR image fails to load', () => {
  const configured = 'https://res.cloudinary.com/demo/image/upload/broken-qr.png';
  const initial = resolveInitialPaymentQrState(configured);
  assert.equal(initial.activeSrc, configured);
  assert.equal(initial.usedFallback, false);

  const afterFirstError = advancePaymentQrOnError(initial);
  assert.deepEqual(afterFirstError, {
    configuredSrc: configured,
    activeSrc: LOCAL_PAYMENT_QR_URL,
    usedFallback: true,
    failed: false,
  });
});

test('handles local fallback failure gracefully without an infinite fallback loop', () => {
  const configured = 'https://res.cloudinary.com/demo/image/upload/broken-qr.png';
  const afterConfiguredFail = advancePaymentQrOnError(resolveInitialPaymentQrState(configured));
  assert.equal(afterConfiguredFail.activeSrc, LOCAL_PAYMENT_QR_URL);

  // Second error means local fallback itself failed -> stop retrying and unmount <img>
  const afterLocalFail = advancePaymentQrOnError(afterConfiguredFail);
  assert.deepEqual(afterLocalFail, {
    configuredSrc: configured,
    activeSrc: null,
    usedFallback: true,
    failed: true,
  });

  // Subsequent error events remain idempotent terminal state (no loop)
  const afterRepeatedErrors = advancePaymentQrOnError(advancePaymentQrOnError(afterLocalFail));
  assert.deepEqual(afterRepeatedErrors, afterLocalFail);

  // When env var was already missing/empty, a single failure on the local fallback stops immediately
  const missingInitial = resolveInitialPaymentQrState('');
  const missingAfterError = advancePaymentQrOnError(missingInitial);
  assert.deepEqual(missingAfterError, {
    configuredSrc: null,
    activeSrc: null,
    usedFallback: true,
    failed: true,
  });

  // When env var was explicitly set to the local fallback path, a single failure stops immediately
  const sameAsLocalInitial = resolveInitialPaymentQrState(LOCAL_PAYMENT_QR_URL);
  assert.equal(sameAsLocalInitial.usedFallback, true);
  assert.deepEqual(advancePaymentQrOnError(sameAsLocalInitial), {
    configuredSrc: LOCAL_PAYMENT_QR_URL,
    activeSrc: null,
    usedFallback: true,
    failed: true,
  });
});

test('UpgradeModal wires NEXT_PUBLIC_SAMPLE_QR_IMAGE_URL with local fallback and keeps payment flow intact', () => {
  const upgradeModalSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/UpgradeModal.tsx'),
    'utf-8'
  );

  assert.match(upgradeModalSrc, /process\.env\.NEXT_PUBLIC_SAMPLE_QR_IMAGE_URL/);
  assert.match(upgradeModalSrc, /'\/images\/sample-payment-qr\.png'/);
  assert.match(upgradeModalSrc, /<PaymentQrImage\s*\/>/);
  assert.match(upgradeModalSrc, /QR image unavailable/);
  assert.equal(
    /Pro upgrades are not available yet|Pro upgrades unavailable/.test(upgradeModalSrc),
    false,
    'UpgradeModal should not block Pro QR upgrades when NEXT_PUBLIC_SAMPLE_QR_IMAGE_URL is unset'
  );
  // Existing payment verification flow preserved
  assert.match(upgradeModalSrc, /submitUpgradeRequest\(referenceCode,\s*billingCurrency\)/);
  assert.match(upgradeModalSrc, /Manual QR Verification/);
});
