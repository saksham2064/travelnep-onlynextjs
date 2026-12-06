'use client';

import React, { useRef, useState } from 'react';
import { AlertCircle, Check, Clock, QrCode, ShieldCheck, X } from 'lucide-react';
import { PRICING_TABLE } from '../lib/billing.ts';
import { useApp } from '../context/AppContext.tsx';
import { useWallet } from '../context/WalletContext.tsx';
import { SafeImage } from './SafeImage.tsx';

const SAMPLE_QR_URL =
  process.env.NEXT_PUBLIC_SAMPLE_QR_IMAGE_URL || '/images/sample-payment-qr.png';

export const UpgradeModal: React.FC = () => {
  const { user, signInWithGoogle } = useApp();
  const {
    upgradeModal,
    closeUpgradeModal,
    billingCurrency,
    setBillingCurrency,
    regionCaption,
    isPro,
    upgradeRequests,
    submitUpgradeRequest,
  } = useWallet();

  const [referenceCode, setReferenceCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedOk, setSubmittedOk] = useState(false);
  const qrSectionRef = useRef<HTMLDivElement>(null);
  const refInputRef = useRef<HTMLInputElement>(null);

  if (!upgradeModal) return null;

  const activePrice = PRICING_TABLE[billingCurrency];
  const pendingReq = upgradeRequests.find((r) => r.status === 'pending');

  const scrollToQr = () => {
    qrSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => refInputRef.current?.focus(), 300);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      await signInWithGoogle();
      return;
    }
    if (referenceCode.trim().length < 3) return;
    setSubmitting(true);
    try {
      await submitUpgradeRequest(referenceCode, billingCurrency);
      setReferenceCode('');
      setSubmittedOk(true);
    } finally {
      setSubmitting(false);
    }
  };

  let triggerTitle = '';
  let triggerBody = '';
  if (upgradeModal.reason === 'GUEST_LIMIT_REACHED') {
    triggerTitle = 'Guest AI limit reached (3/3 used today)';
    triggerBody =
      upgradeModal.message ||
      'Sign in with Google to receive 50 free welcome credits plus +10 daily login credits, or switch to Local Ollama (0 cr).';
  } else if (upgradeModal.reason === 'INSUFFICIENT_CREDITS') {
    triggerTitle = `Need ${upgradeModal.required ?? 1} credits (${upgradeModal.available ?? 0} available)`;
    triggerBody =
      upgradeModal.message ||
      'Upgrade to Pro for 2,500 monthly credits, claim your daily +10 bonus when ready, or use free Local Ollama.';
  } else if (upgradeModal.reason === 'PRO_REQUIRED') {
    triggerTitle = `${upgradeModal.feature || 'This feature'} requires Pro`;
    triggerBody =
      upgradeModal.message ||
      'Unlock priority AI routing, file & bulk notes analysis, Markdown/PDF exports, and saved travel personas.';
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upgrade-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full my-8 overflow-hidden shadow-xl">
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-200">
          <div>
            <h2 id="upgrade-modal-title" className="font-display text-xl font-semibold text-slate-900">
              Nepal Companion Plans &amp; AI Credits
            </h2>
            <p className="text-xs text-slate-500 mt-1">{regionCaption}</p>
          </div>
          <button
            type="button"
            onClick={closeUpgradeModal}
            aria-label="Close upgrade modal"
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[82vh] overflow-y-auto">
          {triggerTitle && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 flex items-start gap-3 text-amber-900">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed">
                <p className="font-semibold">{triggerTitle}</p>
                <p className="mt-0.5 text-amber-900/90">{triggerBody}</p>
              </div>
            </div>
          )}

          {/* Segmented currency switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-medium text-slate-600">Select billing region</span>
            <div className="inline-flex p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => void setBillingCurrency('NPR')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  billingCurrency === 'NPR'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Nepal (NPR)
              </button>
              <button
                type="button"
                onClick={() => void setBillingCurrency('USD')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  billingCurrency === 'USD'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                International (USD)
              </button>
            </div>
          </div>

          {/* Side-by-side plan comparison */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="border border-slate-200 rounded-xl p-5 flex flex-col justify-between bg-slate-50/40">
              <div>
                <p className="text-xs font-medium text-slate-500">Free Explorer</p>
                <p className="font-mono-num text-2xl font-semibold text-slate-900 mt-1">
                  {billingCurrency === 'NPR' ? 'NPR 0' : '$0 USD'}
                  <span className="text-xs font-sans font-normal text-slate-500"> / forever</span>
                </p>
                <ul className="mt-4 space-y-2 text-xs text-slate-700">
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-teal-700 shrink-0 mt-0.5" />
                    <span>50 welcome credits upon Google sign-in</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-teal-700 shrink-0 mt-0.5" />
                    <span>+10 daily login bonus (free bucket capped at 100)</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-teal-700 shrink-0 mt-0.5" />
                    <span>Unlimited free Local Ollama chat (0 cr)</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-teal-700 shrink-0 mt-0.5" />
                    <span>12 curated guides, live Open-Meteo weather &amp; offline vault</span>
                  </li>
                </ul>
              </div>
              {!user && (
                <button
                  type="button"
                  onClick={() => {
                    closeUpgradeModal();
                    void signInWithGoogle();
                  }}
                  className="mt-5 w-full py-2 px-4 text-xs font-medium text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
                >
                  Sign in with Google (+50 cr)
                </button>
              )}
            </div>

            <div className="border border-slate-900 rounded-xl p-5 flex flex-col justify-between bg-white">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-red-700">Pro Companion</p>
                  {isPro && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700">
                      <ShieldCheck className="w-3.5 h-3.5" /> Active
                    </span>
                  )}
                </div>
                <p className="font-mono-num text-2xl font-semibold text-slate-900 mt-1">
                  {activePrice.displayPrice}
                  <span className="text-xs font-sans font-normal text-slate-500">
                    {' '}
                    {activePrice.cadence}
                  </span>
                </p>
                <ul className="mt-4 space-y-2 text-xs text-slate-700">
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-teal-700 shrink-0 mt-0.5" />
                    <span>
                      <strong>2,500 monthly paid credits</strong> (free daily bucket spent first)
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-teal-700 shrink-0 mt-0.5" />
                    <span>Priority AI routing with deeper reasoning</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-teal-700 shrink-0 mt-0.5" />
                    <span>File &amp; bulk notes analysis (.txt, .md, .csv, .json)</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-teal-700 shrink-0 mt-0.5" />
                    <span>Export itineraries &amp; replies to Markdown (.md) &amp; PDF</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-teal-700 shrink-0 mt-0.5" />
                    <span>Saved custom assistant prompts &amp; travel personas</span>
                  </li>
                </ul>
              </div>

              <button
                type="button"
                onClick={scrollToQr}
                className="mt-5 w-full inline-flex items-center justify-center gap-2 py-2 px-4 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors"
              >
                <QrCode className="w-3.5 h-3.5" />
                {isPro ? 'Extend 30 days via QR' : 'Pay via QR'}
              </button>
            </div>
          </div>

          {/* Direct Sample Payment QR Section (always visible, NO API-key gateway tabs) */}
          <div
            ref={qrSectionRef}
            className="border border-slate-200 rounded-xl p-5 bg-slate-50/70"
          >
            <div className="grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-5 items-start">
              <div className="space-y-2 text-center">
                <div className="w-[180px] h-[180px] mx-auto bg-white border border-slate-200 rounded-lg p-2 overflow-hidden">
                  <SafeImage
                    src={SAMPLE_QR_URL}
                    alt="Sample manual payment QR code placeholder"
                    label="Sample QR"
                    sublabel={activePrice.displayPrice}
                    className="w-full h-full object-contain"
                  />
                </div>
                <p className="text-[11px] text-slate-500 leading-snug">
                  Sample placeholder QR image — replace via <code className="font-mono">NEXT_PUBLIC_SAMPLE_QR_IMAGE_URL</code> or Cloudinary when launching live billing.
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Manual QR Verification · {activePrice.displayPrice}
                  </h3>
                  <ol className="mt-2 space-y-1 text-xs text-slate-600 list-decimal pl-4">
                    <li>
                      Scan the QR code and transfer exactly{' '}
                      <strong className="font-mono-num text-slate-900">
                        {activePrice.displayPrice}
                      </strong>{' '}
                      for 30 days of Pro (+2,500 credits).
                    </li>
                    <li>
                      Include your account email in the payment remark if supported.
                    </li>
                    <li>
                      Submit the transaction / QR reference code below. An admin verifies and activates Pro on your wallet.
                    </li>
                  </ol>
                </div>

                {pendingReq && (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-xs text-amber-900 flex items-center gap-2">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Pending verification on file: ref{' '}
                      <strong className="font-mono-num">{pendingReq.reference_code}</strong> (
                      {PRICING_TABLE[pendingReq.region_currency].displayPrice}).
                    </span>
                  </div>
                )}

                {submittedOk && !pendingReq && (
                  <p className="text-xs text-teal-700 font-medium">
                    Reference received. Thank you.
                  </p>
                )}

                <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col sm:flex-row gap-2">
                  <input
                    ref={refInputRef}
                    type="text"
                    required
                    minLength={3}
                    maxLength={120}
                    value={referenceCode}
                    onChange={(e) => setReferenceCode(e.target.value)}
                    placeholder="Enter payment / QR reference code"
                    className="flex-1 px-3 py-2 text-xs font-mono-num bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:font-sans placeholder:text-slate-400"
                  />
                  <button
                    type="submit"
                    disabled={submitting || (Boolean(user) && referenceCode.trim().length < 3)}
                    className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-55 whitespace-nowrap shrink-0"
                  >
                    {!user
                      ? 'Sign in & submit'
                      : submitting
                        ? 'Submitting…'
                        : 'Submit reference'}
                  </button>
                </form>
              </div>
            </div>
          </div>

          {/* Transparent 4-tile AI Action Credit Schedule */}
          <div>
            <p className="text-xs font-semibold text-slate-900 mb-2.5">
              AI Action Credit Schedule
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="border border-slate-200 rounded-lg p-3 bg-white">
                <p className="font-mono-num text-sm font-semibold text-teal-700">0 cr</p>
                <p className="text-xs font-medium text-slate-900 mt-0.5">Local Ollama</p>
                <p className="text-[11px] text-slate-500 mt-0.5">Always free via your machine</p>
              </div>
              <div className="border border-slate-200 rounded-lg p-3 bg-white">
                <p className="font-mono-num text-sm font-semibold text-slate-900">1 cr</p>
                <p className="text-xs font-medium text-slate-900 mt-0.5">Standard AI</p>
                <p className="text-[11px] text-slate-500 mt-0.5">Chat, explain, 1-day regen</p>
              </div>
              <div className="border border-slate-200 rounded-lg p-3 bg-white">
                <p className="font-mono-num text-sm font-semibold text-slate-900">3 cr</p>
                <p className="text-xs font-medium text-slate-900 mt-0.5">Full Itinerary</p>
                <p className="text-[11px] text-slate-500 mt-0.5">Multi-day trip generation</p>
              </div>
              <div className="border border-slate-200 rounded-lg p-3 bg-white">
                <p className="font-mono-num text-sm font-semibold text-red-700">5 cr · PRO</p>
                <p className="text-xs font-medium text-slate-900 mt-0.5">Heavy File</p>
                <p className="text-[11px] text-slate-500 mt-0.5">Bulk travel notes audit</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
