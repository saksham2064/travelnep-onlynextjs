import { NextResponse } from 'next/server';
import { ContactRequestInputSchema } from '../../../../lib/communityPersistence.ts';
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
import { createContactRequestInFirestore } from '../../../../server/storiesService.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export interface ContactHandlerDeps {
  checkIpRateLimit: (req: Request) => Promise<NextResponse | null>;
  checkUserRateLimit: (uid: string) => Promise<NextResponse | null>;
  tryGetUser: (req: Request) => Promise<VerifiedFirebaseUser | null>;
  createContactRequest: typeof createContactRequestInFirestore;
  checkDuplicate: (key: string) => boolean;
}

const defaultDeps: ContactHandlerDeps = {
  checkIpRateLimit: checkContactFeedbackRateLimit,
  checkUserRateLimit: checkUserContactFeedbackRateLimit,
  tryGetUser: async (req) => {
    const authHeader = req.headers.get('authorization');
    if (!authHeader) return null;
    return requireVerifiedBearerUser(req);
  },
  createContactRequest: createContactRequestInFirestore,
  checkDuplicate: (key) => isDuplicateSubmissionInCooldown(key, 120_000),
};

export async function handleContactPost(
  req: Request,
  overrides: Partial<ContactHandlerDeps> = {}
): Promise<NextResponse> {
  const deps: ContactHandlerDeps = { ...defaultDeps, ...overrides };

  const ipLimited = await deps.checkIpRateLimit(req);
  if (ipLimited) return ipLimited;

  const user = await deps.tryGetUser(req);
  if (user) {
    const userLimited = await deps.checkUserRateLimit(user.uid);
    if (userLimited) return userLimited;
  }

  const body = await parseJsonBody(req);
  if (!body.ok) return body.response;

  const parsed = ContactRequestInputSchema.safeParse(body.data);
  if (!parsed.success) {
    const msg = parsed.error.issues[0]?.message || 'Please check all required fields.';
    return NextResponse.json({ error: msg, code: 'VALIDATION_ERROR' }, { status: 400 });
  }

  // Honeypot field: reject automated bot submissions quietly
  if (parsed.data.website && parsed.data.website.trim().length > 0) {
    return NextResponse.json({ error: 'Submission rejected.', code: 'SPAM_REJECTED' }, { status: 400 });
  }

  const dedupKey = `cnt:${parsed.data.email.toLowerCase()}:${parsed.data.subject.toLowerCase().slice(0, 80)}`;
  if (deps.checkDuplicate(dedupKey)) {
    return NextResponse.json(
      { error: 'We already received this message moments ago. Please wait before sending again.', code: 'DUPLICATE_REQUEST' },
      { status: 429 }
    );
  }

  const saved = await deps.createContactRequest({
    name: parsed.data.name,
    email: parsed.data.email,
    subject: parsed.data.subject,
    message: parsed.data.message,
    userId: user?.uid,
    bearerToken: user?.rawToken,
  });

  if (!saved.ok) {
    return NextResponse.json(
      { error: 'Unable to submit your message right now. Please try again shortly.' },
      { status: saved.status }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      id: saved.id,
      message: 'Your inquiry has been recorded for review by the Nepal Companion team.',
    },
    { status: 201 }
  );
}

export async function POST(req: Request) {
  return handleContactPost(req);
}
