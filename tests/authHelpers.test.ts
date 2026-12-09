import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyFirebaseAuthError,
  clearPendingAuthRedirect,
  peekPendingAuthRedirect,
  sanitizeReturnPath,
  savePendingAuthRedirect,
} from '../src/lib/authHelpers.ts';

test('classifyFirebaseAuthError handles all required Firebase Auth error codes clearly', () => {
  const domainErr = classifyFirebaseAuthError(
    { code: 'auth/unauthorized-domain', message: 'Firebase: Error (auth/unauthorized-domain).' },
    'travelnep-only.vercel.app'
  );
  assert.equal(domainErr.category, 'unauthorized_domain');
  assert.equal(domainErr.shouldFallbackToRedirect, false);
  assert.match(domainErr.message, /travelnep-only\.vercel\.app/);
  assert.match(domainErr.message, /Authorized domains/);

  const opNotAllowed = classifyFirebaseAuthError({
    code: 'auth/operation-not-allowed',
    message: 'Disabled',
  });
  assert.equal(opNotAllowed.category, 'operation_not_allowed');
  assert.equal(opNotAllowed.shouldFallbackToRedirect, false);
  assert.match(opNotAllowed.message, /Sign-in method/);

  const popupBlocked = classifyFirebaseAuthError({
    code: 'auth/popup-blocked',
    message: 'Popup blocked',
  });
  assert.equal(popupBlocked.category, 'popup_blocked');
  assert.equal(popupBlocked.shouldFallbackToRedirect, true);

  const envUnsupported = classifyFirebaseAuthError({
    code: 'auth/operation-not-supported-in-this-environment',
    message: 'Unsupported',
  });
  assert.equal(envUnsupported.category, 'popup_blocked');
  assert.equal(envUnsupported.shouldFallbackToRedirect, true);

  const popupClosed = classifyFirebaseAuthError({
    code: 'auth/popup-closed-by-user',
    message: 'Closed',
  });
  assert.equal(popupClosed.category, 'cancelled');
  assert.equal(popupClosed.shouldFallbackToRedirect, false);

  const cancelledPopup = classifyFirebaseAuthError({
    code: 'auth/cancelled-popup-request',
    message: 'Cancelled',
  });
  assert.equal(cancelledPopup.category, 'cancelled');
  assert.equal(cancelledPopup.shouldFallbackToRedirect, false);

  const networkErr = classifyFirebaseAuthError({
    code: 'auth/network-request-failed',
    message: 'Network error',
  });
  assert.equal(networkErr.category, 'network');
  assert.equal(networkErr.shouldFallbackToRedirect, false);
  assert.match(networkErr.message, /Network request failed/);

  const conflictErr = classifyFirebaseAuthError({
    code: 'auth/account-exists-with-different-credential',
    message: 'Account exists',
  });
  assert.equal(conflictErr.category, 'account_conflict');
  assert.equal(conflictErr.shouldFallbackToRedirect, false);
  assert.match(conflictErr.message, /different sign-in method/);
});

test('sanitizeReturnPath blocks open redirects and preserves safe local routes', () => {
  assert.equal(sanitizeReturnPath(undefined), '/');
  assert.equal(sanitizeReturnPath(''), '/');
  assert.equal(sanitizeReturnPath('https://evil.example/phish'), '/');
  assert.equal(sanitizeReturnPath('//evil.example/phish'), '/');
  assert.equal(sanitizeReturnPath('javascript:alert(1)'), '/');
  assert.equal(sanitizeReturnPath('/account'), '/account');
  assert.equal(sanitizeReturnPath('  /explore?region=Solukhumbu&budget=budget  '), '/explore?region=Solukhumbu&budget=budget');
});

test('pending auth redirect storage round-trips and expires cleanly in browser sessionStorage', () => {
  const store = new Map<string, string>();
  const mockWindow = {
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, val: string) => {
        store.set(key, val);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    },
  };

  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = mockWindow;
  try {
    savePendingAuthRedirect('signup', '/planner?add=pokhara');
    const pending = peekPendingAuthRedirect();
    assert.ok(pending);
    assert.equal(pending.intent, 'signup');
    assert.equal(pending.returnPath, '/planner?add=pokhara');

    // Reject external return path on save
    savePendingAuthRedirect('signin', 'https://evil.com');
    const safePending = peekPendingAuthRedirect();
    assert.ok(safePending);
    assert.equal(safePending.intent, 'signin');
    assert.equal(safePending.returnPath, '/');

    clearPendingAuthRedirect();
    assert.equal(peekPendingAuthRedirect(), null);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});
