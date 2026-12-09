import { GoogleGenAI, ThinkingLevel, type GenerateContentParameters } from '@google/genai';

export const PRIMARY_GEMINI_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_GEMINI_MODEL = 'gemini-3.1-flash-lite';

let clientInstance: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  if (!clientInstance) {
    clientInstance = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return clientInstance;
}

export function isGeminiConfigured(): boolean {
  return getGeminiClient() !== null;
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status;
  return (
    status === 429 ||
    status === 503 ||
    status === 500 ||
    /\b(429|503|500|UNAVAILABLE|RESOURCE_EXHAUSTED|overloaded|timeout)\b/i.test(msg)
  );
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Aborted'));
      return;
    }
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new Error('Aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export function selectThinkingLevel(priorityRouting: boolean): ThinkingLevel {
  return priorityRouting ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW;
}

/**
 * Resilient Gemini generateContent wrapper with exponential backoff for transient
 * 429/503 load and automatic fallback to `gemini-3.1-flash-lite`.
 */
export async function generateContentResilient(
  params: Omit<GenerateContentParameters, 'model'>,
  options: { priorityRouting?: boolean; signal?: AbortSignal } = {}
) {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('Cloud AI is not configured on this server (GEMINI_API_KEY missing).');
  }

  const models = [PRIMARY_GEMINI_MODEL, FALLBACK_GEMINI_MODEL];
  let lastError: unknown = null;

  for (const model of models) {
    const thinkingLevel =
      model === PRIMARY_GEMINI_MODEL
        ? selectThinkingLevel(Boolean(options.priorityRouting))
        : ThinkingLevel.LOW;

    for (let attempt = 0; attempt < 2; attempt++) {
      if (options.signal?.aborted) {
        throw new Error('Request aborted');
      }
      try {
        const response = await ai.models.generateContent({
          ...params,
          model,
          config: {
            ...params.config,
            thinkingConfig: { thinkingLevel },
          },
        });
        return { response, modelUsed: model };
      } catch (err) {
        lastError = err;
        if (!isTransientError(err)) {
          // If primary model returned 404/400, try fallback model once
          break;
        }
        if (attempt === 0) {
          await sleep(600 * (attempt + 1), options.signal);
        }
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Cloud AI request failed after retries.');
}

/**
 * Resilient streaming wrapper returning async iterable of chunks and selected model name.
 */
export async function generateContentStreamResilient(
  params: Omit<GenerateContentParameters, 'model'>,
  options: { priorityRouting?: boolean; signal?: AbortSignal } = {}
) {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('Cloud AI is not configured on this server (GEMINI_API_KEY missing).');
  }

  const models = [PRIMARY_GEMINI_MODEL, FALLBACK_GEMINI_MODEL];
  let lastError: unknown = null;

  for (const model of models) {
    const thinkingLevel =
      model === PRIMARY_GEMINI_MODEL
        ? selectThinkingLevel(Boolean(options.priorityRouting))
        : ThinkingLevel.LOW;

    for (let attempt = 0; attempt < 2; attempt++) {
      if (options.signal?.aborted) {
        throw new Error('Request aborted');
      }
      try {
        const stream = await ai.models.generateContentStream({
          ...params,
          model,
          config: {
            ...params.config,
            thinkingConfig: { thinkingLevel },
          },
        });
        return { stream, modelUsed: model };
      } catch (err) {
        lastError = err;
        if (!isTransientError(err)) break;
        if (attempt === 0) {
          await sleep(500, options.signal);
        }
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Cloud AI streaming request failed.');
}
