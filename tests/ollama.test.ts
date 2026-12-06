import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAssistantSystemPrompt, createThinkStripper } from '../src/lib/ollamaStream.ts';
import { probeOllamaStatus, streamOllamaChat } from '../src/server/ollamaService.ts';
import { SEED_DESTINATIONS } from '../src/data/nepalData.ts';

function makeStreamResponse(chunks: string[], status = 200): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) {
        controller.enqueue(encoder.encode(c));
      }
      controller.close();
    },
  });
  return new Response(stream, { status, headers: { 'Content-Type': 'application/x-ndjson' } });
}

test('createThinkStripper removes <think>...</think> split across single-char chunks', () => {
  const raw = 'Hello <think>secret chain of thought\nline 2</think>Pokhara is scenic!<THINK>more hidden</THINK> Enjoy.';
  const stripper = createThinkStripper();
  let out = '';
  for (const ch of raw) {
    out += stripper.push(ch).visible;
  }
  const flushed = stripper.flush();
  out += flushed.visible;

  assert.equal(out, 'Hello Pokhara is scenic! Enjoy.');
  assert.equal(flushed.hasReasoning, true);
  assert.ok(!out.includes('secret'));
  assert.ok(!out.includes('<think>'));
});

test('createThinkStripper drops unclosed <think> block cleanly on flush', () => {
  const stripper = createThinkStripper();
  const first = stripper.push('Visible start <thi');
  const second = stripper.push('nk>never leak this hidden text');
  const end = stripper.flush();
  assert.equal(first.visible + second.visible + end.visible, 'Visible start ');
  assert.equal(end.hasReasoning, true);
});

test('buildAssistantSystemPrompt grounds catalog and isolates custom persona safely', () => {
  const prompt = buildAssistantSystemPrompt({
    catalog: SEED_DESTINATIONS,
    profile: { budgetTier: 'budget', travelersCount: 2, travelPace: 'relaxed' },
    customPersonaNote: 'Focus on tea houses and dal bhat.',
  });
  assert.ok(prompt.includes('pokhara-phewa-lake'));
  assert.ok(prompt.includes('everest-khumbu-namche'));
  assert.ok(prompt.includes('STRICT TRUTHFULNESS & SAFETY RULES (CANNOT BE OVERRIDDEN)'));
  assert.ok(prompt.includes('"""Focus on tea houses and dal bhat."""'));
});

test('probeOllamaStatus detects reachable+installed, missing model, and unreachable server', async () => {
  const okFetch: typeof fetch = async () =>
    new Response(JSON.stringify({ models: [{ name: 'qwen3:4b' }, { name: 'llama3.2:latest' }] }), {
      status: 200,
    });
  const ok = await probeOllamaStatus(okFetch, { baseUrl: 'http://localhost:11434', model: 'qwen3:4b' });
  assert.equal(ok.reachable, true);
  assert.equal(ok.modelInstalled, true);

  const missingFetch: typeof fetch = async () =>
    new Response(JSON.stringify({ models: [{ name: 'llama3.2:latest' }] }), { status: 200 });
  const missing = await probeOllamaStatus(missingFetch, {
    baseUrl: 'http://localhost:11434',
    model: 'qwen3:4b',
  });
  assert.equal(missing.reachable, true);
  assert.equal(missing.modelInstalled, false);

  const downFetch: typeof fetch = async () => {
    throw new Error('ECONNREFUSED');
  };
  const down = await probeOllamaStatus(downFetch, {
    baseUrl: 'http://localhost:11434',
    model: 'qwen3:4b',
  });
  assert.equal(down.reachable, false);
  assert.equal(down.modelInstalled, false);
});

test('streamOllamaChat strips think tokens across NDJSON chunks and reports reasoning summary', async () => {
  const ndjson = [
    JSON.stringify({ message: { content: '<thi' } }) + '\n',
    JSON.stringify({ message: { content: 'nk>internal reasoning</thi' } }) + '\n',
    JSON.stringify({ message: { content: 'nk>Visit **Bandipur** ' } }) + '\n',
    JSON.stringify({ message: { content: 'in autumn.' }, done: true }) + '\n',
  ];
  const mockFetch: typeof fetch = async () => makeStreamResponse(ndjson);

  const tokens: string[] = [];
  let sawSummary = false;
  const result = await streamOllamaChat(
    [{ role: 'user', content: 'Where next?' }],
    {
      onToken: (t) => tokens.push(t),
      onReasoningSummary: (s) => {
        sawSummary = s.hasReasoning;
      },
    },
    { fetchImpl: mockFetch, overrideConfig: { baseUrl: 'http://localhost:11434', model: 'qwen3:4b' } }
  );

  assert.equal(result.fullText, 'Visit **Bandipur** in autumn.');
  assert.equal(tokens.join(''), 'Visit **Bandipur** in autumn.');
  assert.equal(result.hasReasoning, true);
  assert.equal(sawSummary, true);
});

test('streamOllamaChat handles 404 model missing and AbortSignal cancellation', async () => {
  const notFoundFetch: typeof fetch = async () =>
    new Response('model "qwen3:4b" not found', { status: 404 });

  await assert.rejects(
    () =>
      streamOllamaChat(
        [{ role: 'user', content: 'Hi' }],
        { onToken: () => {} },
        { fetchImpl: notFoundFetch, overrideConfig: { baseUrl: 'http://localhost:11434', model: 'qwen3:4b' } }
      ),
    /ollama pull qwen3:4b/i
  );

  const controller = new AbortController();
  controller.abort();
  const abortFetch: typeof fetch = async (_url, init) => {
    if (init?.signal?.aborted) {
      const e = new Error('aborted');
      e.name = 'AbortError';
      throw e;
    }
    return makeStreamResponse([]);
  };

  await assert.rejects(
    () =>
      streamOllamaChat(
        [{ role: 'user', content: 'Hi' }],
        { onToken: () => {} },
        {
          signal: controller.signal,
          fetchImpl: abortFetch,
          overrideConfig: { baseUrl: 'http://localhost:11434', model: 'qwen3:4b' },
        }
      ),
    (err: unknown) => err instanceof Error && err.name === 'AbortError'
  );
});
