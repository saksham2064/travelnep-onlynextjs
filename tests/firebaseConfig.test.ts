import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  __resetCachedProjectMetaForTest,
  getFirebaseProjectMeta,
  initializeWalletRest,
  readWalletRest,
  resolveFirebaseProjectMeta,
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

const ENV_KEYS = [
  'NEXT_PUBLIC_FIREBASE_API_KEY',
  'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN',
  'NEXT_PUBLIC_FIREBASE_PROJECT_ID',
  'NEXT_PUBLIC_FIREBASE_APP_ID',
  'NEXT_PUBLIC_FIREBASE_DATABASE_ID',
  'NEXT_PUBLIC_AISTUDIO_PREVIEW',
  'K_SERVICE',
  'APP_URL',
  'VERCEL',
  'VERCEL_ENV',
  'VERCEL_URL',
] as const;

function withFirebaseEnv(
  vars: {
    apiKey?: string;
    authDomain?: string;
    projectId?: string;
    appId?: string;
    databaseId?: string;
    completeDefaults?: boolean;
  },
  fn: () => void | Promise<void>
) {
  const prev: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {};
  for (const k of ENV_KEYS) {
    prev[k] = process.env[k];
  }

  const restore = () => {
    for (const k of ENV_KEYS) {
      if (prev[k] !== undefined) {
        process.env[k] = prev[k];
      } else {
        delete process.env[k];
      }
    }
    __resetCachedProjectMetaForTest();
  };

  const apiKey = vars.apiKey ?? (vars.completeDefaults ? 'AIzaTestKey123' : undefined);
  const authDomain =
    vars.authDomain ?? (vars.completeDefaults ? 'custom-prod.firebaseapp.com' : undefined);
  const appId = vars.appId ?? (vars.completeDefaults ? '1:123456:web:abcdef' : undefined);

  const next: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {
    NEXT_PUBLIC_FIREBASE_API_KEY: apiKey,
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: authDomain,
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: vars.projectId,
    NEXT_PUBLIC_FIREBASE_APP_ID: appId,
    NEXT_PUBLIC_FIREBASE_DATABASE_ID: vars.databaseId,
    VERCEL: '1',
  };

  for (const k of ENV_KEYS) {
    if (next[k] !== undefined) {
      process.env[k] = next[k];
    } else {
      delete process.env[k];
    }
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

test('resolveFirebaseProjectMeta prioritizes complete env vars atomically and falls back to applet config when incomplete', () => {
  const appletCfg = {
    apiKey: 'AIzaAppletKey',
    authDomain: 'ai-studio-proj.firebaseapp.com',
    projectId: 'ai-studio-proj',
    appId: '1:999:web:applet',
    firestoreDatabaseId: 'ai-studio-db',
  };

  // 1. Complete env vars (e.g. Vercel) override firebase-applet-config.json completely
  const prodMeta = resolveFirebaseProjectMeta(
    {
      NODE_ENV: 'production',
      NEXT_PUBLIC_FIREBASE_API_KEY: 'AIzaProdKey',
      NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: 'travelnep-prod.firebaseapp.com',
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: '  travelnep-prod  ',
      NEXT_PUBLIC_FIREBASE_APP_ID: '1:777:web:prod',
      NEXT_PUBLIC_FIREBASE_DATABASE_ID: '  custom-prod-db  ',
    },
    appletCfg
  );
  assert.equal(prodMeta.projectId, 'travelnep-prod');
  assert.equal(prodMeta.databaseId, 'custom-prod-db');
  assert.equal(prodMeta.apiKey, 'AIzaProdKey');

  // 2. Partial env vars (e.g. only projectId or missing appId) do NOT mix projects — fallback atomically to applet config
  const partialMeta = resolveFirebaseProjectMeta(
    {
      NODE_ENV: 'development',
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'orphan-partial-project',
    },
    appletCfg
  );
  assert.equal(partialMeta.projectId, 'ai-studio-proj');
  assert.equal(partialMeta.databaseId, 'ai-studio-db');
  assert.equal(partialMeta.apiKey, 'AIzaAppletKey');

  // 3. Google Analytics G-XXXXXX measurement IDs must be rejected in both env and applet config
  const gaEnvMeta = resolveFirebaseProjectMeta(
    {
      NODE_ENV: 'production',
      NEXT_PUBLIC_FIREBASE_API_KEY: 'k',
      NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: 'd',
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'my-proj',
      NEXT_PUBLIC_FIREBASE_APP_ID: 'a',
      NEXT_PUBLIC_FIREBASE_DATABASE_ID: 'G-ABC123XYZ',
    },
    appletCfg
  );
  assert.equal(gaEnvMeta.databaseId, '(default)');

  // 4. Placeholder or missing applet config with empty env stays empty
  const emptyMeta = resolveFirebaseProjectMeta(
    { NODE_ENV: 'production' },
    { ...appletCfg, projectId: 'remixed-project-id' }
  );
  assert.equal(emptyMeta.projectId, '');
  assert.equal(emptyMeta.databaseId, '(default)');

  // 5. AI Studio preview runtime uses provisioned applet config even when unrelated container env secrets exist
  const aiStudioMeta = resolveFirebaseProjectMeta(
    {
      NODE_ENV: 'development',
      K_SERVICE: 'ais-dev-abc123',
      APP_URL: 'https://ais-dev-abc123.asia-east1.run.app',
      NEXT_PUBLIC_FIREBASE_API_KEY: 'AIzaSecretKey',
      NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: 'other-proj.firebaseapp.com',
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'other-proj',
      NEXT_PUBLIC_FIREBASE_APP_ID: '1:111:web:222',
      NEXT_PUBLIC_FIREBASE_DATABASE_ID: 'G-5QNNM8HFY8',
    },
    appletCfg
  );
  assert.equal(aiStudioMeta.projectId, 'ai-studio-proj');
  assert.equal(aiStudioMeta.databaseId, 'ai-studio-db');
  assert.equal(aiStudioMeta.apiKey, 'AIzaAppletKey');
});

test('getFirebaseProjectMeta uses complete env vars before firebase-applet-config.json and falls back when env vars are unset', () => {
  withFirebaseEnv(
    { projectId: '  custom-production-project  ', completeDefaults: true },
    () => {
      const meta = getFirebaseProjectMeta();
      assert.equal(meta.projectId, 'custom-production-project');
      assert.equal(meta.databaseId, '(default)');
    }
  );

  // When deployment env vars are absent, getFirebaseProjectMeta falls back cleanly to firebase-applet-config.json if present
  withFirebaseEnv({}, () => {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const meta = getFirebaseProjectMeta();
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as {
        projectId?: string;
      };
      assert.equal(meta.projectId, parsed.projectId);
    } else {
      assert.equal(meta.projectId, '');
    }
  });
});

test('client and server Firebase config prioritize complete NEXT_PUBLIC_FIREBASE_* env vars before applet fallback', () => {
  const clientSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/firebase.ts'), 'utf-8');
  const serverSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/server/creditService.ts'),
    'utf-8'
  );

  assert.match(clientSrc, /hasCompleteEnvConfig/);
  assert.match(clientSrc, /NEXT_PUBLIC_FIREBASE_API_KEY/);
  assert.match(clientSrc, /NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN/);
  assert.match(clientSrc, /NEXT_PUBLIC_FIREBASE_PROJECT_ID/);
  assert.match(clientSrc, /NEXT_PUBLIC_FIREBASE_APP_ID/);
  assert.match(clientSrc, /NEXT_PUBLIC_FIREBASE_DATABASE_ID/);

  assert.match(serverSrc, /resolveFirebaseProjectMeta/);
  assert.match(serverSrc, /NEXT_PUBLIC_FIREBASE_API_KEY/);
  assert.match(serverSrc, /NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN/);
  assert.match(serverSrc, /NEXT_PUBLIC_FIREBASE_PROJECT_ID/);
  assert.match(serverSrc, /NEXT_PUBLIC_FIREBASE_APP_ID/);
  assert.match(serverSrc, /NEXT_PUBLIC_FIREBASE_DATABASE_ID/);
});

test('readWalletRest returns exists:false and zero credits on HTTP 404 (no imaginary credits)', async () => {
  await withFirebaseEnv(
    { projectId: 'test-proj', databaseId: 'test-db', completeDefaults: true },
    async () => {
      let seenUrl = '';
      const mockFetch: typeof fetch = async (input) => {
        seenUrl = String(input);
        return new Response('Not Found', { status: 404 });
      };

      const snap = await readWalletRest(TEST_USER, mockFetch);
      assert.match(
        seenUrl,
        /projects\/test-proj\/databases\/test-db\/documents\/user_wallets\/uid_test_123$/
      );
      assert.equal(snap.exists, false);
      assert.equal(snap.free_credits_balance, 0);
      assert.equal(snap.paid_credits_balance, 0);
      assert.equal(snap.credits_balance, 0);
    }
  );
});

test('readWalletRest parses balances on HTTP 200 and throws on 403', async () => {
  await withFirebaseEnv({ projectId: 'test-proj', completeDefaults: true }, async () => {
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
          free_credits_balance: { integerValue: '15' },
          paid_credits_balance: { integerValue: '0' },
        },
      }),
      { status: 200 }
    );

  await withFirebaseEnv({ projectId: 'test-proj', completeDefaults: true }, async () => {
    // 200 OK succeeds and reads back real wallet
    let calls = 0;
    const snap200 = await initializeWalletRest(TEST_USER, 'USD', async () => {
      calls++;
      return calls === 1 ? new Response('{}', { status: 200 }) : wallet200();
    });
    assert.equal(snap200.exists, true);
    assert.equal(snap200.credits_balance, 15);

    // 409 ALREADY_EXISTS succeeds idempotently and reads back existing wallet
    calls = 0;
    const snap409 = await initializeWalletRest(TEST_USER, 'USD', async () => {
      calls++;
      return calls === 1 ? new Response('Already exists', { status: 409 }) : wallet200();
    });
    assert.equal(snap409.exists, true);
    assert.equal(snap409.credits_balance, 15);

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
