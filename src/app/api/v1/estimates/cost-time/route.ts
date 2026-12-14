import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  calculateTransparentCostEstimate,
  estimateIntercityTravelHours,
} from '../../../../../data/nepalData.ts';
import { checkGeneralRateLimit, parseJsonBody } from '../../../../../server/apiHelpers.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const EstimateSchema = z.object({
  destinationSlugs: z.array(z.string().min(2).max(120)).min(1).max(15),
  days: z.number().int().min(1).max(30),
  travelers: z.number().int().min(1).max(30),
  startLocation: z.string().max(100).optional(),
  includeGuide: z.boolean().optional(),
  includeDomesticFlight: z.boolean().optional(),
});

export async function POST(req: Request) {
  const limited = await checkGeneralRateLimit(req);
  if (limited) return limited;

  const body = await parseJsonBody(req);
  if (!body.ok) return body.response;

  const parsed = EstimateSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid estimate inputs.', issues: parsed.error.issues },
      { status: 400 }
    );
  }
  const d = parsed.data;
  const cost = calculateTransparentCostEstimate({
    destinationSlugs: d.destinationSlugs,
    days: d.days,
    travelers: d.travelers,
    includeGuide: d.includeGuide,
    includeDomesticFlight: d.includeDomesticFlight,
  });

  const legs = [];
  let prev = d.startLocation || 'kathmandu';
  for (const slug of d.destinationSlugs) {
    legs.push(estimateIntercityTravelHours(prev, slug));
    prev = slug;
  }

  return NextResponse.json({ cost, legs });
}
