import { createThinkStripper } from '../lib/ollamaStream.ts';

export function getOllamaConfig() {
  const baseUrl = (process.env.OLLAMA_BASE_URL || 'http://localhost:11434')
    .trim()
    .replace(/\/+$/, '');
  const model = (process.env.OLLAMA_MODEL || 'qwen3:4b').trim();
  return { baseUrl, model };
}

export interface OllamaStatusResult {
  reachable: boolean;
  modelInstalled: boolean;
  model: string;
  baseUrl: string;
  availableModels: string[];
  error?: string;
}

/**
 * 3-second server-side probe of OLLAMA_BASE_URL/api/tags.
 */
export async function probeOllamaStatus(
  fetchImpl: typeof fetch = fetch,
  overrideConfig?: { baseUrl: string; model: string }
): Promise<OllamaStatusResult> {
  const { baseUrl, model } = overrideConfig ?? getOllamaConfig();
  try {
    const res = await fetchImpl(`${baseUrl}/api/tags`, {
      method: 'GET',
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) {
      return {
        reachable: false,
        modelInstalled: false,
        model,
        baseUrl,
        availableModels: [],
        error: `Ollama responded with HTTP ${res.status}`,
      };
    }
    const json = (await res.json()) as { models?: Array<{ name?: string; model?: string }> };
    const names = (json.models ?? [])
      .map((m) => (m.name || m.model || '').trim())
      .filter(Boolean);
    const targetBase = model.toLowerCase();
    const installed = names.some((n) => {
      const nl = n.toLowerCase();
      return nl === targetBase || nl.startsWith(`${targetBase}:`) || nl.split(':')[0] === targetBase;
    });

    return {
      reachable: true,
      modelInstalled: installed,
      model,
      baseUrl,
      availableModels: names.slice(0, 20),
      error: installed ? undefined : `Model "${model}" is not pulled in Ollama yet.`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Connection failed';
    return {
      reachable: false,
      modelInstalled: false,
      model,
      baseUrl,
      availableModels: [],
      error: `Local Ollama unreachable (${msg})`,
    };
  }
}

export interface OllamaChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface OllamaStreamCallbacks {
  onToken: (token: string) => void;
  onReasoningDetected?: () => void;
  onReasoningSummary?: (summary: { hasReasoning: boolean; durationMs: number; note: string }) => void;
}

/**
 * Streams chat completions from local Ollama `/api/chat`, stripping `<think>...</think>`
 * blocks safely across chunk boundaries and respecting AbortSignal immediately.
 */
export async function streamOllamaChat(
  messages: OllamaChatMessage[],
  callbacks: OllamaStreamCallbacks,
  options: {
    signal?: AbortSignal;
    fetchImpl?: typeof fetch;
    overrideConfig?: { baseUrl: string; model: string };
  } = {}
): Promise<{ fullText: string; modelUsed: string; hasReasoning: boolean; durationMs: number }> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const { baseUrl, model } = options.overrideConfig ?? getOllamaConfig();

  let res: Response;
  try {
    res = await fetchImpl(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: true,
        messages,
      }),
      signal: options.signal,
    });
  } catch (err) {
    if (options.signal?.aborted) {
      const abortErr = new Error('Generation stopped by user.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    throw new Error(
      `Could not reach local Ollama at ${baseUrl}. Start Ollama locally or retry with Cloud AI.`
    );
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    if (res.status === 404 || /not found/i.test(detail)) {
      throw new Error(
        `Local Ollama model "${model}" was not found. Run "ollama pull ${model}" or retry with Cloud AI.`
      );
    }
    throw new Error(`Ollama returned HTTP ${res.status}: ${detail.slice(0, 160)}`);
  }

  if (!res.body) {
    throw new Error('Ollama returned an empty response body.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const stripper = createThinkStripper();
  let lineBuffer = '';
  let fullText = '';
  let notifiedReasoning = false;

  try {
    while (true) {
      if (options.signal?.aborted) {
        await reader.cancel().catch(() => {});
        const abortErr = new Error('Generation stopped by user.');
        abortErr.name = 'AbortError';
        throw abortErr;
      }

      const { value, done } = await reader.read();
      if (done) break;
      lineBuffer += decoder.decode(value, { stream: true });

      const lines = lineBuffer.split('\n');
      lineBuffer = lines.pop() ?? '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;
        let parsed: {
          message?: { content?: string; thinking?: string };
          response?: string;
          error?: string;
          done?: boolean;
        };
        try {
          parsed = JSON.parse(line);
        } catch {
          continue;
        }
        if (parsed.error) {
          throw new Error(parsed.error);
        }
        if (parsed.message?.thinking && !notifiedReasoning) {
          notifiedReasoning = true;
          callbacks.onReasoningDetected?.();
        }
        const rawDelta = parsed.message?.content ?? parsed.response ?? '';
        if (rawDelta) {
          const { visible, hasReasoning } = stripper.push(rawDelta);
          if (hasReasoning && !notifiedReasoning) {
            notifiedReasoning = true;
            callbacks.onReasoningDetected?.();
          }
          if (visible) {
            fullText += visible;
            callbacks.onToken(visible);
          }
        }
      }
    }

    // Handle trailing partial line
    const finalLine = lineBuffer.trim();
    if (finalLine) {
      try {
        const parsed = JSON.parse(finalLine) as { message?: { content?: string }; response?: string };
        const rawDelta = parsed.message?.content ?? parsed.response ?? '';
        if (rawDelta) {
          const { visible } = stripper.push(rawDelta);
          if (visible) {
            fullText += visible;
            callbacks.onToken(visible);
          }
        }
      } catch {
        // ignore incomplete trailing JSON
      }
    }

    const flushed = stripper.flush();
    if (flushed.visible) {
      fullText += flushed.visible;
      callbacks.onToken(flushed.visible);
    }

    const hasReasoning = flushed.hasReasoning || notifiedReasoning;
    callbacks.onReasoningSummary?.({
      hasReasoning,
      durationMs: flushed.durationMs,
      note: hasReasoning
        ? 'Internal reasoning completed privately and hidden for clarity.'
        : 'Direct grounded response generated locally.',
    });

    return {
      fullText,
      modelUsed: model,
      hasReasoning,
      durationMs: flushed.durationMs,
    };
  } finally {
    reader.releaseLock();
  }
}
