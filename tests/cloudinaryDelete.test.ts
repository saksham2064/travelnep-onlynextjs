import test from 'node:test';
import assert from 'node:assert/strict';
import { POST } from '../src/app/api/v1/cloudinary/delete/route.ts';
import {
  createSignedUploadParams,
  handleCloudinaryDeleteRequest,
  parseCloudinaryPublicId,
  type CloudinaryDeleteDeps,
} from '../src/server/cloudinaryService.ts';
import {
  __resetCachedProjectMetaForTest,
  userOwnsBusinessImageInFirestore,
  type VerifiedFirebaseUser,
} from '../src/server/creditService.ts';

function makeUser(uid: string, overrides: Partial<VerifiedFirebaseUser> = {}): VerifiedFirebaseUser {
  return {
    uid,
    email: `${uid}@example.com`,
    emailVerified: true,
    name: uid,
    rawToken: `token-${uid}`,
    isBootstrapAdmin: false,
    ...overrides,
  };
}

function makeDeleteRequest(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request('https://travelnep-only.vercel.app/api/v1/cloudinary/delete', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

function makeDeps(
  user: VerifiedFirebaseUser | null,
  overrides: Partial<CloudinaryDeleteDeps> = {}
): { deps: Partial<CloudinaryDeleteDeps>; destroyed: string[] } {
  const destroyed: string[] = [];
  const deps: Partial<CloudinaryDeleteDeps> = {
    checkRateLimit: () => null,
    requireUser: async () => user,
    isAdmin: async (u) => u.isBootstrapAdmin,
    getConfig: () => ({
      cloudName: 'demo-cloud',
      apiKey: 'demo-key',
      apiSecret: 'demo-secret',
      configured: true,
    }),
    getAssetMetadata: async () => ({ exists: false, ownerUid: null }),
    ownsBusinessImage: async () => false,
    destroyAsset: async (publicId) => {
      destroyed.push(publicId);
      return { ok: true, result: 'ok' };
    },
    ...overrides,
  };
  return { deps, destroyed };
}

test('unauthenticated deletion returns 401 via route POST and never deletes', async () => {
  const req = makeDeleteRequest({ publicId: 'nepal-companion/businesses/owner1/photo1' });
  const res = await POST(req);
  assert.equal(res.status, 401);

  const { deps, destroyed } = makeDeps(null);
  const res2 = await handleCloudinaryDeleteRequest(
    makeDeleteRequest({ publicId: 'nepal-companion/businesses/owner1/photo1' }),
    deps
  );
  assert.equal(res2.status, 401);
  assert.deepEqual(destroyed, []);
});

test('admin can delete authorized assets across businesses, destinations, and billing', async () => {
  const admin = makeUser('admin-1', { isBootstrapAdmin: true });
  const validTargets = [
    'nepal-companion/businesses/user123/hotel_img',
    'nepal-companion/destinations/pokhara_lake',
    'nepal-companion/billing/qr_receipt_2026',
  ];

  for (const publicId of validTargets) {
    const { deps, destroyed } = makeDeps(admin);
    const res = await handleCloudinaryDeleteRequest(makeDeleteRequest({ publicId }), deps);
    assert.equal(res.status, 200);
    const data = (await res.json()) as { ok: boolean; result: string };
    assert.equal(data.ok, true);
    assert.deepEqual(destroyed, [publicId]);
  }
});

test('admin cannot delete assets outside authorized nepal-companion folders', async () => {
  const admin = makeUser('admin-1', { isBootstrapAdmin: true });
  const { deps, destroyed } = makeDeps(admin);
  const res = await handleCloudinaryDeleteRequest(
    makeDeleteRequest({ publicId: 'external-tenant/businesses/asset_1' }),
    deps
  );
  assert.equal(res.status, 403);
  assert.deepEqual(destroyed, []);
});

test('owner can delete their own image verified by Cloudinary owner metadata', async () => {
  const owner = makeUser('owner_uid_1');
  const publicId = 'nepal-companion/businesses/owner_uid_1/lodge_front';
  const { deps, destroyed } = makeDeps(owner, {
    getAssetMetadata: async (id) => ({
      exists: id === publicId,
      ownerUid: 'owner_uid_1',
    }),
  });

  const res = await handleCloudinaryDeleteRequest(makeDeleteRequest({ publicId }), deps);
  assert.equal(res.status, 200);
  const data = (await res.json()) as { ok: boolean; result: string };
  assert.equal(data.ok, true);
  assert.deepEqual(destroyed, [publicId]);
});

test('owner can delete legacy business image without Cloudinary context when Firestore ownership matches', async () => {
  const owner = makeUser('owner_uid_2');
  const publicId = 'nepal-companion/businesses/legacy_lodge_photo';
  const { deps, destroyed } = makeDeps(owner, {
    getAssetMetadata: async () => ({ exists: true, ownerUid: null }),
    ownsBusinessImage: async (u, id) => u.uid === 'owner_uid_2' && id === publicId,
  });

  const res = await handleCloudinaryDeleteRequest(makeDeleteRequest({ publicId }), deps);
  assert.equal(res.status, 200);
  assert.deepEqual(destroyed, [publicId]);
});

test('user attempting to delete another owner image is rejected with 403', async () => {
  const attacker = makeUser('attacker_uid');
  const victimPublicId = 'nepal-companion/businesses/victim_uid/resort_photo';
  const { deps, destroyed } = makeDeps(attacker, {
    getAssetMetadata: async () => ({ exists: true, ownerUid: 'victim_uid' }),
    ownsBusinessImage: async () => false,
  });

  const res = await handleCloudinaryDeleteRequest(
    makeDeleteRequest({ publicId: victimPublicId }),
    deps
  );
  assert.equal(res.status, 403);
  assert.deepEqual(destroyed, []);
});

test('malformed publicId payloads are rejected with HTTP 400', async () => {
  const owner = makeUser('owner_uid_1');
  const malformedPayloads: unknown[] = [
    {},
    { publicId: '' },
    { publicId: '   ' },
    { publicId: 12345 },
    { publicId: 'abc' },
    { publicId: 'single_segment_only' },
    { publicId: 'nepal-companion/businesses' },
    { publicId: 'nepal-companion/businesses/' },
    { publicId: 'nepal-companion/businesses//img1' },
    { publicId: 'nepal-companion/businesses/ owner_uid_1/img1' },
    { publicId: 'nepal-companion/businesses/../destinations/everest' },
    { publicId: 'nepal-companion/businesses/owner_uid_1%2f..%2fvictim' },
    { publicId: 'nepal-companion/businesses/img1?invalidate=true' },
    { publicId: 'nepal-companion/businesses/img1#frag' },
    { publicId: 'nepal-companion/businesses/img\\1' },
    { publicId: 'https://res.cloudinary.com/demo/image/upload/v1/nepal-companion/businesses/x.png' },
    { publicId: `nepal-companion/businesses/${'a'.repeat(230)}` },
  ];

  for (const payload of malformedPayloads) {
    const { deps, destroyed } = makeDeps(owner);
    const res = await handleCloudinaryDeleteRequest(makeDeleteRequest(payload), deps);
    assert.equal(res.status, 400, `Expected 400 for payload: ${JSON.stringify(payload)}`);
    assert.deepEqual(destroyed, []);
  }

  // Malformed JSON string body -> 400
  const { deps, destroyed } = makeDeps(owner);
  const badJsonRes = await handleCloudinaryDeleteRequest(makeDeleteRequest('{not-json'), deps);
  assert.equal(badJsonRes.status, 400);
  assert.deepEqual(destroyed, []);
});

test('ownership bypass attempts are rejected with 403', async () => {
  const attacker = makeUser('attacker_uid');

  // 1. Client crafts publicId starting with their own UID prefix, but Cloudinary metadata belongs to victim
  {
    const { deps, destroyed } = makeDeps(attacker, {
      getAssetMetadata: async () => ({ exists: true, ownerUid: 'victim_uid' }),
      ownsBusinessImage: async () => false,
    });
    const res = await handleCloudinaryDeleteRequest(
      makeDeleteRequest({
        publicId: 'nepal-companion/businesses/attacker_uid/spoofed_asset',
      }),
      deps
    );
    assert.equal(res.status, 403);
    assert.deepEqual(destroyed, []);
  }

  // 2. Client crafts publicId under their own UID prefix that does not exist (oracle probing)
  {
    const { deps, destroyed } = makeDeps(attacker, {
      getAssetMetadata: async () => ({ exists: false, ownerUid: null }),
      ownsBusinessImage: async () => false,
    });
    const res = await handleCloudinaryDeleteRequest(
      makeDeleteRequest({
        publicId: 'nepal-companion/businesses/attacker_uid/nonexistent_probe',
      }),
      deps
    );
    assert.equal(res.status, 403);
    assert.deepEqual(destroyed, []);
  }

  // 3. Client supplies spoofed ownership/admin claims in JSON body
  {
    const { deps, destroyed } = makeDeps(attacker, {
      getAssetMetadata: async () => ({ exists: true, ownerUid: 'victim_uid' }),
      ownsBusinessImage: async () => true,
    });
    const res = await handleCloudinaryDeleteRequest(
      makeDeleteRequest({
        publicId: 'nepal-companion/businesses/victim_uid/photo_1',
        ownerId: 'attacker_uid',
        owner: 'attacker_uid',
        isAdmin: true,
        admin: true,
      }),
      deps
    );
    // Even if attacker somehow referenced victim_uid's publicId in Firestore, Cloudinary ownerUid wins -> 403
    assert.equal(res.status, 403);
    assert.deepEqual(destroyed, []);
  }

  // 4. Non-admin attempting to delete admin-only destination/billing/other folders -> 403
  for (const folderTarget of [
    'nepal-companion/destinations/everest_base_camp',
    'nepal-companion/billing/pro_qr_image',
    'nepal-companion/internal/secret_img',
    'other-namespace/businesses/photo_1',
  ]) {
    const { deps, destroyed } = makeDeps(attacker, {
      getAssetMetadata: async () => ({ exists: true, ownerUid: 'attacker_uid' }),
    });
    const res = await handleCloudinaryDeleteRequest(
      makeDeleteRequest({ publicId: folderTarget }),
      deps
    );
    assert.equal(res.status, 403, `Expected 403 for ${folderTarget}`);
    assert.deepEqual(destroyed, []);
  }

  // 5. Fail closed (503) if Cloudinary metadata verification errors out
  {
    const { deps, destroyed } = makeDeps(attacker, {
      getAssetMetadata: async () => {
        throw new Error('Cloudinary upstream timeout');
      },
    });
    const res = await handleCloudinaryDeleteRequest(
      makeDeleteRequest({ publicId: 'nepal-companion/businesses/attacker_uid/img1' }),
      deps
    );
    assert.equal(res.status, 503);
    assert.deepEqual(destroyed, []);
  }
});

test('createSignedUploadParams scopes business uploads by owner UID and rejects invalid UIDs', () => {
  const prevCloud = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const prevKey = process.env.CLOUDINARY_API_KEY;
  const prevSecret = process.env.CLOUDINARY_API_SECRET;

  process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME = 'demo-cloud';
  process.env.CLOUDINARY_API_KEY = '123456';
  process.env.CLOUDINARY_API_SECRET = 'super-secret-value';

  try {
    const bizSigned = createSignedUploadParams('nepal-companion/businesses', 'user_abc_123');
    assert.ok(bizSigned);
    assert.equal(bizSigned.folder, 'nepal-companion/businesses/user_abc_123');
    assert.equal(bizSigned.context, 'owner=user_abc_123');

    const destSigned = createSignedUploadParams('nepal-companion/destinations', 'admin_uid_1');
    assert.ok(destSigned);
    assert.equal(destSigned.folder, 'nepal-companion/destinations');
    assert.equal(destSigned.context, 'owner=admin_uid_1');

    assert.equal(createSignedUploadParams('nepal-companion/businesses', ''), null);
    assert.equal(createSignedUploadParams('nepal-companion/businesses', '../bad'), null);
  } finally {
    if (prevCloud === undefined) delete process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
    else process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME = prevCloud;
    if (prevKey === undefined) delete process.env.CLOUDINARY_API_KEY;
    else process.env.CLOUDINARY_API_KEY = prevKey;
    if (prevSecret === undefined) delete process.env.CLOUDINARY_API_SECRET;
    else process.env.CLOUDINARY_API_SECRET = prevSecret;
  }
});

test('userOwnsBusinessImageInFirestore verifies matching ownerId and imagePublicId from Firestore REST runQuery', async () => {
  const prevProject = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const prevApiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  const prevAuth = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;
  const prevApp = process.env.NEXT_PUBLIC_FIREBASE_APP_ID;
  const prevVercel = process.env.VERCEL;

  process.env.VERCEL = '1';
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = 'test-proj';
  process.env.NEXT_PUBLIC_FIREBASE_API_KEY = 'k';
  process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN = 'test-proj.firebaseapp.com';
  process.env.NEXT_PUBLIC_FIREBASE_APP_ID = '1:1:web:1';
  __resetCachedProjectMetaForTest();

  try {
    const owner = makeUser('owner_99');
    const targetPublicId = 'nepal-companion/businesses/legacy_photo_99';

    const matched = await userOwnsBusinessImageInFirestore(owner, targetPublicId, async () =>
      new Response(
        JSON.stringify([
          {
            document: {
              fields: {
                ownerId: { stringValue: 'owner_99' },
                imagePublicId: { stringValue: targetPublicId },
              },
            },
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    assert.equal(matched, true);

    const mismatchedOwner = await userOwnsBusinessImageInFirestore(owner, targetPublicId, async () =>
      new Response(
        JSON.stringify([
          {
            document: {
              fields: {
                ownerId: { stringValue: 'someone_else' },
                imagePublicId: { stringValue: targetPublicId },
              },
            },
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    assert.equal(mismatchedOwner, false);
  } finally {
    if (prevProject === undefined) delete process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    else process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = prevProject;
    if (prevApiKey === undefined) delete process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
    else process.env.NEXT_PUBLIC_FIREBASE_API_KEY = prevApiKey;
    if (prevAuth === undefined) delete process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;
    else process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN = prevAuth;
    if (prevApp === undefined) delete process.env.NEXT_PUBLIC_FIREBASE_APP_ID;
    else process.env.NEXT_PUBLIC_FIREBASE_APP_ID = prevApp;
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    __resetCachedProjectMetaForTest();
  }
});

test('parseCloudinaryPublicId classifies valid, out-of-scope, and malformed IDs', () => {
  const validBiz = parseCloudinaryPublicId('nepal-companion/businesses/u1/img_1');
  assert.equal(validBiz.ok, true);
  if (validBiz.ok) {
    assert.equal(validBiz.inAppNamespace, true);
    assert.equal(validBiz.folder, 'businesses');
  }

  const outOfScope = parseCloudinaryPublicId('another-app/businesses/img_1');
  assert.equal(outOfScope.ok, true);
  if (outOfScope.ok) {
    assert.equal(outOfScope.inAppNamespace, false);
  }

  assert.equal(parseCloudinaryPublicId('nepal-companion/businesses/../billing/x').ok, false);
});
