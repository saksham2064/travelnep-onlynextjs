import { NextResponse } from 'next/server';
import { searchAndRankDestinations } from '../../../../data/nepalData.ts';
import { checkGeneralRateLimit } from '../../../../server/apiHelpers.ts';
import { loadLiveCatalog } from '../../../../server/liveCatalogService.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export interface DestinationsGetDeps {
  loadCatalog?: typeof loadLiveCatalog;
  skipRateLimit?: boolean;
}

export async function handleDestinationsGet(
  req: Request,
  deps: DestinationsGetDeps = {}
): Promise<Response> {
  if (!deps.skipRateLimit) {
    const limited = await checkGeneralRateLimit(req);
    if (limited) return limited;
  }

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get('q') || '').slice(0, 120);
  const region = (searchParams.get('region') || '').slice(0, 60);
  const category = (searchParams.get('category') || '').slice(0, 60);
  const rawBudget = searchParams.get('budget');
  const budget =
    rawBudget === 'budget' || rawBudget === 'mid-range' || rawBudget === 'luxury' ? rawBudget : '';
  const climate = (searchParams.get('climate') || '').slice(0, 60);
  const seasonMonth = (searchParams.get('month') || '').slice(0, 12);
  const rawMaxDays = searchParams.get('maxDays');
  const maxDays = rawMaxDays ? Number(rawMaxDays) : undefined;
  const rawSort = searchParams.get('sort');
  const sortBy =
    rawSort === 'rating' ||
    rawSort === 'popularity' ||
    rawSort === 'cost_asc' ||
    rawSort === 'cost_desc'
      ? rawSort
      : 'relevance';

  const catalog = await (deps.loadCatalog ?? loadLiveCatalog)();
  const ranked = searchAndRankDestinations(catalog.destinations, {
    query: q,
    region,
    category,
    budgetTier: budget,
    climate,
    seasonMonth,
    maxDays: Number.isFinite(maxDays) ? maxDays : undefined,
    sortBy,
  });

  return NextResponse.json({
    total: ranked.length,
    items: ranked,
    dataSourceStatus: catalog.status,
  });
}

export async function GET(req: Request) {
  return handleDestinationsGet(req);
}
