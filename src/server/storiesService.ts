import crypto from 'node:crypto';
import { SEED_STORIES } from '../data/seedStories.ts';
import {
  estimateReadingTimeLabel,
  isValidStorySlug,
  normalizeStorySlug,
  parseStoryBodyToSections,
  sanitizePlainText,
} from '../lib/communityPersistence.ts';
import { safeImageUrl } from '../data/nepalData.ts';
import { firestoreBaseUrl, getFirebaseProjectMeta } from './creditService.ts';
import { parseFirestoreDocumentFields } from './liveCatalogService.ts';
import type {
  ContactRequestStatus,
  FeedbackStatus,
  FeedbackType,
  StoryComment,
  TravelStory,
} from '../types/index.ts';

interface FirestoreRestDoc {
  name?: string;
  fields?: Record<string, Record<string, unknown>>;
}

function genServerDocId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

export function parseTravelStoryFromFirestore(
  id: string,
  data: Record<string, unknown>
): TravelStory | null {
  if (data.status !== 'published') return null;
  const slug = normalizeStorySlug(typeof data.slug === 'string' ? data.slug : id, '');
  if (!isValidStorySlug(slug)) return null;

  const title = typeof data.title === 'string' ? sanitizePlainText(data.title, 180, false) : '';
  const excerpt =
    typeof data.excerpt === 'string' ? sanitizePlainText(data.excerpt, 400, false) : '';
  const bodyText =
    typeof data.bodyText === 'string' ? sanitizePlainText(data.bodyText, 24000, true) : '';

  if (!title || !excerpt || !bodyText) return null;

  const rawImg = typeof data.coverImageUrl === 'string' ? data.coverImageUrl.trim() : '';
  const coverImageUrl = rawImg ? safeImageUrl(rawImg) ?? '' : '';

  return {
    id: slug,
    slug,
    title,
    excerpt,
    coverImageUrl,
    coverImagePublicId:
      typeof data.coverImagePublicId === 'string' ? data.coverImagePublicId : undefined,
    coverImageAlt:
      typeof data.coverImageAlt === 'string' && data.coverImageAlt.trim()
        ? sanitizePlainText(data.coverImageAlt, 200, false)
        : title,
    category:
      typeof data.category === 'string' && data.category.trim()
        ? sanitizePlainText(data.category, 80, false)
        : 'Destination Guide',
    destinationSlug:
      typeof data.destinationSlug === 'string' ? data.destinationSlug.trim().toLowerCase() : '',
    destinationName:
      typeof data.destinationName === 'string' ? sanitizePlainText(data.destinationName, 140, false) : '',
    authorName:
      typeof data.authorName === 'string' && data.authorName.trim()
        ? sanitizePlainText(data.authorName, 120, false)
        : 'Nepal Companion Editorial',
    readingTimeLabel:
      typeof data.readingTimeLabel === 'string' && data.readingTimeLabel.trim()
        ? sanitizePlainText(data.readingTimeLabel, 40, false)
        : estimateReadingTimeLabel(bodyText),
    publishedAt:
      typeof data.publishedAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.publishedAt)
        ? data.publishedAt
        : '2026-11-15',
    status: 'published',
    bodyText,
    sections: parseStoryBodyToSections(bodyText),
    verificationNotice:
      typeof data.verificationNotice === 'string'
        ? sanitizePlainText(data.verificationNotice, 400, false)
        : undefined,
    updatedAt: data.updatedAt,
    createdAt: data.createdAt,
  };
}

export function parseStoryCommentFromFirestore(
  id: string,
  data: Record<string, unknown>
): StoryComment | null {
  if (data.moderationStatus !== 'approved') return null;
  const docId = id || (typeof data.id === 'string' ? data.id : '');
  const storySlug =
    typeof data.storySlug === 'string' ? normalizeStorySlug(data.storySlug, '') : '';
  const authorId = typeof data.authorId === 'string' ? data.authorId.trim() : '';
  const authorName =
    typeof data.authorName === 'string' ? sanitizePlainText(data.authorName, 80, false) : '';
  const content =
    typeof data.content === 'string' ? sanitizePlainText(data.content, 1500, true) : '';

  if (!docId || !isValidStorySlug(storySlug) || !authorId || !authorName || !content) {
    return null;
  }

  return {
    id: docId,
    storySlug,
    authorId,
    authorName,
    content,
    moderationStatus: 'approved',
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

export function mergePublishedStories(
  seedStories: TravelStory[],
  fsStories: TravelStory[]
): TravelStory[] {
  const map = new Map<string, TravelStory>();
  for (const s of seedStories) {
    if (s.status === 'published') {
      map.set(s.slug, s);
    }
  }
  for (const fs of fsStories) {
    if (fs.status === 'published') {
      const base = map.get(fs.slug);
      map.set(fs.slug, base ? { ...base, ...fs, isSeed: base.isSeed } : fs);
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    b.publishedAt.localeCompare(a.publishedAt) || a.title.localeCompare(b.title)
  );
}

export async function loadPublishedStoriesServer(
  deps: { fetchImpl?: typeof fetch; timeoutMs?: number } = {}
): Promise<TravelStory[]> {
  const meta = getFirebaseProjectMeta();
  if (!meta.projectId) {
    return mergePublishedStories(SEED_STORIES, []);
  }

  const fetchImpl = deps.fetchImpl ?? fetch;
  const timeoutMs = deps.timeoutMs ?? 3500;
  const dbEnc = encodeURIComponent(meta.databaseId || '(default)');
  const apiKeySuffix = meta.apiKey ? `?key=${encodeURIComponent(meta.apiKey)}` : '';
  const runQueryUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(meta.projectId)}/databases/${dbEnc}/documents:runQuery${apiKeySuffix}`;

  try {
    const res = await fetchImpl(runQueryUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'stories' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'status' },
              op: 'EQUAL',
              value: { stringValue: 'published' },
            },
          },
          limit: 60,
        },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      return mergePublishedStories(SEED_STORIES, []);
    }

    const rows = (await res.json()) as Array<{ document?: FirestoreRestDoc }>;
    if (!Array.isArray(rows)) {
      return mergePublishedStories(SEED_STORIES, []);
    }

    const fsStories: TravelStory[] = [];
    for (const row of rows) {
      if (!row?.document) continue;
      const parsed = parseFirestoreDocumentFields(row.document as never);
      if (!parsed) continue;
      const story = parseTravelStoryFromFirestore(parsed.id, parsed.data);
      if (story) fsStories.push(story);
    }

    return mergePublishedStories(SEED_STORIES, fsStories);
  } catch {
    return mergePublishedStories(SEED_STORIES, []);
  }
}

export async function isPublishedStoryAvailableServer(
  slug: string,
  fetchImpl: typeof fetch = fetch
): Promise<boolean> {
  if (!isValidStorySlug(slug)) return false;
  if (SEED_STORIES.some((s) => s.slug === slug && s.status === 'published')) {
    return true;
  }
  const meta = getFirebaseProjectMeta();
  if (!meta.projectId) return false;
  const dbEnc = encodeURIComponent(meta.databaseId || '(default)');
  const apiKeySuffix = meta.apiKey ? `?key=${encodeURIComponent(meta.apiKey)}` : '';
  const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(meta.projectId)}/databases/${dbEnc}/documents/stories/${encodeURIComponent(slug)}${apiKeySuffix}`;

  try {
    const res = await fetchImpl(docUrl, {
      method: 'GET',
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return false;
    const raw = (await res.json()) as FirestoreRestDoc;
    const parsed = parseFirestoreDocumentFields(raw as never);
    return parsed?.data?.status === 'published';
  } catch {
    return false;
  }
}

export async function loadApprovedCommentsForStoryServer(
  storySlug: string,
  deps: { fetchImpl?: typeof fetch; timeoutMs?: number } = {}
): Promise<StoryComment[]> {
  if (!isValidStorySlug(storySlug)) return [];
  const meta = getFirebaseProjectMeta();
  if (!meta.projectId) return [];

  const fetchImpl = deps.fetchImpl ?? fetch;
  const timeoutMs = deps.timeoutMs ?? 3500;
  const dbEnc = encodeURIComponent(meta.databaseId || '(default)');
  const apiKeySuffix = meta.apiKey ? `?key=${encodeURIComponent(meta.apiKey)}` : '';
  const runQueryUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(meta.projectId)}/databases/${dbEnc}/documents:runQuery${apiKeySuffix}`;

  try {
    const res = await fetchImpl(runQueryUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'story_comments' }],
          where: {
            compositeFilter: {
              op: 'AND',
              filters: [
                {
                  fieldFilter: {
                    field: { fieldPath: 'storySlug' },
                    op: 'EQUAL',
                    value: { stringValue: storySlug },
                  },
                },
                {
                  fieldFilter: {
                    field: { fieldPath: 'moderationStatus' },
                    op: 'EQUAL',
                    value: { stringValue: 'approved' },
                  },
                },
              ],
            },
          },
          limit: 80,
        },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{ document?: FirestoreRestDoc }>;
    if (!Array.isArray(rows)) return [];

    const out: StoryComment[] = [];
    for (const row of rows) {
      if (!row?.document) continue;
      const parsed = parseFirestoreDocumentFields(row.document as never);
      if (!parsed) continue;
      const item = parseStoryCommentFromFirestore(parsed.id, parsed.data);
      if (item) out.push(item);
    }

    return out.sort((a, b) => {
      const at = typeof a.createdAt === 'string' ? Date.parse(a.createdAt) : 0;
      const bt = typeof b.createdAt === 'string' ? Date.parse(b.createdAt) : 0;
      return bt - at;
    });
  } catch {
    return [];
  }
}

async function commitSingleCreateWithServerTimestamps(options: {
  collectionId: string;
  docId: string;
  fields: Record<string, { stringValue: string }>;
  bearerToken?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: true; id: string } | { ok: false; status: number; error: string }> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const meta = getFirebaseProjectMeta();
  const baseUrl = firestoreBaseUrl();
  const dbPath = baseUrl.replace(/^https:\/\/firestore\.googleapis\.com\/v1\//, '');
  const docName = `${dbPath}/${options.collectionId}/${options.docId}`;
  const apiKeySuffix = meta.apiKey ? `?key=${encodeURIComponent(meta.apiKey)}` : '';
  const commitUrl = `${baseUrl}:commit${apiKeySuffix}`;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.bearerToken) {
    headers.Authorization = `Bearer ${options.bearerToken}`;
  }

  try {
    const res = await fetchImpl(commitUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: docName,
              fields: options.fields,
            },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
            currentDocument: { exists: false },
          },
        ],
      }),
      signal: AbortSignal.timeout(7000),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      return {
        ok: false,
        status: res.status === 403 ? 403 : 502,
        error: `Could not save record (${res.status}): ${detail.slice(0, 140)}`,
      };
    }

    return { ok: true, id: options.docId };
  } catch (err) {
    return {
      ok: false,
      status: 503,
      error: err instanceof Error ? err.message : 'Service temporarily unavailable.',
    };
  }
}

export async function createStoryCommentInFirestore(params: {
  storySlug: string;
  authorId: string;
  authorName: string;
  content: string;
  bearerToken: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: true; comment: StoryComment } | { ok: false; status: number; error: string }> {
  const docId = genServerDocId('cmt');
  const result = await commitSingleCreateWithServerTimestamps({
    collectionId: 'story_comments',
    docId,
    bearerToken: params.bearerToken,
    fetchImpl: params.fetchImpl,
    fields: {
      storySlug: { stringValue: params.storySlug },
      authorId: { stringValue: params.authorId },
      authorName: { stringValue: params.authorName },
      content: { stringValue: params.content },
      moderationStatus: { stringValue: 'approved' },
    },
  });

  if (!result.ok) return result;

  const nowIso = new Date().toISOString();
  return {
    ok: true,
    comment: {
      id: docId,
      storySlug: params.storySlug,
      authorId: params.authorId,
      authorName: params.authorName,
      content: params.content,
      moderationStatus: 'approved',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  };
}

export async function createContactRequestInFirestore(params: {
  name: string;
  email: string;
  subject: string;
  message: string;
  userId?: string;
  bearerToken?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: true; id: string; status: ContactRequestStatus } | { ok: false; status: number; error: string }> {
  const docId = genServerDocId('cnt');
  const fields: Record<string, { stringValue: string }> = {
    name: { stringValue: params.name },
    email: { stringValue: params.email },
    subject: { stringValue: params.subject },
    message: { stringValue: params.message },
    status: { stringValue: 'new' },
    adminNotes: { stringValue: '' },
  };
  if (params.userId && params.bearerToken) {
    fields.userId = { stringValue: params.userId };
  }

  const result = await commitSingleCreateWithServerTimestamps({
    collectionId: 'contact_requests',
    docId,
    bearerToken: params.userId && params.bearerToken ? params.bearerToken : undefined,
    fetchImpl: params.fetchImpl,
    fields,
  });

  if (!result.ok) return result;
  return { ok: true, id: docId, status: 'new' };
}

export async function createFeedbackInFirestore(params: {
  feedbackType: FeedbackType;
  message: string;
  email: string;
  pageReference: string;
  userId?: string;
  bearerToken?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: true; id: string; status: FeedbackStatus } | { ok: false; status: number; error: string }> {
  const docId = genServerDocId('fbk');
  const fields: Record<string, { stringValue: string }> = {
    feedbackType: { stringValue: params.feedbackType },
    message: { stringValue: params.message },
    email: { stringValue: params.email },
    pageReference: { stringValue: params.pageReference },
    status: { stringValue: 'New' },
    adminNotes: { stringValue: '' },
  };
  if (params.userId && params.bearerToken) {
    fields.userId = { stringValue: params.userId };
  }

  const result = await commitSingleCreateWithServerTimestamps({
    collectionId: 'feedback_submissions',
    docId,
    bearerToken: params.userId && params.bearerToken ? params.bearerToken : undefined,
    fetchImpl: params.fetchImpl,
    fields,
  });

  if (!result.ok) return result;
  return { ok: true, id: docId, status: 'New' };
}
