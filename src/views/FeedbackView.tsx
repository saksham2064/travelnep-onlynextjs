'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Loader2,
  Lock,
  MessageSquarePlus,
  Send,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { FEEDBACK_TYPES } from '../lib/communityPersistence.ts';
import { auth } from '../lib/firebase.ts';
import type { FeedbackType } from '../types/index.ts';

interface FeedbackViewProps {
  initialPageReference?: string;
}

export const FeedbackView: React.FC<FeedbackViewProps> = ({ initialPageReference = '' }) => {
  const { user, profile, showToast } = useApp();

  const [feedbackType, setFeedbackType] = useState<FeedbackType>(
    initialPageReference ? 'Travel Information Correction' : 'General Feedback'
  );
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [pageReference, setPageReference] = useState(initialPageReference);
  const [website, setWebsite] = useState(''); // Honeypot

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const didPrefillEmailRef = useRef(false);
  const didPrefillPageRef = useRef(Boolean(initialPageReference));

  useEffect(() => {
    const preferredEmail = profile?.email?.trim() || user?.email?.trim() || '';
    if (preferredEmail && !didPrefillEmailRef.current) {
      didPrefillEmailRef.current = true;
      setEmail((prev) => prev || preferredEmail.slice(0, 200));
    }
  }, [profile?.email, user?.email]);

  useEffect(() => {
    if (initialPageReference && !didPrefillPageRef.current) {
      didPrefillPageRef.current = true;
      setPageReference((prev) => prev || initialPageReference.slice(0, 200));
    }
  }, [initialPageReference]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmittedId(null);

    const cleanMessage = message.trim();
    const cleanEmail = email.trim();
    const cleanRef = pageReference.trim();

    if (cleanMessage.length < 10) {
      setError('Please describe your feedback in at least 10 characters.');
      return;
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid email address or leave the optional email field blank.');
      return;
    }

    setBusy(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (auth.currentUser && user?.emailVerified) {
        const token = await auth.currentUser.getIdToken().catch(() => null);
        if (token) headers.Authorization = `Bearer ${token}`;
      }

      const res = await fetch('/api/v1/feedback', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          feedbackType,
          message: cleanMessage,
          email: cleanEmail,
          pageReference: cleanRef,
          website,
        }),
      });

      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        id?: string;
        error?: string;
      } | null;

      if (!res.ok || !json?.ok) {
        setError(json?.error || 'Could not submit feedback right now. Please try again.');
        return;
      }

      setSubmittedId(json.id || 'recorded');
      setMessage('');
      showToast('Thank you — your feedback has been logged.', 'success');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Network error while submitting feedback. Please try again.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-[960px] mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-8">
      <header className="space-y-3 border-b border-slate-200 pb-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-teal-800">
          Improve Nepal Companion
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">
          Product &amp; Travel Feedback
        </h1>
        <p className="text-sm sm:text-base text-slate-600 max-w-2xl leading-relaxed">
          Spotted a bug, want to suggest a feature, or noticed outdated permit, road, or route
          information on a guide? Let us know so we can review and improve it.
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Form Card */}
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-xs">
          {submittedId ? (
            <div role="status" className="space-y-4 py-4">
              <div className="w-11 h-11 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-800">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display text-xl font-bold text-slate-900">
                  Feedback received
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Thank you for helping keep Nepal Companion accurate and useful. Your submission is
                  marked as <strong>New</strong> in our admin review queue.
                </p>
                {submittedId !== 'recorded' && (
                  <p className="text-xs font-mono text-slate-500 pt-1">
                    Reference ID: {submittedId}
                  </p>
                )}
              </div>
              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSubmittedId(null)}
                  className="px-4 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg"
                >
                  Submit more feedback
                </button>
                <Link
                  href="/stories"
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
                >
                  Browse Travel Stories
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5" noValidate>
              {/* Off-screen honeypot field for automated spam filtering */}
              <div
                aria-hidden="true"
                className="absolute left-[-9999px] top-auto w-px h-px overflow-hidden"
              >
                <label>
                  Website
                  <input
                    type="text"
                    name="website"
                    tabIndex={-1}
                    autoComplete="off"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                  />
                </label>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-700">
                  Feedback Type *
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {FEEDBACK_TYPES.map((typeOption) => {
                    const selected = feedbackType === typeOption;
                    return (
                      <button
                        key={typeOption}
                        type="button"
                        onClick={() => setFeedbackType(typeOption)}
                        className={`px-3.5 py-2.5 text-left text-xs font-medium rounded-lg border transition-colors ${
                          selected
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {typeOption}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="block text-xs font-medium text-slate-700">
                Feedback Message *
                <textarea
                  rows={5}
                  required
                  maxLength={3000}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Describe the bug, suggestion, or travel information correction in detail…"
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-700/20 focus:border-red-700"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block text-xs font-medium text-slate-700">
                  Email (optional)
                  <input
                    type="email"
                    maxLength={200}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-700/20 focus:border-red-700"
                  />
                </label>

                <label className="block text-xs font-medium text-slate-700">
                  Page or feature reference (optional)
                  <input
                    type="text"
                    maxLength={200}
                    value={pageReference}
                    onChange={(e) => setPageReference(e.target.value)}
                    placeholder="e.g. /stories/muktinath-temple-travel-guide"
                    className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-700/20 focus:border-red-700"
                  />
                </label>
              </div>

              {error && (
                <div
                  role="alert"
                  className="bg-red-50 border border-red-200 text-red-800 rounded-lg px-4 py-2.5 text-xs font-medium"
                >
                  {error}
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <span className="text-[11px] font-mono-num text-slate-500">
                  {message.trim().length}/3000 characters
                </span>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {busy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  {busy ? 'Submitting…' : 'Submit feedback'}
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Privacy Sidebar */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-slate-900">
              <Lock className="w-4 h-4 text-teal-800 shrink-0" />
              <h2 className="font-display text-sm font-semibold">Admin-Only Visibility</h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Feedback submissions are private and visible only to verified Nepal Companion
              administrators. Other travelers cannot view your feedback or email address.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-slate-900">
              <MessageSquarePlus className="w-4 h-4 text-red-700 shrink-0" />
              <h2 className="font-display text-sm font-semibold">Need direct support?</h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              For account help, business partner inquiries, or general messages that require a
              reply, use our{' '}
              <Link href="/contact" className="font-medium text-red-700 hover:text-red-800 underline">
                Contact Us
              </Link>{' '}
              page.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
};
