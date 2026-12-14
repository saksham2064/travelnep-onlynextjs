'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Coins, Gift, ShieldCheck } from 'lucide-react';
import {
  DAILY_BONUS_CREDITS,
  formatCooldown,
  FREE_BUCKET_CAP,
  PRICING_TABLE,
  WELCOME_CREDITS,
} from '../lib/billing.ts';
import { useApp } from '../context/AppContext.tsx';
import { useWallet } from '../context/WalletContext.tsx';

export const HeaderWalletButton: React.FC = () => {
  const { user, authBusy, signInWithGoogle, signUpWithGoogle } = useApp();
  const {
    wallet,
    walletLoading,
    isPro,
    billingCurrency,
    setBillingCurrency,
    guestRemaining,
    guestLimit,
    dailyClaimState,
    claimDailyCredits,
    openUpgradeModal,
    walletInitError,
    isInitializingWallet,
    retryWalletInit,
  } = useWallet();

  const [open, setOpen] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const totalCredits = wallet?.credits_balance ?? 0;
  const freeCredits = wallet?.free_credits_balance ?? 0;
  const paidCredits = wallet?.paid_credits_balance ?? 0;
  const freePct = Math.min(100, Math.round((freeCredits / FREE_BUCKET_CAP) * 100));

  const label = user
    ? wallet
      ? isPro
        ? `${totalCredits.toLocaleString('en-US')} cr · PRO`
        : `${totalCredits.toLocaleString('en-US')} cr`
      : walletLoading
        ? 'Syncing…'
        : isInitializingWallet
          ? 'Activating…'
          : walletInitError
            ? `Retry +${WELCOME_CREDITS} cr`
            : !user.emailVerified
              ? 'Verify email'
              : `Activate +${WELCOME_CREDITS} cr`
    : `${guestRemaining} free ${guestRemaining === 1 ? 'try' : 'tries'}`;

  const handleClaim = async () => {
    setClaiming(true);
    try {
      await claimDailyCredits(false);
    } finally {
      setClaiming(false);
    }
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label="Open AI credits wallet"
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 font-mono-num ${
          isPro
            ? 'border-teal-700/30 bg-teal-50/80 text-teal-800 hover:bg-teal-50'
            : 'border-slate-200 hover:border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
        }`}
      >
        {isPro ? (
          <ShieldCheck className="w-3.5 h-3.5 text-teal-700 shrink-0" />
        ) : (
          <Coins className="w-3.5 h-3.5 text-red-700 shrink-0" />
        )}
        <span>{label}</span>
        <ChevronDown className={`w-3 h-3 text-slate-400 shrink-0 transition-transform duration-150 ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-xl p-4 z-50">
          {user && wallet ? (
            <>
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                <div>
                  <p className="text-xs text-slate-500">Total AI Credits</p>
                  <p className="font-mono-num text-2xl font-semibold text-slate-900 mt-0.5">
                    {totalCredits.toLocaleString('en-US')}
                  </p>
                </div>
                <span
                  className={`text-xs font-medium ${
                    isPro ? 'text-teal-700' : 'text-slate-600'
                  }`}
                >
                  {isPro ? 'Pro Companion' : 'Free Explorer'}
                </span>
              </div>

              <div className="py-3 space-y-3 border-b border-slate-100">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-600">Free bucket (spent first)</span>
                    <span className="font-mono-num font-medium text-slate-900">
                      {freeCredits} / {FREE_BUCKET_CAP}
                    </span>
                  </div>
                  <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-teal-700 rounded-full transition-all"
                      style={{ width: `${freePct}%` }}
                    />
                  </div>
                </div>

                <div className="flex justify-between text-xs">
                  <span className="text-slate-600">Paid Pro balance</span>
                  <span className="font-mono-num font-medium text-slate-900">
                    {paidCredits.toLocaleString('en-US')} cr
                  </span>
                </div>

                <button
                  type="button"
                  disabled={!dailyClaimState?.eligible || claiming}
                  onClick={() => void handleClaim()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-slate-50 text-slate-900 hover:bg-slate-100 disabled:opacity-55 disabled:cursor-not-allowed transition-colors"
                >
                  <Gift className="w-3.5 h-3.5 text-teal-700" />
                  {dailyClaimState?.eligible
                    ? claiming
                      ? 'Claiming…'
                      : `Claim +${dailyClaimState.added} daily credits`
                    : dailyClaimState?.reason === 'bucket_full'
                      ? 'Free bucket full (100/100)'
                      : `Next +${DAILY_BONUS_CREDITS} bonus in ${formatCooldown(dailyClaimState?.msUntilEligible ?? 0)}`}
                </button>
              </div>
            </>
          ) : user && (walletLoading || isInitializingWallet) ? (
            <div className="py-6 flex flex-col items-center justify-center text-center border-b border-slate-100">
              <div className="w-5 h-5 border-2 border-red-700 border-t-transparent rounded-full animate-spin mb-2" />
              <p className="text-xs text-slate-600">
                {isInitializingWallet
                  ? `Activating your ${WELCOME_CREDITS} welcome credits…`
                  : 'Loading your AI credit wallet…'}
              </p>
            </div>
          ) : user && !user.emailVerified ? (
            <div className="pb-3 border-b border-slate-100">
              <p className="text-xs text-slate-500">Email Verification Required</p>
              <p className="font-semibold text-slate-900 mt-0.5 text-sm">
                Verify your account for +{WELCOME_CREDITS} cr
              </p>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Sign in with a verified Google email address to activate your {WELCOME_CREDITS} free welcome credits and daily bonus.
              </p>
            </div>
          ) : user ? (
            <div className="pb-3 border-b border-slate-100">
              <p className="text-xs text-slate-500">
                {walletInitError ? 'Wallet Sync Issue' : 'Welcome Credits'}
              </p>
              <p className="font-semibold text-slate-900 mt-0.5 text-sm">
                {walletInitError ? 'Wallet not activated yet' : 'Free AI Welcome Package'}
              </p>
              <p
                className={`text-xs mt-1 leading-relaxed ${
                  walletInitError ? 'text-red-700' : 'text-slate-600'
                }`}
              >
                {walletInitError || `Your wallet is not created yet. Activate your ${WELCOME_CREDITS} free welcome AI credits below.`}
              </p>
              <button
                type="button"
                disabled={isInitializingWallet}
                onClick={() => void retryWalletInit()}
                className="mt-3 w-full py-2 px-3 text-xs font-medium text-white bg-red-700 hover:bg-red-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
              >
                {walletInitError ? `Retry Wallet Activation (+${WELCOME_CREDITS} cr)` : `Activate ${WELCOME_CREDITS} Welcome Credits`}
              </button>
            </div>
          ) : (
            <div className="pb-3 border-b border-slate-100">
              <p className="text-xs text-slate-500">Guest AI Allowance (24h)</p>
              <p className="font-mono-num text-xl font-semibold text-slate-900 mt-0.5">
                {guestRemaining} / {guestLimit} free tries left
              </p>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                Sign in with Google for <strong>{WELCOME_CREDITS} free welcome credits</strong> plus{' '}
                <strong>+{DAILY_BONUS_CREDITS} daily login credits</strong>.
              </p>
              <div className="mt-3 space-y-2">
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => {
                    setOpen(false);
                    void signInWithGoogle({ intent: 'signin' });
                  }}
                  className="w-full py-2 px-3 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {authBusy ? 'Connecting to Google…' : `Sign in with Google (+${WELCOME_CREDITS} cr)`}
                </button>
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => {
                    setOpen(false);
                    void signUpWithGoogle();
                  }}
                  className="w-full py-1.5 px-3 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  New here? Sign up with Google
                </button>
              </div>
            </div>
          )}

          <div className="pt-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-600">Pricing region</span>
              <div className="inline-flex p-0.5 bg-slate-100 rounded-md text-[11px]">
                <button
                  type="button"
                  onClick={() => void setBillingCurrency('NPR')}
                  className={`px-2 py-1 rounded font-medium transition-colors ${
                    billingCurrency === 'NPR'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  NPR
                </button>
                <button
                  type="button"
                  onClick={() => void setBillingCurrency('USD')}
                  className={`px-2 py-1 rounded font-medium transition-colors ${
                    billingCurrency === 'USD'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  USD
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                openUpgradeModal({ reason: 'manual' });
              }}
              className="w-full py-2 px-3 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors"
            >
              {isPro
                ? 'Manage / Renew Pro Plan'
                : `Upgrade to Pro · ${PRICING_TABLE[billingCurrency].displayPrice}/mo`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
