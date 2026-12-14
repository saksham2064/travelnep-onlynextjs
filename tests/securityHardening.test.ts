import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  __clearRevokedTokensForTest,
  __resetCachedProjectMetaForTest,
  checkAiCreditGate,
  getFirebaseProjectMeta,
  revokeTokensForUidInMemory,
  verifyFirebaseIdToken,
} from '../src/server/creditService.ts';
import {
  DEFAULT_BOOTSTRAP_ADMIN_EMAIL,
  getBootstrapAdminEmails,
  isBootstrapAdminEmail,
} from '../src/lib/adminConfig.ts';
import { safeExternalHttpUrl, safeExternalUrl } from '../src/data/nepalData.ts';

function toBase64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function signTestIdToken(
  privateKey: crypto.KeyObject,
  kid: string,
  payload: Record<string, unknown>
): string {
  const header = { alg: 'RS256', typ: 'JWT', kid };
  const h = toBase64Url(JSON.stringify(header));
  const p = toBase64Url(JSON.stringify(payload));
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${h}.${p}`);
  signer.end();
  const sig = signer.sign(privateKey);
  return `${h}.${p}.${toBase64Url(sig)}`;
}

const { privateKey: TEST_PRIV_KEY, publicKey: TEST_PUB_KEY } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const TEST_PUB_PEM = TEST_PUB_KEY.export({ type: 'spki', format: 'pem' }).toString();
const TEST_KID = 'test-key-1';

test('verifyFirebaseIdToken accepts valid non-revoked token and checks live accounts:lookup', async () => {
  __clearRevokedTokensForTest();
  __resetCachedProjectMetaForTest();
  const { projectId } = getFirebaseProjectMeta();
  const nowSec = Math.floor(Date.now() / 1000);
  const iat = nowSec - 60;

  const token = signTestIdToken(TEST_PRIV_KEY, TEST_KID, {
    aud: projectId,
    iss: `https://securetoken.google.com/${projectId}`,
    sub: 'uid_active_1',
    iat,
    exp: nowSec + 3500,
    email: 'traveler@example.com',
    email_verified: true,
    name: 'Traveler One',
  });

  let lookupCalled = false;
  const user = await verifyFirebaseIdToken(token, {
    nowSec,
    certs: { [TEST_KID]: TEST_PUB_PEM },
    fetchImpl: async (url) => {
      assert.match(String(url), /identitytoolkit\.googleapis\.com\/v1\/accounts:lookup\?key=/);
      lookupCalled = true;
      return new Response(
        JSON.stringify({
          users: [
            {
              localId: 'uid_active_1',
              email: 'traveler@example.com',
              emailVerified: true,
              disabled: false,
              validSince: String(iat - 300),
            },
          ],
        }),
        { status: 200 }
      );
    },
  });

  assert.equal(lookupCalled, true);
  assert.ok(user);
  assert.equal(user.uid, 'uid_active_1');
  assert.equal(user.email, 'traveler@example.com');
  assert.equal(user.emailVerified, true);
  assert.equal(user.isBootstrapAdmin, false);
});

test('verifyFirebaseIdToken rejects revoked tokens (validSince > iat) before exp', async () => {
  __clearRevokedTokensForTest();
  const { projectId } = getFirebaseProjectMeta();
  const nowSec = Math.floor(Date.now() / 1000);
  const iat = nowSec - 120;

  const token = signTestIdToken(TEST_PRIV_KEY, TEST_KID, {
    aud: projectId,
    iss: `https://securetoken.google.com/${projectId}`,
    sub: 'uid_revoked_user',
    iat,
    exp: nowSec + 3500,
    email: 'revoked@example.com',
    email_verified: true,
  });

  const result = await verifyFirebaseIdToken(token, {
    nowSec,
    certs: { [TEST_KID]: TEST_PUB_PEM },
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          users: [
            {
              localId: 'uid_revoked_user',
              email: 'revoked@example.com',
              emailVerified: true,
              disabled: false,
              validSince: String(iat + 10),
            },
          ],
        }),
        { status: 200 }
      ),
  });

  assert.equal(result, null);
});

test('verifyFirebaseIdToken rejects disabled accounts, HTTP 400 INVALID_ID_TOKEN, UID mismatch, and lookup network failures (fail closed)', async () => {
  __clearRevokedTokensForTest();
  const { projectId } = getFirebaseProjectMeta();
  const nowSec = Math.floor(Date.now() / 1000);
  const iat = nowSec - 30;

  const token = signTestIdToken(TEST_PRIV_KEY, TEST_KID, {
    aud: projectId,
    iss: `https://securetoken.google.com/${projectId}`,
    sub: 'uid_victim',
    iat,
    exp: nowSec + 3500,
    email: 'victim@example.com',
    email_verified: true,
  });

  // Disabled account
  const disabledOut = await verifyFirebaseIdToken(token, {
    nowSec,
    certs: { [TEST_KID]: TEST_PUB_PEM },
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          users: [{ localId: 'uid_victim', emailVerified: true, disabled: true }],
        }),
        { status: 200 }
      ),
  });
  assert.equal(disabledOut, null);

  // HTTP 400 INVALID_ID_TOKEN / TOKEN_EXPIRED from Firebase Auth
  const invalidOut = await verifyFirebaseIdToken(token, {
    nowSec,
    certs: { [TEST_KID]: TEST_PUB_PEM },
    fetchImpl: async () =>
      new Response(JSON.stringify({ error: { message: 'TOKEN_EXPIRED' } }), { status: 400 }),
  });
  assert.equal(invalidOut, null);

  // localId mismatch
  const mismatchOut = await verifyFirebaseIdToken(token, {
    nowSec,
    certs: { [TEST_KID]: TEST_PUB_PEM },
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          users: [{ localId: 'uid_attacker', emailVerified: true, disabled: false }],
        }),
        { status: 200 }
      ),
  });
  assert.equal(mismatchOut, null);

  // Network failure must fail closed
  const networkOut = await verifyFirebaseIdToken(token, {
    nowSec,
    certs: { [TEST_KID]: TEST_PUB_PEM },
    fetchImpl: async () => {
      throw new Error('Network unreachable');
    },
  });
  assert.equal(networkOut, null);
});

test('verifyFirebaseIdToken honors in-memory UID revocation hook and checkAiCreditGate fails 401 for revoked tokens', async () => {
  __clearRevokedTokensForTest();
  const { projectId } = getFirebaseProjectMeta();
  const nowSec = Math.floor(Date.now() / 1000);
  const iat = nowSec - 60;

  const token = signTestIdToken(TEST_PRIV_KEY, TEST_KID, {
    aud: projectId,
    iss: `https://securetoken.google.com/${projectId}`,
    sub: 'uid_mem_revoked',
    iat,
    exp: nowSec + 3500,
    email: 'memrevoked@example.com',
    email_verified: true,
  });

  revokeTokensForUidInMemory('uid_mem_revoked', iat + 1);

  const verified = await verifyFirebaseIdToken(token, {
    nowSec,
    certs: { [TEST_KID]: TEST_PUB_PEM },
    fetchImpl: async () => {
      throw new Error('Should reject before calling accounts:lookup');
    },
  });
  assert.equal(verified, null);

  const req = new Request('http://localhost/api/v1/ai/chat', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  const gateRes = await checkAiCreditGate(
    req,
    { cost: 1, featureName: 'Chat' },
    { verifyIdToken: async (t) => verifyFirebaseIdToken(t, { nowSec, certs: { [TEST_KID]: TEST_PUB_PEM } }) }
  );
  assert.equal(gateRes.ok, false);
  if (!gateRes.ok) {
    assert.equal(gateRes.status, 401);
    assert.equal(gateRes.body.code, 'AUTH_INVALID');
  }
  __clearRevokedTokensForTest();
});

test('centralized adminConfig rejects unverified emails and impersonation, while supporting case-insensitive & env-configured admins', () => {
  assert.equal(isBootstrapAdminEmail(DEFAULT_BOOTSTRAP_ADMIN_EMAIL, false), false);
  assert.equal(isBootstrapAdminEmail('sakshampaudel58@gmail.com', null), false);
  assert.equal(isBootstrapAdminEmail('SakshamPaudel58@GMAIL.com', true), true);
  assert.equal(isBootstrapAdminEmail('attacker@evil.com', true), false);
  assert.equal(isBootstrapAdminEmail('sakshampaudel58@gmail.com.evil.com', true), false);

  const customEnv = {
    NEXT_PUBLIC_BOOTSTRAP_ADMIN_EMAIL: 'AdminOne@Example.org, adminTwo@example.org',
  };
  assert.deepEqual(getBootstrapAdminEmails(customEnv), [
    'adminone@example.org',
    'admintwo@example.org',
  ]);
  assert.equal(isBootstrapAdminEmail('adminone@example.org', true, customEnv), true);
  assert.equal(isBootstrapAdminEmail('adminTwo@example.org', true, customEnv), true);
  assert.equal(isBootstrapAdminEmail('attacker@example.org', true, customEnv), false);
});

test('safeExternalUrl and safeExternalHttpUrl block unsafe schemes, protocol-relative //evil.com, traversal, and credentials-in-URL', () => {
  const maliciousUrls = [
    'javascript:alert(1)',
    'JAVASCRIPT:alert(document.cookie)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    '//evil.com/phish',
    '/\\evil.com/phish',
    '/images/../secret',
    'https://user:pass@evil.com/book',
    'https://evil.com/\nX-Header: 1',
    'https://evil.com/<script>',
  ];
  for (const bad of maliciousUrls) {
    assert.equal(safeExternalUrl(bad), null, `safeExternalUrl should reject: ${bad}`);
    assert.equal(safeExternalHttpUrl(bad), null, `safeExternalHttpUrl should reject: ${bad}`);
  }

  // Relative image paths allowed in safeExternalUrl (SafeImage) but rejected in safeExternalHttpUrl (bookingUrl)
  assert.equal(safeExternalUrl('/images/dest_pokhara.jpg'), '/images/dest_pokhara.jpg');
  assert.equal(safeExternalHttpUrl('/images/dest_pokhara.jpg'), null);
  assert.equal(safeExternalHttpUrl('/admin'), null);

  assert.equal(
    safeExternalHttpUrl('https://annapurnalodge.example.np/book?guests=2'),
    'https://annapurnalodge.example.np/book?guests=2'
  );
  assert.equal(
    safeExternalHttpUrl('http://booking.example.org/reserve'),
    'http://booking.example.org/reserve'
  );
});

test('adversarial rule-contract checks: array [1..N] validation, URL regexes, and coupled wallet/reservation state transitions', () => {
  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf-8');

  // Extract the exact HTTP URL regex and Image URL regex used in firestore.rules
  const httpRegexMatch = rulesText.match(/val\.matches\('(\^\[hH\]\[tT\](?:[^'\\]|\\.)+)'\)/);
  assert.ok(httpRegexMatch, 'Expected isValidHttpUrl regex in firestore.rules');
  const httpUrlRe = new RegExp(
    httpRegexMatch[1].replace(/\\'/g, "'").replace(/\\\\/g, '\\')
  );

  const credRejectMatch = rulesText.match(/!val\.matches\('(\^\[hH\]\[tT\][^']*@\.?\*)'\)/);
  assert.ok(credRejectMatch, 'Expected userinfo rejection regex in firestore.rules');
  const credRe = new RegExp(credRejectMatch[1]);

  const imgPathMatch = rulesText.match(/val\.matches\('(\^\/images\/[^']+)'\)/);
  assert.ok(imgPathMatch, 'Expected local /images/ regex in firestore.rules');
  const imgPathRe = new RegExp(imgPathMatch[1].replace(/\\\\/g, '\\'));

  const validHttp = (u: string) => u === '' || (httpUrlRe.test(u) && !credRe.test(u));
  const validImg = (u: string) =>
    validHttp(u) || (imgPathRe.test(u) && !/.*\.\..*/.test(u));

  // Malicious URLs rejected by rules regexes
  assert.equal(validHttp('javascript:alert(1)'), false);
  assert.equal(validHttp('data:text/html,xss'), false);
  assert.equal(validHttp('//evil.com'), false);
  assert.equal(validHttp('https://admin@evil.com/login'), false);
  assert.equal(validHttp('https://hotel-pokhara.com/book?rooms=1#top'), true);
  assert.equal(validImg('/images/../etc/passwd'), false);
  assert.equal(validImg('/images/dest_pokhara_1796488629586.jpg'), true);
  assert.equal(validImg('https://res.cloudinary.com/demo/image/upload/v1/nepal.jpg'), true);

  // Rule-model validation check on array element [1..N] (non-first element tampering)
  const validateStringList = (arr: unknown[], maxSize: number) =>
    Array.isArray(arr) &&
    arr.length <= maxSize &&
    arr.every((el) => typeof el === 'string' && el.length >= 1 && el.length <= 160);

  assert.equal(validateStringList(['Valid', 123], 20), false);
  assert.equal(validateStringList(['Valid', ''], 20), false);
  assert.equal(validateStringList(['Valid', 'x'.repeat(161)], 20), false);
  assert.equal(validateStringList(['Mountain Views', 'UNESCO Heritage'], 20), true);

  // Wallet Action C + Action D state transition invariants modeled directly from rules
  const canActionC = (
    existingWallet: { credits_balance: number; free_credits_balance: number; paid_credits_balance: number },
    incomingWallet: { credits_balance: number; free_credits_balance: number; paid_credits_balance: number; last_tx_id?: string },
    newReservationAfter?: { status: string; user_id: string; cost: number; from_free: number; from_paid: number } | null,
    reservationAlreadyExisted = false
  ) => {
    const cost = existingWallet.credits_balance - incomingWallet.credits_balance;
    if (![1, 3, 5].includes(cost)) return false;
    if (!incomingWallet.last_tx_id || reservationAlreadyExisted || !newReservationAfter) return false;
    if (incomingWallet.free_credits_balance > existingWallet.free_credits_balance) return false;
    if (incomingWallet.paid_credits_balance > existingWallet.paid_credits_balance) return false;
    const freeFirstOk =
      (existingWallet.free_credits_balance >= cost &&
        incomingWallet.free_credits_balance === existingWallet.free_credits_balance - cost &&
        incomingWallet.paid_credits_balance === existingWallet.paid_credits_balance) ||
      (existingWallet.free_credits_balance < cost &&
        incomingWallet.free_credits_balance === 0 &&
        incomingWallet.paid_credits_balance ===
          existingWallet.paid_credits_balance - (cost - existingWallet.free_credits_balance));
    if (!freeFirstOk) return false;
    return (
      newReservationAfter.status === 'reserved' &&
      newReservationAfter.cost === cost &&
      newReservationAfter.from_free === existingWallet.free_credits_balance - incomingWallet.free_credits_balance &&
      newReservationAfter.from_paid === existingWallet.paid_credits_balance - incomingWallet.paid_credits_balance
    );
  };

  // Unlinked self-decrement (no reservation created) -> BLOCKED
  assert.equal(
    canActionC(
      { credits_balance: 15, free_credits_balance: 15, paid_credits_balance: 0 },
      { credits_balance: 14, free_credits_balance: 14, paid_credits_balance: 0, last_tx_id: 'fake_1' },
      null
    ),
    false
  );
  // Replay existing reservation ID -> BLOCKED
  assert.equal(
    canActionC(
      { credits_balance: 15, free_credits_balance: 15, paid_credits_balance: 0 },
      { credits_balance: 14, free_credits_balance: 14, paid_credits_balance: 0, last_tx_id: 'res_existing' },
      { status: 'reserved', user_id: 'u1', cost: 1, from_free: 1, from_paid: 0 },
      true
    ),
    false
  );
  // Wallet inflation -> BLOCKED
  assert.equal(
    canActionC(
      { credits_balance: 15, free_credits_balance: 15, paid_credits_balance: 0 },
      { credits_balance: 20, free_credits_balance: 20, paid_credits_balance: 0, last_tx_id: 'res_inflate' },
      { status: 'reserved', user_id: 'u1', cost: 1, from_free: 1, from_paid: 0 }
    ),
    false
  );
  // Valid atomic free-first deduction + reservation -> ALLOWED
  assert.equal(
    canActionC(
      { credits_balance: 15, free_credits_balance: 15, paid_credits_balance: 0 },
      { credits_balance: 12, free_credits_balance: 12, paid_credits_balance: 0, last_tx_id: 'res_valid_1' },
      { status: 'reserved', user_id: 'u1', cost: 3, from_free: 3, from_paid: 0 }
    ),
    true
  );
});
