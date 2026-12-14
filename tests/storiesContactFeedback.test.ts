import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { handleContactPost } from '../src/app/api/v1/contact/route.ts';
import { handleFeedbackPost } from '../src/app/api/v1/feedback/route.ts';
import { handleStoryCommentPost } from '../src/app/api/v1/stories/[slug]/comments/route.ts';
import { SEED_STORIES } from '../src/data/seedStories.ts';
import {
  FEEDBACK_TYPES,
  sanitizePlainText,
  serializeJsonLdSafe,
  validateTravelStoryInput,
} from '../src/lib/communityPersistence.ts';
import {
  __resetDefaultRateLimitStoresForTest,
  __resetDuplicateCooldownForTest,
  createIpRateLimiter,
  createUidRateLimiter,
} from '../src/server/rateLimit.ts';
import { SEED_DESTINATIONS } from '../src/data/nepalData.ts';
import {
  createContactRequestInFirestore,
  createFeedbackInFirestore,
  createStoryCommentInFirestore,
  mergePublishedStories,
  parseStoryCommentFromFirestore,
  parseTravelStoryFromFirestore,
} from '../src/server/storiesService.ts';
import type { VerifiedFirebaseUser } from '../src/server/creditService.ts';

function makeUser(uid = 'user_traveler_1'): VerifiedFirebaseUser {
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    uid,
    email: `${uid}@example.com`,
    emailVerified: true,
    name: 'Aarav Shrestha',
    rawToken: `token-${uid}`,
    isBootstrapAdmin: false,
    authTime: nowSec - 10,
    iat: nowSec - 10,
  };
}

function makeJsonReq(url: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

test('SEED_STORIES includes the comprehensive Muktinath Temple travel guide with honest practical facts and safe local cover', () => {
  const muktinath = SEED_STORIES.find((s) => s.slug === 'muktinath-temple-travel-guide');
  assert.ok(muktinath, 'Muktinath Temple guide must be present in SEED_STORIES');
  assert.equal(muktinath.status, 'published');
  assert.equal(muktinath.coverImageUrl, '/images/dest_mustang_1796488634698.jpg');
  assert.ok(
    fs.existsSync(path.resolve(process.cwd(), 'public', 'images/dest_mustang_1796488634698.jpg')),
    'Muktinath cover image must exist in public/images/'
  );

  const headings = (muktinath.sections ?? []).map((sec) => sec.heading.toLowerCase());
  const requiredHeadings = [
    'introduction',
    'religious and cultural significance',
    'location and geographical context',
    'how to reach',
    'transport options',
    'best seasons',
    'what travelers should prepare',
    'nearby attractions',
    'accommodation and food',
    'altitude and general travel precautions',
    'suggested 4-day paced itinerary',
    'conclusion',
  ];
  for (const concept of requiredHeadings) {
    assert.ok(
      headings.some((h) => h.includes(concept)),
      `Muktinath guide missing section heading: ${concept}`
    );
  }
  const lowerBody = muktinath.bodyText.toLowerCase();
  for (const term of ['permits', 'windproof', 'etiquette', 'acclimatize']) {
    assert.ok(lowerBody.includes(term), `Muktinath bodyText missing key guidance term: ${term}`);
  }
  assert.ok((muktinath.faqs ?? []).length >= 3, 'Muktinath guide should include practical FAQs');
  assert.equal(validateTravelStoryInput(muktinath), null);
});

test('Travel Stories and comment parsers enforce publication status and moderation visibility', () => {
  const draftDoc = parseTravelStoryFromFirestore('draft-guide', {
    slug: 'draft-guide',
    title: 'Draft Route Overview',
    excerpt: 'Internal editorial draft still under verification.',
    category: 'Himalayan Routes',
    authorName: 'Editorial Team',
    publishedAt: '2026-12-01',
    status: 'draft',
    bodyText: 'Draft content that must not leak into public listings before publishing.',
  });
  assert.equal(draftDoc, null, 'Draft story must never be returned by public story parser');

  const pubDoc = parseTravelStoryFromFirestore('upper-dolpo-notes', {
    slug: 'upper-dolpo-notes',
    title: 'Upper Dolpo Trail Preparation',
    excerpt: 'Planning logistics, permits, and seasonal windows for Upper Dolpo.',
    coverImageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/dolpo.jpg',
    category: 'Himalayan Routes',
    authorName: 'Nepal Companion Editorial',
    publishedAt: '2026-12-10',
    status: 'published',
    bodyText:
      '## Overview\n\nUpper Dolpo sits in Karnali Province and requires restricted area permits through registered agencies.\n\n- Carry warm layers\n- Plan buffer days',
  });
  assert.ok(pubDoc);
  assert.equal(pubDoc.status, 'published');
  assert.ok((pubDoc.sections?.length ?? 0) >= 1);

  const merged = mergePublishedStories(SEED_STORIES, [pubDoc]);
  assert.ok(merged.some((s) => s.slug === 'muktinath-temple-travel-guide'));
  assert.ok(merged.some((s) => s.slug === 'upper-dolpo-notes'));

  assert.equal(
    parseStoryCommentFromFirestore('c1', {
      storySlug: 'muktinath-temple-travel-guide',
      authorId: 'u1',
      authorName: 'Sita',
      content: 'Hidden comment',
      moderationStatus: 'hidden',
    }),
    null
  );
  assert.equal(
    parseStoryCommentFromFirestore('c2', {
      storySlug: 'muktinath-temple-travel-guide',
      authorId: 'u1',
      authorName: 'Sita',
      content: 'Removed comment',
      moderationStatus: 'removed',
    }),
    null
  );
  const approved = parseStoryCommentFromFirestore('c3', {
    storySlug: 'muktinath-temple-travel-guide',
    authorId: 'u1',
    authorName: 'Sita',
    content: 'Great seasonal tips for Jomsom flights.',
    moderationStatus: 'approved',
  });
  assert.ok(approved);
  assert.equal(approved.moderationStatus, 'approved');
});

test('Public Travel Stories, Contact Us, and Feedback views never expose "Blog" labels or AI model/provider names', () => {
  const filesToCheck = [
    'src/components/Layout.tsx',
    'src/views/StoriesView.tsx',
    'src/views/StoryDetailView.tsx',
    'src/views/ContactView.tsx',
    'src/views/FeedbackView.tsx',
    'src/app/stories/page.tsx',
    'src/app/stories/[slug]/page.tsx',
    'src/app/contact/page.tsx',
    'src/app/feedback/page.tsx',
  ];
  for (const rel of filesToCheck) {
    const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf-8');
    assert.equal(
      /\bBlog Page\b|\bBlog\b/i.test(content),
      false,
      `Disallowed "Blog" label found in ${rel}`
    );
    assert.equal(
      /\bGemini\b|Google AI|gemini-\d/i.test(content),
      false,
      `Disallowed AI model/provider reference found in ${rel}`
    );
  }

  const escapedJsonLd = serializeJsonLdSafe({
    headline: 'Test </script><script>alert(1)</script>',
  });
  assert.equal(escapedJsonLd.includes('</script>'), false);
  assert.ok(escapedJsonLd.includes('\\u003c/script>'));

  const sanitized = sanitizePlainText('<script>alert(1)</script>Hello <b>Mustang</b>!', 200, false);
  assert.equal(sanitized, 'alert(1)Hello Mustang!');
});

test('Story comments API enforces verified auth, story publication, sanitization, duplicate protection, and rate limits', async () => {
  __resetDefaultRateLimitStoresForTest();
  __resetDuplicateCooldownForTest();

  // 1. Unauthenticated rejected (401)
  const unauthRes = await handleStoryCommentPost(
    makeJsonReq('https://example.com/api/v1/stories/muktinath-temple-travel-guide/comments', {
      content: 'Looking forward to visiting Muktinath.',
    }),
    'muktinath-temple-travel-guide',
    {
      checkIpRateLimit: () => Promise.resolve(null),
      requireUser: async () => null,
    }
  );
  assert.equal(unauthRes.status, 401);

  const user = makeUser('uid_commenter_1');

  // 2. Unpublished / missing story rejected (404)
  const missingStoryRes = await handleStoryCommentPost(
    makeJsonReq('https://example.com/api/v1/stories/nonexistent-story/comments', {
      content: 'Test comment for nonexistent guide.',
    }),
    'nonexistent-story',
    {
      checkIpRateLimit: () => Promise.resolve(null),
      checkUserRateLimit: () => Promise.resolve(null),
      requireUser: async () => user,
      isStoryPublished: async () => false,
    }
  );
  assert.equal(missingStoryRes.status, 404);

  // 3. Too-short / stripped HTML rejected (400)
  const shortRes = await handleStoryCommentPost(
    makeJsonReq('https://example.com/api/v1/stories/muktinath-temple-travel-guide/comments', {
      content: '<b>hi</b>',
    }),
    'muktinath-temple-travel-guide',
    {
      checkIpRateLimit: () => Promise.resolve(null),
      checkUserRateLimit: () => Promise.resolve(null),
      requireUser: async () => user,
      isStoryPublished: async () => true,
    }
  );
  assert.equal(shortRes.status, 400);

  // 4. Valid comment strips HTML tags and persists (201), duplicate replay returns 429
  let persistedContent = '';
  const okDeps = {
    checkIpRateLimit: () => Promise.resolve(null),
    checkUserRateLimit: () => Promise.resolve(null),
    requireUser: async () => user,
    isStoryPublished: async () => true,
    createComment: async (params: {
      storySlug: string;
      authorId: string;
      authorName: string;
      content: string;
      bearerToken: string;
    }) => {
      persistedContent = params.content;
      return {
        ok: true as const,
        comment: {
          id: 'cmt_test_1',
          storySlug: params.storySlug,
          authorId: params.authorId,
          authorName: params.authorName,
          content: params.content,
          moderationStatus: 'approved' as const,
          createdAt: new Date().toISOString(),
        },
      };
    },
  };

  const okRes = await handleStoryCommentPost(
    makeJsonReq('https://example.com/api/v1/stories/muktinath-temple-travel-guide/comments', {
      authorName: 'Aarav',
      content: '<script>x</script>Warm layers in Ranipauwa helped a lot in October!',
    }),
    'muktinath-temple-travel-guide',
    okDeps
  );
  assert.equal(okRes.status, 201);
  assert.equal(persistedContent, 'xWarm layers in Ranipauwa helped a lot in October!');

  const dupRes = await handleStoryCommentPost(
    makeJsonReq('https://example.com/api/v1/stories/muktinath-temple-travel-guide/comments', {
      authorName: 'Aarav',
      content: '<script>x</script>Warm layers in Ranipauwa helped a lot in October!',
    }),
    'muktinath-temple-travel-guide',
    okDeps
  );
  assert.equal(dupRes.status, 429);

  // 5. Rate limiter blocks rapid requests over limit
  const uidLimiter = createUidRateLimiter({ id: 'test-cmt-uid', maxRequests: 2, windowMs: 60_000 });
  const r1 = await handleStoryCommentPost(
    makeJsonReq('https://example.com/api/v1/stories/muktinath-temple-travel-guide/comments', {
      content: 'Unique comment one about Mustang weather.',
    }),
    'muktinath-temple-travel-guide',
    { ...okDeps, checkUserRateLimit: uidLimiter, checkDuplicate: () => false }
  );
  const r2 = await handleStoryCommentPost(
    makeJsonReq('https://example.com/api/v1/stories/muktinath-temple-travel-guide/comments', {
      content: 'Unique comment two about Mustang weather.',
    }),
    'muktinath-temple-travel-guide',
    { ...okDeps, checkUserRateLimit: uidLimiter, checkDuplicate: () => false }
  );
  const r3 = await handleStoryCommentPost(
    makeJsonReq('https://example.com/api/v1/stories/muktinath-temple-travel-guide/comments', {
      content: 'Unique comment three about Mustang weather.',
    }),
    'muktinath-temple-travel-guide',
    { ...okDeps, checkUserRateLimit: uidLimiter, checkDuplicate: () => false }
  );
  assert.equal(r1.status, 201);
  assert.equal(r2.status, 201);
  assert.equal(r3.status, 429);
});

test('Contact Us API validates inputs, rejects honeypot spam, strips HTML, enforces duplicates and rate limits', async () => {
  __resetDefaultRateLimitStoresForTest();
  __resetDuplicateCooldownForTest();

  const badEmailRes = await handleContactPost(
    makeJsonReq('https://example.com/api/v1/contact', {
      name: 'Maya',
      email: 'not-an-email',
      subject: 'Trip inquiry',
      message: 'Need help checking road season.',
    }),
    { checkIpRateLimit: () => Promise.resolve(null), tryGetUser: async () => null }
  );
  assert.equal(badEmailRes.status, 400);

  const botRes = await handleContactPost(
    makeJsonReq('https://example.com/api/v1/contact', {
      name: 'Spam Bot',
      email: 'bot@example.com',
      subject: 'Buy links',
      message: 'Automated promotional spam payload message.',
      website: 'https://spam.invalid',
    }),
    { checkIpRateLimit: () => Promise.resolve(null), tryGetUser: async () => null }
  );
  assert.equal(botRes.status, 400);

  let savedSubject = '';
  const okDeps = {
    checkIpRateLimit: () => Promise.resolve(null),
    checkUserRateLimit: () => Promise.resolve(null),
    tryGetUser: async () => null,
    createContactRequest: async (params: {
      name: string;
      email: string;
      subject: string;
      message: string;
    }) => {
      savedSubject = params.subject;
      return { ok: true as const, id: 'cnt_123', status: 'new' as const };
    },
  };

  const okRes = await handleContactPost(
    makeJsonReq('https://example.com/api/v1/contact', {
      name: 'Maya Gurung',
      email: 'maya@example.com',
      subject: '<b>Permits</b> question for Mustang',
      message: 'Hello team, could you clarify ACAP checkpoint timing in Pokhara?',
      website: '',
    }),
    okDeps
  );
  assert.equal(okRes.status, 201);
  assert.equal(savedSubject, 'Permits question for Mustang');

  const dupRes = await handleContactPost(
    makeJsonReq('https://example.com/api/v1/contact', {
      name: 'Maya Gurung',
      email: 'maya@example.com',
      subject: '<b>Permits</b> question for Mustang',
      message: 'Hello team, could you clarify ACAP checkpoint timing in Pokhara?',
      website: '',
    }),
    okDeps
  );
  assert.equal(dupRes.status, 429);

  const ipLimiter = createIpRateLimiter({ id: 'test-contact-ip', maxRequests: 1, windowMs: 60_000 });
  const c1 = await handleContactPost(
    makeJsonReq('https://example.com/api/v1/contact', {
      name: 'Nabin',
      email: 'nabin@example.com',
      subject: 'First subject',
      message: 'First valid contact inquiry message body.',
    }),
    { ...okDeps, checkIpRateLimit: ipLimiter, checkDuplicate: () => false }
  );
  const c2 = await handleContactPost(
    makeJsonReq('https://example.com/api/v1/contact', {
      name: 'Nabin',
      email: 'nabin@example.com',
      subject: 'Second subject',
      message: 'Second valid contact inquiry message body.',
    }),
    { ...okDeps, checkIpRateLimit: ipLimiter, checkDuplicate: () => false }
  );
  assert.equal(c1.status, 201);
  assert.equal(c2.status, 429);
});

test('Feedback API validates categories, optional email, honeypot, and rate limiting', async () => {
  __resetDefaultRateLimitStoresForTest();
  __resetDuplicateCooldownForTest();

  const badTypeRes = await handleFeedbackPost(
    makeJsonReq('https://example.com/api/v1/feedback', {
      feedbackType: 'Invalid Category',
      message: 'Please review the Jomsom access section.',
    }),
    { checkIpRateLimit: () => Promise.resolve(null), tryGetUser: async () => null }
  );
  assert.equal(badTypeRes.status, 400);

  const badOptEmailRes = await handleFeedbackPost(
    makeJsonReq('https://example.com/api/v1/feedback', {
      feedbackType: FEEDBACK_TYPES[2],
      message: 'Road section between Beni and Tatopani had recent construction.',
      email: 'bad-email',
    }),
    { checkIpRateLimit: () => Promise.resolve(null), tryGetUser: async () => null }
  );
  assert.equal(badOptEmailRes.status, 400);

  const botRes = await handleFeedbackPost(
    makeJsonReq('https://example.com/api/v1/feedback', {
      feedbackType: FEEDBACK_TYPES[0],
      message: 'Automated bot feedback submission attempt.',
      website: 'bot-filled',
    }),
    { checkIpRateLimit: () => Promise.resolve(null), tryGetUser: async () => null }
  );
  assert.equal(botRes.status, 400);

  const okRes = await handleFeedbackPost(
    makeJsonReq('https://example.com/api/v1/feedback', {
      feedbackType: 'Travel Information Correction',
      message: 'The Tatopani hot springs walk took us about 25 minutes from the road junction.',
      email: '',
      pageReference: '/stories/muktinath-temple-travel-guide',
      website: '',
    }),
    {
      checkIpRateLimit: () => Promise.resolve(null),
      tryGetUser: async () => null,
      createFeedback: async (params) => {
        assert.equal(params.feedbackType, 'Travel Information Correction');
        assert.equal(params.email, '');
        assert.equal(params.pageReference, '/stories/muktinath-temple-travel-guide');
        return { ok: true, id: 'fbk_123', status: 'New' };
      },
    }
  );
  assert.equal(okRes.status, 201);
});

test('Seed story destination links resolve to real destinations in SEED_DESTINATIONS and admin placeholder is valid', () => {
  for (const story of SEED_STORIES) {
    if (!story.destinationSlug) continue;
    const matched = SEED_DESTINATIONS.find((d) => d.slug === story.destinationSlug);
    assert.ok(
      matched,
      `Seed story "${story.slug}" references missing destinationSlug "${story.destinationSlug}"`
    );
  }

  const muktinathStory = SEED_STORIES.find((s) => s.slug === 'muktinath-temple-travel-guide');
  assert.ok(muktinathStory);
  assert.equal(muktinathStory.destinationSlug, 'muktinath-temple');
  const muktinathDest = SEED_DESTINATIONS.find((d) => d.slug === 'muktinath-temple');
  assert.ok(muktinathDest);
  assert.equal(muktinathStory.destinationName, muktinathDest.name);

  const adminViewSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/views/AdminConsoleView.tsx'),
    'utf-8'
  );
  assert.equal(adminViewSource.includes('placeholder="e.g. mustang"'), false);
  assert.ok(adminViewSource.includes('placeholder="e.g. muktinath-temple"'));
});

test('Client community views route creates exclusively through API endpoints and server Firestore REST writes match rule schemas', async () => {
  const clientCreateFiles = [
    'src/views/ContactView.tsx',
    'src/views/FeedbackView.tsx',
    'src/views/StoryDetailView.tsx',
  ];
  for (const rel of clientCreateFiles) {
    const src = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf-8');
    assert.equal(/\baddDoc\b|\bsetDoc\b/.test(src), false, `Unexpected direct Firestore write in ${rel}`);
  }

  const captured: Array<{
    url: string;
    headers: Record<string, string>;
    body: {
      writes: Array<{
        update: { name: string; fields: Record<string, { stringValue: string }> };
        updateTransforms: Array<{ fieldPath: string; setToServerValue: string }>;
        currentDocument: { exists: boolean };
      }>;
    };
  }> = [];

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    captured.push({
      url: String(input),
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: JSON.parse(String(init?.body ?? '{}')),
    });
    return new Response(JSON.stringify({ writeResults: [{}] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  // 1. Authenticated comment write uses bearer token, REQUEST_TIME, and approved status
  const cmtRes = await createStoryCommentInFirestore({
    storySlug: 'muktinath-temple-travel-guide',
    authorId: 'uid_cmt_1',
    authorName: 'Sita Gurung',
    content: 'Carry windproof layers for afternoon valley gusts.',
    bearerToken: 'id-token-cmt-1',
    fetchImpl: mockFetch,
  });
  assert.equal(cmtRes.ok, true);
  assert.ok(captured[0].url.endsWith(':commit') || captured[0].url.includes(':commit?key='));
  assert.equal(captured[0].headers.Authorization, 'Bearer id-token-cmt-1');
  const cmtWrite = captured[0].body.writes[0];
  assert.match(cmtWrite.update.name, /\/story_comments\/cmt_/);
  assert.equal(cmtWrite.update.fields.authorId.stringValue, 'uid_cmt_1');
  assert.equal(cmtWrite.update.fields.moderationStatus.stringValue, 'approved');
  assert.deepEqual(cmtWrite.currentDocument, { exists: false });
  assert.deepEqual(
    cmtWrite.updateTransforms.map((t) => `${t.fieldPath}:${t.setToServerValue}`),
    ['createdAt:REQUEST_TIME', 'updatedAt:REQUEST_TIME']
  );

  // 2. Anonymous contact request omits Authorization header and userId
  const anonCntRes = await createContactRequestInFirestore({
    name: 'Pemba Sherpa',
    email: 'pemba@example.com',
    subject: 'Jomsom flight schedule note',
    message: 'Checking morning departure buffer recommendations.',
    fetchImpl: mockFetch,
  });
  assert.equal(anonCntRes.ok, true);
  assert.equal(captured[1].headers.Authorization, undefined);
  assert.equal(captured[1].body.writes[0].update.fields.userId, undefined);
  assert.equal(captured[1].body.writes[0].update.fields.status.stringValue, 'new');
  assert.equal(captured[1].body.writes[0].update.fields.adminNotes.stringValue, '');

  // 3. Signed-in feedback submission includes Authorization and userId
  const authFbkRes = await createFeedbackInFirestore({
    feedbackType: 'Travel Information Correction',
    message: 'Ranipauwa stairway takes roughly 25 minutes at a steady pace.',
    email: 'traveler@example.com',
    pageReference: '/stories/muktinath-temple-travel-guide',
    userId: 'uid_fbk_1',
    bearerToken: 'id-token-fbk-1',
    fetchImpl: mockFetch,
  });
  assert.equal(authFbkRes.ok, true);
  assert.equal(captured[2].headers.Authorization, 'Bearer id-token-fbk-1');
  assert.equal(captured[2].body.writes[0].update.fields.userId.stringValue, 'uid_fbk_1');
  assert.equal(captured[2].body.writes[0].update.fields.status.stringValue, 'New');
  assert.equal(captured[2].body.writes[0].update.fields.adminNotes.stringValue, '');

  // 4. Firestore 403 rejection fails closed
  const deniedFetch = (async () =>
    new Response('PERMISSION_DENIED', { status: 403 })) as typeof fetch;
  const deniedRes = await createContactRequestInFirestore({
    name: 'Pemba Sherpa',
    email: 'pemba@example.com',
    subject: 'Denied test',
    message: 'Simulated permission denied response from Firestore.',
    fetchImpl: deniedFetch,
  });
  assert.equal(deniedRes.ok, false);
  if (!deniedRes.ok) {
    assert.equal(deniedRes.status, 403);
  }
});

