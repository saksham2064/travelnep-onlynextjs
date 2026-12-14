'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  MessageSquare,
  Send,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { useApp } from '../context/AppContext.tsx';
import { useWallet } from '../context/WalletContext.tsx';
import { formatNepalDateTime } from '../data/nepalData.ts';
import { parseStoryBodyToSections } from '../lib/communityPersistence.ts';
import { db } from '../lib/firebase.ts';
import { pickToneForClimate, SafeImage } from '../components/SafeImage.tsx';
import type { StoryComment, TravelStory } from '../types/index.ts';

interface StoryDetailViewProps {
  slug: string;
  initialStory?: TravelStory | null;
  initialComments?: StoryComment[];
}

function commentTimestampMs(raw: unknown): number {
  if (!raw) return 0;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof raw === 'object' && raw !== null && 'seconds' in raw) {
    const sec = (raw as { seconds?: number }).seconds;
    return typeof sec === 'number' ? sec * 1000 : 0;
  }
  return 0;
}

function formatCommentDate(raw: unknown): string {
  const ms = commentTimestampMs(raw);
  if (!ms) return 'Recently';
  return formatNepalDateTime(ms);
}

export const StoryDetailView: React.FC<StoryDetailViewProps> = ({
  slug,
  initialStory = null,
  initialComments = [],
}) => {
  const {
    stories: liveStories,
    user,
    authReady,
    profile,
    signInWithGoogle,
    deleteStoryComment,
    showToast,
  } = useApp();
  const { getAuthHeaders } = useWallet();

  const story = useMemo(() => {
    const fromLive = liveStories.find((s) => s.slug === slug);
    const chosen = fromLive || initialStory;
    if (!chosen || chosen.status !== 'published') return null;
    if (!chosen.sections || chosen.sections.length === 0) {
      return {
        ...chosen,
        sections: parseStoryBodyToSections(chosen.bodyText || ''),
      };
    }
    return chosen;
  }, [initialStory, liveStories, slug]);

  const [fsComments, setFsComments] = useState<StoryComment[]>(initialComments);
  const [commentsLoading, setCommentsLoading] = useState(false);

  const [commentAuthorName, setCommentAuthorName] = useState('');
  const [commentContent, setCommentContent] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [commentSuccess, setCommentSuccess] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const didPrefillAuthorRef = useRef(false);

  useEffect(() => {
    const preferred =
      profile?.displayName?.trim() || user?.displayName?.trim() || '';
    if (preferred && !didPrefillAuthorRef.current) {
      didPrefillAuthorRef.current = true;
      setCommentAuthorName((prev) => prev || preferred.slice(0, 80));
    }
  }, [profile?.displayName, user?.displayName]);

  useEffect(() => {
    if (!authReady || !slug) return;
    setCommentsLoading(true);
    const q = query(
      collection(db, 'story_comments'),
      where('storySlug', '==', slug),
      where('moderationStatus', '==', 'approved'),
      limit(80)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as StoryComment), id: d.id }))
          .filter((c) => c.moderationStatus === 'approved');
        list.sort((a, b) => commentTimestampMs(b.createdAt) - commentTimestampMs(a.createdAt));
        setFsComments(list);
        setCommentsLoading(false);
      },
      () => {
        setCommentsLoading(false);
      }
    );
    return unsub;
  }, [authReady, slug]);

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    setCommentError(null);
    setCommentSuccess(null);

    if (!user || !user.emailVerified) {
      setCommentError('Please sign in with a verified Google account to post a comment.');
      return;
    }

    const trimmedContent = commentContent.trim();
    if (trimmedContent.length < 3) {
      setCommentError('Please write at least 3 characters before posting.');
      return;
    }

    setCommentBusy(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/v1/stories/${encodeURIComponent(slug)}/comments`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          authorName: commentAuthorName.trim().slice(0, 80),
          content: trimmedContent,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        comment?: StoryComment;
      } | null;

      if (!res.ok || !json?.ok) {
        setCommentError(json?.error || 'Could not publish comment. Please try again.');
        return;
      }

      if (json.comment) {
        setFsComments((prev) => {
          if (prev.some((c) => c.id === json.comment!.id)) return prev;
          return [json.comment!, ...prev];
        });
      }
      setCommentContent('');
      setCommentSuccess('Your comment has been published.');
      showToast('Comment published.', 'success');
    } catch (err) {
      setCommentError(
        err instanceof Error ? err.message : 'Unable to post your comment right now.'
      );
    } finally {
      setCommentBusy(false);
    }
  };

  const handleDeleteOwnComment = async (commentId: string) => {
    setDeletingId(commentId);
    try {
      await deleteStoryComment(commentId);
      setFsComments((prev) => prev.filter((c) => c.id !== commentId));
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  if (!story) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-slate-900">Story not found</h1>
        <p className="text-sm text-slate-600">
          This Travel Story may have been unpublished or moved. Browse our published Nepal travel
          guides instead.
        </p>
        <div className="pt-2 flex items-center justify-center gap-3">
          <Link
            href="/stories"
            className="px-4 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg"
          >
            Back to Travel Stories
          </Link>
          <Link
            href="/explore"
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
          >
            Explore destinations
          </Link>
        </div>
      </div>
    );
  }

  const sections = story.sections ?? parseStoryBodyToSections(story.bodyText);

  return (
    <div className="max-w-[1040px] mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-10">
      {/* Top Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
        <Link
          href="/stories"
          className="inline-flex items-center gap-1.5 font-medium text-slate-700 hover:text-slate-900"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Travel Stories
        </Link>
        {story.destinationSlug && (
          <Link
            href={`/destinations/${encodeURIComponent(story.destinationSlug)}`}
            className="inline-flex items-center gap-1.5 font-medium text-teal-800 hover:text-teal-950"
          >
            <MapPin className="w-3.5 h-3.5" />
            Explore {story.destinationName || story.destinationSlug} guide
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>

      {/* Article Header */}
      <article className="space-y-8">
        <header className="space-y-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-600">
            <span className="font-semibold text-red-700">{story.category}</span>
            <span>·</span>
            <span className="inline-flex items-center gap-1 font-mono-num">
              <Calendar className="w-3.5 h-3.5" />
              {story.publishedAt}
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1 font-mono-num">
              <Clock className="w-3.5 h-3.5" />
              {story.readingTimeLabel}
            </span>
            <span>·</span>
            <span>By {story.authorName}</span>
          </div>

          <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-bold text-slate-900 tracking-tight leading-[1.15]">
            {story.title}
          </h1>

          <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-3xl">
            {story.excerpt}
          </p>
        </header>

        {/* Cover Image */}
        <div className="aspect-[16/9] w-full rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
          <SafeImage
            src={story.coverImageUrl}
            alt={story.coverImageAlt || story.title}
            label={story.title}
            sublabel={story.category}
            tone={pickToneForClimate(story.destinationName, story.category)}
            loading="eager"
            className="w-full h-full object-cover"
          />
        </div>

        {/* Verification / Practical Planning Notice */}
        {story.verificationNotice && (
          <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 flex items-start gap-3 text-xs sm:text-sm text-amber-950 leading-relaxed">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">Practical Planning &amp; Verification Note</p>
              <p>{story.verificationNotice}</p>
            </div>
          </div>
        )}

        {/* Section Jump Links on larger articles */}
        {sections.length >= 4 && (
          <nav
            aria-label="Article sections"
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              In this guide
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-1.5 text-xs sm:text-sm">
              {sections.map((sec, idx) => (
                <a
                  key={sec.id}
                  href={`#${sec.id}`}
                  className="text-slate-700 hover:text-red-700 transition-colors truncate"
                >
                  <span className="font-mono-num text-slate-400 mr-1.5">{idx + 1}.</span>
                  {sec.heading}
                </a>
              ))}
            </div>
          </nav>
        )}

        {/* Structured Sections */}
        <div className="space-y-8">
          {sections.map((sec) => (
            <section
              key={sec.id}
              id={sec.id}
              className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-4 scroll-mt-24"
            >
              <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
                {sec.heading}
              </h2>

              <div className="space-y-3.5 text-sm sm:text-base text-slate-700 leading-relaxed">
                {sec.paragraphs.map((p, idx) => (
                  <p key={idx}>{p}</p>
                ))}
              </div>

              {sec.bullets && sec.bullets.length > 0 && (
                <ul className="space-y-2.5 pt-1 text-sm sm:text-base text-slate-700 leading-relaxed list-disc pl-5">
                  {sec.bullets.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              )}

              {sec.note && (
                <div className="bg-slate-50 border-l-2 border-teal-700 px-4 py-3 text-xs sm:text-sm text-slate-700 rounded-r-lg">
                  {sec.note}
                </div>
              )}
            </section>
          ))}
        </div>

        {/* FAQs if structured FAQs exist */}
        {story.faqs && story.faqs.length > 0 && (
          <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              Frequently Asked Questions
            </h2>
            <div className="divide-y divide-slate-100">
              {story.faqs.map((faq, idx) => (
                <div key={idx} className="py-4 first:pt-0 last:pb-0 space-y-1.5">
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    {faq.question}
                  </h3>
                  <p className="text-sm text-slate-700 leading-relaxed">{faq.answer}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Helpful Next Actions */}
        <div className="bg-slate-900 text-white rounded-xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold">
              Need route or packing help for this trip?
            </h2>
            <p className="text-xs sm:text-sm text-slate-300">
              Ask Travel Assistance for personalized Nepal pacing advice or report a trail correction.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              href={`/assistant?prompt=${encodeURIComponent(`Help me plan a safe visit related to ${story.title}`)}`}
              className="px-4 py-2 text-xs font-medium bg-red-700 hover:bg-red-600 text-white rounded-lg transition-colors"
            >
              Ask Travel Assistance
            </Link>
            <Link
              href={`/feedback?page=${encodeURIComponent(`/stories/${story.slug}`)}`}
              className="px-4 py-2 text-xs font-medium bg-white/10 hover:bg-white/20 text-white rounded-lg transition-colors"
            >
              Suggest a correction
            </Link>
          </div>
        </div>
      </article>

      {/* Traveler Discussion / Comments Section */}
      <section
        id="comments"
        aria-labelledby="comments-heading"
        className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-red-700" />
            <h2 id="comments-heading" className="font-display text-xl font-bold text-slate-900">
              Traveler Comments
            </h2>
            <span className="text-xs font-mono-num text-slate-500">({fsComments.length})</span>
          </div>
          <span className="text-xs text-slate-500">
            Verified travelers only · Moderated for accuracy &amp; safety
          </span>
        </div>

        {/* Authenticated Comment Form */}
        {user && user.emailVerified ? (
          <form onSubmit={handleSubmitComment} className="space-y-3 bg-slate-50 border border-slate-200 rounded-xl p-4 sm:p-5">
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="block text-xs font-medium text-slate-700">
                Display name
                <input
                  type="text"
                  maxLength={80}
                  required
                  value={commentAuthorName}
                  onChange={(e) => setCommentAuthorName(e.target.value)}
                  placeholder="Your name"
                  className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900"
                />
              </label>
              <div className="text-xs text-slate-500 flex items-end pb-2">
                Signed in as <span className="font-mono ml-1 text-slate-700">{user.email}</span>
              </div>
            </div>

            <label className="block text-xs font-medium text-slate-700">
              Share a question, experience, or recent travel note
              <textarea
                rows={3}
                maxLength={1500}
                required
                value={commentContent}
                onChange={(e) => setCommentContent(e.target.value)}
                placeholder="Share practical tips, seasonal impressions, or questions about this destination…"
                className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900"
              />
            </label>

            {commentError && (
              <p role="alert" className="text-xs text-red-700 font-medium">
                {commentError}
              </p>
            )}
            {commentSuccess && (
              <p role="status" className="inline-flex items-center gap-1.5 text-xs text-teal-800 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {commentSuccess}
              </p>
            )}

            <div className="flex items-center justify-between gap-3">
              <span className="text-[11px] font-mono-num text-slate-500">
                {commentContent.trim().length}/1500 characters
              </span>
              <button
                type="submit"
                disabled={commentBusy}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
              >
                {commentBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                {commentBusy ? 'Posting…' : 'Post comment'}
              </button>
            </div>
          </form>
        ) : (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-900">Join the discussion</p>
              <p className="text-xs text-slate-600">
                Sign in with your Google account to post comments on Nepal Companion Travel Stories.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void signInWithGoogle({ intent: 'signin' })}
              className="px-4 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg whitespace-nowrap self-start sm:self-auto"
            >
              Sign in with Google
            </button>
          </div>
        )}

        {/* Approved Comments List */}
        {commentsLoading && fsComments.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 inline-flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading comments…
          </div>
        ) : fsComments.length === 0 ? (
          <p className="text-sm text-slate-500 py-4">
            No comments yet. Be the first verified traveler to leave a note or question.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {fsComments.map((comment) => {
              const isAuthor = Boolean(user && user.emailVerified && user.uid === comment.authorId);
              return (
                <div key={comment.id} className="py-4 first:pt-0 last:pb-0 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-600 shrink-0">
                        <UserIcon className="w-3.5 h-3.5" />
                      </span>
                      <div>
                        <p className="text-xs font-semibold text-slate-900">
                          {comment.authorName}
                          {isAuthor && (
                            <span className="ml-1.5 text-[11px] font-normal text-teal-800">
                              (You)
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] font-mono-num text-slate-500">
                          {formatCommentDate(comment.createdAt)}
                        </p>
                      </div>
                    </div>

                    {isAuthor && (
                      confirmDeleteId === comment.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={deletingId === comment.id}
                            onClick={() => void handleDeleteOwnComment(comment.id)}
                            className="px-2.5 py-1 text-[11px] font-medium text-white bg-red-700 hover:bg-red-800 rounded"
                          >
                            {deletingId === comment.id ? 'Deleting…' : 'Confirm delete'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 text-[11px] text-slate-600 hover:text-slate-900"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(comment.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-red-700"
                        >
                          <Trash2 className="w-3 h-3" />
                          Delete
                        </button>
                      )
                    )}
                  </div>

                  <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line pl-9">
                    {comment.content}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
