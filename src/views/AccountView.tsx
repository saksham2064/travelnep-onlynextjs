'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookmarkX,
  Crown,
  Gift,
  LogOut,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { useWallet } from '../context/WalletContext.tsx';
import { formatNepalDate } from '../data/nepalData.ts';
import { sanitizeReturnPath } from '../lib/authHelpers.ts';
import {
  DAILY_BONUS_CREDITS,
  FREE_BUCKET_CAP,
  formatCooldown,
  PRICING_TABLE,
  WELCOME_CREDITS,
} from '../lib/billing.ts';
import { OnboardingPanel } from '../components/OnboardingPanel.tsx';
import { SafeImage } from '../components/SafeImage.tsx';

export const AccountView: React.FC = () => {
  const [redirectTarget, setRedirectTarget] = useState<string | undefined>(undefined);
  const {
    user,
    authBusy,
    isAdmin,
    profile,
    signInWithGoogle,
    signUpWithGoogle,
    signOutUser,
    saveUserProfile,
    deleteAccountData,
    destinations,
    trips,
    savedSlugs,
    toggleSaveDestination,
    navigate,
  } = useApp();
  const {
    wallet,
    isPro,
    billingCurrency,
    regionCaption,
    setBillingCurrency,
    dailyClaimState,
    claimDailyCredits,
    upgradeRequests,
    openUpgradeModal,
  } = useWallet();

  const [claiming, setClaiming] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteText, setDeleteText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const savedDestinations = useMemo(
    () => destinations.filter((d) => savedSlugs.includes(d.slug)),
    [destinations, savedSlugs]
  );

  const pendingReqs = useMemo(
    () => upgradeRequests.filter((r) => r.status === 'pending').length,
    [upgradeRequests]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const rawRedirect = params.get('redirect');
    setRedirectTarget(rawRedirect ? sanitizeReturnPath(rawRedirect) : undefined);
  }, []);

  if (!user) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 space-y-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 text-center space-y-5 shadow-xs">
          <div className="w-12 h-12 rounded-xl bg-slate-50 border border-slate-200 mx-auto flex items-center justify-center text-slate-700">
            <UserIcon className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-2xl font-bold text-slate-900">
              Sign in or create your account
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Use Google to sign in to an existing Nepal Companion account or register a new
              traveler profile. New accounts start with {WELCOME_CREDITS} welcome AI credits plus +{DAILY_BONUS_CREDITS} daily login
              bonus credits.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-1">
            <button
              type="button"
              disabled={authBusy}
              onClick={() => void signInWithGoogle({ intent: 'signin', redirectPath: redirectTarget })}
              className="inline-flex items-center justify-center px-5 py-2.5 text-sm font-medium text-white bg-red-700 hover:bg-red-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {authBusy ? 'Connecting to Google…' : 'Continue with Google'}
            </button>
            <button
              type="button"
              disabled={authBusy}
              onClick={() => void signUpWithGoogle({ redirectPath: redirectTarget })}
              className="inline-flex items-center justify-center px-5 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {authBusy ? 'Please wait…' : 'Sign Up with Google'}
            </button>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            Existing travelers keep all saved trips, bookmarks, credits, and partner roles automatically.
          </p>
        </div>
      </div>
    );
  }

  const freeBal = wallet?.free_credits_balance ?? 0;
  const paidBal = wallet?.paid_credits_balance ?? 0;
  const totalBal = wallet?.credits_balance ?? 0;
  const freePct = Math.min(100, Math.round((freeBal / FREE_BUCKET_CAP) * 100));

  const roleLabel = isAdmin
    ? 'Administrator'
    : profile?.accountType === 'business'
      ? 'Business Partner'
      : 'Traveler';

  const handleClaim = async () => {
    setClaiming(true);
    try {
      await claimDailyCredits(false);
    } finally {
      setClaiming(false);
    }
  };

  const handleDelete = async () => {
    if (deleteText.trim().toUpperCase() !== 'DELETE') return;
    setDeleteError(null);
    setDeleting(true);
    try {
      await deleteAccountData(deleteText.trim());
    } catch (err) {
      setDeleteError(
        err instanceof Error
          ? err.message
          : 'Account deletion could not be completed. Please try again.'
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-10 space-y-8">
      {/* Header */}
      <div className="pb-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-slate-500">
            {roleLabel} · {isPro ? 'Pro active' : 'Free tier'}
          </p>
          <h1 className="font-display text-3xl font-bold text-slate-900 tracking-tight">
            {profile?.displayName || user.displayName || 'Traveler Account'}
          </h1>
          <p className="text-sm text-slate-600 font-mono">{user.email}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <button
              type="button"
              onClick={() => navigate({ page: 'admin' })}
              className="px-3.5 py-2 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg"
            >
              Admin Console
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate({ page: 'business' })}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
          >
            Business Portal
          </button>
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Saved destinations</p>
          <p className="font-display font-mono-num text-2xl font-bold text-slate-900 mt-1">
            {savedDestinations.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Saved cloud itineraries</p>
          <p className="font-display font-mono-num text-2xl font-bold text-slate-900 mt-1">
            {trips.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Pending Pro requests</p>
          <p className="font-display font-mono-num text-2xl font-bold text-slate-900 mt-1">
            {pendingReqs}
          </p>
        </div>
      </div>

      {/* AI Credits & Subscription Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-800">
              {isPro && <Crown className="w-3.5 h-3.5" />}
              <span>{isPro ? 'Nepal Companion Pro' : 'Free Tier Wallet'}</span>
              {wallet?.subscription_expires_at && isPro && !isAdmin && (
                <span className="text-slate-500 font-normal">
                  · renews/expires {formatNepalDate(wallet.subscription_expires_at)}
                </span>
              )}
            </div>
            <h2 className="font-display text-xl font-semibold text-slate-900 mt-1">
              AI Credits &amp; Subscription
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Free credits are always spent first.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs">
              <button
                type="button"
                onClick={() => void setBillingCurrency('NPR')}
                className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                  billingCurrency === 'NPR'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Nepal · NPR 449
              </button>
              <button
                type="button"
                onClick={() => void setBillingCurrency('USD')}
                className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                  billingCurrency === 'USD'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Abroad · $19.99
              </button>
            </div>
            <button
              type="button"
              onClick={() => openUpgradeModal({ reason: 'manual' })}
              className="px-4 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap"
            >
              {isPro ? 'Extend Pro (+2,500 cr)' : 'Upgrade to Pro'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div>
            <p className="text-xs text-slate-500">Total available credits</p>
            <p className="font-display font-mono-num text-3xl font-bold text-slate-900 mt-1">
              {totalBal.toLocaleString('en-US')}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">{regionCaption}</p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600">Free daily bucket</span>
              <span className="font-mono-num font-semibold text-slate-900">
                {freeBal}/{FREE_BUCKET_CAP}
              </span>
            </div>
            <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-teal-700 rounded-full transition-all"
                style={{ width: `${freePct}%` }}
              />
            </div>
            <div className="pt-1">
              {dailyClaimState?.eligible ? (
                <button
                  type="button"
                  disabled={claiming}
                  onClick={() => void handleClaim()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
                >
                  <Gift className="w-3.5 h-3.5" />
                  {claiming ? 'Claiming…' : `Claim +${dailyClaimState.added} daily bonus`}
                </button>
              ) : (
                <p className="text-[11px] text-slate-500 font-mono-num">
                  {dailyClaimState?.reason === 'bucket_full'
                    ? 'Free bucket full (100/100)'
                    : dailyClaimState
                      ? `Next +${DAILY_BONUS_CREDITS} daily bonus in ${formatCooldown(dailyClaimState.msUntilEligible)}`
                      : 'Checking wallet…'}
                </p>
              )}
            </div>
          </div>

          <div>
            <p className="text-xs text-slate-500">Paid Pro credit balance</p>
            <p className="font-display font-mono-num text-3xl font-bold text-slate-900 mt-1">
              {paidBal.toLocaleString('en-US')}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              +2,500 credits granted per approved monthly QR payment
            </p>
          </div>
        </div>

        {/* Pro Upgrade Request History Table */}
        {upgradeRequests.length > 0 && (
          <div className="pt-4 border-t border-slate-100 space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-800 uppercase tracking-wide">
              QR payment request history
            </h3>
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3.5 py-2.5 font-semibold">Reference</th>
                    <th className="px-3.5 py-2.5 font-semibold">Amount</th>
                    <th className="px-3.5 py-2.5 font-semibold">Status</th>
                    <th className="px-3.5 py-2.5 font-semibold">Submitted</th>
                    <th className="px-3.5 py-2.5 font-semibold">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {upgradeRequests.map((r) => (
                    <tr key={r.id}>
                      <td className="px-3.5 py-2.5 font-mono text-slate-900">{r.reference_code}</td>
                      <td className="px-3.5 py-2.5 font-mono-num">
                        {PRICING_TABLE[r.region_currency].displayPrice}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span
                          className={`font-semibold uppercase ${
                            r.status === 'approved'
                              ? 'text-teal-700'
                              : r.status === 'rejected'
                                ? 'text-red-700'
                                : 'text-amber-900'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono-num text-slate-500">
                        {r.createdAt ? formatNepalDate(r.createdAt) : '—'}
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-500">{r.admin_note || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Account Type Toggle */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">Account mode</h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Switch between Traveler and Business Partner profile labels anytime.
          </p>
        </div>
        <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs shrink-0">
          <button
            type="button"
            onClick={() => void saveUserProfile({ accountType: 'tourist' })}
            className={`px-3.5 py-1.5 rounded-md font-medium transition-colors ${
              (profile?.accountType || 'tourist') === 'tourist'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Tourist
          </button>
          <button
            type="button"
            onClick={() => void saveUserProfile({ accountType: 'business' })}
            className={`px-3.5 py-1.5 rounded-md font-medium transition-colors ${
              profile?.accountType === 'business'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Business Partner
          </button>
        </div>
      </section>

      {/* Editable Travel Preferences */}
      <OnboardingPanel mode="account" />

      {/* Saved Destinations Grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold text-slate-900">
            Bookmarked destinations
          </h2>
          <button
            type="button"
            onClick={() => navigate({ page: 'explore' })}
            className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:text-red-800"
          >
            Explore catalog
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {savedDestinations.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
            No bookmarked destinations yet. Tap the bookmark button on any destination to save it
            here.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {savedDestinations.map((d) => (
              <article
                key={d.slug}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
              >
                <div className="h-36 bg-slate-100 overflow-hidden">
                  <SafeImage
                    src={d.imageUrl}
                    alt={d.name}
                    label={d.name}
                    sublabel={d.region}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      {d.name}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {d.region} · {d.visitDurationLabel} ·{' '}
                      <span className="font-mono-num">{d.elevationM} m</span>
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => navigate({ page: 'destination', slug: d.slug })}
                      className="text-xs font-medium text-red-700 hover:text-red-800 inline-flex items-center gap-1"
                    >
                      Open
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleSaveDestination(d.slug, d.name)}
                      className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-700"
                    >
                      <BookmarkX className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Two-Step Privacy & Data Deletion */}
      <section className="bg-white border border-red-200 rounded-xl p-6 space-y-3">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-red-900">
              Delete account &amp; personal data
            </h2>
            <p className="text-xs text-slate-600 mt-1 max-w-2xl leading-relaxed">
              Permanently deletes your Firebase Authentication sign-in, traveler profile, saved
              trips, bookmarks, Pro personas, business listings, uploaded Cloudinary business
              images, authored reviews, condition reports, pending/rejected upgrade requests, and
              local browser caches. Approved payment records keep totals with name, email, and
              reference codes redacted, and credit wallets are closed at 0 credits without personal
              identifiers. Google may prompt you to confirm your login before proceeding.
            </p>
          </div>
          {!confirmDelete && (
            <button
              type="button"
              onClick={() => {
                setDeleteError(null);
                setConfirmDelete(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete my account
            </button>
          )}
        </div>

        {confirmDelete && (
          <div className="pt-3 border-t border-red-100 space-y-3">
            {deleteError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800"
              >
                {deleteError}
              </div>
            )}
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <input
                type="text"
                value={deleteText}
                onChange={(e) => setDeleteText(e.target.value)}
                placeholder='Type "DELETE" to confirm'
                className="px-3 py-2 text-xs font-mono border border-red-300 rounded-lg bg-white max-w-xs"
              />
              <button
                type="button"
                disabled={deleting || deleteText.trim().toUpperCase() !== 'DELETE'}
                onClick={() => void handleDelete()}
                className="px-4 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-40"
              >
                {deleting
                  ? 'Deleting account…'
                  : deleteError
                    ? 'Retry deletion'
                    : 'Permanently delete account'}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  setConfirmDelete(false);
                  setDeleteText('');
                  setDeleteError(null);
                }}
                className="px-3 py-2 text-xs text-slate-600 hover:text-slate-900 disabled:opacity-40"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
