'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Loader2,
  Mail,
  MessageSquarePlus,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { auth } from '../lib/firebase.ts';

export const ContactView: React.FC = () => {
  const { user, profile, showToast } = useApp();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState(''); // Honeypot

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const didPrefillNameRef = useRef(false);
  const didPrefillEmailRef = useRef(false);

  useEffect(() => {
    const preferredName = profile?.displayName?.trim() || user?.displayName?.trim() || '';
    const preferredEmail = profile?.email?.trim() || user?.email?.trim() || '';
    if (preferredName && !didPrefillNameRef.current) {
      didPrefillNameRef.current = true;
      setName((prev) => prev || preferredName.slice(0, 100));
    }
    if (preferredEmail && !didPrefillEmailRef.current) {
      didPrefillEmailRef.current = true;
      setEmail((prev) => prev || preferredEmail.slice(0, 200));
    }
  }, [profile?.displayName, profile?.email, user?.displayName, user?.email]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmittedId(null);

    const cleanName = name.trim();
    const cleanEmail = email.trim();
    const cleanSubject = subject.trim();
    const cleanMessage = message.trim();

    if (cleanName.length < 2) {
      setError('Please enter your name (at least 2 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid email address so we can follow up.');
      return;
    }
    if (cleanSubject.length < 3) {
      setError('Please add a brief subject (at least 3 characters).');
      return;
    }
    if (cleanMessage.length < 10) {
      setError('Please describe your question or request in at least 10 characters.');
      return;
    }

    setBusy(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (auth.currentUser && user?.emailVerified) {
        const token = await auth.currentUser.getIdToken().catch(() => null);
        if (token) headers.Authorization = `Bearer ${token}`;
      }

      const res = await fetch('/api/v1/contact', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: cleanName,
          email: cleanEmail,
          subject: cleanSubject,
          message: cleanMessage,
          website,
        }),
      });

      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        id?: string;
        error?: string;
      } | null;

      if (!res.ok || !json?.ok) {
        setError(json?.error || 'Could not submit your inquiry right now. Please try again.');
        return;
      }

      setSubmittedId(json.id || 'recorded');
      setSubject('');
      setMessage('');
      showToast('Your message has been sent to the Nepal Companion team.', 'success');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Network error while sending your message. Please try again.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-[960px] mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-8">
      <header className="space-y-3 border-b border-slate-200 pb-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-red-700">
          Nepal Companion Support
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">
          Contact Us
        </h1>
        <p className="text-sm sm:text-base text-slate-600 max-w-2xl leading-relaxed">
          Have a question about planning your Nepal itinerary, listing a local business, or
          reporting an issue with your account? Send a note directly to the Nepal Companion
          editorial and support team.
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Form Card */}
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-xs">
          {submittedId ? (
            <div
              role="status"
              className="space-y-4 py-4"
            >
              <div className="w-11 h-11 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-800">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display text-xl font-bold text-slate-900">
                  Inquiry received
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Thank you for reaching out. Your message has been logged in our private admin
                  inbox for review by the Nepal Companion team.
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
                  Send another message
                </button>
                <Link
                  href="/explore"
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
                >
                  Explore destinations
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block text-xs font-medium text-slate-700">
                  Name *
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your full name"
                    className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-700/20 focus:border-red-700"
                  />
                </label>

                <label className="block text-xs font-medium text-slate-700">
                  Email *
                  <input
                    type="email"
                    required
                    maxLength={200}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-700/20 focus:border-red-700"
                  />
                </label>
              </div>

              <label className="block text-xs font-medium text-slate-700">
                Subject *
                <input
                  type="text"
                  required
                  maxLength={150}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g. Question about Mustang permits or partner listing"
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-700/20 focus:border-red-700"
                />
              </label>

              <label className="block text-xs font-medium text-slate-700">
                Message *
                <textarea
                  rows={6}
                  required
                  maxLength={3000}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Share your inquiry, dates, or relevant details…"
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-700/20 focus:border-red-700"
                />
              </label>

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
                  {busy ? 'Sending…' : 'Send message'}
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Context Sidebar */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-slate-900">
              <ShieldCheck className="w-4 h-4 text-teal-800 shrink-0" />
              <h2 className="font-display text-sm font-semibold">Private &amp; Secure Inbox</h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Contact messages are stored privately and reviewed strictly by Nepal Companion
              administrators. Your email address and inquiry details are never displayed publicly.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-slate-900">
              <Mail className="w-4 h-4 text-red-700 shrink-0" />
              <h2 className="font-display text-sm font-semibold">Quick Links</h2>
            </div>
            <ul className="space-y-2 text-xs text-slate-600">
              <li>
                <Link href="/feedback" className="font-medium text-red-700 hover:text-red-800 inline-flex items-center gap-1.5">
                  <MessageSquarePlus className="w-3.5 h-3.5" />
                  Report a bug or travel correction
                </Link>
              </li>
              <li>
                <Link href="/assistant" className="hover:text-slate-900 transition-colors">
                  Ask Travel Assistance for itinerary help
                </Link>
              </li>
              <li>
                <Link href="/stories" className="hover:text-slate-900 transition-colors">
                  Browse Travel Stories &amp; guides
                </Link>
              </li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
};
