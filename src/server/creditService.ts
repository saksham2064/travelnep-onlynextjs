import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeFreeFirstDeduction,
  GUEST_DAILY_LIMIT,
  isSubscriptionActive,
  WELCOME_CREDITS,
} from '../lib/billing.ts';
import type { BillingCurrency, BillingErrorPayload, CreditSyncMeta, PlanTier } from '../types/index.ts';

interface FirebaseProjectMeta {
  projectId: string;
  databaseId: string;
}

let cachedProjectMeta: FirebaseProjectMeta | null = null;

export function __resetCachedProjectMetaForTest(): void {
  cachedProjectMeta = null;
}

function normalizeDatabaseId(rawDbId: string | undefined): string {
  const trimmed = (rawDbId || '').trim();
  return trimmed && !/^G-[A-Z0-9]+$/i.test(trimmed) ? trimmed : '(default)';
}

export function isAiStudioRuntime(env: NodeJS.ProcessEnv): boolean {
  if (env.VERCEL || env.VERCEL_ENV || env.VERCEL_URL) return false;
  if (env.NEXT_PUBLIC_AISTUDIO_PREVIEW === '1') return true;
  return (
    /^ais-(dev|pre)-/i.test((env.K_SERVICE || '').trim()) ||
    /\/\/ais-(dev|pre)-[^/]+\.run\.app/i.test((env.APP_URL || '').trim())
  );
}

export function resolveFirebaseProjectMeta(
  env: NodeJS.ProcessEnv,
  appletConfig?: {
    projectId?: string;
    apiKey?: string;
    authDomain?: string;
    appId?: string;
    firestoreDatabaseId?: string;
  } | null
): FirebaseProjectMeta {
  const jsonProjectId = (appletConfig?.projectId || '').trim();
  const hasValidAppletConfig = Boolean(
    jsonProjectId &&
      jsonProjectId !== 'remixed-project-id' &&
      appletConfig?.apiKey &&
      appletConfig?.authDomain &&
      appletConfig?.appId
  );

  if (isAiStudioRuntime(env) && hasValidAppletConfig) {
    return {
      projectId: jsonProjectId,
      databaseId: normalizeDatabaseId(appletConfig?.firestoreDatabaseId),
    };
  }

  const envApiKey = (env.NEXT_PUBLIC_FIREBASE_API_KEY || '').trim();
  const envAuthDomain = (env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || '').trim();
  const envProjectId = (env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '').trim();
  const envAppId = (env.NEXT_PUBLIC_FIREBASE_APP_ID || '').trim();

  if (envApiKey && envAuthDomain && envProjectId && envAppId) {
    return {
      projectId: envProjectId,
      databaseId: normalizeDatabaseId(env.NEXT_PUBLIC_FIREBASE_DATABASE_ID),
    };
  }

  if (hasValidAppletConfig) {
    return {
      projectId: jsonProjectId,
      databaseId: normalizeDatabaseId(appletConfig?.firestoreDatabaseId),
    };
  }

  return {
    projectId: envProjectId,
    databaseId: normalizeDatabaseId(env.NEXT_PUBLIC_FIREBASE_DATABASE_ID),
  };
}

export function getFirebaseProjectMeta(): FirebaseProjectMeta {
  if (cachedProjectMeta) return cachedProjectMeta;

  let appletConfig: {
    projectId?: string;
    apiKey?: string;
    authDomain?: string;
    appId?: string;
    firestoreDatabaseId?: string;
  } | null = null;

  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      appletConfig = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as typeof appletConfig;
    }
  } catch {
    appletConfig = null;
  }

  cachedProjectMeta = resolveFirebaseProjectMeta(process.env, appletConfig);
  return cachedProjectMeta;
}

const BOOTSTRAP_ADMIN_EMAIL = (
  process.env.BOOTSTRAP_ADMIN_EMAIL || 'sakshampaudel58@gmail.com'
)
  .trim()
  .toLowerCase();

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  rawToken: string;
  isBootstrapAdmin: boolean;
}

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> | null = null;
let certsExpiresAt = 0;

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && now < certsExpiresAt) {
    return cachedCerts;
  }
  const res = await fetch(GOOGLE_CERTS_URL, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) {
    throw new Error(`Unable to fetch Firebase public certificates (${res.status})`);
  }
  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.min(86400, Math.max(60, Number(maxAgeMatch[1]))) : 3600;
  cachedCerts = certs;
  certsExpiresAt = now + maxAgeSec * 1000;
  return certs;
}

function base64UrlDecode(segment: string): Buffer {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const rem = padded.length % 4;
  return Buffer.from(rem === 0 ? padded : padded + '='.repeat(4 - rem), 'base64');
}

/**
 * Verifies a Firebase RS256 ID token against Google's official X.509 certificates
 * using Node's built-in crypto module (zero IAM required; works on Spark tier).
 */
export async function verifyFirebaseIdToken(token: string): Promise<VerifiedFirebaseUser | null> {
  const { projectId } = getFirebaseProjectMeta();
  if (!projectId || !token) return null;

  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;

  let header: { alg?: string; kid?: string };
  let payload: {
    aud?: string;
    iss?: string;
    sub?: string;
    user_id?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  };
  try {
    header = JSON.parse(base64UrlDecode(headerB64).toString('utf-8'));
    payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf-8'));
  } catch {
    return null;
  }

  if (header.alg !== 'RS256' || !header.kid) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  if (payload.aud !== projectId) return null;
  if (payload.iss !== expectedIssuer) return null;
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) return null;
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 30) return null;
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;

  let certs = await fetchGooglePublicCerts(false);
  let certPem = certs[header.kid];
  if (!certPem) {
    certs = await fetchGooglePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) return null;

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const sigBuf = base64UrlDecode(sigB64);
  if (!verifier.verify(certPem, sigBuf)) return null;

  const email = (payload.email || '').trim().toLowerCase();
  const emailVerified = Boolean(payload.email_verified);

  return {
    uid: payload.sub,
    email,
    emailVerified,
    name: payload.name,
    rawToken: token,
    isBootstrapAdmin: emailVerified && email === BOOTSTRAP_ADMIN_EMAIL,
  };
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.get('authorization');
  if (!authHeader) return null;
  if (!authHeader.toLowerCase().startsWith('bearer ')) return null;
  const tok = authHeader.slice(7).trim();
  return tok.length > 10 ? tok : null;
}

export function getClientIp(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  const real = req.headers.get('x-real-ip');
  if (real && real.trim()) {
    return real.trim();
  }
  return '127.0.0.1';
}

const GUEST_HASH_SALT = crypto.randomBytes(16).toString('hex');
const WINDOW_24H_MS = 24 * 60 * 60 * 1000;

interface GuestEntry {
  used: number;
  resetAt: number;
}

/**
 * In-memory 24-hour guest quota tracker keyed by hashed IP.
 */
export class GuestQuotaStore {
  private map = new Map<string, GuestEntry>();
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly salt: string;

  constructor(limit = GUEST_DAILY_LIMIT, windowMs = WINDOW_24H_MS, salt = GUEST_HASH_SALT) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.salt = salt;
  }

  private hashKey(ip: string): string {
    return crypto.createHash('sha256').update(`${this.salt}:${ip}`).digest('hex').slice(0, 32);
  }

  private prune(nowMs: number) {
    if (this.map.size < 2000) return;
    for (const [k, v] of this.map.entries()) {
      if (v.resetAt <= nowMs) this.map.delete(k);
    }
  }

  getRemaining(ip: string, nowMs = Date.now()): number {
    const key = this.hashKey(ip);
    const entry = this.map.get(key);
    if (!entry || entry.resetAt <= nowMs) return this.limit;
    return Math.max(0, this.limit - entry.used);
  }

  consume(ip: string, nowMs = Date.now()): { ok: boolean; remaining: number } {
    this.prune(nowMs);
    const key = this.hashKey(ip);
    const entry = this.map.get(key);
    if (!entry || entry.resetAt <= nowMs) {
      this.map.set(key, { used: 1, resetAt: nowMs + this.windowMs });
      return { ok: true, remaining: Math.max(0, this.limit - 1) };
    }
    if (entry.used >= this.limit) {
      return { ok: false, remaining: 0 };
    }
    entry.used += 1;
    return { ok: true, remaining: Math.max(0, this.limit - entry.used) };
  }
}

export const guestQuotaStore = new GuestQuotaStore();

// ------------------------------------------------------------------
// Firestore REST API Wallet Adapter (forwards caller's Bearer token)
// ------------------------------------------------------------------
interface FirestoreValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
  nullValue?: null;
}

interface FirestoreDoc {
  name?: string;
  fields?: Record<string, FirestoreValue>;
  updateTime?: string;
}

interface WalletSnapshot {
  exists: boolean;
  updateTime?: string;
  plan_tier: PlanTier;
  region_currency: BillingCurrency;
  free_credits_balance: number;
  paid_credits_balance: number;
  credits_balance: number;
  subscription_expires_at: number | null;
}

function requireFirebaseProjectMeta(): FirebaseProjectMeta {
  const meta = getFirebaseProjectMeta();
  if (!meta.projectId) {
    throw new Error(
      'Missing Firebase environment variable: NEXT_PUBLIC_FIREBASE_PROJECT_ID. Configure it in your deployment environment.'
    );
  }
  return meta;
}

function firestoreDocPath(collection: string, docId: string): string {
  const { projectId, databaseId } = requireFirebaseProjectMeta();
  const dbEnc = encodeURIComponent(databaseId);
  return `projects/${projectId}/databases/${dbEnc}/documents/${collection}/${encodeURIComponent(docId)}`;
}

function firestoreBaseUrl(): string {
  const { projectId, databaseId } = requireFirebaseProjectMeta();
  const dbEnc = encodeURIComponent(databaseId);
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbEnc}/documents`;
}

function parseIntField(val?: FirestoreValue): number {
  if (!val) return 0;
  if (typeof val.integerValue === 'string') return Math.max(0, parseInt(val.integerValue, 10) || 0);
  if (typeof val.doubleValue === 'number') return Math.max(0, Math.floor(val.doubleValue));
  return 0;
}

function parseTimestampField(val?: FirestoreValue): number | null {
  if (!val || 'nullValue' in val || !val.timestampValue) return null;
  const ms = Date.parse(val.timestampValue);
  return Number.isFinite(ms) ? ms : null;
}

async function checkIsAdminInFirestore(user: VerifiedFirebaseUser): Promise<boolean> {
  if (user.isBootstrapAdmin) return true;
  try {
    const url = `${firestoreBaseUrl()}/admins/${encodeURIComponent(user.uid)}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${user.rawToken}` },
      signal: AbortSignal.timeout(4000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function readWalletRest(
  user: VerifiedFirebaseUser,
  fetchImpl: typeof fetch = fetch
): Promise<WalletSnapshot> {
  const url = `${firestoreBaseUrl()}/user_wallets/${encodeURIComponent(user.uid)}`;
  const res = await fetchImpl(url, {
    headers: { Authorization: `Bearer ${user.rawToken}` },
    signal: AbortSignal.timeout(5000),
  });
  if (res.status === 404) {
    return {
      exists: false,
      plan_tier: 'free',
      region_currency: 'USD',
      free_credits_balance: 0,
      paid_credits_balance: 0,
      credits_balance: 0,
      subscription_expires_at: null,
    };
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Wallet read failed (${res.status}): ${detail.slice(0, 180)}`);
  }
  const doc = (await res.json()) as FirestoreDoc;
  const f = doc.fields || {};
  const free = parseIntField(f.free_credits_balance);
  const paid = parseIntField(f.paid_credits_balance);
  return {
    exists: true,
    updateTime: doc.updateTime,
    plan_tier: f.plan_tier?.stringValue === 'pro' ? 'pro' : 'free',
    region_currency: f.region_currency?.stringValue === 'NPR' ? 'NPR' : 'USD',
    free_credits_balance: free,
    paid_credits_balance: paid,
    credits_balance: free + paid,
    subscription_expires_at: parseTimestampField(f.subscription_expires_at),
  };
}

export async function initializeWalletRest(
  user: VerifiedFirebaseUser,
  currency: BillingCurrency = 'USD',
  fetchImpl: typeof fetch = fetch
): Promise<WalletSnapshot> {
  const commitUrl = `${firestoreBaseUrl()}:commit`;
  const docName = firestoreDocPath('user_wallets', user.uid);
  const body = {
    writes: [
      {
        update: {
          name: docName,
          fields: {
            user_id: { stringValue: user.uid },
            plan_tier: { stringValue: 'free' },
            region_currency: { stringValue: currency },
            free_credits_balance: { integerValue: String(WELCOME_CREDITS) },
            paid_credits_balance: { integerValue: '0' },
            credits_balance: { integerValue: String(WELCOME_CREDITS) },
            subscription_expires_at: { nullValue: null },
            payment_provider: { stringValue: 'none' },
          },
        },
        updateTransforms: [
          { fieldPath: 'last_daily_claim', setToServerValue: 'REQUEST_TIME' },
          { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
        currentDocument: { exists: false },
      },
    ],
  };

  const res = await fetchImpl(commitUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${user.rawToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });

  if (res.status !== 200 && res.status !== 409) {
    const text = await res.text().catch(() => '');
    throw new Error(`Wallet init failed (${res.status}): ${text.slice(0, 180)}`);
  }

  const snap = await readWalletRest(user, fetchImpl);
  if (!snap.exists) {
    throw new Error('Wallet document was not found after initialization.');
  }
  return snap;
}

async function deductWalletWithRetry(
  user: VerifiedFirebaseUser,
  cost: number
): Promise<CreditSyncMeta> {
  const commitUrl = `${firestoreBaseUrl()}:commit`;
  const docName = firestoreDocPath('user_wallets', user.uid);

  for (let attempt = 0; attempt < 2; attempt++) {
    let snap = await readWalletRest(user);
    if (!snap.exists) {
      snap = await initializeWalletRest(user);
    }
    const split = computeFreeFirstDeduction(
      snap.free_credits_balance,
      snap.paid_credits_balance,
      cost
    );
    if (!split.ok) {
      return {
        deducted: 0,
        creditsRemaining: split.available,
        freeRemaining: snap.free_credits_balance,
        paidRemaining: snap.paid_credits_balance,
      };
    }

    const body = {
      writes: [
        {
          update: {
            name: docName,
            fields: {
              free_credits_balance: { integerValue: String(split.nextFree) },
              paid_credits_balance: { integerValue: String(split.nextPaid) },
              credits_balance: { integerValue: String(split.nextTotal) },
            },
          },
          updateMask: {
            fieldPaths: [
              'free_credits_balance',
              'paid_credits_balance',
              'credits_balance',
            ],
          },
          updateTransforms: [
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
          currentDocument: snap.updateTime
            ? { updateTime: snap.updateTime }
            : { exists: true },
        },
      ],
    };

    const res = await fetch(commitUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${user.rawToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });

    if (res.ok) {
      return {
        deducted: cost,
        creditsRemaining: split.nextTotal,
        freeRemaining: split.nextFree,
        paidRemaining: split.nextPaid,
      };
    }

    if ((res.status === 409 || res.status === 412) && attempt === 0) {
      continue;
    }

    const detail = await res.text().catch(() => '');
    console.warn(`[creditService] Deduction skipped (${res.status}): ${detail.slice(0, 160)}`);
    return {
      deducted: 0,
      creditsRemaining: snap.credits_balance,
      freeRemaining: snap.free_credits_balance,
      paidRemaining: snap.paid_credits_balance,
    };
  }

  return { deducted: 0 };
}

export interface CreditGateOptions {
  cost: 0 | 1 | 3 | 5;
  requirePro?: boolean;
  featureName?: string;
}

export interface CreditGateHandle {
  mode: 'guest' | 'user' | 'free_bypass';
  uid: string | null;
  email: string | null;
  isPro: boolean;
  isAdmin: boolean;
  availableCredits: number;
  guestRemaining: number;
  commit: () => Promise<CreditSyncMeta>;
}

export type CreditGateResult =
  | { ok: true; gate: CreditGateHandle }
  | { ok: false; status: 401 | 402; body: BillingErrorPayload };

/**
 * Pre-checks auth, Pro entitlement, and credit balance BEFORE invoking AI.
 * Call `gate.commit()` ONLY AFTER the AI response succeeds.
 */
export async function checkAiCreditGate(
  req: Request,
  options: CreditGateOptions
): Promise<CreditGateResult> {
  const ip = getClientIp(req);
  const token = extractBearerToken(req);

  if (options.cost === 0 && !options.requirePro) {
    return {
      ok: true,
      gate: {
        mode: 'free_bypass',
        uid: null,
        email: null,
        isPro: false,
        isAdmin: false,
        availableCredits: 0,
        guestRemaining: guestQuotaStore.getRemaining(ip),
        commit: async () => ({
          deducted: 0,
          guestRemaining: guestQuotaStore.getRemaining(ip),
        }),
      },
    };
  }

  // Authenticated path
  if (token) {
    let verified: VerifiedFirebaseUser | null = null;
    try {
      verified = await verifyFirebaseIdToken(token);
    } catch {
      verified = null;
    }
    if (!verified || !verified.emailVerified) {
      return {
        ok: false,
        status: 401,
        body: {
          error: 'Your sign-in session could not be verified. Please sign in again with Google.',
          code: 'AUTH_INVALID',
        },
      };
    }

    const isAdmin = await checkIsAdminInFirestore(verified);
    let wallet: WalletSnapshot;
    try {
      wallet = await readWalletRest(verified);
      if (!wallet.exists) {
        wallet = await initializeWalletRest(verified);
      }
    } catch (err) {
      console.error('[creditService] Wallet read error:', err);
      return {
        ok: false,
        status: 402,
        body: {
          error: 'Could not verify your AI credit wallet right now. Please try again in a moment.',
          code: 'INSUFFICIENT_CREDITS',
          required: options.cost,
          available: 0,
          feature: options.featureName,
        },
      };
    }

    const activePro =
      isAdmin || isSubscriptionActive(wallet.plan_tier, wallet.subscription_expires_at);

    if (options.requirePro && !activePro) {
      return {
        ok: false,
        status: 402,
        body: {
          error: `${options.featureName || 'This feature'} requires Nepal Companion Pro.`,
          code: 'PRO_REQUIRED',
          required: options.cost,
          available: wallet.credits_balance,
          feature: options.featureName,
        },
      };
    }

    const split = computeFreeFirstDeduction(
      wallet.free_credits_balance,
      wallet.paid_credits_balance,
      options.cost
    );

    if (!split.ok) {
      return {
        ok: false,
        status: 402,
        body: {
          error: `This action needs ${options.cost} credit${options.cost === 1 ? '' : 's'}, and you have ${split.available} left. Upgrade to Pro for 2,500 monthly credits, or wait for your daily +10 bonus.`,
          code: 'INSUFFICIENT_CREDITS',
          required: options.cost,
          available: split.available,
          feature: options.featureName,
        },
      };
    }

    let committed = false;
    return {
      ok: true,
      gate: {
        mode: 'user',
        uid: verified.uid,
        email: verified.email,
        isPro: activePro,
        isAdmin,
        availableCredits: wallet.credits_balance,
        guestRemaining: 0,
        commit: async () => {
          if (committed || options.cost === 0) {
            return {
              deducted: 0,
              creditsRemaining: wallet.credits_balance,
              freeRemaining: wallet.free_credits_balance,
              paidRemaining: wallet.paid_credits_balance,
            };
          }
          committed = true;
          return deductWalletWithRetry(verified!, options.cost);
        },
      },
    };
  }

  // Signed-out Guest path
  if (options.requirePro) {
    return {
      ok: false,
      status: 402,
      body: {
        error: `${options.featureName || 'This feature'} is available on Nepal Companion Pro. Sign in with Google and upgrade to unlock it.`,
        code: 'PRO_REQUIRED',
        required: options.cost,
        available: 0,
        guestRemaining: guestQuotaStore.getRemaining(ip),
        feature: options.featureName,
      },
    };
  }

  const remaining = guestQuotaStore.getRemaining(ip);
  if (remaining <= 0) {
    return {
      ok: false,
      status: 402,
      body: {
        error: 'You have used all 3 free guest AI tries for today. Sign in with Google to receive 50 free welcome credits.',
        code: 'GUEST_LIMIT_REACHED',
        required: options.cost,
        available: 0,
        guestRemaining: 0,
        feature: options.featureName,
      },
    };
  }

  let committed = false;
  return {
    ok: true,
    gate: {
      mode: 'guest',
      uid: null,
      email: null,
      isPro: false,
      isAdmin: false,
      availableCredits: remaining,
      guestRemaining: remaining,
      commit: async () => {
        if (committed) {
          return { deducted: 0, guestRemaining: guestQuotaStore.getRemaining(ip) };
        }
        committed = true;
        const result = guestQuotaStore.consume(ip);
        return { deducted: 1, guestRemaining: result.remaining };
      },
    },
  };
}

export async function requireVerifiedBearerUser(
  req: Request
): Promise<VerifiedFirebaseUser | null> {
  const token = extractBearerToken(req);
  if (!token) return null;
  try {
    const u = await verifyFirebaseIdToken(token);
    if (!u || !u.emailVerified) return null;
    return u;
  } catch {
    return null;
  }
}

export async function isVerifiedAdmin(user: VerifiedFirebaseUser): Promise<boolean> {
  return checkIsAdminInFirestore(user);
}
