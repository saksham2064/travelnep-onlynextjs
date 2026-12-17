import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeFreeFirstDeduction,
  DAILY_BONUS_CREDITS,
  FREE_BUCKET_CAP,
  GUEST_DAILY_LIMIT,
  isSubscriptionActive,
  WELCOME_CREDITS,
} from '../lib/billing.ts';
import { isBootstrapAdminEmail } from '../lib/adminConfig.ts';
import { extractTrustedClientIp } from './rateLimit.ts';
import type { BillingCurrency, BillingErrorPayload, CreditSyncMeta, PlanTier } from '../types/index.ts';

interface FirebaseProjectMeta {
  projectId: string;
  databaseId: string;
  apiKey: string;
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
      apiKey: (appletConfig?.apiKey || '').trim(),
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
      apiKey: envApiKey,
    };
  }

  if (hasValidAppletConfig) {
    return {
      projectId: jsonProjectId,
      databaseId: normalizeDatabaseId(appletConfig?.firestoreDatabaseId),
      apiKey: (appletConfig?.apiKey || '').trim(),
    };
  }

  return {
    projectId: envProjectId,
    databaseId: normalizeDatabaseId(env.NEXT_PUBLIC_FIREBASE_DATABASE_ID),
    apiKey: envApiKey,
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

const GOOGLE_IDENTITY_LOOKUP_URL =
  'https://identitytoolkit.googleapis.com/v1/accounts:lookup';

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  rawToken: string;
  isBootstrapAdmin: boolean;
  authTime?: number;
  iat?: number;
}

export interface VerifyIdTokenDeps {
  fetchImpl?: typeof fetch;
  nowSec?: number;
  certs?: Record<string, string>;
  skipRevocationCheck?: boolean;
}

const inMemoryRevokedBeforeSec = new Map<string, number>();

export function revokeTokensForUidInMemory(uid: string, minValidIatSec: number): void {
  if (!uid) return;
  const prev = inMemoryRevokedBeforeSec.get(uid) ?? 0;
  inMemoryRevokedBeforeSec.set(uid, Math.max(prev, minValidIatSec));
}

export function __clearRevokedTokensForTest(): void {
  inMemoryRevokedBeforeSec.clear();
}

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> | null = null;
let certsExpiresAt = 0;

async function fetchGooglePublicCerts(
  forceRefresh = false,
  fetchImpl: typeof fetch = fetch
): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && now < certsExpiresAt) {
    return cachedCerts;
  }
  const res = await fetchImpl(GOOGLE_CERTS_URL, { signal: AbortSignal.timeout(6000) });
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

interface IdentityLookupUser {
  localId?: string;
  email?: string;
  emailVerified?: boolean;
  disabled?: boolean;
  validSince?: string | number;
}

async function verifyActiveFirebaseSession(
  token: string,
  apiKey: string,
  expectedUid: string,
  tokenIatSec: number,
  fetchImpl: typeof fetch
): Promise<{ ok: true; emailVerified: boolean; email?: string } | { ok: false }> {
  if (!apiKey) return { ok: false };
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetchImpl(
        `${GOOGLE_IDENTITY_LOOKUP_URL}?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: token }),
          signal: AbortSignal.timeout(8000),
        }
      );
      if (!res.ok) {
        if ((res.status === 429 || res.status >= 500) && attempt === 0) {
          await new Promise((r) => setTimeout(r, 80));
          continue;
        }
        return { ok: false };
      }
      const json = (await res.json()) as { users?: IdentityLookupUser[] };
      const account = Array.isArray(json.users) ? json.users[0] : undefined;
      if (!account || account.localId !== expectedUid || account.disabled === true) {
        return { ok: false };
      }

      if (account.validSince !== undefined && account.validSince !== null) {
        const validSinceSec = Number(account.validSince);
        if (Number.isFinite(validSinceSec) && validSinceSec > 0 && tokenIatSec < validSinceSec) {
          return { ok: false };
        }
      }

      return {
        ok: true,
        emailVerified: account.emailVerified === true,
        email: typeof account.email === 'string' ? account.email : undefined,
      };
    } catch {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 80));
        continue;
      }
      // Fail closed if Firebase Auth session status / revocation cannot be verified
      return { ok: false };
    }
  }
  return { ok: false };
}

/**
 * Verifies a Firebase RS256 ID token against Google's official X.509 certificates
 * and validates live account/revocation status (`validSince`, `disabled`) via Firebase Auth
 * Identity Toolkit `accounts:lookup` (zero IAM required; works on Spark tier).
 */
export async function verifyFirebaseIdToken(
  token: string,
  deps: VerifyIdTokenDeps = {}
): Promise<VerifiedFirebaseUser | null> {
  const { projectId, apiKey } = getFirebaseProjectMeta();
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

  const nowSec = deps.nowSec ?? Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  if (payload.aud !== projectId) return null;
  if (payload.iss !== expectedIssuer) return null;
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) return null;
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 30) return null;
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;

  const fetchImpl = deps.fetchImpl ?? fetch;
  let certPem = deps.certs?.[header.kid];
  if (!certPem && !deps.certs) {
    let certs = await fetchGooglePublicCerts(false, fetchImpl);
    certPem = certs[header.kid];
    if (!certPem) {
      certs = await fetchGooglePublicCerts(true, fetchImpl);
      certPem = certs[header.kid];
    }
  }
  if (!certPem) return null;

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const sigBuf = base64UrlDecode(sigB64);
  if (!verifier.verify(certPem, sigBuf)) return null;

  const memRevokedBefore = inMemoryRevokedBeforeSec.get(payload.sub);
  if (memRevokedBefore !== undefined && payload.iat < memRevokedBefore) {
    return null;
  }

  let email = (payload.email || '').trim().toLowerCase();
  let emailVerified = Boolean(payload.email_verified);

  if (!deps.skipRevocationCheck) {
    const sessionCheck = await verifyActiveFirebaseSession(
      token,
      apiKey,
      payload.sub,
      payload.iat,
      fetchImpl
    );
    if (!sessionCheck.ok) {
      return null;
    }
    emailVerified = emailVerified && sessionCheck.emailVerified;
    if (sessionCheck.email) {
      email = sessionCheck.email.trim().toLowerCase();
    }
  }

  return {
    uid: payload.sub,
    email,
    emailVerified,
    name: payload.name,
    rawToken: token,
    isBootstrapAdmin: isBootstrapAdminEmail(email, emailVerified, process.env),
    authTime: typeof payload.auth_time === 'number' ? payload.auth_time : undefined,
    iat: payload.iat,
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
  return extractTrustedClientIp(req);
}

const GUEST_HASH_SALT = crypto.randomBytes(16).toString('hex');
const WINDOW_24H_MS = 24 * 60 * 60 * 1000;

interface GuestEntry {
  used: number;
  resetAt: number;
}

interface GuestReservation {
  ipHash: string;
  status: 'reserved' | 'settled' | 'refunded';
  resetAt: number;
}

interface GuestIdempotencyEntry {
  reservationId: string;
  resetAt: number;
}

/**
 * In-memory 24-hour guest quota tracker keyed by hashed IP with upfront reservation,
 * idempotent single-refund protection, and duplicate-request prevention.
 */
export class GuestQuotaStore {
  private map = new Map<string, GuestEntry>();
  private reservations = new Map<string, GuestReservation>();
  private idempotency = new Map<string, GuestIdempotencyEntry>();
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
    if (this.map.size >= 2000) {
      for (const [k, v] of this.map.entries()) {
        if (v.resetAt <= nowMs) this.map.delete(k);
      }
      while (this.map.size >= 5000) {
        const oldest = this.map.keys().next().value;
        if (!oldest) break;
        this.map.delete(oldest);
      }
    }
    if (this.reservations.size >= 4000) {
      for (const [k, v] of this.reservations.entries()) {
        if (v.resetAt <= nowMs) this.reservations.delete(k);
      }
      while (this.reservations.size >= 8000) {
        const oldest = this.reservations.keys().next().value;
        if (!oldest) break;
        this.reservations.delete(oldest);
      }
    }
    if (this.idempotency.size >= 4000) {
      for (const [k, v] of this.idempotency.entries()) {
        if (v.resetAt <= nowMs) this.idempotency.delete(k);
      }
      while (this.idempotency.size >= 8000) {
        const oldest = this.idempotency.keys().next().value;
        if (!oldest) break;
        this.idempotency.delete(oldest);
      }
    }
  }

  getRemaining(ip: string, nowMs = Date.now()): number {
    const key = this.hashKey(ip);
    const entry = this.map.get(key);
    if (!entry || entry.resetAt <= nowMs) return this.limit;
    return Math.max(0, this.limit - entry.used);
  }

  reserve(
    ip: string,
    idempotencyKey?: string | null,
    nowMs = Date.now()
  ): { ok: boolean; duplicate?: boolean; remaining: number; reservationId?: string } {
    this.prune(nowMs);
    const ipHash = this.hashKey(ip);
    const idemScope = idempotencyKey ? `${ipHash}:${idempotencyKey}` : null;

    if (idemScope) {
      const existingIdem = this.idempotency.get(idemScope);
      if (existingIdem && existingIdem.resetAt > nowMs) {
        return {
          ok: false,
          duplicate: true,
          remaining: this.getRemaining(ip, nowMs),
          reservationId: existingIdem.reservationId,
        };
      }
    }

    let entry = this.map.get(ipHash);
    if (!entry || entry.resetAt <= nowMs) {
      entry = { used: 0, resetAt: nowMs + this.windowMs };
      this.map.set(ipHash, entry);
    }

    if (entry.used >= this.limit) {
      return { ok: false, duplicate: false, remaining: 0 };
    }

    entry.used += 1;
    const reservationId = `guest_${crypto.randomUUID().replace(/-/g, '')}`;
    this.reservations.set(reservationId, {
      ipHash,
      status: 'reserved',
      resetAt: entry.resetAt,
    });
    if (idemScope) {
      this.idempotency.set(idemScope, { reservationId, resetAt: entry.resetAt });
    }

    return {
      ok: true,
      remaining: Math.max(0, this.limit - entry.used),
      reservationId,
    };
  }

  settle(reservationId: string): void {
    const res = this.reservations.get(reservationId);
    if (res && res.status === 'reserved') {
      res.status = 'settled';
    }
  }

  refund(
    ip: string,
    reservationId: string,
    nowMs = Date.now()
  ): { refunded: boolean; remaining: number } {
    const ipHash = this.hashKey(ip);
    const res = this.reservations.get(reservationId);
    if (!res || res.ipHash !== ipHash || res.status !== 'reserved') {
      return { refunded: false, remaining: this.getRemaining(ip, nowMs) };
    }
    res.status = 'refunded';
    const entry = this.map.get(ipHash);
    if (entry && entry.resetAt > nowMs && entry.used > 0) {
      entry.used -= 1;
    }
    return { refunded: true, remaining: this.getRemaining(ip, nowMs) };
  }

  consume(ip: string, nowMs = Date.now()): { ok: boolean; remaining: number } {
    const res = this.reserve(ip, null, nowMs);
    if (!res.ok) {
      return { ok: false, remaining: res.remaining };
    }
    if (res.reservationId) {
      this.settle(res.reservationId);
    }
    return { ok: true, remaining: res.remaining };
  }
}

const GLOBAL_GUEST_QUOTA_KEY = '__nepalCompanionGuestQuotaStore';
function getSharedGuestQuotaStore(): GuestQuotaStore {
  const g = globalThis as Record<string, unknown>;
  if (!(g[GLOBAL_GUEST_QUOTA_KEY] instanceof GuestQuotaStore)) {
    g[GLOBAL_GUEST_QUOTA_KEY] = new GuestQuotaStore();
  }
  return g[GLOBAL_GUEST_QUOTA_KEY] as GuestQuotaStore;
}

export const guestQuotaStore = getSharedGuestQuotaStore();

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

interface ReservationSnapshot {
  exists: boolean;
  updateTime?: string;
  status: 'reserved' | 'settled' | 'refunded' | null;
  cost: number;
  from_free: number;
  from_paid: number;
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

export function firestoreDocPath(collection: string, docId: string): string {
  const { projectId, databaseId } = requireFirebaseProjectMeta();
  const dbEnc = encodeURIComponent(databaseId);
  return `projects/${projectId}/databases/${dbEnc}/documents/${collection}/${encodeURIComponent(docId)}`;
}

export function firestoreSubDocPath(
  collection: string,
  docId: string,
  subCollection: string,
  subDocId: string
): string {
  return `${firestoreDocPath(collection, docId)}/${subCollection}/${encodeURIComponent(subDocId)}`;
}

export function firestoreBaseUrl(): string {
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

async function checkIsAdminInFirestore(
  user: VerifiedFirebaseUser,
  fetchImpl: typeof fetch = fetch
): Promise<boolean> {
  if (user.isBootstrapAdmin) return true;
  try {
    const url = `${firestoreBaseUrl()}/admins/${encodeURIComponent(user.uid)}`;
    const res = await fetchImpl(url, {
      headers: { Authorization: `Bearer ${user.rawToken}` },
      signal: AbortSignal.timeout(4000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function userOwnsBusinessImageInFirestore(
  user: VerifiedFirebaseUser,
  publicId: string,
  fetchImpl: typeof fetch = fetch
): Promise<boolean> {
  if (!user.uid || !publicId) return false;
  const url = `${firestoreBaseUrl()}:runQuery`;
  const body = {
    structuredQuery: {
      from: [{ collectionId: 'businesses' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'ownerId' },
          op: 'EQUAL',
          value: { stringValue: user.uid },
        },
      },
      limit: 100,
    },
  };
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${user.rawToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Business ownership check failed (${res.status}): ${detail.slice(0, 160)}`);
  }
  const rows = (await res.json()) as Array<{ document?: FirestoreDoc }>;
  if (!Array.isArray(rows)) return false;
  return rows.some((row) => {
    const fields = row.document?.fields;
    if (!fields) return false;
    return (
      fields.ownerId?.stringValue === user.uid &&
      fields.imagePublicId?.stringValue === publicId
    );
  });
}

class FirestoreRestError extends Error {
  readonly status?: number;
  readonly transient: boolean;

  constructor(message: string, status?: number, transient = false) {
    super(message);
    this.name = 'FirestoreRestError';
    this.status = status;
    this.transient = transient;
  }
}

function isTransientFirestoreStatus(status: number): boolean {
  return status === 408 || status === 409 || status === 412 || status === 429 || status >= 500;
}

function isTransientFirestoreError(err: unknown): boolean {
  if (err instanceof FirestoreRestError) {
    return err.transient;
  }
  return true;
}

const FIRESTORE_REST_TIMEOUT_MS = 10_000;

export async function readWalletRest(
  user: VerifiedFirebaseUser,
  fetchImpl: typeof fetch = fetch
): Promise<WalletSnapshot> {
  const url = `${firestoreBaseUrl()}/user_wallets/${encodeURIComponent(user.uid)}`;
  const res = await fetchImpl(url, {
    headers: { Authorization: `Bearer ${user.rawToken}` },
    signal: AbortSignal.timeout(FIRESTORE_REST_TIMEOUT_MS),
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
    throw new FirestoreRestError(
      `Wallet read failed (${res.status}): ${detail.slice(0, 240)}`,
      res.status,
      isTransientFirestoreStatus(res.status)
    );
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
    signal: AbortSignal.timeout(FIRESTORE_REST_TIMEOUT_MS),
  });

  if (res.status !== 200 && res.status !== 409) {
    const text = await res.text().catch(() => '');
    throw new FirestoreRestError(
      `Wallet init failed (${res.status}): ${text.slice(0, 240)}`,
      res.status,
      isTransientFirestoreStatus(res.status)
    );
  }

  for (let readTry = 0; readTry < 3; readTry++) {
    const snap = await readWalletRest(user, fetchImpl);
    if (snap.exists) {
      return snap;
    }
    if (readTry < 2) {
      await new Promise((r) => setTimeout(r, 40 * (readTry + 1)));
    }
  }
  throw new FirestoreRestError('Wallet document was not found after initialization.', 409, true);
}

async function readReservationRest(
  user: VerifiedFirebaseUser,
  reservationId: string,
  fetchImpl: typeof fetch = fetch
): Promise<ReservationSnapshot> {
  const url = `${firestoreBaseUrl()}/user_wallets/${encodeURIComponent(user.uid)}/reservations/${encodeURIComponent(reservationId)}`;
  const res = await fetchImpl(url, {
    headers: { Authorization: `Bearer ${user.rawToken}` },
    signal: AbortSignal.timeout(FIRESTORE_REST_TIMEOUT_MS),
  });
  if (res.status === 404) {
    return { exists: false, status: null, cost: 0, from_free: 0, from_paid: 0 };
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new FirestoreRestError(
      `Reservation read failed (${res.status}): ${detail.slice(0, 240)}`,
      res.status,
      isTransientFirestoreStatus(res.status)
    );
  }
  const doc = (await res.json()) as FirestoreDoc;
  const f = doc.fields || {};
  const rawStatus = f.status?.stringValue;
  const status =
    rawStatus === 'reserved' || rawStatus === 'settled' || rawStatus === 'refunded'
      ? rawStatus
      : null;
  return {
    exists: true,
    updateTime: doc.updateTime,
    status,
    cost: parseIntField(f.cost),
    from_free: parseIntField(f.from_free),
    from_paid: parseIntField(f.from_paid),
  };
}

const MAX_RESERVE_ATTEMPTS = 5;
const MAX_REFUND_ATTEMPTS = 4;
const IN_FLIGHT_IDEM_TTL_MS = 120_000;
const inFlightUserIdempotency = new Map<string, number>();

function defaultBackoffMs(attempt: number): Promise<void> {
  const jitter = Math.floor(Math.random() * 20);
  return new Promise((resolve) => setTimeout(resolve, 15 * (attempt + 1) + jitter));
}

export function extractIdempotencyKey(req: Request): string | null {
  const raw = req.headers.get('idempotency-key') || req.headers.get('x-idempotency-key');
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 128) return null;
  if (/[\x00-\x1f\x7f]/.test(trimmed)) return null;
  return trimmed;
}

type AtomicReserveOutcome =
  | {
      ok: true;
      reservationId: string;
      isPro: boolean;
      isAdmin: boolean;
      walletBefore: WalletSnapshot;
      nextFree: number;
      nextPaid: number;
      nextTotal: number;
    }
  | {
      ok: false;
      status: 401 | 402 | 409 | 503;
      body: BillingErrorPayload;
    };

async function reserveUserCreditsAtomic(
  user: VerifiedFirebaseUser,
  options: CreditGateOptions,
  reservationId: string,
  hasClientIdempotencyKey: boolean,
  deps: {
    fetchImpl: typeof fetch;
    checkIsAdmin: (u: VerifiedFirebaseUser) => Promise<boolean>;
    backoffMs: (attempt: number) => Promise<void>;
  }
): Promise<AtomicReserveOutcome> {
  const { fetchImpl, checkIsAdmin, backoffMs } = deps;
  const commitUrl = `${firestoreBaseUrl()}:commit`;
  const walletDocName = firestoreDocPath('user_wallets', user.uid);
  const resDocName = firestoreSubDocPath('user_wallets', user.uid, 'reservations', reservationId);
  const featureLabel = (options.featureName || 'Nepal Companion AI').slice(0, 120);
  const admin = await checkIsAdmin(user);

  let idempotencyChecked = false;

  for (let attempt = 0; attempt < MAX_RESERVE_ATTEMPTS; attempt++) {
    let snap: WalletSnapshot;
    try {
      snap = await readWalletRest(user, fetchImpl);
      if (!snap.exists) {
        snap = await initializeWalletRest(user, 'USD', fetchImpl);
      }
    } catch (err) {
      if (err instanceof FirestoreRestError && err.status === 401) {
        return {
          ok: false,
          status: 401,
          body: {
            error: 'Your sign-in session could not be verified. Please sign in again with Google.',
            code: 'AUTH_INVALID',
          },
        };
      }
      if (isTransientFirestoreError(err) && attempt < MAX_RESERVE_ATTEMPTS - 1) {
        await backoffMs(attempt);
        continue;
      }
      console.error(
        `[creditService] Wallet read/init error during reserve (attempt ${attempt + 1}/${MAX_RESERVE_ATTEMPTS}):`,
        err instanceof Error ? err.message : err
      );
      return {
        ok: false,
        status: 503,
        body: {
          error: 'Could not verify or reserve your AI credits right now. Please try again in a moment.',
          code: 'CREDIT_RESERVATION_FAILED',
          required: options.cost,
          feature: options.featureName,
        },
      };
    }

    const activePro =
      admin || isSubscriptionActive(snap.plan_tier, snap.subscription_expires_at);

    if (options.requirePro && !activePro) {
      return {
        ok: false,
        status: 402,
        body: {
          error: `${options.featureName || 'This feature'} requires Nepal Companion Pro.`,
          code: 'PRO_REQUIRED',
          required: options.cost,
          available: snap.credits_balance,
          feature: options.featureName,
        },
      };
    }

    if (hasClientIdempotencyKey && !idempotencyChecked) {
      try {
        const existingRes = await readReservationRest(user, reservationId, fetchImpl);
        if (existingRes.exists) {
          return {
            ok: false,
            status: 409,
            body: {
              error: 'Duplicate AI request detected. Your previous request was already processed or is in progress.',
              code: 'DUPLICATE_REQUEST',
              required: options.cost,
              available: snap.credits_balance,
              feature: options.featureName,
            },
          };
        }
        idempotencyChecked = true;
      } catch (err) {
        if (err instanceof FirestoreRestError && err.status === 401) {
          return {
            ok: false,
            status: 401,
            body: {
              error: 'Your sign-in session could not be verified. Please sign in again with Google.',
              code: 'AUTH_INVALID',
            },
          };
        }
        if (isTransientFirestoreError(err) && attempt < MAX_RESERVE_ATTEMPTS - 1) {
          await backoffMs(attempt);
          continue;
        }
        console.error('[creditService] Idempotency reservation check error:', err instanceof Error ? err.message : err);
        return {
          ok: false,
          status: 503,
          body: {
            error: 'Could not verify request idempotency right now. Please try again in a moment.',
            code: 'CREDIT_RESERVATION_FAILED',
            required: options.cost,
            feature: options.featureName,
          },
        };
      }
    }

    const split = computeFreeFirstDeduction(
      snap.free_credits_balance,
      snap.paid_credits_balance,
      options.cost
    );

    if (!split.ok) {
      return {
        ok: false,
        status: 402,
        body: {
          error: `This action needs ${options.cost} credit${options.cost === 1 ? '' : 's'}, and you have ${split.available} left. Upgrade to Pro for 2,500 monthly credits, or wait for your daily +${DAILY_BONUS_CREDITS} bonus.`,
          code: 'INSUFFICIENT_CREDITS',
          required: options.cost,
          available: split.available,
          feature: options.featureName,
        },
      };
    }

    const body = {
      writes: [
        {
          update: {
            name: walletDocName,
            fields: {
              free_credits_balance: { integerValue: String(split.nextFree) },
              paid_credits_balance: { integerValue: String(split.nextPaid) },
              credits_balance: { integerValue: String(split.nextTotal) },
              last_tx_id: { stringValue: reservationId },
            },
          },
          updateMask: {
            fieldPaths: [
              'free_credits_balance',
              'paid_credits_balance',
              'credits_balance',
              'last_tx_id',
            ],
          },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
          currentDocument: snap.updateTime
            ? { updateTime: snap.updateTime }
            : { exists: true },
        },
        {
          update: {
            name: resDocName,
            fields: {
              user_id: { stringValue: user.uid },
              cost: { integerValue: String(options.cost) },
              from_free: { integerValue: String(split.fromFree) },
              from_paid: { integerValue: String(split.fromPaid) },
              status: { stringValue: 'reserved' },
              feature: { stringValue: featureLabel },
            },
          },
          updateTransforms: [
            { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
          currentDocument: { exists: false },
        },
      ],
    };

    let res: Response;
    try {
      res = await fetchImpl(commitUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${user.rawToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(FIRESTORE_REST_TIMEOUT_MS),
      });
    } catch (err) {
      if (attempt < MAX_RESERVE_ATTEMPTS - 1) {
        await backoffMs(attempt);
        continue;
      }
      console.error('[creditService] Reservation commit network error:', err);
      return {
        ok: false,
        status: 503,
        body: {
          error: 'Could not reserve AI credits right now. Please try again in a moment.',
          code: 'CREDIT_RESERVATION_FAILED',
          required: options.cost,
          feature: options.featureName,
        },
      };
    }

    if (res.ok) {
      return {
        ok: true,
        reservationId,
        isPro: activePro,
        isAdmin: admin,
        walletBefore: snap,
        nextFree: split.nextFree,
        nextPaid: split.nextPaid,
        nextTotal: split.nextTotal,
      };
    }

    if (res.status === 401) {
      return {
        ok: false,
        status: 401,
        body: {
          error: 'Your sign-in session could not be verified. Please sign in again with Google.',
          code: 'AUTH_INVALID',
        },
      };
    }

    if (res.status === 409 || res.status === 412) {
      if (hasClientIdempotencyKey) {
        try {
          const existingRes = await readReservationRest(user, reservationId, fetchImpl);
          if (existingRes.exists) {
            return {
              ok: false,
              status: 409,
              body: {
                error: 'Duplicate AI request detected. Your previous request was already processed or is in progress.',
                code: 'DUPLICATE_REQUEST',
                required: options.cost,
                available: snap.credits_balance,
                feature: options.featureName,
              },
            };
          }
        } catch {
          // continue to backoff retry
        }
      }
      if (attempt < MAX_RESERVE_ATTEMPTS - 1) {
        await backoffMs(attempt);
        continue;
      }
    }

    if (isTransientFirestoreStatus(res.status) && attempt < MAX_RESERVE_ATTEMPTS - 1) {
      await backoffMs(attempt);
      continue;
    }

    const detail = await res.text().catch(() => '');
    console.warn(`[creditService] Reservation failed closed (${res.status}): ${detail.slice(0, 400)}`);
    return {
      ok: false,
      status: 503,
      body: {
        error: 'Could not reserve AI credits right now. Please try again in a moment.',
        code: 'CREDIT_RESERVATION_FAILED',
        required: options.cost,
        feature: options.featureName,
      },
    };
  }

  return {
    ok: false,
    status: 503,
    body: {
      error: 'Could not reserve AI credits due to concurrent activity. Please try again.',
      code: 'CREDIT_RESERVATION_FAILED',
      required: options.cost,
      feature: options.featureName,
    },
  };
}

const MAX_SETTLE_ATTEMPTS = 3;

async function settleUserReservation(
  user: VerifiedFirebaseUser,
  reservationId: string,
  fetchImpl: typeof fetch,
  backoffMs: (attempt: number) => Promise<void> = defaultBackoffMs
): Promise<{ ok: boolean; tampered?: boolean }> {
  const commitUrl = `${firestoreBaseUrl()}:commit`;
  const resDocName = firestoreSubDocPath('user_wallets', user.uid, 'reservations', reservationId);

  for (let attempt = 0; attempt < MAX_SETTLE_ATTEMPTS; attempt++) {
    try {
      const snap = await readReservationRest(user, reservationId, fetchImpl);
      if (!snap.exists) {
        return { ok: false, tampered: true };
      }
      if (snap.status === 'refunded') {
        return { ok: false, tampered: true };
      }
      if (snap.status === 'settled') {
        return attempt > 0 ? { ok: true } : { ok: false, tampered: true };
      }
      if (snap.status !== 'reserved') {
        return { ok: false, tampered: true };
      }

      const body = {
        writes: [
          {
            update: {
              name: resDocName,
              fields: {
                status: { stringValue: 'settled' },
              },
            },
            updateMask: { fieldPaths: ['status'] },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            currentDocument: snap.updateTime
              ? { updateTime: snap.updateTime }
              : { exists: true },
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
        signal: AbortSignal.timeout(FIRESTORE_REST_TIMEOUT_MS),
      });

      if (res.ok) {
        return { ok: true };
      }

      if ((res.status === 409 || res.status === 412) && attempt < MAX_SETTLE_ATTEMPTS - 1) {
        await backoffMs(attempt);
        continue;
      }

      const detail = await res.text().catch(() => '');
      console.warn(`[creditService] Settlement rejected (${res.status}): ${detail.slice(0, 160)}`);
      const postSnap = await readReservationRest(user, reservationId, fetchImpl).catch(() => null);
      return {
        ok: false,
        tampered: Boolean(postSnap && (!postSnap.exists || postSnap.status !== 'reserved')),
      };
    } catch (err) {
      console.warn('[creditService] Reservation settle notice:', err instanceof Error ? err.message : err);
      if (attempt < MAX_SETTLE_ATTEMPTS - 1) {
        await backoffMs(attempt);
        continue;
      }
      return { ok: false, tampered: false };
    }
  }

  return { ok: false, tampered: false };
}

async function refundUserCreditsAtomic(
  user: VerifiedFirebaseUser,
  reservationId: string,
  deps: { fetchImpl: typeof fetch; backoffMs: (attempt: number) => Promise<void> }
): Promise<CreditSyncMeta> {
  const { fetchImpl, backoffMs } = deps;
  const commitUrl = `${firestoreBaseUrl()}:commit`;
  const walletDocName = firestoreDocPath('user_wallets', user.uid);
  const resDocName = firestoreSubDocPath('user_wallets', user.uid, 'reservations', reservationId);

  for (let attempt = 0; attempt < MAX_REFUND_ATTEMPTS; attempt++) {
    try {
      const [resSnap, walletSnap] = await Promise.all([
        readReservationRest(user, reservationId, fetchImpl),
        readWalletRest(user, fetchImpl),
      ]);
      if (!resSnap.exists || resSnap.status !== 'reserved' || !walletSnap.exists) {
        return {
          deducted: 0,
          refunded: false,
          creditsRemaining: walletSnap.exists ? walletSnap.credits_balance : undefined,
          freeRemaining: walletSnap.exists ? walletSnap.free_credits_balance : undefined,
          paidRemaining: walletSnap.exists ? walletSnap.paid_credits_balance : undefined,
        };
      }

      const nextFree = Math.min(FREE_BUCKET_CAP, walletSnap.free_credits_balance + resSnap.from_free);
      const nextPaid = walletSnap.paid_credits_balance + resSnap.from_paid;
      const nextTotal = nextFree + nextPaid;

      const body = {
        writes: [
          {
            update: {
              name: resDocName,
              fields: {
                status: { stringValue: 'refunded' },
              },
            },
            updateMask: { fieldPaths: ['status'] },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            currentDocument: resSnap.updateTime
              ? { updateTime: resSnap.updateTime }
              : { exists: true },
          },
          {
            update: {
              name: walletDocName,
              fields: {
                free_credits_balance: { integerValue: String(nextFree) },
                paid_credits_balance: { integerValue: String(nextPaid) },
                credits_balance: { integerValue: String(nextTotal) },
                last_tx_id: { stringValue: reservationId },
              },
            },
            updateMask: {
              fieldPaths: [
                'free_credits_balance',
                'paid_credits_balance',
                'credits_balance',
                'last_tx_id',
              ],
            },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            currentDocument: walletSnap.updateTime
              ? { updateTime: walletSnap.updateTime }
              : { exists: true },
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
        signal: AbortSignal.timeout(FIRESTORE_REST_TIMEOUT_MS),
      });

      if (res.ok) {
        return {
          deducted: 0,
          refunded: true,
          creditsRemaining: nextTotal,
          freeRemaining: nextFree,
          paidRemaining: nextPaid,
        };
      }

      if ((res.status === 409 || res.status === 412) && attempt < MAX_REFUND_ATTEMPTS - 1) {
        await backoffMs(attempt);
        continue;
      }

      const detail = await res.text().catch(() => '');
      console.warn(`[creditService] Refund failed (${res.status}): ${detail.slice(0, 160)}`);
      return { deducted: 0, refunded: false };
    } catch (err) {
      console.warn('[creditService] Refund error:', err instanceof Error ? err.message : err);
      if (attempt < MAX_REFUND_ATTEMPTS - 1) {
        await backoffMs(attempt);
        continue;
      }
      return { deducted: 0, refunded: false };
    }
  }

  return { deducted: 0, refunded: false };
}

export interface CreditGateOptions {
  cost: 0 | 1 | 3 | 5;
  requirePro?: boolean;
  featureName?: string;
  idempotencyKey?: string | null;
  checkUserRateLimit?: (uid: string) => Promise<Response | null> | Response | null;
}

export interface CreditGateHandle {
  mode: 'guest' | 'user' | 'free_bypass';
  uid: string | null;
  email: string | null;
  isPro: boolean;
  isAdmin: boolean;
  availableCredits: number;
  guestRemaining: number;
  reservationId: string | null;
  commit: () => Promise<CreditSyncMeta>;
  refund: () => Promise<CreditSyncMeta>;
}

export type CreditGateResult =
  | { ok: true; gate: CreditGateHandle }
  | {
      ok: false;
      status: 401 | 402 | 409 | 429 | 503;
      body: BillingErrorPayload;
      response?: Response;
    };

export interface CreditGateDeps {
  fetchImpl?: typeof fetch;
  verifyIdToken?: (token: string) => Promise<VerifiedFirebaseUser | null>;
  checkIsAdmin?: (user: VerifiedFirebaseUser) => Promise<boolean>;
  guestStore?: GuestQuotaStore;
  backoffMs?: (attempt: number) => Promise<void>;
}

/**
 * Atomically reserves/deducts credits or guest quota BEFORE invoking AI.
 * Call `gate.commit()` when AI succeeds (settles reservation) or `gate.refund()` on failure.
 * Fails closed if credit reservation cannot be persisted.
 */
export async function checkAiCreditGate(
  req: Request,
  options: CreditGateOptions,
  deps: CreditGateDeps = {}
): Promise<CreditGateResult> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const verifyToken = deps.verifyIdToken ?? verifyFirebaseIdToken;
  const checkAdmin = deps.checkIsAdmin ?? ((u) => checkIsAdminInFirestore(u, fetchImpl));
  const guestStore = deps.guestStore ?? guestQuotaStore;
  const backoffMs = deps.backoffMs ?? defaultBackoffMs;

  const ip = getClientIp(req);
  const token = extractBearerToken(req);
  const idempotencyKey = options.idempotencyKey ?? extractIdempotencyKey(req);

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
        guestRemaining: guestStore.getRemaining(ip),
        reservationId: null,
        commit: async () => ({
          deducted: 0,
          guestRemaining: guestStore.getRemaining(ip),
        }),
        refund: async () => ({
          deducted: 0,
          refunded: false,
          guestRemaining: guestStore.getRemaining(ip),
        }),
      },
    };
  }

  // Authenticated path
  if (token) {
    let verified: VerifiedFirebaseUser | null = null;
    try {
      verified = await verifyToken(token);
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

    if (options.checkUserRateLimit) {
      const userLimited = await options.checkUserRateLimit(verified.uid);
      if (userLimited) {
        const status = userLimited.status === 503 ? 503 : 429;
        return {
          ok: false,
          status,
          body: {
            error:
              status === 503
                ? 'Rate-limit protection is temporarily unavailable. Please try again shortly.'
                : 'You are sending AI requests too quickly. Please wait a moment before trying again.',
            code: status === 503 ? 'RATE_LIMIT_UNAVAILABLE' : 'RATE_LIMITED',
          },
          response: userLimited,
        };
      }
    }

    const featureKey = (options.featureName || 'ai').slice(0, 80);
    const hasIdemKey = Boolean(idempotencyKey);
    const inFlightScope = hasIdemKey ? `${verified.uid}:${featureKey}:${idempotencyKey}` : null;
    const nowMs = Date.now();

    if (inFlightScope) {
      if (inFlightUserIdempotency.size > 2000) {
        for (const [k, exp] of inFlightUserIdempotency.entries()) {
          if (exp <= nowMs) inFlightUserIdempotency.delete(k);
        }
      }
      const activeUntil = inFlightUserIdempotency.get(inFlightScope);
      if (activeUntil && activeUntil > nowMs) {
        return {
          ok: false,
          status: 409,
          body: {
            error: 'Duplicate AI request already in progress. Please wait for it to finish.',
            code: 'DUPLICATE_REQUEST',
            required: options.cost,
            feature: options.featureName,
          },
        };
      }
      inFlightUserIdempotency.set(inFlightScope, nowMs + IN_FLIGHT_IDEM_TTL_MS);
    }

    const reservationId = hasIdemKey
      ? `res_${crypto.createHash('sha256').update(`${verified.uid}:${featureKey}:${idempotencyKey}`).digest('hex').slice(0, 32)}`
      : `res_${crypto.randomUUID().replace(/-/g, '')}`;

    const releaseInFlight = () => {
      if (inFlightScope) inFlightUserIdempotency.delete(inFlightScope);
    };

    let reserveRes: AtomicReserveOutcome;
    try {
      reserveRes = await reserveUserCreditsAtomic(verified, options, reservationId, hasIdemKey, {
        fetchImpl,
        checkIsAdmin: checkAdmin,
        backoffMs,
      });
    } catch (err) {
      releaseInFlight();
      throw err;
    }

    if (!reserveRes.ok) {
      releaseInFlight();
      return {
        ok: false,
        status: reserveRes.status,
        body: reserveRes.body,
      };
    }

    let state: 'reserved' | 'settled' | 'refunded' = 'reserved';
    const commitMeta: CreditSyncMeta = {
      deducted: options.cost,
      creditsRemaining: reserveRes.nextTotal,
      freeRemaining: reserveRes.nextFree,
      paidRemaining: reserveRes.nextPaid,
    };

    return {
      ok: true,
      gate: {
        mode: 'user',
        uid: verified.uid,
        email: verified.email,
        isPro: reserveRes.isPro,
        isAdmin: reserveRes.isAdmin,
        availableCredits: reserveRes.nextTotal,
        guestRemaining: 0,
        reservationId,
        commit: async () => {
          if (state !== 'reserved') {
            return state === 'settled'
              ? { ...commitMeta, deducted: 0, deduplicated: true }
              : { deducted: 0, refunded: false };
          }
          try {
            if (options.cost > 0) {
              const settled = await settleUserReservation(verified!, reservationId, fetchImpl, backoffMs);
              if (!settled.ok) {
                state = settled.tampered ? 'refunded' : 'reserved';
                return {
                  deducted: 0,
                  refunded: settled.tampered ? true : undefined,
                  creditsRemaining: settled.tampered ? undefined : reserveRes.nextTotal,
                  settlementFailed: true,
                  tampered: Boolean(settled.tampered),
                };
              }
            }
            state = 'settled';
            return commitMeta;
          } finally {
            releaseInFlight();
          }
        },
        refund: async () => {
          if (state !== 'reserved') {
            return {
              deducted: 0,
              refunded: false,
              creditsRemaining: state === 'settled' ? reserveRes.nextTotal : undefined,
            };
          }
          state = 'refunded';
          try {
            return await refundUserCreditsAtomic(verified!, reservationId, {
              fetchImpl,
              backoffMs,
            });
          } finally {
            releaseInFlight();
          }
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
        guestRemaining: guestStore.getRemaining(ip),
        feature: options.featureName,
      },
    };
  }

  const reserveGuest = guestStore.reserve(ip, idempotencyKey);
  if (!reserveGuest.ok) {
    if (reserveGuest.duplicate) {
      return {
        ok: false,
        status: 409,
        body: {
          error: 'Duplicate AI request detected. Your previous request was already processed or is in progress.',
          code: 'DUPLICATE_REQUEST',
          required: options.cost,
          available: reserveGuest.remaining,
          guestRemaining: reserveGuest.remaining,
          feature: options.featureName,
        },
      };
    }
    return {
      ok: false,
      status: 402,
      body: {
        error: `You have used all ${GUEST_DAILY_LIMIT} free guest AI tries for today. Sign in with Google to receive ${WELCOME_CREDITS} free welcome credits.`,
        code: 'GUEST_LIMIT_REACHED',
        required: options.cost,
        available: 0,
        guestRemaining: 0,
        feature: options.featureName,
      },
    };
  }

  const guestResId = reserveGuest.reservationId!;
  let guestState: 'reserved' | 'settled' | 'refunded' = 'reserved';
  return {
    ok: true,
    gate: {
      mode: 'guest',
      uid: null,
      email: null,
      isPro: false,
      isAdmin: false,
      availableCredits: reserveGuest.remaining,
      guestRemaining: reserveGuest.remaining,
      reservationId: guestResId,
      commit: async () => {
        if (guestState !== 'reserved') {
          return {
            deducted: 0,
            deduplicated: guestState === 'settled',
            guestRemaining: guestStore.getRemaining(ip),
          };
        }
        guestState = 'settled';
        guestStore.settle(guestResId);
        return { deducted: 1, guestRemaining: guestStore.getRemaining(ip) };
      },
      refund: async () => {
        if (guestState !== 'reserved') {
          return {
            deducted: 0,
            refunded: false,
            guestRemaining: guestStore.getRemaining(ip),
          };
        }
        guestState = 'refunded';
        const out = guestStore.refund(ip, guestResId);
        return {
          deducted: 0,
          refunded: out.refunded,
          guestRemaining: out.remaining,
        };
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
