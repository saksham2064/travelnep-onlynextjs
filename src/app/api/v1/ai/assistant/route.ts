import { NextResponse } from 'next/server';
import { Type, type Content, type FunctionDeclaration } from '@google/genai';
import { z } from 'zod';
import {
  calculateTransparentCostEstimate,
  estimateIntercityTravelHours,
  searchAndRankDestinations,
  SEED_BUSINESSES,
  SEED_DESTINATIONS,
  SEED_REPORTS,
} from '../../../../../data/nepalData.ts';
import { CREDIT_COSTS } from '../../../../../lib/billing.ts';
import { buildAssistantSystemPrompt } from '../../../../../lib/assistantPrompt.ts';
import {
  checkAiRateLimit,
  extractReferencedSlugs,
  parseJsonBody,
} from '../../../../../server/apiHelpers.ts';
import { checkAiCreditGate } from '../../../../../server/creditService.ts';
import {
  formatGeminiError,
  generateContentResilient,
  isGeminiConfigured,
  PRIMARY_GEMINI_MODEL,
} from '../../../../../server/geminiService.ts';
import { fetchNepalWeather, isWithinNepalBounds } from '../../../../../server/weatherService.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const assistantTools: FunctionDeclaration[] = [
  {
    name: 'search_destinations',
    description: 'Search and filter curated Nepal destinations by mood keyword, region, or budget tier.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING },
        region: { type: Type.STRING },
        budgetTier: { type: Type.STRING },
      },
    },
  },
  {
    name: 'get_destination_details',
    description: 'Get full authoritative details for one Nepal destination slug.',
    parameters: {
      type: Type.OBJECT,
      properties: { slug: { type: Type.STRING } },
      required: ['slug'],
    },
  },
  {
    name: 'search_businesses',
    description: 'Search verified local hotels, restaurants, trekking agencies, guides, and transport.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        destinationSlug: { type: Type.STRING },
        category: { type: Type.STRING },
      },
    },
  },
  {
    name: 'calculate_budget',
    description: 'Calculate transparent Budget / Mid-range / Premium cost breakdown in NPR.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        destinationSlugs: { type: Type.ARRAY, items: { type: Type.STRING } },
        days: { type: Type.INTEGER },
        travelers: { type: Type.INTEGER },
        includeGuide: { type: Type.BOOLEAN },
      },
      required: ['destinationSlugs', 'days', 'travelers'],
    },
  },
  {
    name: 'calculate_travel_duration',
    description: 'Estimate realistic overland drive hours and flight duration between two Nepal points.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        from: { type: Type.STRING },
        to: { type: Type.STRING },
      },
      required: ['from', 'to'],
    },
  },
  {
    name: 'get_weather',
    description: 'Fetch live 7-day Open-Meteo weather forecast for coordinates inside Nepal (lat 26..31, lng 80..89).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        lat: { type: Type.NUMBER },
        lng: { type: Type.NUMBER },
      },
      required: ['lat', 'lng'],
    },
  },
  {
    name: 'get_road_reports',
    description: 'Read active road, trail, or condition reports for a Nepal destination slug.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        targetSlug: { type: Type.STRING },
      },
    },
  },
  {
    name: 'propose_itinerary_update',
    description: 'Format a structured non-destructive suggestion for the traveler to review in Trip Planner.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        summary: { type: Type.STRING },
        suggestedSlugs: { type: Type.ARRAY, items: { type: Type.STRING } },
        suggestedDays: { type: Type.INTEGER },
      },
      required: ['summary'],
    },
  },
];

async function executeAssistantTool(name: string, args: Record<string, unknown>) {
  switch (name) {
    case 'search_destinations': {
      const res = searchAndRankDestinations(SEED_DESTINATIONS, {
        query: typeof args.query === 'string' ? args.query : undefined,
        region: typeof args.region === 'string' ? args.region : undefined,
        budgetTier:
          args.budgetTier === 'budget' ||
          args.budgetTier === 'mid-range' ||
          args.budgetTier === 'luxury'
            ? args.budgetTier
            : undefined,
      }).slice(0, 5);
      return res.map((r) => ({
        slug: r.destination.slug,
        name: r.destination.name,
        region: r.destination.region,
        elevationM: r.destination.elevationM,
        budgetTier: r.destination.budgetTier,
        minDailyNpr: r.destination.minDailyNpr,
        maxDailyNpr: r.destination.maxDailyNpr,
        reasons: r.matchReasons,
      }));
    }
    case 'get_destination_details': {
      const d = SEED_DESTINATIONS.find((x) => x.slug === String(args.slug || '').toLowerCase());
      return d ?? { error: 'Destination slug not found.' };
    }
    case 'search_businesses': {
      const slug = typeof args.destinationSlug === 'string' ? args.destinationSlug.toLowerCase() : '';
      const cat = typeof args.category === 'string' ? args.category.toLowerCase() : '';
      return SEED_BUSINESSES.filter(
        (b) =>
          b.isVerified &&
          (!slug || b.destinationSlug === slug) &&
          (!cat || b.category.toLowerCase().includes(cat))
      ).map((b) => ({
        name: b.name,
        category: b.category,
        destinationSlug: b.destinationSlug,
        priceRange: b.priceRange,
        minPriceNpr: b.minPriceNpr,
        maxPriceNpr: b.maxPriceNpr,
        contactPhone: b.contactPhone,
        bookingInstructions: b.bookingInstructions,
      }));
    }
    case 'calculate_budget': {
      const slugs = Array.isArray(args.destinationSlugs)
        ? args.destinationSlugs.map(String)
        : ['pokhara-phewa-lake'];
      return calculateTransparentCostEstimate({
        destinationSlugs: slugs,
        days: Number(args.days) || 4,
        travelers: Number(args.travelers) || 2,
        includeGuide: Boolean(args.includeGuide),
      });
    }
    case 'calculate_travel_duration':
      return estimateIntercityTravelHours(
        String(args.from || 'kathmandu'),
        String(args.to || 'pokhara-phewa-lake')
      );
    case 'get_weather': {
      const lat = Number(args.lat);
      const lng = Number(args.lng);
      if (!isWithinNepalBounds(lat, lng)) {
        return { error: 'Coordinates outside Nepal (lat 26-31, lng 80-89).' };
      }
      try {
        return await fetchNepalWeather(lat, lng);
      } catch (err) {
        return { error: err instanceof Error ? err.message : 'Weather unavailable.' };
      }
    }
    case 'get_road_reports': {
      const slug = typeof args.targetSlug === 'string' ? args.targetSlug.toLowerCase() : '';
      return SEED_REPORTS.filter(
        (r) => (r.status === 'open' || r.status === 'verified') && (!slug || r.targetSlug === slug)
      );
    }
    case 'propose_itinerary_update':
      return {
        status: 'proposal_staged_for_user_review',
        note: 'Always remind the traveler to approve changes manually inside the Trip Planner.',
        proposal: args,
      };
    default:
      return { error: `Unknown tool: ${name}` };
  }
}

const ChatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1).max(6000),
});

const AssistantSchema = z.object({
  messages: z.array(ChatMessageSchema).min(1).max(24),
  priorityRouting: z.boolean().optional(),
  customPersonaNote: z.string().max(600).optional(),
  profile: z.record(z.string(), z.unknown()).optional(),
  activeTrip: z.record(z.string(), z.unknown()).optional(),
});

export async function POST(req: Request) {
  const limited = checkAiRateLimit(req);
  if (limited) return limited;

  const body = await parseJsonBody(req);
  if (!body.ok) return body.response;

  const parsed = AssistantSchema.safeParse(body.data ?? {});
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid assistant payload.' }, { status: 400 });
  }

  const gateRes = await checkAiCreditGate(req, {
    cost: CREDIT_COSTS.standard,
    featureName: 'Gemini AI Assistant',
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

  const d = parsed.data;
  const reportsSummary = SEED_REPORTS.map(
    (r) => `- [${r.confidence}] ${r.locationName} (${r.targetSlug}): ${r.description}`
  ).join('\n');

  const systemInstruction = buildAssistantSystemPrompt({
    catalog: SEED_DESTINATIONS,
    profile: d.profile as Record<string, unknown> | undefined,
    activeTrip: d.activeTrip as Record<string, unknown> | undefined,
    customPersonaNote: gateRes.gate.isPro ? d.customPersonaNote : undefined,
    activeReportsSummary: reportsSummary,
  });

  const contents: Content[] = d.messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  try {
    const usePriority = Boolean(d.priorityRouting && gateRes.gate.isPro);
    let finalText = '';
    let modelUsed = PRIMARY_GEMINI_MODEL;
    const toolsUsed: string[] = [];

    for (let round = 0; round < 3; round++) {
      const result = await generateContentResilient(
        {
          contents,
          config: {
            systemInstruction,
            tools: [{ functionDeclarations: assistantTools }],
          },
        },
        { priorityRouting: usePriority }
      );
      modelUsed = result.modelUsed;
      const calls = result.response.functionCalls;
      const candidateContent = result.response.candidates?.[0]?.content;

      if (!calls || calls.length === 0 || !candidateContent) {
        finalText = (result.response.text || '').trim();
        break;
      }

      contents.push(candidateContent);
      const responseParts = [];
      for (const call of calls) {
        const toolName = call.name || '';
        toolsUsed.push(toolName);
        const output = await executeAssistantTool(
          toolName,
          (call.args as Record<string, unknown>) || {}
        );
        responseParts.push({
          functionResponse: {
            id: call.id,
            name: toolName,
            response: { result: output },
          },
        });
      }
      contents.push({ role: 'user', parts: responseParts });
    }

    if (!finalText) {
      const wrapUp = await generateContentResilient(
        { contents, config: { systemInstruction } },
        { priorityRouting: usePriority }
      );
      finalText = (wrapUp.response.text || '').trim();
    }

    const credits = await gateRes.gate.commit();
    return NextResponse.json({
      reply: finalText,
      providerUsed: 'gemini',
      modelUsed,
      toolsUsed,
      referencedSlugs: extractReferencedSlugs(finalText),
      credits,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    return NextResponse.json({ error: formatted.message }, { status: formatted.status });
  }
}
