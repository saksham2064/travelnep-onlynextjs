import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAssistantSystemPrompt } from '../src/lib/assistantPrompt.ts';
import { SEED_DESTINATIONS } from '../src/data/nepalData.ts';
import {
  formatGeminiError,
  generateContentResilient,
  isGeminiConfigured,
  PRIMARY_GEMINI_MODEL,
} from '../src/server/geminiService.ts';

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

test('formatGeminiError maps missing key, rate limits, and auth errors cleanly', () => {
  const missing = formatGeminiError(new Error('GEMINI_API_KEY missing'));
  assert.equal(missing.status, 503);
  assert.match(missing.message, /GEMINI_API_KEY/);

  const rateLimited = formatGeminiError(Object.assign(new Error('quota'), { status: 429 }));
  assert.equal(rateLimited.status, 429);
  assert.match(rateLimited.message, /rate-limited|busy/i);

  const authFailed = formatGeminiError(Object.assign(new Error('API_KEY_INVALID'), { status: 403 }));
  assert.equal(authFailed.status, 503);
  assert.match(authFailed.message, /authenticate|API key/i);

  const leakyErr = formatGeminiError(
    new Error('Fetch failed at https://generativelanguage.googleapis.com/?key=AIzaSySecretLeak12345')
  );
  assert.equal(leakyErr.status, 502);
  assert.ok(!leakyErr.message.includes('AIzaSySecretLeak12345'));
  assert.ok(!leakyErr.message.includes('https://'));
});

test('generateContentResilient fails fast with 503 when GEMINI_API_KEY is missing', async () => {
  const prev = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = '';
  try {
    assert.equal(isGeminiConfigured(), false);
    assert.equal(PRIMARY_GEMINI_MODEL, 'gemini-4-hydrogen');
    await assert.rejects(
      () => generateContentResilient({ contents: 'Hello Nepal' }),
      (err: unknown) =>
        err instanceof Error &&
        (err as { status?: number }).status === 503 &&
        /not configured/i.test(err.message)
    );
  } finally {
    if (prev !== undefined) process.env.GEMINI_API_KEY = prev;
    else delete process.env.GEMINI_API_KEY;
  }
});
