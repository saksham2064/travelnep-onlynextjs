import net from 'node:net';
import { NextResponse } from 'next/server';

export type TrustedProxyMode = 'cloudrun' | 'vercel' | 'cloudflare' | 'none';

export interface ExtractClientIpOptions {
  env?: NodeJS.ProcessEnv;
  trustedProxyMode?: TrustedProxyMode;
  trustedProxyHops?: number;
  remoteAddress?: string | null;
}

export interface RateLimitConsumeResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSec: number;
  backend: 'memory' | 'external';
}

export interface RateLimitStore {
  readonly backend: 'memory' | 'external';
  consume(
    key: string,
    limit: number,
    windowMs: number,
    nowMs?: number
  ): Promise<RateLimitConsumeResult> | RateLimitConsumeResult;
}

export interface RateLimiterConfig {
  id: string;
  maxRequests: number;
  windowMs: number;
  store?: RateLimitStore;
  /**
   * Always defaults to true so unavailable external stores fail closed (HTTP 503)
   * rather than falling back to permissive or uncoordinated counters.
   */
  failClosed?: boolean;
  message?: string;
}

export type RateLimitCheckOutcome = NextResponse | null;
export type RateLimitCheckerFn = (req: Request) => Promise<RateLimitCheckOutcome> | RateLimitCheckOutcome;
export type UserRateLimitCheckerFn = (uid: string) => Promise<RateLimitCheckOutcome> | RateLimitCheckOutcome;

function isAiStudioEnv(env: NodeJS.ProcessEnv): boolean {
  if (env.VERCEL || env.VERCEL_ENV || env.VERCEL_URL) return false;
  if (env.NEXT_PUBLIC_AISTUDIO_PREVIEW === '1') return true;
  return (
    /^ais-(dev|pre)-/i.test((env.K_SERVICE || '').trim()) ||
    /\/\/ais-(dev|pre)-[^/]+\.run\.app/i.test((env.APP_URL || '').trim())
  );
}

/**
 * Determines which reverse-proxy headers are authoritative strictly from platform runtime signals.
 * Never trusts client-spoofable forwarding headers when running in 'none' mode.
 */
export function resolveTrustedProxyMode(env: NodeJS.ProcessEnv = process.env): TrustedProxyMode {
  if (env.VERCEL || env.VERCEL_ENV || env.VERCEL_URL) {
    return 'vercel';
  }
  if (isAiStudioEnv(env) || (env.K_SERVICE || '').trim().length > 0) {
    return 'cloudrun';
  }
  return 'none';
}

function expandIpv6Hextets(rawIpv6: string): string[] | null {
  const noZone = rawIpv6.split('%')[0];
  if (!noZone || noZone.length > 64) return null;
  if (!net.isIPv6(noZone)) return null;

  let working = noZone.toLowerCase();
  const lastColon = working.lastIndexOf(':');
  if (lastColon !== -1 && working.slice(lastColon + 1).includes('.')) {
    const v4Part = working.slice(lastColon + 1);
    if (!net.isIPv4(v4Part)) return null;
    const octets = v4Part.split('.').map((n) => Number(n));
    const h1 = ((octets[0] << 8) | octets[1]).toString(16).padStart(4, '0');
    const h2 = ((octets[2] << 8) | octets[3]).toString(16).padStart(4, '0');
    working = `${working.slice(0, lastColon + 1)}${h1}:${h2}`;
  }

  const dblParts = working.split('::');
  if (dblParts.length > 2) return null;

  let hextets: string[];
  if (dblParts.length === 2) {
    const left = dblParts[0] ? dblParts[0].split(':') : [];
    const right = dblParts[1] ? dblParts[1].split(':') : [];
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    hextets = [
      ...left,
      ...Array.from({ length: missing }, () => '0000'),
      ...right,
    ];
  } else {
    hextets = working.split(':');
  }

  if (hextets.length !== 8) return null;
  const padded: string[] = [];
  for (const h of hextets) {
    if (!/^[0-9a-f]{1,4}$/.test(h)) return null;
    padded.push(h.padStart(4, '0'));
  }
  return padded;
}

/**
 * Validates and canonicalizes an IP string into a stable rate-limit bucket key:
 * - Rejects malformed syntax, octal/leading-zero IPv4, and bracketed IPv4
 * - Strips optional :port and [ipv6]:port brackets
 * - Converts IPv4-mapped IPv6 (::ffff:a.b.c.d) to canonical IPv4
 * - Normalizes IPv6 addresses to their /64 prefix to prevent /128 host rotation bypasses
 */
export function parseAndNormalizeIp(rawInput: string | null | undefined): string | null {
  if (typeof rawInput !== 'string') return null;
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 100 || /[\s\x00-\x1f\x7f,;\\/]/.test(trimmed)) {
    return null;
  }

  let candidate = trimmed;
  let hadBrackets = false;

  if (candidate.startsWith('[')) {
    const closeIdx = candidate.indexOf(']');
    if (closeIdx <= 1) return null;
    const inner = candidate.slice(1, closeIdx);
    const tail = candidate.slice(closeIdx + 1);
    if (tail && !/^:\d{1,5}$/.test(tail)) return null;
    candidate = inner;
    hadBrackets = true;
  } else {
    const firstColon = candidate.indexOf(':');
    const lastColon = candidate.lastIndexOf(':');
    if (firstColon !== -1 && firstColon === lastColon) {
      const host = candidate.slice(0, firstColon);
      const port = candidate.slice(firstColon + 1);
      if (!net.isIPv4(host) || !/^\d{1,5}$/.test(port)) return null;
      candidate = host;
    }
  }

  const zoneClean = candidate.includes('%') ? candidate.split('%')[0] : candidate;
  const ipVer = net.isIP(zoneClean);
  if (ipVer === 0) return null;
  if (hadBrackets && ipVer !== 6) return null;

  if (ipVer === 4) {
    const octets = zoneClean.split('.');
    if (octets.length !== 4) return null;
    for (const part of octets) {
      if (!/^(0|[1-9]\d{0,2})$/.test(part) || Number(part) > 255) {
        return null;
      }
    }
    return octets.join('.');
  }

  const hextets = expandIpv6Hextets(candidate);
  if (!hextets) return null;

  if (
    hextets[0] === '0000' &&
    hextets[1] === '0000' &&
    hextets[2] === '0000' &&
    hextets[3] === '0000' &&
    hextets[4] === '0000' &&
    hextets[5] === 'ffff'
  ) {
    const hi = parseInt(hextets[6], 16);
    const lo = parseInt(hextets[7], 16);
    return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
  }

  if (
    hextets[0] === '0000' &&
    hextets[1] === '0000' &&
    hextets[2] === '0000' &&
    hextets[3] === '0000' &&
    hextets[4] === '0000' &&
    hextets[5] === '0000' &&
    hextets[6] === '0000' &&
    hextets[7] === '0001'
  ) {
    return '127.0.0.1';
  }

  return `${hextets[0]}:${hextets[1]}:${hextets[2]}:${hextets[3]}::/64`;
}

function splitHeaderIps(headerVal: string | null): string[] {
  if (!headerVal || !headerVal.trim()) return [];
  const rawParts = headerVal.slice(-2048).split(',');
  const cleaned: string[] = [];
  for (const part of rawParts) {
    const s = part.trim();
    if (s) cleaned.push(s);
  }
  return cleaned.slice(-20);
}

/**
 * Extracts a spoof-resistant client IP bucket identifier based on the trusted proxy topology.
 *
 * Security model:
 * - 'vercel': Trusts Vercel Edge's overwritten x-vercel-forwarded-for (or x-real-ip / rightmost
 *   x-forwarded-for hop ONLY when x-vercel-id is present). Arbitrary x-forwarded-for without
 *   Vercel Edge headers is rejected -> 'ip:unknown'.
 * - 'cloudrun': GFE appends the verified TCP peer IP as the rightmost X-Forwarded-For entry.
 *   Leftmost client-supplied entries are completely ignored.
 * - 'cloudflare': Trusts cf-connecting-ip when explicitly invoked in Cloudflare mode.
 * - 'none': Ignores all forwarding headers (X-Forwarded-For, X-Real-IP, Forwarded, etc.) entirely;
 *   uses remoteAddress if supplied or shared 'ip:untrusted-direct'.
 */
export function extractTrustedClientIp(
  req: Request,
  options: ExtractClientIpOptions = {}
): string {
  const env = options.env ?? process.env;
  const mode = options.trustedProxyMode ?? resolveTrustedProxyMode(env);
  const hops =
    typeof options.trustedProxyHops === 'number' &&
    Number.isInteger(options.trustedProxyHops) &&
    options.trustedProxyHops >= 1 &&
    options.trustedProxyHops <= 5
      ? options.trustedProxyHops
      : 1;

  if (mode === 'cloudrun') {
    const xff = splitHeaderIps(req.headers.get('x-forwarded-for'));
    if (xff.length >= hops) {
      const target = xff[xff.length - hops];
      const normalized = parseAndNormalizeIp(target);
      if (normalized) return normalized;
    }
    return 'ip:unknown';
  }

  if (mode === 'vercel') {
    const vercelFwd = splitHeaderIps(req.headers.get('x-vercel-forwarded-for'));
    if (vercelFwd.length > 0) {
      const normalized = parseAndNormalizeIp(vercelFwd[vercelFwd.length - 1]);
      if (normalized) return normalized;
    }
    const hasVercelId = Boolean((req.headers.get('x-vercel-id') || '').trim());
    if (hasVercelId) {
      const realIp = parseAndNormalizeIp(req.headers.get('x-real-ip'));
      if (realIp) return realIp;
      const xff = splitHeaderIps(req.headers.get('x-forwarded-for'));
      if (xff.length >= hops) {
        const normalized = parseAndNormalizeIp(xff[xff.length - hops]);
        if (normalized) return normalized;
      }
    }
    return 'ip:unknown';
  }

  if (mode === 'cloudflare') {
    const cfIp = parseAndNormalizeIp(req.headers.get('cf-connecting-ip'));
    if (cfIp) return cfIp;
    return 'ip:unknown';
  }

  const direct = parseAndNormalizeIp(options.remoteAddress);
  if (direct) return direct;
  return 'ip:untrusted-direct';
}

interface SlidingWindowBucket {
  timestamps: number[];
}

/**
 * Bounded process-local exact sliding-window rate-limit store.
 * Eliminates fixed-window boundary-burst bypasses without external infrastructure.
 * Limitation: counters live in process memory per server instance and do not share state
 * across multiple serverless/Cloud Run instances or survive cold starts.
 */
export class InMemoryRateLimitStore implements RateLimitStore {
  public readonly backend = 'memory' as const;
  private buckets = new Map<string, SlidingWindowBucket>();
  private readonly maxEntries: number;

  constructor(options: { maxEntries?: number } = {}) {
    this.maxEntries = Math.max(100, options.maxEntries ?? 10_000);
  }

  get size(): number {
    return this.buckets.size;
  }

  clear(): void {
    this.buckets.clear();
  }

  private pruneBucket(bucket: SlidingWindowBucket, cutoffMs: number): void {
    let drop = 0;
    while (drop < bucket.timestamps.length && bucket.timestamps[drop] <= cutoffMs) {
      drop += 1;
    }
    if (drop > 0) {
      bucket.timestamps.splice(0, drop);
    }
  }

  private evictIfNeeded(nowMs: number, windowMs: number): void {
    if (this.buckets.size < this.maxEntries) return;
    const cutoff = nowMs - windowMs;
    for (const [k, bucket] of this.buckets.entries()) {
      this.pruneBucket(bucket, cutoff);
      if (bucket.timestamps.length === 0) {
        this.buckets.delete(k);
      }
    }
    while (this.buckets.size >= this.maxEntries) {
      const oldestKey = this.buckets.keys().next().value;
      if (!oldestKey) break;
      this.buckets.delete(oldestKey);
    }
  }

  consume(
    key: string,
    limit: number,
    windowMs: number,
    nowMs = Date.now()
  ): RateLimitConsumeResult {
    this.evictIfNeeded(nowMs, windowMs);

    const cutoff = nowMs - windowMs;
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { timestamps: [] };
      this.buckets.set(key, bucket);
    } else {
      this.pruneBucket(bucket, cutoff);
      // Refresh LRU insertion order on access
      this.buckets.delete(key);
      this.buckets.set(key, bucket);
    }

    if (bucket.timestamps.length >= limit) {
      const oldestTs = bucket.timestamps[0] ?? nowMs;
      const resetAtMs = oldestTs + windowMs;
      return {
        allowed: false,
        limit,
        remaining: 0,
        resetAtMs,
        retryAfterSec: Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000)),
        backend: 'memory',
      };
    }

    bucket.timestamps.push(nowMs);
    const oldestTs = bucket.timestamps[0] ?? nowMs;
    const resetAtMs = oldestTs + windowMs;
    return {
      allowed: true,
      limit,
      remaining: Math.max(0, limit - bucket.timestamps.length),
      resetAtMs,
      retryAfterSec: Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000)),
      backend: 'memory',
    };
  }
}

const GLOBAL_STORE_KEY = '__nepalCompanionInMemoryRateLimitStore';

function getSharedProcessMemoryStore(): InMemoryRateLimitStore {
  const g = globalThis as Record<string, unknown>;
  if (!(g[GLOBAL_STORE_KEY] instanceof InMemoryRateLimitStore)) {
    g[GLOBAL_STORE_KEY] = new InMemoryRateLimitStore({ maxEntries: 10_000 });
  }
  return g[GLOBAL_STORE_KEY] as InMemoryRateLimitStore;
}

export function resolveDefaultRateLimitStore(): RateLimitStore {
  return getSharedProcessMemoryStore();
}

export function __resetDefaultRateLimitStoresForTest(): void {
  getSharedProcessMemoryStore().clear();
}

export function buildRateLimitExceededResponse(
  result: RateLimitConsumeResult,
  message = 'Too many requests. Please wait a moment before trying again.'
): NextResponse {
  return NextResponse.json(
    {
      error: message,
      code: 'RATE_LIMITED',
      retryAfterSec: result.retryAfterSec,
    },
    {
      status: 429,
      headers: {
        'Retry-After': String(result.retryAfterSec),
        'X-RateLimit-Limit': String(result.limit),
        'X-RateLimit-Remaining': '0',
        'X-RateLimit-Reset': String(Math.ceil(result.resetAtMs / 1000)),
      },
    }
  );
}

export function buildRateLimitUnavailableResponse(): NextResponse {
  return NextResponse.json(
    {
      error: 'Rate-limit protection is temporarily unavailable. Please try again shortly.',
      code: 'RATE_LIMIT_UNAVAILABLE',
    },
    {
      status: 503,
      headers: {
        'Retry-After': '30',
      },
    }
  );
}

async function evaluateKeyLimit(
  bucketKey: string,
  effectiveLimit: number,
  config: RateLimiterConfig
): Promise<NextResponse | null> {
  const store = config.store ?? resolveDefaultRateLimitStore();
  let outcome: RateLimitConsumeResult;

  try {
    outcome = await store.consume(bucketKey, effectiveLimit, config.windowMs);
  } catch {
    // Always fail closed when an external/configured rate-limit store is unavailable
    return buildRateLimitUnavailableResponse();
  }

  if (!outcome.allowed) {
    return buildRateLimitExceededResponse(outcome, config.message);
  }
  return null;
}

export function createIpRateLimiter(config: RateLimiterConfig): (req: Request) => Promise<NextResponse | null> {
  return async (req: Request) => {
    const ip = extractTrustedClientIp(req);
    const key = ip.startsWith('ip:') ? `${config.id}:${ip}` : `${config.id}:ip:${ip}`;
    // Missing/malformed IP headers behind a proxy receive a stricter cap than verified client IPs
    const effectiveLimit =
      ip === 'ip:unknown' ? Math.max(1, Math.min(config.maxRequests, Math.ceil(config.maxRequests / 2))) : config.maxRequests;
    return evaluateKeyLimit(key, effectiveLimit, config);
  };
}

export function createUidRateLimiter(config: RateLimiterConfig): (uid: string) => Promise<NextResponse | null> {
  return async (uid: string) => {
    const safeUid = (uid || '').trim().slice(0, 128) || 'anonymous';
    return evaluateKeyLimit(`${config.id}:uid:${safeUid}`, config.maxRequests, config);
  };
}

// ------------------------------------------------------------------
// Pre-configured Endpoint Rate Limiters
// ------------------------------------------------------------------
const ONE_MINUTE_MS = 60_000;
const FIFTEEN_MINUTES_MS = 15 * 60_000;

/** Public read & deterministic compute endpoints (/health, /destinations, /estimates, /billing/region) */
export const checkGeneralRateLimit = createIpRateLimiter({
  id: 'general',
  maxRequests: 90,
  windowMs: ONE_MINUTE_MS,
  failClosed: true,
});

/** External Open-Meteo proxy (/api/v1/weather) */
export const checkWeatherRateLimit = createIpRateLimiter({
  id: 'weather',
  maxRequests: 45,
  windowMs: ONE_MINUTE_MS,
  failClosed: true,
  message: 'Too many weather requests. Please wait a moment before trying again.',
});

/** Standard Gemini AI routes (/ai/assistant, /ai/assistant/stream, /ai/recommendations) */
export const checkAiRateLimit = createIpRateLimiter({
  id: 'ai-std',
  maxRequests: 20,
  windowMs: ONE_MINUTE_MS,
  failClosed: true,
  message: 'Too many AI requests from your connection. Please wait a moment before trying again.',
});

export const checkUserAiRateLimit = createUidRateLimiter({
  id: 'ai-std',
  maxRequests: 15,
  windowMs: ONE_MINUTE_MS,
  failClosed: true,
  message: 'You are sending AI requests too quickly. Please wait a moment before trying again.',
});

/** Expensive Gemini AI routes (/ai/itinerary, /ai/analyze-file) */
export const checkExpensiveAiRateLimit = createIpRateLimiter({
  id: 'ai-heavy',
  maxRequests: 10,
  windowMs: ONE_MINUTE_MS,
  failClosed: true,
  message: 'Too many itinerary or document analysis requests. Please wait a minute and retry.',
});

export const checkUserExpensiveAiRateLimit = createUidRateLimiter({
  id: 'ai-heavy',
  maxRequests: 8,
  windowMs: ONE_MINUTE_MS,
  failClosed: true,
  message: 'You have reached the burst limit for itinerary/document generation. Please wait a minute.',
});

/** Cloudinary signed upload & asset deletion routes */
export const checkMediaRateLimit = createIpRateLimiter({
  id: 'media',
  maxRequests: 20,
  windowMs: ONE_MINUTE_MS,
  failClosed: true,
  message: 'Too many image upload or deletion requests. Please wait a moment before trying again.',
});

export const checkUserMediaRateLimit = createUidRateLimiter({
  id: 'media',
  maxRequests: 15,
  windowMs: ONE_MINUTE_MS,
  failClosed: true,
  message: 'You have made too many image upload or deletion requests. Please wait a minute.',
});

/** Sensitive account deletion endpoint (/api/v1/account/delete) */
export const checkSensitiveAuthRateLimit = createIpRateLimiter({
  id: 'account-delete',
  maxRequests: 5,
  windowMs: FIFTEEN_MINUTES_MS,
  failClosed: true,
  message: 'Too many account deletion attempts. Please wait 15 minutes before trying again.',
});

export const checkUserSensitiveAuthRateLimit = createUidRateLimiter({
  id: 'account-delete',
  maxRequests: 5,
  windowMs: FIFTEEN_MINUTES_MS,
  failClosed: true,
  message: 'Too many account deletion attempts for this account. Please wait 15 minutes.',
});

/** Story comments: prevent comment flooding per IP and per authenticated UID */
export const checkCommunityCommentRateLimit = createIpRateLimiter({
  id: 'story-comment',
  maxRequests: 12,
  windowMs: FIFTEEN_MINUTES_MS,
  failClosed: true,
  message: 'You are posting comments too quickly. Please wait a few minutes before trying again.',
});

export const checkUserCommunityCommentRateLimit = createUidRateLimiter({
  id: 'story-comment',
  maxRequests: 8,
  windowMs: FIFTEEN_MINUTES_MS,
  failClosed: true,
  message: 'Comment limit reached for now. Please wait a few minutes before posting again.',
});

/** Contact Us and Feedback submissions: strict spam burst protection */
export const checkContactFeedbackRateLimit = createIpRateLimiter({
  id: 'contact-feedback',
  maxRequests: 6,
  windowMs: FIFTEEN_MINUTES_MS,
  failClosed: true,
  message: 'Too many submissions from your connection. Please wait a few minutes before trying again.',
});

export const checkUserContactFeedbackRateLimit = createUidRateLimiter({
  id: 'contact-feedback',
  maxRequests: 5,
  windowMs: FIFTEEN_MINUTES_MS,
  failClosed: true,
  message: 'Too many submissions from your account. Please wait a few minutes before trying again.',
});

const GLOBAL_DEDUP_KEY = '__nepalCompanionDuplicateCooldownMap';
const MAX_DEDUP_ENTRIES = 2000;

function getDuplicateCooldownMap(): Map<string, number> {
  const g = globalThis as Record<string, unknown>;
  if (!(g[GLOBAL_DEDUP_KEY] instanceof Map)) {
    g[GLOBAL_DEDUP_KEY] = new Map<string, number>();
  }
  return g[GLOBAL_DEDUP_KEY] as Map<string, number>;
}

export function __resetDuplicateCooldownForTest(): void {
  getDuplicateCooldownMap().clear();
}

/**
 * Process-local bounded duplicate-payload cooldown to reject rapid identical replays/double-submits.
 */
export function isDuplicateSubmissionInCooldown(
  dedupKey: string,
  cooldownMs = 120_000,
  nowMs = Date.now()
): boolean {
  const map = getDuplicateCooldownMap();
  if (map.size >= MAX_DEDUP_ENTRIES) {
    for (const [k, exp] of map.entries()) {
      if (exp <= nowMs) map.delete(k);
    }
    while (map.size >= MAX_DEDUP_ENTRIES) {
      const oldest = map.keys().next().value;
      if (!oldest) break;
      map.delete(oldest);
    }
  }
  const expiresAt = map.get(dedupKey);
  if (typeof expiresAt === 'number' && expiresAt > nowMs) {
    return true;
  }
  map.set(dedupKey, nowMs + cooldownMs);
  return false;
}

