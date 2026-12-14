import { NextResponse } from 'next/server';
import { checkGeneralRateLimit } from '../../../../../server/apiHelpers.ts';
import { loadLiveCatalog } from '../../../../../server/liveCatalogService.ts';
import type { Destination } from '../../../../../types/index.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export interface DestinationDetailGetDeps {
  loadCatalog?: typeof loadLiveCatalog;
  skipRateLimit?: boolean;
}

export async function handleDestinationDetailGet(
  req: Request,
  rawSlug: string,
  deps: DestinationDetailGetDeps = {}
): Promise<Response> {
  if (!deps.skipRateLimit) {
    const limited = await checkGeneralRateLimit(req);
    if (limited) return limited;
  }

  const slug = String(rawSlug || '').trim().toLowerCase();
  if (!/^[a-z0-9-]+$/.test(slug)) {
    return NextResponse.json({ error: 'Invalid destination slug.' }, { status: 400 });
  }

  const catalog = await (deps.loadCatalog ?? loadLiveCatalog)();
  const destination = catalog.destinations.find((d) => d.slug.toLowerCase() === slug);
  if (!destination) {
    return NextResponse.json({ error: 'Destination not found.' }, { status: 404 });
  }

  const nearby = destination.nearbySlugs
    .map((s) => {
      const target = String(s || '').trim().toLowerCase();
      return catalog.destinations.find((d) => d.slug.toLowerCase() === target);
    })
    .filter((d): d is Destination => Boolean(d));
  const businesses = catalog.businesses.filter(
    (b) =>
      b.destinationSlug.toLowerCase() === slug &&
      b.isVerified &&
      b.verificationStatus === 'verified'
  );
  const reports = catalog.reports.filter(
    (r) =>
      r.targetSlug.toLowerCase() === slug &&
      (r.status === 'open' || r.status === 'verified')
  );

  return NextResponse.json({
    destination,
    nearby,
    businesses,
    reports,
    dataSourceStatus: catalog.status,
  });
}

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  return handleDestinationDetailGet(req, slug);
}
