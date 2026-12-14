import { NextResponse } from 'next/server';
import { FeedbackInputSchema } from '../../../../lib/communityPersistence.ts';
import {
  checkContactFeedbackRateLimit,
  checkUserContactFeedbackRateLimit,
  parseJsonBody,
} from '../../../../server/apiHelpers.ts';
import {
  requireVerifiedBearerUser,
  type VerifiedFirebaseUser,
} from '../../../../server/creditService.ts';
import { isDuplicateSubmissionInCooldown } from '../../../../server/rateLimit.ts';
import { createFeedbackInFirestore } from '../../../../server/storiesService.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export interface FeedbackHandlerDeps {
  checkIpRateLimit: (req: Request) => Promise<NextResponse | null>;
  checkUserRateLimit: (uid: string) => Promise<NextResponse | null>;
  tryGetUser: (req: Request) => Promise<VerifiedFirebaseUser | null>;
  createFeedback: typeof createFeedbackInFirestore;
  checkDuplicate: (key: string) => boolean;
}

const defaultDeps: FeedbackHandlerDeps = {
  checkIpRateLimit: checkContactFeedbackRateLimit,
  checkUserRateLimit: checkUserContactFeedbackRateLimit,
  tryGetUser: async (req) => {
    const authHeader = req.headers.get('authorization');
    if (!authHeader) return null;
    return requireVerifiedBearerUser(req);
  },
  createFeedback: createFeedbackInFirestore,
  checkDuplicate: (key) => isDuplicateSubmissionInCooldown(key, 120_000),
};

export async function handleFeedbackPost(
  req: Request,
  overrides: Partial<FeedbackHandlerDeps> = {}
): Promise<NextResponse> {
  const deps: FeedbackHandlerDeps = { ...defaultDeps, ...overrides };

  const ipLimited = await deps.checkIpRateLimit(req);
  if (ipLimited) return ipLimited;

  const user = await deps.tryGetUser(req);
  if (user) {
    const userLimited = await deps.checkUserRateLimit(user.uid);
    if (userLimited) return userLimited;
  }

  const body = await parseJsonBody(req);
  if (!body.ok) return body.response;

  const parsed = FeedbackInputSchema.safeParse(body.data);
  if (!parsed.success) {
    const msg = parsed.error.issues[0]?.message || 'Please check your feedback submission.';
    return NextResponse.json({ error: msg, code: 'VALIDATION_ERROR' }, { status: 400 });
  }

  if (parsed.data.website && parsed.data.website.trim().length > 0) {
    return NextResponse.json({ error: 'Submission rejected.', code: 'SPAM_REJECTED' }, { status: 400 });
  }

  const fingerprint = parsed.data.message.toLowerCase().replace(/\s+/g, ' ').slice(0, 120);
  const dedupKey = `fbk:${parsed.data.feedbackType}:${user?.uid || parsed.data.email || 'anon'}:${fingerprint}`;
  if (deps.checkDuplicate(dedupKey)) {
    return NextResponse.json(
      { error: 'This feedback was just submitted. Thank you for waiting a moment before sending another.', code: 'DUPLICATE_REQUEST' },
      { status: 429 }
    );
  }

  const saved = await deps.createFeedback({
    feedbackType: parsed.data.feedbackType,
    message: parsed.data.message,
    email: parsed.data.email,
    pageReference: parsed.data.pageReference,
    userId: user?.uid,
    bearerToken: user?.rawToken,
  });

  if (!saved.ok) {
    return NextResponse.json(
      { error: 'Unable to save feedback right now. Please try again shortly.' },
      { status: saved.status }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      id: saved.id,
      status: saved.status,
      message: 'Thank you — your feedback has been logged for the Nepal Companion team.',
    },
    { status: 201 }
  );
}

export async function POST(req: Request) {
  return handleFeedbackPost(req);
}
