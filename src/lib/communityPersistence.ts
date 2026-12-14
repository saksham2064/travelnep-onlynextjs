import { z } from 'zod';
import { safeImageUrl } from '../data/nepalData.ts';
import type {
  CommentModerationStatus,
  ContactRequestStatus,
  FeedbackStatus,
  FeedbackType,
  StoryFaqItem,
  StorySection,
  StoryStatus,
  TravelStory,
} from '../types/index.ts';

export const STORY_CATEGORIES = [
  'Sacred & Cultural Guides',
  'Himalayan Routes',
  'Planning & Preparation',
  'Regional Culture & Food',
] as const;

export const FEEDBACK_TYPES: readonly FeedbackType[] = [
  'Bug Report',
  'Feature Suggestion',
  'Travel Information Correction',
  'General Feedback',
] as const;

export const FEEDBACK_STATUSES: readonly FeedbackStatus[] = [
  'New',
  'Reviewing',
  'Resolved',
] as const;

export const CONTACT_STATUSES: readonly ContactRequestStatus[] = [
  'new',
  'reviewed',
  'archived',
] as const;

export const COMMENT_MODERATION_STATUSES: readonly CommentModerationStatus[] = [
  'approved',
  'hidden',
  'removed',
] as const;

/**
 * Strips ASCII control characters (preserving tabs/newlines), normalizes CRLF,
 * and removes raw HTML tag brackets so rendered plain text cannot interpret HTML.
 */
export function sanitizePlainText(raw: string, maxLen: number, preserveNewlines = true): string {
  if (typeof raw !== 'string') return '';
  let text = raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/<\/?[a-zA-Z][^>]*>/g, '');

  if (!preserveNewlines) {
    text = text.replace(/\s+/g, ' ');
  } else {
    text = text
      .split('\n')
      .map((line) => line.replace(/[ \t]+$/g, ''))
      .join('\n')
      .replace(/\n{3,}/g, '\n\n');
  }

  return text.trim().slice(0, maxLen);
}

export function normalizeStorySlug(rawSlug: string, fallbackTitle = ''): string {
  const source = (rawSlug || '').trim() || (fallbackTitle || '').trim();
  return source
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

export function isValidStorySlug(slug: string): boolean {
  return /^[a-z0-9-]{2,120}$/.test(slug);
}

export function resolveSiteBaseUrl(): string {
  const candidates = [process.env.APP_URL, process.env.NEXT_PUBLIC_APP_URL, process.env.VERCEL_URL];
  for (const raw of candidates) {
    const val = (raw || '').trim();
    if (!val) continue;
    const withProtocol = /^https?:\/\//i.test(val) ? val : `https://${val}`;
    try {
      const u = new URL(withProtocol);
      if (u.protocol === 'https:' || u.protocol === 'http:') {
        return u.origin;
      }
    } catch {
      // Try next candidate
    }
  }
  return 'http://localhost:3000';
}

export function parseStoryBodyToSections(rawBody: string): StorySection[] {
  const clean = sanitizePlainText(rawBody, 24000, true);
  if (!clean) return [];

  const lines = clean.split('\n');
  const sections: StorySection[] = [];
  let currentHeading = 'Overview';
  let currentParagraphLines: string[] = [];
  let currentBullets: string[] = [];
  let currentParagraphs: string[] = [];

  const flushParagraph = () => {
    if (currentParagraphLines.length > 0) {
      currentParagraphs.push(currentParagraphLines.join(' ').trim());
      currentParagraphLines = [];
    }
  };

  const flushSection = () => {
    flushParagraph();
    if (currentParagraphs.length === 0 && currentBullets.length === 0) return;
    const id =
      normalizeStorySlug(currentHeading) || `section-${sections.length + 1}`;
    sections.push({
      id: `${id}-${sections.length + 1}`,
      heading: currentHeading,
      paragraphs: currentParagraphs,
      ...(currentBullets.length > 0 ? { bullets: currentBullets } : {}),
    });
    currentParagraphs = [];
    currentBullets = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      continue;
    }

    const headingMatch = line.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      flushSection();
      currentHeading = headingMatch[1].trim().slice(0, 140) || 'Section';
      continue;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      flushParagraph();
      const bullet = bulletMatch[1].trim();
      if (bullet) currentBullets.push(bullet);
      continue;
    }

    currentParagraphLines.push(line);
  }

  flushSection();
  return sections;
}

export function formatSectionsToBodyText(
  sections?: StorySection[],
  faqs?: StoryFaqItem[]
): string {
  const blocks: string[] = [];
  for (const sec of sections ?? []) {
    blocks.push(`## ${sec.heading}`);
    for (const p of sec.paragraphs) {
      if (p.trim()) blocks.push(p.trim());
    }
    if (sec.bullets && sec.bullets.length > 0) {
      blocks.push(sec.bullets.map((b) => `- ${b}`).join('\n'));
    }
    if (sec.note && sec.note.trim()) {
      blocks.push(`Note: ${sec.note.trim()}`);
    }
  }
  if (faqs && faqs.length > 0) {
    blocks.push('## Frequently Asked Questions');
    for (const f of faqs) {
      blocks.push(`${f.question}\n${f.answer}`);
    }
  }
  return blocks.join('\n\n');
}

export function estimateReadingTimeLabel(bodyText: string): string {
  const words = bodyText.trim().split(/\s+/).filter(Boolean).length;
  const mins = Math.max(2, Math.ceil(words / 210));
  return `${mins} min read`;
}

export function validateTravelStoryInput(story: Partial<TravelStory>): string | null {
  const slug = normalizeStorySlug(story.slug || '', story.title || '');
  if (!isValidStorySlug(slug)) {
    return 'Story slug must be 2–120 lowercase letters, numbers, or hyphens.';
  }
  const title = sanitizePlainText(story.title || '', 180, false);
  if (title.length < 5 || title.length > 180) {
    return 'Title must be between 5 and 180 characters.';
  }
  const excerpt = sanitizePlainText(story.excerpt || '', 400, false);
  if (excerpt.length < 15 || excerpt.length > 400) {
    return 'Excerpt must be between 15 and 400 characters.';
  }
  const category = sanitizePlainText(story.category || '', 80, false);
  if (category.length < 2) {
    return 'Category is required.';
  }
  const rawImg = (story.coverImageUrl || '').trim();
  if (rawImg && !safeImageUrl(rawImg)) {
    return 'Cover image URL must use https://, http://, or a local /images/... asset.';
  }
  const publishedAt = (story.publishedAt || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(publishedAt)) {
    return 'Publication date must use YYYY-MM-DD format.';
  }
  const destSlug = (story.destinationSlug || '').trim().toLowerCase();
  if (destSlug && !isValidStorySlug(destSlug)) {
    return 'Linked destination slug must contain only lowercase letters, numbers, or hyphens.';
  }
  const body = sanitizePlainText(story.bodyText || '', 24000, true);
  if (body.length < 60) {
    return 'Article body must be at least 60 characters.';
  }
  if (story.status !== 'published' && story.status !== 'draft') {
    return 'Story status must be published or draft.';
  }
  return null;
}

export function serializeTravelStoryForFirestore(
  story: TravelStory,
  options: { createdAtValue?: unknown; updatedAtValue: unknown }
): Record<string, unknown> {
  const cleanSlug = normalizeStorySlug(story.slug, story.title);
  const title = sanitizePlainText(story.title, 180, false);
  const excerpt = sanitizePlainText(story.excerpt, 400, false);
  const rawImg = (story.coverImageUrl || '').trim().slice(0, 1000);
  const coverImageUrl = rawImg ? safeImageUrl(rawImg) ?? '' : '';
  const bodyText = sanitizePlainText(story.bodyText, 24000, true);
  const readingTimeLabel =
    sanitizePlainText(story.readingTimeLabel || '', 40, false) ||
    estimateReadingTimeLabel(bodyText);
  const status: StoryStatus = story.status === 'draft' ? 'draft' : 'published';

  const payload: Record<string, unknown> = {
    slug: cleanSlug,
    title,
    excerpt,
    coverImageUrl,
    coverImagePublicId: sanitizePlainText(story.coverImagePublicId || '', 300, false),
    coverImageAlt: sanitizePlainText(story.coverImageAlt || title, 200, false) || title,
    category: sanitizePlainText(story.category || 'Destination Guide', 80, false),
    destinationSlug: (story.destinationSlug || '').trim().toLowerCase().slice(0, 120),
    destinationName: sanitizePlainText(story.destinationName || '', 140, false),
    authorName: sanitizePlainText(story.authorName || 'Nepal Companion Editorial', 120, false) || 'Nepal Companion Editorial',
    readingTimeLabel,
    publishedAt: (story.publishedAt || new Date().toISOString().slice(0, 10)).trim().slice(0, 20),
    status,
    bodyText,
    verificationNotice: sanitizePlainText(
      story.verificationNotice ||
        'Travel conditions, permits, and local transport arrangements change seasonally. Verify current details before departure.',
      400,
      false
    ),
    updatedAt: options.updatedAtValue,
  };

  if (options.createdAtValue !== undefined) {
    payload.createdAt = options.createdAtValue;
  }

  return payload;
}

export const StoryCommentInputSchema = z.object({
  content: z
    .string()
    .transform((v) => sanitizePlainText(v, 1500, true))
    .refine((v) => v.length >= 3, 'Comment must be at least 3 characters.')
    .refine((v) => v.length <= 1500, 'Comment must be 1,500 characters or fewer.'),
  authorName: z
    .string()
    .optional()
    .transform((v) => sanitizePlainText(v || '', 80, false)),
});

export const ContactRequestInputSchema = z.object({
  name: z
    .string()
    .transform((v) => sanitizePlainText(v, 100, false))
    .refine((v) => v.length >= 2, 'Please enter your name (at least 2 characters).')
    .refine((v) => v.length <= 100, 'Name must be 100 characters or fewer.'),
  email: z
    .string()
    .trim()
    .max(200, 'Email must be 200 characters or fewer.')
    .email('Please provide a valid email address.'),
  subject: z
    .string()
    .transform((v) => sanitizePlainText(v, 150, false))
    .refine((v) => v.length >= 3, 'Subject must be at least 3 characters.')
    .refine((v) => v.length <= 150, 'Subject must be 150 characters or fewer.'),
  message: z
    .string()
    .transform((v) => sanitizePlainText(v, 3000, true))
    .refine((v) => v.length >= 10, 'Message must be at least 10 characters.')
    .refine((v) => v.length <= 3000, 'Message must be 3,000 characters or fewer.'),
  website: z.string().max(200).optional(),
});

export const FeedbackInputSchema = z.object({
  feedbackType: z.enum([
    'Bug Report',
    'Feature Suggestion',
    'Travel Information Correction',
    'General Feedback',
  ]),
  message: z
    .string()
    .transform((v) => sanitizePlainText(v, 3000, true))
    .refine((v) => v.length >= 10, 'Please describe your feedback in at least 10 characters.')
    .refine((v) => v.length <= 3000, 'Feedback message must be 3,000 characters or fewer.'),
  email: z
    .string()
    .trim()
    .max(200, 'Email must be 200 characters or fewer.')
    .optional()
    .transform((v) => v ?? '')
    .refine(
      (v) => v === '' || z.string().email().safeParse(v).success,
      'Please enter a valid email address or leave it blank.'
    ),
  pageReference: z
    .string()
    .optional()
    .transform((v) => sanitizePlainText(v || '', 200, false)),
  website: z.string().max(200).optional(),
});

export function serializeJsonLdSafe(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
