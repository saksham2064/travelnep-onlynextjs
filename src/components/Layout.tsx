'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Menu, User as UserIcon, X } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { useWallet } from '../context/WalletContext.tsx';
import { HeaderWalletButton } from './HeaderWalletButton.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { UpgradeModal } from './UpgradeModal.tsx';
import type { AppRoute } from '../types/index.ts';

const NAV_ITEMS: Array<{ label: string; route: AppRoute; match: AppRoute['page'][] }> = [
  { label: 'Explore', route: { page: 'explore' }, match: ['explore', 'destination'] },
  { label: 'Planner', route: { page: 'planner' }, match: ['planner'] },
  { label: 'Directory', route: { page: 'directory' }, match: ['directory', 'businessDetail'] },
  { label: 'Travel Stories', route: { page: 'stories' }, match: ['stories', 'storyDetail'] },
  { label: 'Travel Assistance', route: { page: 'assistant' }, match: ['assistant'] },
];

const BrandMark: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <rect width="24" height="24" rx="6" className="fill-red-700" />
    <path
      d="M4.5 17.5L10.2 8.2L13.6 13.4L16 10.2L19.5 17.5H4.5Z"
      className="fill-white"
    />
    <path
      d="M10.2 8.2L12.1 11.1L10.6 11.7L9.3 10.6L8.2 11.5L10.2 8.2Z"
      className="fill-red-100"
    />
  </svg>
);

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    route,
    navigate,
    user,
    authBusy,
    isAdmin,
    signInWithGoogle,
    signUpWithGoogle,
    toast,
    clearToast,
  } = useApp();
  const {
    creditNoticeBanner,
    dismissCreditNoticeBanner,
    billingCurrency,
    openUpgradeModal,
    isPro,
  } = useWallet();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const go = (next: AppRoute) => {
    setMobileOpen(false);
    navigate(next);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Strict 3-Zone Sticky Header (h-16, max-w 1240px) */}
      <header className="sticky top-0 z-40 h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-[1240px] h-full mx-auto px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <Link
            href="/"
            onClick={() => setMobileOpen(false)}
            className="inline-flex items-center gap-2.5 font-display text-[17px] font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 hover:text-red-700 transition-colors"
          >
            <BrandMark className="w-6 h-6 shrink-0" />
            <span>Nepal Companion</span>
          </Link>

          {/* Zone 2: Concise single-line nav links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-5 lg:gap-7 text-sm font-medium h-full"
          >
            {NAV_ITEMS.map((item) => {
              const active = item.match.includes(route.page);
              const href = `/${item.route.page === 'home' ? '' : item.route.page}`;
              return (
                <Link
                  key={item.label}
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex items-center h-full whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                    active
                      ? 'text-slate-900 border-red-700 font-semibold'
                      : 'text-slate-600 border-transparent hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Zone 3: Wallet + Account / Sign-in + Mobile Drawer */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <HeaderWalletButton />

            {user ? (
              <button
                type="button"
                onClick={() => go({ page: 'account' })}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium text-slate-700 hover:text-slate-900 border border-slate-200 hover:border-slate-300 bg-white hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 max-w-[144px]"
              >
                <UserIcon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{user.displayName?.split(' ')[0] || 'Account'}</span>
              </button>
            ) : (
              <div className="hidden sm:inline-flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void signInWithGoogle({ intent: 'signin' })}
                  className="inline-flex items-center px-3 py-1.5 min-h-[36px] text-xs font-medium text-slate-700 hover:text-slate-900 border border-slate-200 hover:border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {authBusy ? 'Signing in…' : 'Sign in'}
                </button>
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void signUpWithGoogle()}
                  className="inline-flex items-center px-3.5 py-1.5 min-h-[36px] text-xs font-medium text-white bg-red-700 hover:bg-red-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Sign up
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setMobileOpen((o) => !o)}
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
              className="md:hidden w-10 h-10 inline-flex items-center justify-center text-slate-700 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
            >
              {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Drawer with Backdrop */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-x-0 top-16 bottom-0 z-30">
          <button
            type="button"
            aria-label="Close menu backdrop"
            onClick={() => setMobileOpen(false)}
            className="absolute inset-0 bg-slate-950/30 backdrop-blur-[1px]"
          />
          <nav
            aria-label="Mobile navigation"
            className="relative bg-white border-b border-slate-200 shadow-lg px-4 py-4 space-y-1 max-h-full overflow-y-auto"
          >
            {NAV_ITEMS.map((item) => {
              const active = item.match.includes(route.page);
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => go(item.route)}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full text-left px-3.5 py-3 text-sm font-medium rounded-lg transition-colors ${
                    active
                      ? 'bg-slate-100 text-slate-900 font-semibold'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            <hr className="my-2.5 border-slate-100" />
            <button
              type="button"
              onClick={() => go({ page: 'contact' })}
              className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 rounded-lg transition-colors"
            >
              Contact Us
            </button>
            <button
              type="button"
              onClick={() => go({ page: 'feedback' })}
              className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 rounded-lg transition-colors"
            >
              Feedback
            </button>
            <button
              type="button"
              onClick={() => go({ page: 'business' })}
              className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 rounded-lg transition-colors"
            >
              Business Portal
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => go({ page: 'admin' })}
                className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-teal-800 hover:bg-teal-50 rounded-lg transition-colors"
              >
                Admin Console
              </button>
            )}
            {user ? (
              <button
                type="button"
                onClick={() => go({ page: 'account' })}
                className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-red-700 hover:bg-red-50 rounded-lg transition-colors"
              >
                Account &amp; Preferences
              </button>
            ) : (
              <div className="space-y-1.5 pt-1">
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => {
                    setMobileOpen(false);
                    void signInWithGoogle({ intent: 'signin' });
                  }}
                  className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-60 rounded-lg transition-colors"
                >
                  {authBusy ? 'Connecting to Google…' : 'Sign in with Google'}
                </button>
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => {
                    setMobileOpen(false);
                    void signUpWithGoogle();
                  }}
                  className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors"
                >
                  Sign up with Google
                </button>
              </div>
            )}
          </nav>
        </div>
      )}

      {/* Dismissible Teal Notice Bar for Welcome (+15) or Daily (+3) Credits */}
      {creditNoticeBanner && (
        <div
          role="status"
          className="bg-teal-50 border-b border-teal-200 text-teal-900 px-4 py-2 text-xs"
        >
          <div className="max-w-[1240px] mx-auto flex items-center justify-between gap-4">
            <span className="font-medium">{creditNoticeBanner}</span>
            <button
              type="button"
              onClick={dismissCreditNoticeBanner}
              aria-label="Dismiss credit notice"
              className="p-1 text-teal-700 hover:text-teal-950"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">{children}</main>

      {/* Multi-Column Commercial Editorial Footer */}
      <footer className="border-t border-slate-200 bg-white mt-20">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-12">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8 lg:gap-10">
            {/* Brand column */}
            <div className="sm:col-span-2 lg:col-span-4 space-y-3">
              <Link
                href="/"
                className="inline-flex items-center gap-2 font-display text-base font-bold tracking-tight text-slate-900"
              >
                <BrandMark className="w-5 h-5 shrink-0" />
                <span>Nepal Companion</span>
              </Link>
              <p className="text-xs text-slate-600 leading-relaxed max-w-xs">
                Honest Nepal travel discovery, transparent daily NPR budgeting, AI-powered travel assistance,
                and verified local destination guides.
              </p>
              <div className="pt-1">
                <PWAInstallButton variant="footer" />
              </div>
            </div>

            {/* Discover column */}
            <div className="lg:col-span-3 space-y-2.5">
              <p className="text-xs font-semibold text-slate-900">Discover</p>
              <ul className="space-y-2 text-xs text-slate-600">
                <li>
                  <button
                    type="button"
                    onClick={() => go({ page: 'explore' })}
                    className="hover:text-slate-900 transition-colors"
                  >
                    All destinations
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => go({ page: 'explore', query: 'trekking' })}
                    className="hover:text-slate-900 transition-colors"
                  >
                    Himalayan treks
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => go({ page: 'explore', budget: 'budget' })}
                    className="hover:text-slate-900 transition-colors"
                  >
                    Budget travel
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => go({ page: 'explore', maxDays: 3 })}
                    className="hover:text-slate-900 transition-colors"
                  >
                    Short escapes (1–3 days)
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => go({ page: 'directory' })}
                    className="hover:text-slate-900 transition-colors"
                  >
                    Verified local directory
                  </button>
                </li>
                <li>
                  <Link
                    href="/stories"
                    className="hover:text-slate-900 transition-colors"
                  >
                    Travel Stories
                  </Link>
                </li>
              </ul>
            </div>

            {/* Plan & Assist column */}
            <div className="lg:col-span-3 space-y-2.5">
              <p className="text-xs font-semibold text-slate-900">Plan &amp; support</p>
              <ul className="space-y-2 text-xs text-slate-600">
                <li>
                  <button
                    type="button"
                    onClick={() => go({ page: 'planner' })}
                    className="hover:text-slate-900 transition-colors"
                  >
                    Trip Planner
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => go({ page: 'assistant' })}
                    className="hover:text-slate-900 transition-colors"
                  >
                    Travel Assistance
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => go({ page: 'account' })}
                    className="hover:text-slate-900 transition-colors"
                  >
                    Account &amp; saved places
                  </button>
                </li>
                <li>
                  <Link
                    href="/contact"
                    className="hover:text-slate-900 transition-colors"
                  >
                    Contact Us
                  </Link>
                </li>
                <li>
                  <Link
                    href="/feedback"
                    className="hover:text-slate-900 transition-colors"
                  >
                    Feedback
                  </Link>
                </li>
              </ul>
            </div>

            {/* Partners column */}
            <div className="lg:col-span-2 space-y-2.5">
              <p className="text-xs font-semibold text-slate-900">Partners</p>
              <ul className="space-y-2 text-xs text-slate-600">
                <li>
                  <button
                    type="button"
                    onClick={() => go({ page: 'business' })}
                    className="hover:text-slate-900 transition-colors"
                  >
                    Business Portal
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openUpgradeModal({ reason: 'manual' })}
                    className="hover:text-slate-900 transition-colors"
                  >
                    {isPro ? 'Pro Companion Plan' : 'Upgrade to Pro'}
                  </button>
                </li>
                {isAdmin && (
                  <li>
                    <button
                      type="button"
                      onClick={() => go({ page: 'admin' })}
                      className="text-teal-700 font-medium hover:text-teal-900 transition-colors"
                    >
                      Admin Console
                    </button>
                  </li>
                )}
              </ul>
            </div>
          </div>

          <div className="mt-10 pt-6 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[11px] text-slate-500">
            <p>
              Live forecasts by Open-Meteo (Asia/Kathmandu) · Map data &copy; OpenStreetMap contributors.
            </p>
            <p className="font-mono-num text-slate-500 shrink-0">
              Pricing region: {billingCurrency}
            </p>
          </div>
        </div>
      </footer>

      {/* Subtle Toast Notice */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-xl border px-4 py-3 text-xs font-medium shadow-lg flex items-center gap-3 ${
            toast.tone === 'error'
              ? 'bg-red-50 border-red-200 text-red-900'
              : toast.tone === 'warning'
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : toast.tone === 'success'
                  ? 'bg-teal-50 border-teal-200 text-teal-900'
                  : 'bg-slate-900 border-slate-800 text-white'
          }`}
        >
          <span className="leading-snug">{toast.message}</span>
          <button
            type="button"
            onClick={clearToast}
            aria-label="Dismiss notification"
            className="opacity-70 hover:opacity-100 shrink-0 p-0.5"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <UpgradeModal />
    </div>
  );
};
