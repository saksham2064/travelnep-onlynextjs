import { NextResponse } from 'next/server';
import {
  SEED_BUSINESSES,
  SEED_DESTINATIONS,
  SEED_REPORTS,
} from '../../../../../data/nepalData.ts';
import { checkGeneralRateLimit } from '../../../../../server/apiHelpers.ts';
import type { Destination } from '../../../../../types/index.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const limited = checkGeneralRateLimit(req);
  if (limited) return limited;

  const { slug: rawSlug } = await context.params;
  const slug = String(rawSlug || '').trim().toLowerCase();
  if (!/^[a-z0-9-]+$/.test(slug)) {
    return NextResponse.json({ error: 'Invalid destination slug.' }, { status: 400 });
  }
  const destination = SEED_DESTINATIONS.find((d) => d.slug === slug);
  if (!destination) {
    return NextResponse.json({ error: 'Destination not found.' }, { status: 404 });
  }
  const nearby = destination.nearbySlugs
    .map((s) => SEED_DESTINATIONS.find((d) => d.slug === s))
    .filter((d): d is Destination => Boolean(d));
  const businesses = SEED_BUSINESSES.filter(
    (b) => b.destinationSlug === slug && b.isVerified && b.verificationStatus === 'verified'
  );
  const reports = SEED_REPORTS.filter(
    (r) => r.targetSlug === slug && (r.status === 'open' || r.status === 'verified')
  );

  return NextResponse.json({ destination, nearby, businesses, reports });
}
