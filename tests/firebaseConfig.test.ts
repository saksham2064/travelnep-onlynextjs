import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  __resetCachedProjectMetaForTest,
  getFirebaseProjectMeta,
  initializeWalletRest,
  readWalletRest,
  type VerifiedFirebaseUser,
} from '../src/server/creditService.ts';

const TEST_USER: VerifiedFirebaseUser = {
  uid: 'uid_test_123',
  email: 'traveler@example.com',
  emailVerified: true,
  name: 'Test Traveler',
  rawToken: 'fake-id-token',
  isBootstrapAdmin: false,
};

function withFirebaseEnv(
  vars: { projectId?: string; databaseId?: string },
  fn: () => void | Promise<void>
) {
  const prevProject = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const prevDb = process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID;
  const prevUseEnv = process.env.FIREBASE_TEST_USE_ENV;

  const restore = () => {
    if (prevProject !== undefined) {
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = prevProject;
    } else {
      delete process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    }
    if (prevDb !== undefined) {
      process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID = prevDb;
    } else {
      delete process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID;
    }
    if (prevUseEnv !== undefined) {
      process.env.FIREBASE_TEST_USE_ENV = prevUseEnv;
    } else {
      delete process.env.FIREBASE_TEST_USE_ENV;
    }
    __resetCachedProjectMetaForTest();
  };

  process.env.FIREBASE_TEST_USE_ENV = '1';
  if (vars.projectId !== undefined) {
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = vars.projectId;
  } else {
    delete process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  }
  if (vars.databaseId !== undefined) {
    process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID = vars.databaseId;
  } else {
    delete process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID;
  }
  __resetCachedProjectMetaForTest();

  try {
    const result = fn();
    if (result && typeof (result as Promise<void>).finally === 'function') {
      return (result as Promise<void>).finally(restore);
    }
    restore();
  } catch (err) {
    restore();
    throw err;
  }
}

test('getFirebaseProjectMeta uses provisioned firebase-applet-config.json and rejects G- measurement IDs in env fallback', () => {
  __resetCachedProjectMetaForTest();
  const cfg = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf-8')
  ) as { projectId: string; firestoreDatabaseId: string };
  const provisioned = getFirebaseProjectMeta();
  assert.equal(provisioned.projectId, cfg.projectId);
  assert.equal(provisioned.databaseId, cfg.firestoreDatabaseId);

  withFirebaseEnv({ projectId: '  custom-production-project  ' }, () => {
    const meta = getFirebaseProjectMeta();
    assert.equal(meta.projectId, 'custom-production-project');
    assert.equal(meta.databaseId, '(default)');
  });

  withFirebaseEnv({}, () => {
    const meta = getFirebaseProjectMeta();
    assert.equal(meta.projectId, '');
    assert.equal(meta.databaseId, '(default)');
  });

  // Google Analytics G-XXXXXX measurement IDs must be rejected
  withFirebaseEnv({ projectId: 'my-proj', databaseId: 'G-ABC123XYZ' }, () => {
    const meta = getFirebaseProjectMeta();
    assert.equal(meta.databaseId, '(default)');
  });

  // Valid custom databaseId is trimmed and preserved
  withFirebaseEnv({ projectId: 'my-proj', databaseId: '  nepal-companion-db  ' }, () => {
    const meta = getFirebaseProjectMeta();
    assert.equal(meta.databaseId, 'nepal-companion-db');
  });
});

test('client and server Firebase config share provisioned firebase-applet-config.json and pass firestoreDatabaseId', () => {
  const clientSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/firebase.ts'), 'utf-8');
  const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/server/creditService.ts'), 'utf-8');

  assert.match(clientSrc, /firebase-applet-config\.json/);
  assert.match(clientSrc, /firestoreDatabaseId/);
  assert.match(serverSrc, /firebase-applet-config\.json/);
  assert.match(serverSrc, /firestoreDatabaseId/);
});

test('readWalletRest returns exists:false and zero credits on HTTP 404 (no imaginary credits)', async () => {
  await withFirebaseEnv({ projectId: 'test-proj', databaseId: 'test-db' }, async () => {
    let seenUrl = '';
    const mockFetch: typeof fetch = async (input) => {
      seenUrl = String(input);
      return new Response('Not Found', { status: 404 });
    };

    const snap = await readWalletRest(TEST_USER, mockFetch);
    assert.match(seenUrl, /projects\/test-proj\/databases\/test-db\/documents\/user_wallets\/uid_test_123$/);
    assert.equal(snap.exists, false);
    assert.equal(snap.free_credits_balance, 0);
    assert.equal(snap.paid_credits_balance, 0);
    assert.equal(snap.credits_balance, 0);
  });
});

test('readWalletRest parses balances on HTTP 200 and throws on missing projectId or 403', async () => {
  await withFirebaseEnv({}, async () => {
    await assert.rejects(
      () => readWalletRest(TEST_USER, async () => new Response('', { status: 200 })),
      /NEXT_PUBLIC_FIREBASE_PROJECT_ID/
    );
  });

  await withFirebaseEnv({ projectId: 'test-proj' }, async () => {
    const okFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          updateTime: '2026-12-08T00:00:00Z',
          fields: {
            plan_tier: { stringValue: 'free' },
            region_currency: { stringValue: 'NPR' },
            free_credits_balance: { integerValue: '42' },
            paid_credits_balance: { integerValue: '100' },
          },
        }),
        { status: 200 }
      );
    const snap = await readWalletRest(TEST_USER, okFetch);
    assert.equal(snap.exists, true);
    assert.equal(snap.region_currency, 'NPR');
    assert.equal(snap.free_credits_balance, 42);
    assert.equal(snap.paid_credits_balance, 100);
    assert.equal(snap.credits_balance, 142);

    await assert.rejects(
      () => readWalletRest(TEST_USER, async () => new Response('Forbidden', { status: 403 })),
      /Wallet read failed \(403\)/
    );
  });
});

test('initializeWalletRest accepts only HTTP 200 or 409 and rejects 400/403/500/201', async () => {
  const wallet200 = () =>
    new Response(
      JSON.stringify({
        updateTime: '2026-12-08T00:00:00Z',
        fields: {
          plan_tier: { stringValue: 'free' },
          region_currency: { stringValue: 'USD' },
          free_credits_balance: { integerValue: '50' },
          paid_credits_balance: { integerValue: '0' },
        },
      }),
      { status: 200 }
    );

  await withFirebaseEnv({ projectId: 'test-proj' }, async () => {
    // 200 OK succeeds and reads back real wallet
    let calls = 0;
    const snap200 = await initializeWalletRest(TEST_USER, 'USD', async () => {
      calls++;
      return calls === 1 ? new Response('{}', { status: 200 }) : wallet200();
    });
    assert.equal(snap200.exists, true);
    assert.equal(snap200.credits_balance, 50);

    // 409 ALREADY_EXISTS succeeds idempotently and reads back existing wallet
    calls = 0;
    const snap409 = await initializeWalletRest(TEST_USER, 'USD', async () => {
      calls++;
      return calls === 1 ? new Response('Already exists', { status: 409 }) : wallet200();
    });
    assert.equal(snap409.exists, true);
    assert.equal(snap409.credits_balance, 50);

    // Unexpected statuses including 400 must throw
    for (const status of [201, 400, 401, 403, 404, 412, 500]) {
      await assert.rejects(
        () =>
          initializeWalletRest(TEST_USER, 'USD', async () => new Response('err', { status })),
        new RegExp(`Wallet init failed \\(${status}\\)`)
      );
    }

    // Throws if post-init read still returns 404
    calls = 0;
    await assert.rejects(
      () =>
        initializeWalletRest(TEST_USER, 'USD', async () => {
          calls++;
          return calls === 1
            ? new Response('{}', { status: 200 })
            : new Response('Not Found', { status: 404 });
        }),
      /not found after initialization/i
    );
  });
});
