import { NextResponse } from 'next/server';
import {
  isValidStorySlug,
  normalizeStorySlug,
  StoryCommentInputSchema,
} from '../../../../../../lib/communityPersistence.ts';
import {
  checkCommunityCommentRateLimit,
  checkUserCommunityCommentRateLimit,
  parseJsonBody,
} from '../../../../../../server/apiHelpers.ts';
import {
  requireVerifiedBearerUser,
  type VerifiedFirebaseUser,
} from '../../../../../../server/creditService.ts';
import { isDuplicateSubmissionInCooldown } from '../../../../../../server/rateLimit.ts';
import {
  createStoryCommentInFirestore,
  isPublishedStoryAvailableServer,
  loadApprovedCommentsForStoryServer,
} from '../../../../../../server/storiesService.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export interface StoryCommentsHandlerDeps {
  checkIpRateLimit: (req: Request) => Promise<NextResponse | null>;
  checkUserRateLimit: (uid: string) => Promise<NextResponse | null>;
  requireUser: (req: Request) => Promise<VerifiedFirebaseUser | null>;
  isStoryPublished: (slug: string) => Promise<boolean>;
  createComment: typeof createStoryCommentInFirestore;
  checkDuplicate: (key: string) => boolean;
}

const defaultDeps: StoryCommentsHandlerDeps = {
  checkIpRateLimit: checkCommunityCommentRateLimit,
  checkUserRateLimit: checkUserCommunityCommentRateLimit,
  requireUser: requireVerifiedBearerUser,
  isStoryPublished: (slug) => isPublishedStoryAvailableServer(slug),
  createComment: createStoryCommentInFirestore,
  checkDuplicate: (key) => isDuplicateSubmissionInCooldown(key, 90_000),
};

export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug: rawSlug } = await context.params;
  const slug = normalizeStorySlug(decodeURIComponent(rawSlug || ''));
  if (!isValidStorySlug(slug)) {
    return NextResponse.json({ error: 'Invalid story slug.' }, { status: 400 });
  }
  const comments = await loadApprovedCommentsForStoryServer(slug);
  return NextResponse.json({ comments });
}

export async function handleStoryCommentPost(
  req: Request,
  rawSlug: string,
  overrides: Partial<StoryCommentsHandlerDeps> = {}
): Promise<NextResponse> {
  const deps: StoryCommentsHandlerDeps = { ...defaultDeps, ...overrides };

  const ipLimited = await deps.checkIpRateLimit(req);
  if (ipLimited) return ipLimited;

  const user = await deps.requireUser(req);
  if (!user) {
    return NextResponse.json(
      { error: 'Please sign in with a verified Google account to post a comment.', code: 'AUTH_REQUIRED' },
      { status: 401 }
    );
  }

  const userLimited = await deps.checkUserRateLimit(user.uid);
  if (userLimited) return userLimited;

  const slug = normalizeStorySlug(decodeURIComponent(rawSlug || ''));
  if (!isValidStorySlug(slug)) {
    return NextResponse.json({ error: 'Invalid article slug.' }, { status: 400 });
  }

  const published = await deps.isStoryPublished(slug);
  if (!published) {
    return NextResponse.json({ error: 'This story is not available for comments.' }, { status: 404 });
  }

  const body = await parseJsonBody(req);
  if (!body.ok) return body.response;

  const parsed = StoryCommentInputSchema.safeParse(body.data);
  if (!parsed.success) {
    const firstMsg = parsed.error.issues[0]?.message || 'Please check your comment and try again.';
    return NextResponse.json({ error: firstMsg, code: 'VALIDATION_ERROR' }, { status: 400 });
  }

  const normalizedFingerprint = parsed.data.content.toLowerCase().replace(/\s+/g, ' ').slice(0, 160);
  const dedupKey = `cmt:${user.uid}:${slug}:${normalizedFingerprint}`;
  if (deps.checkDuplicate(dedupKey)) {
    return NextResponse.json(
      { error: 'You just posted that same comment. Please wait a moment before posting again.', code: 'DUPLICATE_REQUEST' },
      { status: 429 }
    );
  }

  const authorName =
    parsed.data.authorName ||
    user.name?.trim().slice(0, 80) ||
    user.email.split('@')[0]?.slice(0, 80) ||
    'Traveler';

  const saved = await deps.createComment({
    storySlug: slug,
    authorId: user.uid,
    authorName,
    content: parsed.data.content,
    bearerToken: user.rawToken,
  });

  if (!saved.ok) {
    return NextResponse.json(
      { error: 'Unable to publish your comment right now. Please try again shortly.' },
      { status: saved.status }
    );
  }

  return NextResponse.json({ ok: true, comment: saved.comment }, { status: 201 });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  return handleStoryCommentPost(req, slug);
}
