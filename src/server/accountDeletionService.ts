import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  checkSensitiveAuthRateLimit,
  checkUserSensitiveAuthRateLimit,
  parseJsonBody,
} from './apiHelpers.ts';
import {
  deleteCloudinaryAsset,
  getCloudinaryAssetMetadata,
  getCloudinaryConfig,
  listUserBusinessCloudinaryPublicIds,
  parseCloudinaryPublicId,
  type CloudinaryAssetMetadata,
} from './cloudinaryService.ts';
import {
  firestoreBaseUrl,
  getFirebaseProjectMeta,
  isVerifiedAdmin,
  requireVerifiedBearerUser,
  revokeTokensForUidInMemory,
  type VerifiedFirebaseUser,
} from './creditService.ts';

export const MAX_RECENT_AUTH_AGE_SEC = 300;
export const REDACTED_EMAIL = 'deleted-user@redacted.invalid';
export const REDACTED_DISPLAY_NAME = 'Deleted User';
export const REDACTED_REFERENCE_CODE = 'REDACTED';
export const REDACTED_OWNER_ID = 'deleted-owner';

const GOOGLE_IDENTITY_DELETE_URL =
  'https://identitytoolkit.googleapis.com/v1/accounts:delete';

const DeleteAccountBodySchema = z.object({
  confirmText: z.string().min(1).max(32),
  targetUid: z.string().max(256).optional(),
});

interface FirestoreFieldValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  nullValue?: null;
  timestampValue?: string;
}

interface FirestoreDoc {
  name: string;
  updateTime?: string;
  fields?: Record<string, FirestoreFieldValue>;
}

interface CommitWrite {
  update?: {
    name: string;
    fields: Record<string, FirestoreFieldValue>;
  };
  delete?: string;
  updateMask?: { fieldPaths: string[] };
  updateTransforms?: Array<{ fieldPath: string; setToServerValue: 'REQUEST_TIME' }>;
  currentDocument?: { exists?: boolean; updateTime?: string };
}

export interface AccountDeletionStagesReport {
  cloudinary: {
    ok: boolean;
    deletedPublicIds: string[];
    failedPublicIds: string[];
    skippedReason?: string;
    error?: string;
  };
  firestore: {
    ok: boolean;
    tripsDeleted: number;
    savedDestinationsDeleted: number;
    customPromptsDeleted: number;
    businessReviewsAnonymized: number;
    businessesDeleted: number;
    authoredReviewsDeleted: number;
    storyCommentsDeleted: number;
    reportsDeleted: number;
    upgradeRequestsDeleted: number;
    upgradeRequestsAnonymized: number;
    reservationsSettled: number;
    walletClosed: boolean;
    userProfileDeleted: boolean;
    adminRecordDeleted: boolean;
    errors: string[];
  };
  auth: {
    ok: boolean;
    accountDeleted: boolean;
    error?: string;
  };
}

export interface AccountDeletionDeps {
  checkRateLimit: (req: Request) => Promise<NextResponse | null> | NextResponse | null;
  checkUserRateLimit?: (uid: string) => Promise<NextResponse | null> | NextResponse | null;
  requireUser: (req: Request) => Promise<VerifiedFirebaseUser | null>;
  isAdmin: (user: VerifiedFirebaseUser) => Promise<boolean>;
  nowSec: () => number;
  fetchImpl: typeof fetch;
  getCloudinaryConfig: typeof getCloudinaryConfig;
  listUserBusinessAssets: (ownerUid: string) => Promise<string[]>;
  getAssetMetadata: (publicId: string) => Promise<CloudinaryAssetMetadata>;
  destroyAsset: (publicId: string) => Promise<{ ok: boolean; result?: string }>;
  deleteAuthAccount: (
    user: VerifiedFirebaseUser,
    fetchImpl: typeof fetch,
    nowSec: number
  ) => Promise<{ ok: true } | { ok: false; reauthRequired?: boolean; error: string }>;
}

async function runCollectionQuery(
  queryUrl: string,
  token: string,
  collectionId: string,
  fieldPath: string,
  uid: string,
  limitCount: number,
  fetchImpl: typeof fetch
): Promise<FirestoreDoc[]> {
  const res = await fetchImpl(queryUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
        where: {
          fieldFilter: {
            field: { fieldPath },
            op: 'EQUAL',
            value: { stringValue: uid },
          },
        },
        limit: limitCount,
      },
    }),
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Query on ${collectionId} failed (${res.status}): ${detail.slice(0, 180)}`);
  }

  const rows = (await res.json()) as Array<{ document?: FirestoreDoc }>;
  if (!Array.isArray(rows)) return [];
  return rows.map((r) => r.document).filter((d): d is FirestoreDoc => Boolean(d?.name));
}

async function commitWritesChunked(
  baseUrl: string,
  token: string,
  writes: CommitWrite[],
  fetchImpl: typeof fetch
): Promise<void> {
  if (writes.length === 0) return;
  const commitUrl = `${baseUrl}:commit`;
  const chunkSize = 50;

  for (let i = 0; i < writes.length; i += chunkSize) {
    const chunk = writes.slice(i, i + chunkSize);
    const res = await fetchImpl(commitUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ writes: chunk }),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Firestore commit failed (${res.status}): ${detail.slice(0, 180)}`);
    }
  }
}

async function deleteAllMatchingDocs(
  baseUrl: string,
  token: string,
  collectionId: string,
  ownerField: string,
  uid: string,
  fetchImpl: typeof fetch
): Promise<number> {
  let deletedTotal = 0;
  const maxPages = 100;

  for (let page = 0; page < maxPages; page++) {
    const docs = await runCollectionQuery(
      `${baseUrl}:runQuery`,
      token,
      collectionId,
      ownerField,
      uid,
      100,
      fetchImpl
    );
    const owned = docs.filter((d) => d.fields?.[ownerField]?.stringValue === uid);
    if (owned.length === 0) break;

    const writes: CommitWrite[] = owned.map((d) => ({ delete: d.name }));
    await commitWritesChunked(baseUrl, token, writes, fetchImpl);
    deletedTotal += owned.length;

    if (docs.length < 100) break;
  }

  return deletedTotal;
}

async function anonymizeBusinessReviews(
  baseUrl: string,
  token: string,
  uid: string,
  fetchImpl: typeof fetch
): Promise<number> {
  let updatedTotal = 0;
  const maxPages = 100;

  for (let page = 0; page < maxPages; page++) {
    const docs = await runCollectionQuery(
      `${baseUrl}:runQuery`,
      token,
      'reviews',
      'businessOwnerId',
      uid,
      100,
      fetchImpl
    );
    const owned = docs.filter(
      (d) =>
        d.fields?.businessOwnerId?.stringValue === uid &&
        d.fields?.targetType?.stringValue === 'business'
    );
    if (owned.length === 0) break;

    const writes: CommitWrite[] = owned.map((d) => ({
      update: {
        name: d.name,
        fields: {
          businessOwnerId: { stringValue: REDACTED_OWNER_ID },
          businessResponse: { stringValue: '' },
        },
      },
      updateMask: { fieldPaths: ['businessOwnerId', 'businessResponse'] },
      updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
      ...(d.updateTime ? { currentDocument: { updateTime: d.updateTime } } : {}),
    }));

    await commitWritesChunked(baseUrl, token, writes, fetchImpl);
    updatedTotal += owned.length;

    if (docs.length < 100) break;
  }

  return updatedTotal;
}

async function cleanupUpgradeRequests(
  baseUrl: string,
  token: string,
  uid: string,
  fetchImpl: typeof fetch
): Promise<{ deleted: number; anonymized: number }> {
  const docs = await runCollectionQuery(
    `${baseUrl}:runQuery`,
    token,
    'pro_upgrade_requests',
    'user_id',
    uid,
    500,
    fetchImpl
  );
  const owned = docs.filter((d) => d.fields?.user_id?.stringValue === uid);
  if (owned.length === 0) return { deleted: 0, anonymized: 0 };

  const writes: CommitWrite[] = [];
  let deleted = 0;
  let anonymized = 0;

  for (const d of owned) {
    const f = d.fields || {};
    const status = f.status?.stringValue || 'pending';
    if (status === 'pending' || status === 'rejected') {
      writes.push({ delete: d.name });
      deleted += 1;
      continue;
    }

    const alreadyRedacted =
      f.user_email?.stringValue === REDACTED_EMAIL &&
      f.display_name?.stringValue === REDACTED_DISPLAY_NAME &&
      f.reference_code?.stringValue === REDACTED_REFERENCE_CODE;

    if (!alreadyRedacted) {
      writes.push({
        update: {
          name: d.name,
          fields: {
            user_email: { stringValue: REDACTED_EMAIL },
            display_name: { stringValue: REDACTED_DISPLAY_NAME },
            reference_code: { stringValue: REDACTED_REFERENCE_CODE },
          },
        },
        updateMask: { fieldPaths: ['user_email', 'display_name', 'reference_code'] },
        updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        ...(d.updateTime ? { currentDocument: { updateTime: d.updateTime } } : {}),
      });
      anonymized += 1;
    }
  }

  await commitWritesChunked(baseUrl, token, writes, fetchImpl);
  return { deleted, anonymized };
}

async function closeWalletAndSettleReservations(
  baseUrl: string,
  token: string,
  uid: string,
  fetchImpl: typeof fetch
): Promise<{ reservationsSettled: number; walletClosed: boolean }> {
  const resDocs = await runCollectionQuery(
    `${baseUrl}/user_wallets/${encodeURIComponent(uid)}:runQuery`,
    token,
    'reservations',
    'user_id',
    uid,
    500,
    fetchImpl
  );

  const openReservations = resDocs.filter(
    (d) => d.fields?.user_id?.stringValue === uid && d.fields?.status?.stringValue === 'reserved'
  );
  if (openReservations.length > 0) {
    const resWrites: CommitWrite[] = openReservations.map((d) => ({
      update: {
        name: d.name,
        fields: {
          status: { stringValue: 'settled' },
        },
      },
      updateMask: { fieldPaths: ['status'] },
      updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
      ...(d.updateTime ? { currentDocument: { updateTime: d.updateTime } } : {}),
    }));
    await commitWritesChunked(baseUrl, token, resWrites, fetchImpl);
  }

  const walletUrl = `${baseUrl}/user_wallets/${encodeURIComponent(uid)}`;
  const walletRes = await fetchImpl(walletUrl, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(6000),
  });
  if (walletRes.status === 404) {
    return { reservationsSettled: openReservations.length, walletClosed: true };
  }
  if (!walletRes.ok) {
    const detail = await walletRes.text().catch(() => '');
    throw new Error(`Wallet lookup failed (${walletRes.status}): ${detail.slice(0, 180)}`);
  }

  const walletDoc = (await walletRes.json()) as FirestoreDoc;
  const f = walletDoc.fields || {};
  const isAlreadyClosed =
    f.plan_tier?.stringValue === 'free' &&
    (f.free_credits_balance?.integerValue ?? '0') === '0' &&
    (f.paid_credits_balance?.integerValue ?? '0') === '0' &&
    (f.credits_balance?.integerValue ?? '0') === '0' &&
    'nullValue' in (f.subscription_expires_at || {}) &&
    f.payment_provider?.stringValue === 'none';

  if (!isAlreadyClosed) {
    await commitWritesChunked(
      baseUrl,
      token,
      [
        {
          update: {
            name: walletDoc.name,
            fields: {
              plan_tier: { stringValue: 'free' },
              free_credits_balance: { integerValue: '0' },
              paid_credits_balance: { integerValue: '0' },
              credits_balance: { integerValue: '0' },
              subscription_expires_at: { nullValue: null },
              payment_provider: { stringValue: 'none' },
            },
          },
          updateMask: {
            fieldPaths: [
              'plan_tier',
              'free_credits_balance',
              'paid_credits_balance',
              'credits_balance',
              'subscription_expires_at',
              'payment_provider',
            ],
          },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
          ...(walletDoc.updateTime
            ? { currentDocument: { updateTime: walletDoc.updateTime } }
            : {}),
        },
      ],
      fetchImpl
    );
  }

  return { reservationsSettled: openReservations.length, walletClosed: true };
}

async function deleteDocIfExists(
  baseUrl: string,
  collectionId: string,
  docId: string,
  token: string,
  fetchImpl: typeof fetch
): Promise<boolean> {
  const url = `${baseUrl}/${collectionId}/${encodeURIComponent(docId)}`;
  const getRes = await fetchImpl(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(5000),
  });
  if (getRes.status === 404) return false;
  if (!getRes.ok) {
    const detail = await getRes.text().catch(() => '');
    throw new Error(`Read ${collectionId}/${docId} failed (${getRes.status}): ${detail.slice(0, 160)}`);
  }
  const docJson = (await getRes.json()) as FirestoreDoc;
  if (!docJson.name) return false;

  await commitWritesChunked(baseUrl, token, [{ delete: docJson.name }], fetchImpl);
  return true;
}

export async function deleteFirebaseAuthAccountRest(
  user: VerifiedFirebaseUser,
  fetchImpl: typeof fetch = fetch,
  nowSec: number = Math.floor(Date.now() / 1000)
): Promise<{ ok: true } | { ok: false; reauthRequired?: boolean; error: string }> {
  const { apiKey } = getFirebaseProjectMeta();
  if (!apiKey) {
    return { ok: false, error: 'Firebase API key is not configured.' };
  }

  try {
    const res = await fetchImpl(
      `${GOOGLE_IDENTITY_DELETE_URL}?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: user.rawToken }),
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      if (detail.includes('CREDENTIAL_TOO_OLD_LOGIN_REQUIRED')) {
        return {
          ok: false,
          reauthRequired: true,
          error: 'Please re-authenticate with Google before deleting your account.',
        };
      }
      return {
        ok: false,
        error: `Firebase Authentication deletion failed (${res.status}).`,
      };
    }

    revokeTokensForUidInMemory(user.uid, nowSec + 60);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Firebase Authentication deletion failed.',
    };
  }
}

const defaultDeps: AccountDeletionDeps = {
  checkRateLimit: checkSensitiveAuthRateLimit,
  checkUserRateLimit: checkUserSensitiveAuthRateLimit,
  requireUser: requireVerifiedBearerUser,
  isAdmin: isVerifiedAdmin,
  nowSec: () => Math.floor(Date.now() / 1000),
  fetchImpl: fetch,
  getCloudinaryConfig,
  listUserBusinessAssets: listUserBusinessCloudinaryPublicIds,
  getAssetMetadata: getCloudinaryAssetMetadata,
  destroyAsset: deleteCloudinaryAsset,
  deleteAuthAccount: deleteFirebaseAuthAccountRest,
};

export async function handleAccountDeleteRequest(
  req: Request,
  overrides: Partial<AccountDeletionDeps> = {}
): Promise<NextResponse> {
  const deps: AccountDeletionDeps = { ...defaultDeps, ...overrides };

  const limited = await deps.checkRateLimit(req);
  if (limited) return limited;

  const user = await deps.requireUser(req);
  if (!user) {
    return NextResponse.json(
      { error: 'Verified Google sign-in is required to delete your account.', code: 'AUTH_REQUIRED' },
      { status: 401 }
    );
  }

  const userRateLimiter =
    overrides.checkUserRateLimit ??
    (overrides.checkRateLimit ? null : deps.checkUserRateLimit);
  if (userRateLimiter) {
    const userLimited = await userRateLimiter(user.uid);
    if (userLimited) return userLimited;
  }

  const parsedBody = await parseJsonBody(req);
  if (!parsedBody.ok) return parsedBody.response;

  const body = DeleteAccountBodySchema.safeParse(parsedBody.data);
  if (!body.success || body.data.confirmText.trim().toUpperCase() !== 'DELETE') {
    return NextResponse.json(
      { error: 'Type DELETE to confirm permanent account deletion.', code: 'CONFIRMATION_REQUIRED' },
      { status: 400 }
    );
  }

  if (body.data.targetUid && body.data.targetUid !== user.uid) {
    return NextResponse.json(
      { error: 'You may only delete your own signed-in account.', code: 'FORBIDDEN' },
      { status: 403 }
    );
  }

  const nowSec = deps.nowSec();
  const authTimestamp = user.authTime ?? user.iat;
  if (typeof authTimestamp !== 'number' || nowSec - authTimestamp > MAX_RECENT_AUTH_AGE_SEC) {
    return NextResponse.json(
      {
        error: 'For your security, please confirm your Google sign-in again before deleting your account.',
        code: 'REAUTH_REQUIRED',
      },
      { status: 403 }
    );
  }

  const stages: AccountDeletionStagesReport = {
    cloudinary: {
      ok: false,
      deletedPublicIds: [],
      failedPublicIds: [],
    },
    firestore: {
      ok: false,
      tripsDeleted: 0,
      savedDestinationsDeleted: 0,
      customPromptsDeleted: 0,
      businessReviewsAnonymized: 0,
      businessesDeleted: 0,
      authoredReviewsDeleted: 0,
      storyCommentsDeleted: 0,
      reportsDeleted: 0,
      upgradeRequestsDeleted: 0,
      upgradeRequestsAnonymized: 0,
      reservationsSettled: 0,
      walletClosed: false,
      userProfileDeleted: false,
      adminRecordDeleted: false,
      errors: [],
    },
    auth: {
      ok: false,
      accountDeleted: false,
    },
  };

  let baseUrl: string;
  try {
    baseUrl = firestoreBaseUrl();
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        retryable: true,
        failedStage: 'firestore',
        error: err instanceof Error ? err.message : 'Firebase configuration unavailable.',
        stages,
      },
      { status: 503 }
    );
  }

  // Stage 1: Cloudinary Assets (collect from owned businesses + prefix nepal-companion/businesses/{uid}/)
  try {
    const ownedBusinesses = await runCollectionQuery(
      `${baseUrl}:runQuery`,
      user.rawToken,
      'businesses',
      'ownerId',
      user.uid,
      500,
      deps.fetchImpl
    );
    const referencedPublicIds = new Set<string>();
    for (const biz of ownedBusinesses) {
      if (biz.fields?.ownerId?.stringValue !== user.uid) continue;
      const rawPid = biz.fields?.imagePublicId?.stringValue || '';
      const parsedPid = parseCloudinaryPublicId(rawPid);
      if (parsedPid.ok && parsedPid.inAppNamespace && parsedPid.folder === 'businesses') {
        referencedPublicIds.add(parsedPid.publicId);
      }
    }

    const cloudCfg = deps.getCloudinaryConfig();
    if (!cloudCfg.configured) {
      if (referencedPublicIds.size > 0) {
        stages.cloudinary.error =
          'Cloudinary credentials are not configured to delete your uploaded business images.';
        return NextResponse.json(
          {
            ok: false,
            retryable: true,
            failedStage: 'cloudinary',
            error: stages.cloudinary.error,
            stages,
          },
          { status: 503 }
        );
      }
      stages.cloudinary.ok = true;
      stages.cloudinary.skippedReason = 'not_configured_no_assets';
    } else {
      const listedIds = await deps.listUserBusinessAssets(user.uid);
      const targets = new Set<string>(listedIds);

      for (const pid of referencedPublicIds) {
        if (targets.has(pid)) continue;
        const meta = await deps.getAssetMetadata(pid);
        if (!meta.exists || !meta.ownerUid || meta.ownerUid === user.uid) {
          targets.add(pid);
        }
      }

      for (const pid of targets) {
        try {
          const out = await deps.destroyAsset(pid);
          if (out.ok) {
            stages.cloudinary.deletedPublicIds.push(pid);
          } else {
            stages.cloudinary.failedPublicIds.push(pid);
          }
        } catch {
          stages.cloudinary.failedPublicIds.push(pid);
        }
      }

      if (stages.cloudinary.failedPublicIds.length > 0) {
        stages.cloudinary.error = `Failed to delete ${stages.cloudinary.failedPublicIds.length} uploaded image(s).`;
        return NextResponse.json(
          {
            ok: false,
            retryable: true,
            failedStage: 'cloudinary',
            error: 'Could not delete all uploaded business images. Please retry.',
            stages,
          },
          { status: 502 }
        );
      }
      stages.cloudinary.ok = true;
    }
  } catch (err) {
    stages.cloudinary.error =
      err instanceof Error ? err.message : 'Cloudinary cleanup failed unexpectedly.';
    return NextResponse.json(
      {
        ok: false,
        retryable: true,
        failedStage: 'cloudinary',
        error: 'Could not clean up uploaded media. Your account has not been deleted; please retry.',
        stages,
      },
      { status: 502 }
    );
  }

  // Stage 2: Firestore Collections & Privacy Anonymization
  const fsStep = async (label: string, fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      stages.firestore.errors.push(`${label}: ${msg}`);
    }
  };

  await fsStep('trips', async () => {
    stages.firestore.tripsDeleted = await deleteAllMatchingDocs(
      baseUrl,
      user.rawToken,
      'trips',
      'ownerId',
      user.uid,
      deps.fetchImpl
    );
  });

  await fsStep('savedDestinations', async () => {
    stages.firestore.savedDestinationsDeleted = await deleteAllMatchingDocs(
      baseUrl,
      user.rawToken,
      'savedDestinations',
      'userId',
      user.uid,
      deps.fetchImpl
    );
  });

  await fsStep('custom_prompts', async () => {
    stages.firestore.customPromptsDeleted = await deleteAllMatchingDocs(
      baseUrl,
      user.rawToken,
      'custom_prompts',
      'owner_id',
      user.uid,
      deps.fetchImpl
    );
  });

  await fsStep('businessReviews', async () => {
    stages.firestore.businessReviewsAnonymized = await anonymizeBusinessReviews(
      baseUrl,
      user.rawToken,
      user.uid,
      deps.fetchImpl
    );
  });

  await fsStep('businesses', async () => {
    stages.firestore.businessesDeleted = await deleteAllMatchingDocs(
      baseUrl,
      user.rawToken,
      'businesses',
      'ownerId',
      user.uid,
      deps.fetchImpl
    );
  });

  await fsStep('authoredReviews', async () => {
    stages.firestore.authoredReviewsDeleted = await deleteAllMatchingDocs(
      baseUrl,
      user.rawToken,
      'reviews',
      'authorId',
      user.uid,
      deps.fetchImpl
    );
  });

  await fsStep('story_comments', async () => {
    stages.firestore.storyCommentsDeleted = await deleteAllMatchingDocs(
      baseUrl,
      user.rawToken,
      'story_comments',
      'authorId',
      user.uid,
      deps.fetchImpl
    );
  });

  await fsStep('reports', async () => {
    stages.firestore.reportsDeleted = await deleteAllMatchingDocs(
      baseUrl,
      user.rawToken,
      'reports',
      'reporterId',
      user.uid,
      deps.fetchImpl
    );
  });

  await fsStep('pro_upgrade_requests', async () => {
    const res = await cleanupUpgradeRequests(baseUrl, user.rawToken, user.uid, deps.fetchImpl);
    stages.firestore.upgradeRequestsDeleted = res.deleted;
    stages.firestore.upgradeRequestsAnonymized = res.anonymized;
  });

  await fsStep('wallet_and_reservations', async () => {
    const res = await closeWalletAndSettleReservations(
      baseUrl,
      user.rawToken,
      user.uid,
      deps.fetchImpl
    );
    stages.firestore.reservationsSettled = res.reservationsSettled;
    stages.firestore.walletClosed = res.walletClosed;
  });

  await fsStep('users', async () => {
    stages.firestore.userProfileDeleted = await deleteDocIfExists(
      baseUrl,
      'users',
      user.uid,
      user.rawToken,
      deps.fetchImpl
    );
  });

  await fsStep('admins', async () => {
    const admin = await deps.isAdmin(user);
    if (admin) {
      stages.firestore.adminRecordDeleted = await deleteDocIfExists(
        baseUrl,
        'admins',
        user.uid,
        user.rawToken,
        deps.fetchImpl
      );
    }
  });

  if (stages.firestore.errors.length > 0) {
    return NextResponse.json(
      {
        ok: false,
        retryable: true,
        failedStage: 'firestore',
        error:
          'Some cloud records could not be deleted or anonymized yet. Your sign-in account remains active so you can safely retry.',
        stages,
      },
      { status: 502 }
    );
  }
  stages.firestore.ok = true;

  // Stage 3: Delete Firebase Authentication User + Immediately Revoke Server Tokens
  const authOutcome = await deps.deleteAuthAccount(user, deps.fetchImpl, nowSec);
  if (!authOutcome.ok) {
    stages.auth.error = authOutcome.error;
    return NextResponse.json(
      {
        ok: false,
        retryable: true,
        failedStage: 'auth',
        code: authOutcome.reauthRequired ? 'REAUTH_REQUIRED' : 'AUTH_DELETE_FAILED',
        error: authOutcome.error,
        stages,
      },
      { status: authOutcome.reauthRequired ? 403 : 502 }
    );
  }

  stages.auth.ok = true;
  stages.auth.accountDeleted = true;

  return NextResponse.json({
    ok: true,
    stages,
    retainedRecords: {
      walletLedger: 'zeroed_without_pii',
      approvedUpgradeRequests: 'pii_redacted_financial_record_retained',
      auditLogs: 'immutable_operational_logs_if_applicable',
    },
  });
}
