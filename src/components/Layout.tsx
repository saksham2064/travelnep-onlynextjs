'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Menu, User as UserIcon, X } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { useWallet } from '../context/WalletContext.tsx';
import { HeaderWalletButton } from './HeaderWalletButton.tsx';
import { OfflineBanner } from './OfflineBanner.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { UpgradeModal } from './UpgradeModal.tsx';
import type { AppRoute } from '../types/index.ts';

const NAV_ITEMS: Array<{ label: string; route: AppRoute; match: AppRoute['page'][] }> = [
  { label: 'Explore', route: { page: 'explore' }, match: ['explore', 'destination'] },
  { label: 'Planner', route: { page: 'planner' }, match: ['planner'] },
  { label: 'Directory', route: { page: 'directory' }, match: ['directory', 'businessDetail'] },
  { label: 'Assistant', route: { page: 'assistant' }, match: ['assistant'] },
  { label: 'Offline', route: { page: 'offline' }, match: ['offline'] },
];

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { route, navigate, user, isAdmin, signInWithGoogle, toast, clearToast } = useApp();
  const { creditNoticeBanner, dismissCreditNoticeBanner } = useWallet();
  const [mobileOpen, setMobileOpen] = useState(false);

  const go = (next: AppRoute) => {
    setMobileOpen(false);
    navigate(next);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Strict 3-Zone Sticky Header (h-16, max-w 1240px) */}
      <header className="sticky top-0 z-40 h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-[1240px] h-full mx-auto px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <Link
            href="/"
            onClick={() => setMobileOpen(false)}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 hover:text-red-700 transition-colors"
          >
            Nepal Companion
          </Link>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const active = item.match.includes(route.page);
              const href = `/${item.route.page === 'home' ? '' : item.route.page}`;
              return (
                <Link
                  key={item.label}
                  href={href}
                  className={`whitespace-nowrap shrink-0 py-1 transition-colors border-b-2 ${
                    active
                      ? 'text-slate-900 border-red-700'
                      : 'text-slate-600 border-transparent hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Zone 3: Wallet + Account / Sign-in + Mobile Drawer */}
          <div className="flex items-center gap-2.5 shrink-0">
            <HeaderWalletButton />

            {user ? (
              <button
                type="button"
                onClick={() => go({ page: 'account' })}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 border border-slate-200 bg-white hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 max-w-[140px]"
              >
                <UserIcon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{user.displayName?.split(' ')[0] || 'Account'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="hidden sm:inline-flex items-center px-3.5 py-1.5 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Sign in
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileOpen((o) => !o)}
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
              className="md:hidden p-2 text-slate-700 hover:text-slate-900 border border-slate-200 rounded-lg"
            >
              {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden bg-white border-b border-slate-200 px-4 py-4 space-y-1 z-30">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => go(item.route)}
              className={`w-full text-left px-3 py-2.5 text-sm font-medium rounded-lg ${
                item.match.includes(route.page)
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              {item.label}
            </button>
          ))}
          <hr className="my-2 border-slate-100" />
          <button
            type="button"
            onClick={() => go({ page: 'business' })}
            className="w-full text-left px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 rounded-lg"
          >
            Business Portal
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => go({ page: 'admin' })}
              className="w-full text-left px-3 py-2.5 text-sm font-medium text-teal-800 hover:bg-teal-50 rounded-lg"
            >
              Admin Console
            </button>
          )}
          <button
            type="button"
            onClick={() => (user ? go({ page: 'account' }) : void signInWithGoogle())}
            className="w-full text-left px-3 py-2.5 text-sm font-medium text-red-700 hover:bg-red-50 rounded-lg"
          >
            {user ? 'Account & Preferences' : 'Sign in with Google'}
          </button>
        </div>
      )}

      {/* Dismissible Teal Notice Bar for Welcome (+50) or Daily (+10) Credits */}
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
              className="p-0.5 text-teal-700 hover:text-teal-950"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <OfflineBanner />

      <main className="flex-1">{children}</main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-slate-200 bg-white mt-16">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-1">
            <p className="font-display text-sm font-semibold text-slate-900">Nepal Companion</p>
            <p className="text-xs text-slate-500">
              Live forecasts by Open-Meteo (Asia/Kathmandu) · Map data &copy; OpenStreetMap contributors.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600">
            <button
              type="button"
              onClick={() => go({ page: 'business' })}
              className="hover:text-slate-900 transition-colors whitespace-nowrap"
            >
              Business Portal
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => go({ page: 'admin' })}
                className="text-teal-700 font-medium hover:text-teal-900 transition-colors whitespace-nowrap"
              >
                Admin Console
              </button>
            )}
            <button
              type="button"
              onClick={() => go({ page: 'offline' })}
              className="hover:text-slate-900 transition-colors whitespace-nowrap"
            >
              Offline Vault
            </button>
            <button
              type="button"
              onClick={() => go({ page: 'account' })}
              className="hover:text-slate-900 transition-colors whitespace-nowrap"
            >
              Account
            </button>
            <PWAInstallButton variant="footer" />
          </div>
        </div>
      </footer>

      {/* Subtle Toast Notice */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-lg border px-4 py-3 text-xs font-medium shadow-lg flex items-center gap-3 ${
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
            className="opacity-70 hover:opacity-100 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <UpgradeModal />
    </div>
  );
};
