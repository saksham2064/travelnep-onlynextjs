import { NextResponse } from 'next/server';
import { SEED_DESTINATIONS } from '../data/nepalData.ts';
import { getClientIp } from './creditService.ts';
import type { Destination } from '../types/index.ts';

interface RateBucket {
  count: number;
  resetAt: number;
}

function createRateChecker(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, RateBucket>();
  return (req: Request): NextResponse | null => {
    const ip = getClientIp(req);
    const now = Date.now();
    if (buckets.size > 3000) {
      for (const [k, v] of buckets.entries()) {
        if (v.resetAt <= now) buckets.delete(k);
      }
    }
    const existing = buckets.get(ip);
    if (!existing || existing.resetAt <= now) {
      buckets.set(ip, { count: 1, resetAt: now + windowMs });
      return null;
    }
    if (existing.count >= maxRequests) {
      return NextResponse.json(
        {
          error: 'Too many requests. Please wait a moment before trying again.',
          code: 'RATE_LIMITED',
        },
        {
          status: 429,
          headers: {
            'Retry-After': String(Math.ceil((existing.resetAt - now) / 1000)),
          },
        }
      );
    }
    existing.count += 1;
    return null;
  };
}

export const checkGeneralRateLimit = createRateChecker(120, 60_000);
export const checkAiRateLimit = createRateChecker(20, 60_000);

const MAX_BODY_BYTES = 512 * 1024;

export async function parseJsonBody(
  req: Request
): Promise<{ ok: true; data: unknown } | { ok: false; response: NextResponse }> {
  const lenHeader = req.headers.get('content-length');
  if (lenHeader && Number(lenHeader) > MAX_BODY_BYTES) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Request payload too large (max 512 KB).' }, { status: 413 }),
    };
  }
  try {
    const text = await req.text();
    if (Buffer.byteLength(text, 'utf8') > MAX_BODY_BYTES) {
      return {
        ok: false,
        response: NextResponse.json({ error: 'Request payload too large (max 512 KB).' }, { status: 413 }),
      };
    }
    if (!text.trim()) return { ok: true, data: {} };
    return { ok: true, data: JSON.parse(text) };
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Malformed JSON request body.' }, { status: 400 }),
    };
  }
}

export function extractReferencedSlugs(
  text: string,
  catalog: Destination[] = SEED_DESTINATIONS
): string[] {
  const lower = text.toLowerCase();
  const hits: string[] = [];
  for (const d of catalog) {
    const keyPart = d.name.toLowerCase().split('&')[0].trim();
    if (
      lower.includes(d.slug) ||
      lower.includes(d.name.toLowerCase()) ||
      (keyPart.length >= 4 && lower.includes(keyPart))
    ) {
      hits.push(d.slug);
    }
  }
  return Array.from(new Set(hits)).slice(0, 6);
}

export function getHeaderCountry(req: Request): string {
  const candidates = [
    req.headers.get('cf-ipcountry'),
    req.headers.get('x-vercel-ip-country'),
    req.headers.get('x-appengine-country'),
    req.headers.get('x-country-code'),
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim().length === 2) {
      return c.trim().toUpperCase();
    }
  }
  return '';
}

export function buildDateSequence(startDate: string, count: number): string[] {
  const parsed = Date.parse(startDate);
  const base = Number.isFinite(parsed) ? new Date(parsed) : new Date();
  const dates: string[] = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(base.getTime() + i * 24 * 60 * 60 * 1000);
    dates.push(d.toISOString().slice(0, 10));
  }
  return dates;
}
