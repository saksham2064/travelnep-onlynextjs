import { NextResponse } from 'next/server';
import { Type } from '@google/genai';
import { z } from 'zod';
import { searchAndRankDestinations, SEED_DESTINATIONS } from '../../../../../data/nepalData.ts';
import { CREDIT_COSTS } from '../../../../../lib/billing.ts';
import { checkAiRateLimit, parseJsonBody } from '../../../../../server/apiHelpers.ts';
import { checkAiCreditGate } from '../../../../../server/creditService.ts';
import {
  formatGeminiError,
  generateContentResilient,
  isGeminiConfigured,
} from '../../../../../server/geminiService.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const RecommendationsSchema = z.object({
  query: z.string().max(180).optional(),
  region: z.string().max(60).optional(),
  category: z.string().max(60).optional(),
  budgetTier: z.enum(['budget', 'mid-range', 'luxury', '']).optional(),
  climate: z.string().max(60).optional(),
  seasonMonth: z.string().max(16).optional(),
  interests: z.array(z.string().max(60)).max(15).optional(),
  profile: z.record(z.string(), z.unknown()).optional(),
  priorityRouting: z.boolean().optional(),
});

export async function POST(req: Request) {
  const limited = checkAiRateLimit(req);
  if (limited) return limited;

  const body = await parseJsonBody(req);
  if (!body.ok) return body.response;

  const parsed = RecommendationsSchema.safeParse(body.data ?? {});
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid recommendation parameters.' }, { status: 400 });
  }

  const gateRes = await checkAiCreditGate(req, {
    cost: CREDIT_COSTS.recommendation,
    featureName: 'AI Recommendation Explanations',
  });
  if (!gateRes.ok) {
    return NextResponse.json(gateRes.body, { status: gateRes.status });
  }

  const d = parsed.data;
  const ranked = searchAndRankDestinations(SEED_DESTINATIONS, {
    query: d.query,
    region: d.region,
    category: d.category,
    budgetTier: d.budgetTier || '',
    climate: d.climate,
    seasonMonth: d.seasonMonth,
    interests: d.interests,
    sortBy: 'relevance',
  }).slice(0, 4);

  if (ranked.length === 0) {
    return NextResponse.json({
      summary: 'No destinations matched those exact filters. Clear one or more filters and try again.',
      explanations: [],
      credits: { deducted: 0 },
    });
  }

  if (!isGeminiConfigured()) {
    return NextResponse.json(
      {
        error:
          'Gemini AI is not configured on this server yet. Please set GEMINI_API_KEY to enable AI features.',
      },
      { status: 503 }
    );
  }

  const catalogPayload = ranked.map((r) => ({
    slug: r.destination.slug,
    name: r.destination.name,
    region: r.destination.region,
    elevationM: r.destination.elevationM,
    budgetTier: r.destination.budgetTier,
    dailyNpr: `${r.destination.minDailyNpr}-${r.destination.maxDailyNpr}`,
    visitDuration: r.destination.visitDurationLabel,
    difficulty: r.destination.difficulty,
    bestMonths: r.destination.bestMonths,
    matchReasons: r.matchReasons,
    entryFeeNote: r.destination.entryFeeNote,
  }));

  try {
    const usePriority = Boolean(d.priorityRouting && gateRes.gate.isPro);
    const { response, modelUsed } = await generateContentResilient(
      {
        contents: `Explain why each pre-filtered Nepal destination fits this traveler request:
Search query: "${d.query || 'General discovery'}"
Filters: region=${d.region || 'any'}, budget=${d.budgetTier || 'any'}, season=${d.seasonMonth || 'any'}, interests=${(d.interests || []).join(', ') || 'any'}
Candidates (ONLY explain these exact slugs):
${JSON.stringify(catalogPayload)}`,
        config: {
          systemInstruction:
            'You are Nepal Companion. Explain ONLY the provided candidate destinations concisely and honestly. Never invent live weather, live road openings, or guaranteed availability.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              explanations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    slug: { type: Type.STRING },
                    whyItFits: { type: Type.STRING },
                    practicalTip: { type: Type.STRING },
                    uncertaintyNote: { type: Type.STRING },
                  },
                  required: ['slug', 'whyItFits', 'practicalTip', 'uncertaintyNote'],
                },
              },
            },
            required: ['summary', 'explanations'],
          },
        },
      },
      { priorityRouting: usePriority }
    );

    const rawJson = (response.text ?? '{}').trim();
    const json = JSON.parse(rawJson) as {
      summary?: string;
      explanations?: Array<{
        slug: string;
        whyItFits: string;
        practicalTip: string;
        uncertaintyNote: string;
      }>;
    };

    const credits = await gateRes.gate.commit();
    return NextResponse.json({
      summary: json.summary || 'Top matches based on your current Nepal catalog filters.',
      explanations: Array.isArray(json.explanations) ? json.explanations : [],
      modelUsed,
      credits,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    return NextResponse.json({ error: formatted.message }, { status: formatted.status });
  }
}
