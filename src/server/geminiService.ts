import { GoogleGenAI, ThinkingLevel, type GenerateContentParameters } from '@google/genai';

export const PRIMARY_GEMINI_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_GEMINI_MODEL = 'gemini-3.1-flash-lite';

let clientInstance: GoogleGenAI | null = null;
let cachedApiKey: string | null = null;

export class GeminiServiceError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'GeminiServiceError';
    this.status = status;
  }
}

export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    clientInstance = null;
    cachedApiKey = null;
    return null;
  }
  if (!clientInstance || cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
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

function getHttpStatus(err: unknown): number | undefined {
  const status = (err as { status?: unknown })?.status;
  return typeof status === 'number' ? status : undefined;
}

function isAuthOrConfigError(err: unknown): boolean {
  if (
    err instanceof GeminiServiceError &&
    (err.status === 503 || err.status === 401 || err.status === 403)
  ) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  const status = getHttpStatus(err);
  return (
    status === 401 ||
    status === 403 ||
    /\b(API_KEY_INVALID|PERMISSION_DENIED|UNAUTHENTICATED|API key not valid)\b/i.test(msg)
  );
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status = getHttpStatus(err);
  return (
    status === 429 ||
    status === 503 ||
    status === 500 ||
    /\b(429|503|500|UNAVAILABLE|RESOURCE_EXHAUSTED|overloaded|timeout|rate limit)\b/i.test(msg)
  );
}

function containsSensitiveDetails(msg: string): boolean {
  return (
    /AIza[0-9A-Za-z_-]{10,}/.test(msg) ||
    /\b(bearer|authorization|api[_-]?key=|x-goog-api-key|secret|password|token=)\b/i.test(msg) ||
    /https?:\/\//i.test(msg) ||
    /[\r\n]/.test(msg)
  );
}

export function formatGeminiError(err: unknown): { status: number; message: string } {
  if (err instanceof GeminiServiceError) {
    return { status: err.status, message: err.message };
  }

  const msg = err instanceof Error ? err.message : String(err || '');
  const status = getHttpStatus(err);

  if (/\b(GEMINI_API_KEY missing|not configured)\b/i.test(msg)) {
    return {
      status: 503,
      message:
        'Travel Assistance is not configured on this server yet. Please set GEMINI_API_KEY to enable AI features.',
    };
  }

  if (
    status === 401 ||
    status === 403 ||
    /\b(API_KEY_INVALID|PERMISSION_DENIED|UNAUTHENTICATED|API key not valid)\b/i.test(msg)
  ) {
    return {
      status: 503,
      message:
        'Travel Assistance could not authenticate with the server configuration. Please verify the API key.',
    };
  }

  if (status === 429 || /\b(429|RESOURCE_EXHAUSTED|quota|rate limit)\b/i.test(msg)) {
    return {
      status: 429,
      message:
        'Travel Assistance is temporarily busy or rate-limited. Please wait a moment and try again.',
    };
  }

  if (
    status === 503 ||
    status === 500 ||
    /\b(503|500|UNAVAILABLE|overloaded|timeout)\b/i.test(msg)
  ) {
    return {
      status: 503,
      message: 'Travel Assistance is temporarily unavailable. Please try again in a few moments.',
    };
  }

  return {
    status: 502,
    message:
      msg && msg.length <= 200 && !containsSensitiveDetails(msg)
        ? msg
        : 'Travel Assistance request failed. Please try again.',
  };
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
    throw new GeminiServiceError(
      'Travel Assistance is not configured on this server yet. Please set GEMINI_API_KEY to enable AI features.',
      503
    );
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
        if (isAuthOrConfigError(err)) {
          const formatted = formatGeminiError(err);
          throw new GeminiServiceError(formatted.message, formatted.status);
        }
        if (!isTransientError(err)) {
          // If primary model returned 404/400, try fallback model once without extra retry
          break;
        }
        if (attempt === 0) {
          await sleep(600 * (attempt + 1), options.signal);
        }
      }
    }
  }

  const formatted = formatGeminiError(lastError);
  throw new GeminiServiceError(formatted.message, formatted.status);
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
    throw new GeminiServiceError(
      'Travel Assistance is not configured on this server yet. Please set GEMINI_API_KEY to enable AI features.',
      503
    );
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
        if (isAuthOrConfigError(err)) {
          const formatted = formatGeminiError(err);
          throw new GeminiServiceError(formatted.message, formatted.status);
        }
        if (!isTransientError(err)) break;
        if (attempt === 0) {
          await sleep(500, options.signal);
        }
      }
    }
  }

  const formatted = formatGeminiError(lastError);
  throw new GeminiServiceError(formatted.message, formatted.status);
}
