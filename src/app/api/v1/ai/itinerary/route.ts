import { NextResponse } from 'next/server';
import { Type } from '@google/genai';
import { z } from 'zod';
import { estimateIntercityTravelHours, SEED_DESTINATIONS } from '../../../../../data/nepalData.ts';
import { CREDIT_COSTS } from '../../../../../lib/billing.ts';
import {
  buildDateSequence,
  checkAiRateLimit,
  parseJsonBody,
} from '../../../../../server/apiHelpers.ts';
import { checkAiCreditGate } from '../../../../../server/creditService.ts';
import {
  formatGeminiError,
  generateContentResilient,
  isGeminiConfigured,
} from '../../../../../server/geminiService.ts';
import type { Destination, TripDay } from '../../../../../types/index.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ItinerarySchema = z.object({
  title: z.string().min(2).max(140),
  startLocation: z.string().max(100).default('Kathmandu'),
  destinationSlugs: z.array(z.string().min(2).max(120)).min(1).max(10),
  startDate: z.string().max(20),
  endDate: z.string().max(20),
  daysCount: z.number().int().min(1).max(14),
  travelers: z.number().int().min(1).max(30).default(2),
  budgetTier: z.enum(['budget', 'mid-range', 'luxury']).default('mid-range'),
  travelStyle: z.string().max(60).optional(),
  transportPref: z.string().max(60).optional(),
  accommodationPref: z.string().max(60).optional(),
  interests: z.array(z.string().max(60)).max(20).optional(),
  specialRequirements: z.string().max(600).optional(),
  regenerateDayNumber: z.number().int().min(1).max(14).optional(),
  existingDays: z.array(z.record(z.string(), z.unknown())).max(14).optional(),
  priorityRouting: z.boolean().optional(),
});

export async function POST(req: Request) {
  const limited = checkAiRateLimit(req);
  if (limited) return limited;

  const body = await parseJsonBody(req);
  if (!body.ok) return body.response;

  const parsed = ItinerarySchema.safeParse(body.data ?? {});
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid itinerary request.', issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const isSingleDay = typeof d.regenerateDayNumber === 'number';
  const cost = isSingleDay ? CREDIT_COSTS.itinerary_day : CREDIT_COSTS.itinerary_full;

  const gateRes = await checkAiCreditGate(req, {
    cost,
    featureName: isSingleDay ? 'Single-Day Itinerary Regeneration' : 'Full AI Itinerary Generation',
  });
  if (!gateRes.ok) {
    return NextResponse.json(gateRes.body, { status: gateRes.status });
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

  const selectedStops = d.destinationSlugs
    .map((s) => SEED_DESTINATIONS.find((x) => x.slug === s))
    .filter((x): x is Destination => Boolean(x));

  const catalogSnapshot = selectedStops.map((x) => ({
    slug: x.slug,
    name: x.name,
    region: x.region,
    elevationM: x.elevationM,
    minDailyNpr: x.minDailyNpr,
    maxDailyNpr: x.maxDailyNpr,
    howToReach: x.howToReach,
    thingsToDo: x.thingsToDo,
    entryFeeNote: x.entryFeeNote,
  }));

  const dates = buildDateSequence(d.startDate, d.daysCount);
  const transitLegs = d.destinationSlugs.map((slug, idx) =>
    estimateIntercityTravelHours(idx === 0 ? d.startLocation : d.destinationSlugs[idx - 1], slug)
  );
  const targetDaysText = isSingleDay
    ? `Generate ONLY Day ${d.regenerateDayNumber} (date ${dates[d.regenerateDayNumber! - 1] || d.startDate}) as a fresh, realistic alternative to slot into the ${d.daysCount}-day trip.`
    : `Generate a complete ${d.daysCount}-day Nepal itinerary covering dates ${dates[0]} through ${dates[dates.length - 1]}.`;

  const prompt = `${targetDaysText}
Trip title: ${d.title}
Starting hub: ${d.startLocation}
Travelers: ${d.travelers}
Budget tier: ${d.budgetTier}
Style: ${d.travelStyle || 'Balanced'}
Transport preference: ${d.transportPref || 'Mixed overland / flights'}
Accommodation preference: ${d.accommodationPref || 'Standard guesthouse/lodge'}
Interests: ${(d.interests || []).join(', ') || 'General sightseeing'}
Special notes: ${d.specialRequirements || 'None'}

Selected destinations (use ONLY these slugs for destinationSlug):
${JSON.stringify(catalogSnapshot)}

Realistic transit references:
${JSON.stringify(transitLegs)}

Every day MUST include Morning, Afternoon, and Evening activities, realistic non-negative NPR cost estimates for the whole group (${d.travelers} travelers), practical notes (altitude, cash, layers), and an honest uncertaintyNote reminding what to verify locally.`;

  try {
    const usePriority = Boolean(d.priorityRouting && gateRes.gate.isPro);
    const { response, modelUsed } = await generateContentResilient(
      {
        contents: prompt,
        config: {
          systemInstruction:
            'You are Nepal Companion Trip Architect. Produce realistic, safe, acclimatization-aware Nepal day plans strictly grounded in the given catalog and transit times. Never invent live weather or guaranteed room/flight availability.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              days: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    dayNumber: { type: Type.INTEGER },
                    date: { type: Type.STRING },
                    title: { type: Type.STRING },
                    destinationSlug: { type: Type.STRING },
                    accommodationArea: { type: Type.STRING },
                    transportSuggestion: { type: Type.STRING },
                    estimatedTravelTime: { type: Type.STRING },
                    estimatedDayCostNpr: { type: Type.INTEGER },
                    practicalNotes: { type: Type.STRING },
                    uncertaintyNote: { type: Type.STRING },
                    activities: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          timeOfDay: { type: Type.STRING },
                          title: { type: Type.STRING },
                          description: { type: Type.STRING },
                          estimatedCostNpr: { type: Type.INTEGER },
                          durationLabel: { type: Type.STRING },
                        },
                        required: ['timeOfDay', 'title', 'description', 'estimatedCostNpr'],
                      },
                    },
                  },
                  required: [
                    'dayNumber',
                    'date',
                    'title',
                    'destinationSlug',
                    'accommodationArea',
                    'transportSuggestion',
                    'estimatedTravelTime',
                    'estimatedDayCostNpr',
                    'practicalNotes',
                    'uncertaintyNote',
                    'activities',
                  ],
                },
              },
              planningNote: { type: Type.STRING },
            },
            required: ['days'],
          },
        },
      },
      { priorityRouting: usePriority }
    );

    const parsedOut = JSON.parse((response.text ?? '{}').trim()) as {
      days?: TripDay[];
      planningNote?: string;
    };

    const validSlugs = new Set(d.destinationSlugs);
    const fallbackSlug = d.destinationSlugs[0];

    const cleanDays: TripDay[] = (parsedOut.days || [])
      .slice(0, isSingleDay ? 1 : d.daysCount)
      .map((day, idx) => {
        const dayNum = isSingleDay ? d.regenerateDayNumber! : idx + 1;
        const slotOrder: Array<'Morning' | 'Afternoon' | 'Evening'> = [
          'Morning',
          'Afternoon',
          'Evening',
        ];
        const cleanActs = (Array.isArray(day.activities) ? day.activities : [])
          .slice(0, 6)
          .map((a, aIdx) => {
            const tod =
              a.timeOfDay === 'Morning' || a.timeOfDay === 'Afternoon' || a.timeOfDay === 'Evening'
                ? a.timeOfDay
                : slotOrder[aIdx % 3];
            return {
              timeOfDay: tod,
              title: String(a.title || 'Local exploration').slice(0, 120),
              description: String(a.description || '').slice(0, 420),
              estimatedCostNpr: Math.max(0, Math.round(Number(a.estimatedCostNpr) || 0)),
              durationLabel: a.durationLabel ? String(a.durationLabel).slice(0, 40) : undefined,
            };
          });

        const rawDayCost = Math.max(0, Math.round(Number(day.estimatedDayCostNpr) || 0));
        const actSum = cleanActs.reduce((s, a) => s + a.estimatedCostNpr, 0);
        return {
          dayNumber: dayNum,
          date: dates[dayNum - 1] || day.date || d.startDate,
          title: String(day.title || `Day ${dayNum} in Nepal`).slice(0, 140),
          destinationSlug: validSlugs.has(day.destinationSlug)
            ? day.destinationSlug
            : fallbackSlug,
          accommodationArea: String(day.accommodationArea || 'Central lodge area').slice(0, 120),
          transportSuggestion: String(
            day.transportSuggestion || d.transportPref || 'Local transit'
          ).slice(0, 120),
          estimatedTravelTime: String(day.estimatedTravelTime || '1–2 hours').slice(0, 60),
          estimatedDayCostNpr: Math.max(rawDayCost, actSum, 1500 * d.travelers),
          practicalNotes: String(day.practicalNotes || '').slice(0, 400),
          uncertaintyNote: String(
            day.uncertaintyNote ||
              'Verify local road status, transit departures, and entry fees before setting out.'
          ).slice(0, 320),
          activities: cleanActs,
        };
      });

    const estimatedTotalNpr = cleanDays.reduce((s, x) => s + x.estimatedDayCostNpr, 0);
    const credits = await gateRes.gate.commit();

    return NextResponse.json({
      days: cleanDays,
      estimatedTotalNpr,
      planningNote:
        parsedOut.planningNote ||
        'Review this AI draft carefully before approving it into your saved trip.',
      modelUsed,
      credits,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    return NextResponse.json({ error: formatted.message }, { status: formatted.status });
  }
}
