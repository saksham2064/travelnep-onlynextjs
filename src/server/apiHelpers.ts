import { NextResponse } from 'next/server';
import { SEED_DESTINATIONS } from '../data/nepalData.ts';
import {
  checkAiRateLimit,
  checkCommunityCommentRateLimit,
  checkContactFeedbackRateLimit,
  checkExpensiveAiRateLimit,
  checkGeneralRateLimit,
  checkMediaRateLimit,
  checkSensitiveAuthRateLimit,
  checkUserAiRateLimit,
  checkUserCommunityCommentRateLimit,
  checkUserContactFeedbackRateLimit,
  checkUserExpensiveAiRateLimit,
  checkUserMediaRateLimit,
  checkUserSensitiveAuthRateLimit,
  checkWeatherRateLimit,
  resolveTrustedProxyMode,
  type TrustedProxyMode,
} from './rateLimit.ts';
import type { Destination } from '../types/index.ts';

export {
  checkAiRateLimit,
  checkCommunityCommentRateLimit,
  checkContactFeedbackRateLimit,
  checkExpensiveAiRateLimit,
  checkGeneralRateLimit,
  checkMediaRateLimit,
  checkSensitiveAuthRateLimit,
  checkUserAiRateLimit,
  checkUserCommunityCommentRateLimit,
  checkUserContactFeedbackRateLimit,
  checkUserExpensiveAiRateLimit,
  checkUserMediaRateLimit,
  checkUserSensitiveAuthRateLimit,
  checkWeatherRateLimit,
};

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
    const altHit = (d.alternateNames ?? []).some((alt) => {
      const clean = alt.trim().toLowerCase();
      return clean.length >= 4 && lower.includes(clean);
    });
    if (
      lower.includes(d.slug.toLowerCase()) ||
      lower.includes(d.name.toLowerCase()) ||
      (keyPart.length >= 4 && lower.includes(keyPart)) ||
      altHit
    ) {
      hits.push(d.slug);
    }
  }
  return Array.from(new Set(hits)).slice(0, 6);
}

export function getHeaderCountry(
  req: Request,
  mode: TrustedProxyMode = resolveTrustedProxyMode()
): string {
  let raw: string | null = null;
  if (mode === 'vercel') {
    raw = req.headers.get('x-vercel-ip-country');
  } else if (mode === 'cloudflare') {
    raw = req.headers.get('cf-ipcountry');
  } else if (mode === 'cloudrun') {
    raw = req.headers.get('x-appengine-country');
  }

  if (typeof raw !== 'string') return '';
  const code = raw.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code) || code === 'XX' || code === 'T1') {
    return '';
  }
  return code;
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
