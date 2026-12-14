import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { POST as deleteAccountPost } from '../src/app/api/v1/account/delete/route.ts';
import {
  MAX_RECENT_AUTH_AGE_SEC,
  REDACTED_DISPLAY_NAME,
  REDACTED_EMAIL,
  REDACTED_OWNER_ID,
  REDACTED_REFERENCE_CODE,
  handleAccountDeleteRequest,
  type AccountDeletionDeps,
} from '../src/server/accountDeletionService.ts';
import {
  __clearRevokedTokensForTest,
  __resetCachedProjectMetaForTest,
  getFirebaseProjectMeta,
  verifyFirebaseIdToken,
  type VerifiedFirebaseUser,
} from '../src/server/creditService.ts';
import { ASSISTANT_CHAT_STORAGE_KEY, clearLocalUserStorage } from '../src/lib/accountCleanup.ts';

interface SimDoc {
  collection: string;
  id: string;
  parentPath?: string;
  updateTime: string;
  fields: Record<string, Record<string, unknown>>;
}

class AccountDeletionFirestoreSim {
  public docs = new Map<string, SimDoc>();
  public authDeletedUids = new Set<string>();
  public failOnCollection: string | null = null;
  public failAuthWith: string | null = null;
  private tick = 1;

  private nextTime(): string {
    this.tick += 1;
    return new Date(Date.UTC(2026, 11, 12, 10, 0, this.tick)).toISOString();
  }

  private fullName(collection: string, id: string, parentPath = ''): string {
    const prefix = 'projects/test-proj/databases/(default)/documents';
    return parentPath ? `${prefix}/${parentPath}/${collection}/${id}` : `${prefix}/${collection}/${id}`;
  }

  seed(
    collection: string,
    id: string,
    fields: Record<string, Record<string, unknown>>,
    parentPath = ''
  ): void {
    const name = this.fullName(collection, id, parentPath);
    this.docs.set(name, {
      collection,
      id,
      parentPath,
      updateTime: this.nextTime(),
      fields,
    });
  }

  getDoc(collection: string, id: string, parentPath = ''): SimDoc | undefined {
    return this.docs.get(this.fullName(collection, id, parentPath));
  }

  listCollection(collection: string): SimDoc[] {
    return Array.from(this.docs.values()).filter((d) => d.collection === collection);
  }

  createFetch(authUidMap: Record<string, string>): typeof fetch {
    return (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method || 'GET').toUpperCase();

      if (url.includes('identitytoolkit.googleapis.com/v1/accounts:delete')) {
        const body = JSON.parse(String(init?.body || '{}')) as { idToken?: string };
        const uid = body.idToken ? authUidMap[body.idToken] : undefined;
        if (!uid) return new Response('INVALID_ID_TOKEN', { status: 400 });
        if (this.failAuthWith === 'CREDENTIAL_TOO_OLD_LOGIN_REQUIRED') {
          return new Response(
            JSON.stringify({ error: { message: 'CREDENTIAL_TOO_OLD_LOGIN_REQUIRED' } }),
            { status: 400 }
          );
        }
        if (this.failAuthWith) {
          return new Response('INTERNAL_ERROR', { status: 500 });
        }
        this.authDeletedUids.add(uid);
        return new Response(JSON.stringify({ kind: 'identitytoolkit#DeleteAccountResponse' }), {
          status: 200,
        });
      }

      const authHeader = new Headers(init?.headers).get('Authorization') || '';
      const token = authHeader.replace(/^Bearer\s+/i, '');
      const callerUid = authUidMap[token];
      if (!callerUid) return new Response('UNAUTHENTICATED', { status: 401 });

      if (method === 'POST' && url.endsWith(':runQuery')) {
        const body = JSON.parse(String(init?.body || '{}')) as {
          structuredQuery: {
            from: Array<{ collectionId: string }>;
            where: {
              fieldFilter: {
                field: { fieldPath: string };
                value: { stringValue?: string };
              };
            };
            limit?: number;
          };
        };
        const col = body.structuredQuery.from[0].collectionId;
        if (this.failOnCollection === col) {
          return new Response(`Transient error querying ${col}`, { status: 503 });
        }
        const field = body.structuredQuery.where.fieldFilter.field.fieldPath;
        const val = body.structuredQuery.where.fieldFilter.value.stringValue;
        const lim = body.structuredQuery.limit ?? 100;

        // Ensure query parent matches for subcollections like reservations
        const subMatch = url.match(/\/documents\/(user_wallets\/[^/]+):runQuery$/);
        const requiredParent = subMatch ? decodeURIComponent(subMatch[1]) : '';

        const matched = Array.from(this.docs.entries())
          .filter(([, doc]) => {
            if (doc.collection !== col) return false;
            if ((doc.parentPath || '') !== requiredParent) return false;
            return doc.fields[field]?.stringValue === val;
          })
          .slice(0, lim)
          .map(([name, doc]) => ({
            document: {
              name,
              updateTime: doc.updateTime,
              fields: doc.fields,
            },
          }));

        return new Response(JSON.stringify(matched.length > 0 ? matched : [{}]), { status: 200 });
      }

      if (method === 'GET') {
        const docMatch = url.match(/\/documents\/(.+)$/);
        if (!docMatch) return new Response('Not found', { status: 404 });
        const relPath = decodeURIComponent(docMatch[1]);
        const name = `projects/test-proj/databases/(default)/documents/${relPath}`;
        const doc = this.docs.get(name);
        if (!doc) return new Response('Not found', { status: 404 });
        if (this.failOnCollection && doc.collection === this.failOnCollection) {
          return new Response('Transient read error', { status: 503 });
        }
        return new Response(
          JSON.stringify({
            name,
            updateTime: doc.updateTime,
            fields: doc.fields,
          }),
          { status: 200 }
        );
      }

      if (method === 'POST' && url.endsWith(':commit')) {
        const body = JSON.parse(String(init?.body || '{}')) as {
          writes?: Array<{
            delete?: string;
            update?: { name: string; fields: Record<string, Record<string, unknown>> };
            updateMask?: { fieldPaths?: string[] };
            updateTransforms?: Array<{ fieldPath: string }>;
          }>;
        };
        for (const w of body.writes || []) {
          if (w.delete) {
            const target = this.docs.get(w.delete);
            if (target && this.failOnCollection === target.collection) {
              return new Response('Transient commit failure', { status: 503 });
            }
            this.docs.delete(w.delete);
          } else if (w.update) {
            const target = this.docs.get(w.update.name);
            if (!target) return new Response('NOT_FOUND', { status: 404 });
            if (this.failOnCollection === target.collection) {
              return new Response('Transient commit failure', { status: 503 });
            }
            const mask = w.updateMask?.fieldPaths || Object.keys(w.update.fields);
            for (const fp of mask) {
              if (fp in w.update.fields) {
                target.fields[fp] = w.update.fields[fp];
              }
            }
            target.updateTime = this.nextTime();
            for (const tr of w.updateTransforms || []) {
              target.fields[tr.fieldPath] = { timestampValue: target.updateTime };
            }
          }
        }
        return new Response(JSON.stringify({ writeResults: (body.writes || []).map(() => ({})) }), {
          status: 200,
        });
      }

      return new Response('Not found', { status: 404 });
    }) as typeof fetch;
  }
}

function makeUser(uid: string, overrides: Partial<VerifiedFirebaseUser> = {}): VerifiedFirebaseUser {
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    uid,
    email: `${uid}@example.com`,
    emailVerified: true,
    name: `User ${uid}`,
    rawToken: `tok-${uid}`,
    isBootstrapAdmin: false,
    authTime: nowSec - 20,
    iat: nowSec - 20,
    ...overrides,
  };
}

function makeDeleteReq(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request('https://example.com/api/v1/account/delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

function setupEnv() {
  process.env.NEXT_PUBLIC_FIREBASE_API_KEY = 'AIzaTestKey123';
  process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN = 'test-proj.firebaseapp.com';
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = 'test-proj';
  process.env.NEXT_PUBLIC_FIREBASE_APP_ID = '1:123:web:abc';
  delete process.env.VERCEL;
  delete process.env.K_SERVICE;
  __resetCachedProjectMetaForTest();
}

function signTestJwt(privateKey: crypto.KeyObject, kid: string, payload: Record<string, unknown>) {
  const b64 = (v: unknown) =>
    Buffer.from(JSON.stringify(v))
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
  const h = b64({ alg: 'RS256', typ: 'JWT', kid });
  const p = b64(payload);
  const s = crypto.createSign('RSA-SHA256');
  s.update(`${h}.${p}`);
  s.end();
  const sig = s
    .sign(privateKey)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  return `${h}.${p}.${sig}`;
}

test('unauthenticated request, missing confirmation, and cross-user targetUid are rejected fail-closed', async () => {
  setupEnv();
  const resUnauth = await deleteAccountPost(makeDeleteReq({ confirmText: 'DELETE' }));
  assert.equal(resUnauth.status, 401);

  const userA = makeUser('user_a');
  const resBadConfirm = await handleAccountDeleteRequest(makeDeleteReq({ confirmText: 'NOPE' }), {
    checkRateLimit: () => null,
    requireUser: async () => userA,
  });
  assert.equal(resBadConfirm.status, 400);

  const resOtherUid = await handleAccountDeleteRequest(
    makeDeleteReq({ confirmText: 'DELETE', targetUid: 'user_b' }),
    {
      checkRateLimit: () => null,
      requireUser: async () => userA,
    }
  );
  assert.equal(resOtherUid.status, 403);
});

test('stale auth_time older than MAX_RECENT_AUTH_AGE_SEC triggers REAUTH_REQUIRED before touching any records', async () => {
  setupEnv();
  const sim = new AccountDeletionFirestoreSim();
  const userA = makeUser('user_stale', { authTime: 1000, iat: 1000 });
  sim.seed('users', userA.uid, { uid: { stringValue: userA.uid }, email: { stringValue: userA.email } });
  let cloudinaryCalled = false;

  const res = await handleAccountDeleteRequest(makeDeleteReq({ confirmText: 'DELETE' }), {
    checkRateLimit: () => null,
    requireUser: async () => userA,
    nowSec: () => 1000 + MAX_RECENT_AUTH_AGE_SEC + 30,
    fetchImpl: sim.createFetch({ [userA.rawToken]: userA.uid }),
    listUserBusinessAssets: async () => {
      cloudinaryCalled = true;
      return [];
    },
  });

  assert.equal(res.status, 403);
  const data = (await res.json()) as { code?: string };
  assert.equal(data.code, 'REAUTH_REQUIRED');
  assert.equal(cloudinaryCalled, false);
  assert.ok(sim.getDoc('users', userA.uid), 'User doc must remain untouched on REAUTH_REQUIRED');
  assert.equal(sim.authDeletedUids.has(userA.uid), false);
});

test('complete account deletion removes/anonymizes all user records, Cloudinary uploads, and Firebase Auth while preserving unrelated users and public catalog', async () => {
  setupEnv();
  __clearRevokedTokensForTest();
  const nowSec = Math.floor(Date.now() / 1000);

  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pubPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const { projectId } = getFirebaseProjectMeta();
  const tokenA = signTestJwt(privateKey, 'k1', {
    aud: projectId,
    iss: `https://securetoken.google.com/${projectId}`,
    sub: 'user_complete_a',
    iat: nowSec - 15,
    auth_time: nowSec - 15,
    exp: nowSec + 3600,
    email: 'alice@example.com',
    email_verified: true,
  });

  const userA = makeUser('user_complete_a', {
    email: 'alice@example.com',
    rawToken: tokenA,
    authTime: nowSec - 15,
    iat: nowSec - 15,
  });
  const userB = makeUser('user_b_untouched');

  const sim = new AccountDeletionFirestoreSim();

  // Seed User A across ALL collections (including 105 trips > old limit(50)!)
  sim.seed('users', userA.uid, {
    uid: { stringValue: userA.uid },
    email: { stringValue: 'alice@example.com' },
    displayName: { stringValue: 'Alice' },
  });
  sim.seed('admins', userA.uid, {
    uid: { stringValue: userA.uid },
    email: { stringValue: 'alice@example.com' },
  });
  for (let i = 0; i < 105; i++) {
    sim.seed('trips', `trip_a_${i}`, { ownerId: { stringValue: userA.uid } });
  }
  sim.seed('savedDestinations', 'saved_a_1', { userId: { stringValue: userA.uid } });
  sim.seed('custom_prompts', 'prompt_a_1', { owner_id: { stringValue: userA.uid } });
  sim.seed('businesses', 'biz_a_1', {
    ownerId: { stringValue: userA.uid },
    name: { stringValue: 'Alice Lodge' },
    imagePublicId: { stringValue: `nepal-companion/businesses/${userA.uid}/lodge_main` },
  });
  sim.seed('businesses', 'biz_a_legacy', {
    ownerId: { stringValue: userA.uid },
    name: { stringValue: 'Alice Legacy' },
    imagePublicId: { stringValue: 'nepal-companion/businesses/legacy_alice_photo' },
  });
  // Review authored by A
  sim.seed('reviews', 'rev_by_a', {
    authorId: { stringValue: userA.uid },
    authorName: { stringValue: 'Alice' },
    targetType: { stringValue: 'destination' },
    targetId: { stringValue: 'pokhara-phewa-lake' },
  });
  // Review authored by B about A's business
  sim.seed('reviews', 'rev_about_biz_a', {
    authorId: { stringValue: userB.uid },
    authorName: { stringValue: 'Bob' },
    targetType: { stringValue: 'business' },
    targetId: { stringValue: 'biz_a_1' },
    businessOwnerId: { stringValue: userA.uid },
    businessResponse: { stringValue: 'Thanks Bob! Call +977-9800000000' },
    rating: { integerValue: '5' },
  });
  sim.seed('reports', 'rep_a_1', { reporterId: { stringValue: userA.uid } });
  sim.seed('story_comments', 'cmt_a_1', {
    storySlug: { stringValue: 'muktinath-temple-travel-guide' },
    authorId: { stringValue: userA.uid },
    authorName: { stringValue: 'Alice' },
    content: { stringValue: 'Helpful guide!' },
    moderationStatus: { stringValue: 'approved' },
  });
  sim.seed('pro_upgrade_requests', 'up_pending_a', {
    user_id: { stringValue: userA.uid },
    user_email: { stringValue: 'alice@example.com' },
    display_name: { stringValue: 'Alice' },
    reference_code: { stringValue: 'TXN-PENDING-98000' },
    status: { stringValue: 'pending' },
  });
  sim.seed('pro_upgrade_requests', 'up_approved_a', {
    user_id: { stringValue: userA.uid },
    user_email: { stringValue: 'alice@example.com' },
    display_name: { stringValue: 'Alice' },
    reference_code: { stringValue: 'ESEWA-9800012345' },
    amount_minor: { integerValue: '449' },
    region_currency: { stringValue: 'NPR' },
    status: { stringValue: 'approved' },
  });
  sim.seed('user_wallets', userA.uid, {
    user_id: { stringValue: userA.uid },
    plan_tier: { stringValue: 'pro' },
    region_currency: { stringValue: 'NPR' },
    free_credits_balance: { integerValue: '40' },
    paid_credits_balance: { integerValue: '100' },
    credits_balance: { integerValue: '140' },
    subscription_expires_at: { timestampValue: '2027-01-01T00:00:00.000Z' },
    payment_provider: { stringValue: 'qr_manual' },
  });
  sim.seed(
    'reservations',
    'res_open_a',
    { user_id: { stringValue: userA.uid }, status: { stringValue: 'reserved' } },
    `user_wallets/${userA.uid}`
  );

  // Seed unrelated User B & public destination (MUST stay untouched!)
  sim.seed('destinations', 'pokhara-phewa-lake', { slug: { stringValue: 'pokhara-phewa-lake' } });
  sim.seed('users', userB.uid, { uid: { stringValue: userB.uid }, email: { stringValue: 'bob@example.com' } });
  sim.seed('trips', 'trip_b_1', { ownerId: { stringValue: userB.uid } });
  sim.seed('businesses', 'biz_b_1', { ownerId: { stringValue: userB.uid } });
  sim.seed('reviews', 'rev_by_b', {
    authorId: { stringValue: userB.uid },
    targetType: { stringValue: 'destination' },
    targetId: { stringValue: 'pokhara-phewa-lake' },
  });
  sim.seed('story_comments', 'cmt_b_1', {
    storySlug: { stringValue: 'muktinath-temple-travel-guide' },
    authorId: { stringValue: userB.uid },
    authorName: { stringValue: 'Bob' },
    content: { stringValue: 'Bob comment stays.' },
    moderationStatus: { stringValue: 'approved' },
  });
  sim.seed('pro_upgrade_requests', 'up_approved_b', {
    user_id: { stringValue: userB.uid },
    user_email: { stringValue: 'bob@example.com' },
    display_name: { stringValue: 'Bob' },
    reference_code: { stringValue: 'BOB-TXN' },
    status: { stringValue: 'approved' },
  });

  const destroyedAssets: string[] = [];
  const deps: Partial<AccountDeletionDeps> = {
    checkRateLimit: () => null,
    requireUser: async () => userA,
    isAdmin: async () => true,
    nowSec: () => nowSec,
    fetchImpl: sim.createFetch({ [tokenA]: userA.uid }),
    getCloudinaryConfig: () => ({
      cloudName: 'demo',
      apiKey: 'key',
      apiSecret: 'secret',
      configured: true,
    }),
    listUserBusinessAssets: async (uid) => [
      `nepal-companion/businesses/${uid}/lodge_main`,
      `nepal-companion/businesses/${uid}/extra_gallery`,
    ],
    getAssetMetadata: async (pid) => ({
      exists: pid === 'nepal-companion/businesses/legacy_alice_photo',
      ownerUid: null,
    }),
    destroyAsset: async (pid) => {
      destroyedAssets.push(pid);
      return { ok: true, result: 'ok' };
    },
  };

  const res = await handleAccountDeleteRequest(makeDeleteReq({ confirmText: 'DELETE' }), deps);
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    ok: boolean;
    stages: {
      cloudinary: { ok: boolean; deletedPublicIds: string[] };
      firestore: {
        ok: boolean;
        tripsDeleted: number;
        businessesDeleted: number;
        businessReviewsAnonymized: number;
        authoredReviewsDeleted: number;
        storyCommentsDeleted: number;
        reportsDeleted: number;
        upgradeRequestsDeleted: number;
        upgradeRequestsAnonymized: number;
        reservationsSettled: number;
        walletClosed: boolean;
        userProfileDeleted: boolean;
        adminRecordDeleted: boolean;
      };
      auth: { ok: boolean; accountDeleted: boolean };
    };
  };

  assert.equal(body.ok, true);
  assert.equal(body.stages.cloudinary.ok, true);
  assert.deepEqual(destroyedAssets.sort(), [
    'nepal-companion/businesses/legacy_alice_photo',
    `nepal-companion/businesses/${userA.uid}/extra_gallery`,
    `nepal-companion/businesses/${userA.uid}/lodge_main`,
  ]);

  assert.equal(body.stages.firestore.ok, true);
  assert.equal(body.stages.firestore.tripsDeleted, 105);
  assert.equal(body.stages.firestore.businessesDeleted, 2);
  assert.equal(body.stages.firestore.businessReviewsAnonymized, 1);
  assert.equal(body.stages.firestore.authoredReviewsDeleted, 1);
  assert.equal(body.stages.firestore.storyCommentsDeleted, 1);
  assert.equal(body.stages.firestore.reportsDeleted, 1);
  assert.equal(body.stages.firestore.upgradeRequestsDeleted, 1);
  assert.equal(body.stages.firestore.upgradeRequestsAnonymized, 1);
  assert.equal(body.stages.firestore.reservationsSettled, 1);
  assert.equal(body.stages.firestore.walletClosed, true);
  assert.equal(body.stages.firestore.userProfileDeleted, true);
  assert.equal(body.stages.firestore.adminRecordDeleted, true);

  assert.equal(body.stages.auth.ok, true);
  assert.equal(body.stages.auth.accountDeleted, true);
  assert.equal(sim.authDeletedUids.has(userA.uid), true);

  // Verify Firestore post-state for User A
  assert.equal(sim.getDoc('users', userA.uid), undefined);
  assert.equal(sim.getDoc('admins', userA.uid), undefined);
  assert.equal(sim.listCollection('trips').filter((d) => d.fields.ownerId.stringValue === userA.uid).length, 0);
  assert.equal(sim.listCollection('savedDestinations').length, 0);
  assert.equal(sim.listCollection('custom_prompts').length, 0);
  assert.equal(sim.listCollection('businesses').filter((d) => d.fields.ownerId.stringValue === userA.uid).length, 0);
  assert.equal(sim.listCollection('story_comments').filter((d) => d.fields.authorId.stringValue === userA.uid).length, 0);
  assert.equal(sim.listCollection('reports').length, 0);
  assert.equal(sim.getDoc('pro_upgrade_requests', 'up_pending_a'), undefined);

  // Approved payment record retains financial amount while PII is anonymized
  const approvedA = sim.getDoc('pro_upgrade_requests', 'up_approved_a');
  assert.ok(approvedA);
  assert.equal(approvedA.fields.user_email.stringValue, REDACTED_EMAIL);
  assert.equal(approvedA.fields.display_name.stringValue, REDACTED_DISPLAY_NAME);
  assert.equal(approvedA.fields.reference_code.stringValue, REDACTED_REFERENCE_CODE);
  assert.equal(approvedA.fields.amount_minor.integerValue, '449');

  // Traveler B's review on Alice's deleted business keeps rating/author, scrubs owner UID & reply
  const revOnBizA = sim.getDoc('reviews', 'rev_about_biz_a');
  assert.ok(revOnBizA);
  assert.equal(revOnBizA.fields.businessOwnerId.stringValue, REDACTED_OWNER_ID);
  assert.equal(revOnBizA.fields.businessResponse.stringValue, '');
  assert.equal(revOnBizA.fields.authorId.stringValue, userB.uid);

  // Wallet zeroed (no credits, free tier) & reservation settled
  const walletA = sim.getDoc('user_wallets', userA.uid);
  assert.ok(walletA);
  assert.equal(walletA.fields.plan_tier.stringValue, 'free');
  assert.equal(walletA.fields.credits_balance.integerValue, '0');
  assert.equal(walletA.fields.free_credits_balance.integerValue, '0');
  assert.equal(walletA.fields.paid_credits_balance.integerValue, '0');
  assert.equal(walletA.fields.payment_provider.stringValue, 'none');
  const resA = sim.getDoc('reservations', 'res_open_a', `user_wallets/${userA.uid}`);
  assert.equal(resA?.fields.status.stringValue, 'settled');

  // Unrelated User B & Public Destination completely preserved!
  assert.ok(sim.getDoc('destinations', 'pokhara-phewa-lake'));
  assert.ok(sim.getDoc('users', userB.uid));
  assert.ok(sim.getDoc('trips', 'trip_b_1'));
  assert.ok(sim.getDoc('businesses', 'biz_b_1'));
  assert.ok(sim.getDoc('reviews', 'rev_by_b'));
  assert.ok(sim.getDoc('story_comments', 'cmt_b_1'));
  assert.equal(sim.getDoc('pro_upgrade_requests', 'up_approved_b')?.fields.user_email.stringValue, 'bob@example.com');

  // Old token is immediately rejected by server verification after account deletion
  const postDeleteVerify = await verifyFirebaseIdToken(tokenA, {
    nowSec: nowSec + 1,
    certs: { k1: pubPem },
    fetchImpl: async () => {
      throw new Error('Should reject via in-memory revocation before lookup');
    },
  });
  assert.equal(postDeleteVerify, null);
  __clearRevokedTokensForTest();
});

test('partial failures (Cloudinary, Firestore, Auth) fail explicitly with retryable=true and never silently succeed or orphan session prematurely', async () => {
  setupEnv();
  const nowSec = Math.floor(Date.now() / 1000);
  const user = makeUser('user_retry_1', { authTime: nowSec - 10, iat: nowSec - 10 });
  const sim = new AccountDeletionFirestoreSim();

  sim.seed('users', user.uid, { uid: { stringValue: user.uid } });
  sim.seed('trips', 'trip_r_1', { ownerId: { stringValue: user.uid } });
  sim.seed('businesses', 'biz_r_1', {
    ownerId: { stringValue: user.uid },
    imagePublicId: { stringValue: `nepal-companion/businesses/${user.uid}/photo1` },
  });

  // 1. Cloudinary failure stops before Firestore or Auth deletion
  let cloudFail = true;
  const baseDeps: Partial<AccountDeletionDeps> = {
    checkRateLimit: () => null,
    requireUser: async () => user,
    isAdmin: async () => false,
    nowSec: () => nowSec,
    fetchImpl: sim.createFetch({ [user.rawToken]: user.uid }),
    getCloudinaryConfig: () => ({
      cloudName: 'demo',
      apiKey: 'k',
      apiSecret: 's',
      configured: true,
    }),
    listUserBusinessAssets: async () => [`nepal-companion/businesses/${user.uid}/photo1`],
    destroyAsset: async () => (cloudFail ? { ok: false, result: 'error' } : { ok: true, result: 'ok' }),
  };

  const fail1 = await handleAccountDeleteRequest(makeDeleteReq({ confirmText: 'DELETE' }), baseDeps);
  assert.equal(fail1.status, 502);
  const fail1Json = (await fail1.json()) as { ok: boolean; retryable: boolean; failedStage: string };
  assert.equal(fail1Json.ok, false);
  assert.equal(fail1Json.retryable, true);
  assert.equal(fail1Json.failedStage, 'cloudinary');
  assert.ok(sim.getDoc('trips', 'trip_r_1'), 'Firestore trips must not be deleted on Stage 1 failure');
  assert.equal(sim.authDeletedUids.has(user.uid), false);

  // 2. Fix Cloudinary, inject Firestore failure on 'trips' -> stops before Auth deletion
  cloudFail = false;
  sim.failOnCollection = 'trips';
  const fail2 = await handleAccountDeleteRequest(makeDeleteReq({ confirmText: 'DELETE' }), baseDeps);
  assert.equal(fail2.status, 502);
  const fail2Json = (await fail2.json()) as { ok: boolean; retryable: boolean; failedStage: string };
  assert.equal(fail2Json.ok, false);
  assert.equal(fail2Json.retryable, true);
  assert.equal(fail2Json.failedStage, 'firestore');
  assert.equal(sim.authDeletedUids.has(user.uid), false, 'Auth must remain active so user can retry');

  // 3. Fix Firestore, inject Auth CREDENTIAL_TOO_OLD_LOGIN_REQUIRED -> returns 403 REAUTH_REQUIRED
  sim.failOnCollection = null;
  sim.failAuthWith = 'CREDENTIAL_TOO_OLD_LOGIN_REQUIRED';
  const fail3 = await handleAccountDeleteRequest(makeDeleteReq({ confirmText: 'DELETE' }), baseDeps);
  assert.equal(fail3.status, 403);
  const fail3Json = (await fail3.json()) as { ok: boolean; retryable: boolean; failedStage: string; code: string };
  assert.equal(fail3Json.ok, false);
  assert.equal(fail3Json.retryable, true);
  assert.equal(fail3Json.failedStage, 'auth');
  assert.equal(fail3Json.code, 'REAUTH_REQUIRED');

  // 4. Retry succeeds idempotently even though Stage 2 docs were already deleted!
  sim.failAuthWith = null;
  const okRes = await handleAccountDeleteRequest(makeDeleteReq({ confirmText: 'DELETE' }), baseDeps);
  assert.equal(okRes.status, 200);
  const okJson = (await okRes.json()) as { ok: boolean };
  assert.equal(okJson.ok, true);
  assert.equal(sim.authDeletedUids.has(user.uid), true);
});

test('firestore.rules enforces owner Action E wallet closure, review owner scrubbing, and upgrade PII anonymization without opening delete bypasses', () => {
  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf-8');
  assert.match(rulesText, /incoming\(\)\.businessOwnerId\s*==\s*'deleted-owner'/);
  assert.match(rulesText, /incoming\(\)\.user_email\s*==\s*'deleted-user@redacted\.invalid'/);
  assert.match(rulesText, /incoming\(\)\.display_name\s*==\s*'Deleted User'/);
  assert.match(rulesText, /incoming\(\)\.free_credits_balance\s*==\s*0/);
  assert.match(rulesText, /incoming\(\)\.last_daily_claim\s*==\s*existing\(\)\.last_daily_claim/);
});

test('clearLocalUserStorage wipes localStorage assistant chats and sessionStorage auth state cleanly', async () => {
  const store = new Map<string, string>();
  const sess = new Map<string, string>();
  const prevWin = (globalThis as { window?: unknown }).window;

  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
    sessionStorage: {
      getItem: (k: string) => sess.get(k) ?? null,
      setItem: (k: string, v: string) => sess.set(k, v),
      removeItem: (k: string) => sess.delete(k),
    },
  };

  try {
    store.set(ASSISTANT_CHAT_STORAGE_KEY, '[{"id":"chat_1"}]');
    store.set('unrelated_preference', 'keep_me');
    sess.set('nepal-companion-auth-redirect-v1', '{"intent":"signin"}');

    await clearLocalUserStorage();

    assert.equal(store.has(ASSISTANT_CHAT_STORAGE_KEY), false);
    assert.equal(store.get('unrelated_preference'), 'keep_me');
    assert.equal(sess.has('nepal-companion-auth-redirect-v1'), false);
  } finally {
    if (prevWin === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = prevWin;
  }
});
