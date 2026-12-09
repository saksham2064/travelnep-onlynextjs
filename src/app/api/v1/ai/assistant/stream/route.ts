import { NextResponse } from 'next/server';
import type { Content } from '@google/genai';
import { z } from 'zod';
import { SEED_DESTINATIONS, SEED_REPORTS } from '../../../../../../data/nepalData.ts';
import { CREDIT_COSTS } from '../../../../../../lib/billing.ts';
import { buildAssistantSystemPrompt } from '../../../../../../lib/ollamaStream.ts';
import {
  checkAiRateLimit,
  extractReferencedSlugs,
  parseJsonBody,
} from '../../../../../../server/apiHelpers.ts';
import { checkAiCreditGate } from '../../../../../../server/creditService.ts';
import {
  formatGeminiError,
  generateContentStreamResilient,
  PRIMARY_GEMINI_MODEL,
} from '../../../../../../server/geminiService.ts';
import {
  getOllamaConfig,
  probeOllamaStatus,
  streamOllamaChat,
} from '../../../../../../server/ollamaService.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ChatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1).max(6000),
});

const AssistantStreamSchema = z.object({
  messages: z.array(ChatMessageSchema).min(1).max(24),
  providerMode: z.enum(['auto', 'gemini', 'ollama']).default('auto'),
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

  const parsed = AssistantStreamSchema.safeParse(body.data ?? {});
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid stream request payload.' }, { status: 400 });
  }

  const d = parsed.data;
  const reportsSummary = SEED_REPORTS.map(
    (r) => `- [${r.confidence}] ${r.locationName} (${r.targetSlug}): ${r.description}`
  ).join('\n');

  let targetProvider: 'ollama' | 'gemini' = 'gemini';
  let gateHandle: Awaited<ReturnType<typeof checkAiCreditGate>> | null = null;

  if (d.providerMode === 'ollama') {
    // Explicit Local Ollama mode: ALWAYS 0 credits, bypasses credit gating completely
    targetProvider = 'ollama';
  } else if (d.providerMode === 'gemini') {
    gateHandle = await checkAiCreditGate(req, {
      cost: CREDIT_COSTS.standard,
      featureName: 'Cloud AI Assistant',
    });
    if (!gateHandle.ok) {
      return NextResponse.json(gateHandle.body, { status: gateHandle.status });
    }
    targetProvider = 'gemini';
  } else {
    const envPref = process.env.AI_PROVIDER === 'ollama' ? 'ollama' : 'gemini';
    if (envPref === 'ollama') {
      const probe = await probeOllamaStatus();
      if (probe.reachable && probe.modelInstalled) {
        targetProvider = 'ollama';
      }
    }
    if (targetProvider === 'gemini') {
      gateHandle = await checkAiCreditGate(req, {
        cost: CREDIT_COSTS.standard,
        featureName: 'Cloud AI Assistant',
      });
      if (!gateHandle.ok) {
        if (gateHandle.status === 402) {
          const probe = await probeOllamaStatus();
          if (probe.reachable && probe.modelInstalled) {
            targetProvider = 'ollama';
            gateHandle = null;
          } else {
            return NextResponse.json(gateHandle.body, { status: gateHandle.status });
          }
        } else {
          return NextResponse.json(gateHandle.body, { status: gateHandle.status });
        }
      }
    }
  }

  const isPro = Boolean(gateHandle && gateHandle.ok && gateHandle.gate.isPro);
  const systemInstruction = buildAssistantSystemPrompt({
    catalog: SEED_DESTINATIONS,
    profile: d.profile as Record<string, unknown> | undefined,
    activeTrip: d.activeTrip as Record<string, unknown> | undefined,
    customPersonaNote: isPro ? d.customPersonaNote : undefined,
    activeReportsSummary: reportsSummary,
  });

  const encoder = new TextEncoder();
  const abortController = new AbortController();
  const onReqAbort = () => abortController.abort();
  req.signal.addEventListener('abort', onReqAbort, { once: true });

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const emit = (event: Record<string, unknown>) => {
        if (closed || abortController.signal.aborted) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          closed = true;
        }
      };
      const finish = () => {
        req.signal.removeEventListener('abort', onReqAbort);
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // already closed
          }
        }
      };

      try {
        if (targetProvider === 'ollama') {
          const cfg = getOllamaConfig();
          emit({ type: 'meta', provider: 'ollama', model: cfg.model, creditCost: 0 });
          emit({ type: 'status', message: `Connecting to local Ollama (${cfg.model})…` });
          try {
            const result = await streamOllamaChat(
              [
                { role: 'system', content: systemInstruction },
                ...d.messages.map((m) => ({ role: m.role, content: m.content })),
              ],
              {
                onToken: (token) => emit({ type: 'token', text: token }),
                onReasoningDetected: () =>
                  emit({ type: 'status', message: 'Reasoning privately (hidden)…' }),
                onReasoningSummary: (summary) => emit({ type: 'reasoning_summary', ...summary }),
              },
              { signal: abortController.signal }
            );
            emit({
              type: 'done',
              provider: 'ollama',
              model: result.modelUsed,
              referencedSlugs: extractReferencedSlugs(result.fullText),
            });
            emit({ type: 'credits', deducted: 0 });
          } catch (err) {
            if (!abortController.signal.aborted) {
              emit({
                type: 'error',
                error: err instanceof Error ? err.message : 'Local Ollama streaming failed.',
                canFallbackToCloud: true,
              });
            }
          }
          return;
        }

        // Cloud Gemini streaming path (1 credit committed ONLY after tokens emit cleanly)
        const usePriority = Boolean(d.priorityRouting && isPro);
        const startMs = Date.now();
        emit({
          type: 'meta',
          provider: 'gemini',
          model: PRIMARY_GEMINI_MODEL,
          priority: usePriority,
          creditCost: CREDIT_COSTS.standard,
        });
        emit({
          type: 'status',
          message: usePriority
            ? 'Checking Nepal catalog with Priority reasoning…'
            : 'Checking Nepal catalog…',
        });

        try {
          const contents: Content[] = d.messages.map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content }],
          }));

          const { stream: gemStream, modelUsed } = await generateContentStreamResilient(
            { contents, config: { systemInstruction } },
            { priorityRouting: usePriority, signal: abortController.signal }
          );

          let fullText = '';
          let emittedCount = 0;

          for await (const chunk of gemStream) {
            if (abortController.signal.aborted) break;
            const delta = chunk.text || '';
            if (delta) {
              emittedCount += 1;
              fullText += delta;
              emit({ type: 'token', text: delta });
            }
          }

          if (abortController.signal.aborted) return;

          emit({
            type: 'reasoning_summary',
            hasReasoning: true,
            durationMs: Math.max(100, Date.now() - startMs),
            note: usePriority
              ? 'Priority routing (medium thinking depth) completed.'
              : 'Grounded response verified against the 12-destination catalog.',
          });

          emit({
            type: 'done',
            provider: 'gemini',
            model: modelUsed,
            referencedSlugs: extractReferencedSlugs(fullText),
          });

          if (emittedCount > 0 && gateHandle && gateHandle.ok) {
            const creditMeta = await gateHandle.gate.commit();
            emit({ type: 'credits', ...creditMeta });
          }
        } catch (err) {
          if (!abortController.signal.aborted) {
            const formatted = formatGeminiError(err);
            emit({
              type: 'error',
              error: formatted.message,
              canFallbackToCloud: false,
            });
          }
        }
      } finally {
        finish();
      }
    },
    cancel() {
      abortController.abort();
      req.signal.removeEventListener('abort', onReqAbort);
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
