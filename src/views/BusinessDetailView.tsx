'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  Flag,
  MapPin,
  MessageCircle,
  MessageSquare,
  Phone,
  ShieldCheck,
  Star,
  Trash2,
  XCircle,
} from 'lucide-react';
import { formatCurrency, safeExternalHttpUrl } from '../data/nepalData.ts';
import { useApp } from '../context/AppContext.tsx';
import { NepalMap } from '../components/NepalMap.tsx';
import { pickToneForClimate, SafeImage } from '../components/SafeImage.tsx';

export const BusinessDetailView: React.FC<{ id: string }> = ({ id }) => {
  const {
    businesses,
    destinations,
    reviews,
    user,
    isAdmin,
    signInWithGoogle,
    navigate,
    deleteBusiness,
    moderateBusiness,
    addReview,
    updateReview,
    deleteReview,
    replyToReview,
    submitReport,
    showToast,
  } = useApp();

  const biz = businesses.find((b) => b.id === id);
  const linkedDest = useMemo(
    () => (biz ? destinations.find((d) => d.slug === biz.destinationSlug) : undefined),
    [biz, destinations]
  );

  const isOwner = Boolean(user && biz && !biz.isSeed && biz.ownerId === user.uid);
  const canDelete = Boolean(biz && !biz.isSeed && (isOwner || isAdmin));
  const canView = Boolean(
    biz && ((biz.isVerified && biz.verificationStatus === 'verified') || isOwner || isAdmin)
  );

  // Safe two-step delete confirmation
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);

  // Reviews state
  const [revRating, setRevRating] = useState(5);
  const [revTitle, setRevTitle] = useState('');
  const [revBody, setRevBody] = useState('');
  const [revMonth, setRevMonth] = useState('');
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [revBusy, setRevBusy] = useState(false);
  const [confirmDeleteRevId, setConfirmDeleteRevId] = useState<string | null>(null);

  // Owner reply state
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [savingReplyId, setSavingReplyId] = useState<string | null>(null);

  // Flag outdated listing form
  const [reportOpen, setReportOpen] = useState(false);
  const [reportNote, setReportNote] = useState('');
  const [reportBusy, setReportBusy] = useState(false);

  const bizReviews = useMemo(
    () =>
      reviews.filter(
        (r) =>
          r.targetType === 'business' &&
          r.targetId === id &&
          (r.moderationStatus === 'approved' || (user && r.authorId === user.uid) || isOwner || isAdmin)
      ),
    [reviews, id, user, isOwner, isAdmin]
  );

  const avgRating = useMemo(() => {
    if (bizReviews.length === 0) return biz?.rating ?? null;
    const sum = bizReviews.reduce((acc, r) => acc + r.rating, 0);
    return sum / bizReviews.length;
  }, [bizReviews, biz?.rating]);

  const relatedBusinesses = useMemo(() => {
    if (!biz) return [];
    const sameDest = businesses.filter(
      (b) =>
        b.id !== biz.id &&
        b.isVerified &&
        b.verificationStatus === 'verified' &&
        b.destinationSlug === biz.destinationSlug
    );
    const sameRegion = businesses.filter(
      (b) =>
        b.id !== biz.id &&
        b.isVerified &&
        b.verificationStatus === 'verified' &&
        b.destinationSlug !== biz.destinationSlug &&
        b.region === biz.region
    );
    return [...sameDest, ...sameRegion].slice(0, 3);
  }, [biz, businesses]);

  if (!biz || !canView) {
    return (
      <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-20 text-center space-y-4">
        <h1 className="font-display text-2xl font-semibold text-slate-900">
          Business listing not found
        </h1>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          This listing may have been removed by its owner, or it is awaiting admin verification
          before appearing publicly.
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => navigate({ page: 'directory' })}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
          >
            Back to Directory
          </button>
          <button
            type="button"
            onClick={() => navigate({ page: 'business' })}
            className="px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
          >
            Business Portal
          </button>
        </div>
      </div>
    );
  }

  const safeBook = safeExternalHttpUrl(biz.bookingUrl);
  const cleanWa = biz.whatsapp.replace(/[^0-9]/g, '');
  const osmUrl = `https://www.openstreetmap.org/?mlat=${encodeURIComponent(biz.lat.toFixed(5))}&mlon=${encodeURIComponent(biz.lng.toFixed(5))}#map=15/${encodeURIComponent(biz.lat.toFixed(5))}/${encodeURIComponent(biz.lng.toFixed(5))}`;

  const handleCopyPhone = async () => {
    if (!biz.contactPhone) return;
    try {
      await navigator.clipboard.writeText(biz.contactPhone);
      setCopiedPhone(true);
      showToast('Phone number copied to clipboard.', 'success');
      setTimeout(() => setCopiedPhone(false), 2000);
    } catch {
      showToast(`Phone: ${biz.contactPhone}`, 'neutral');
    }
  };

  const handleDeleteListing = async () => {
    setDeleting(true);
    try {
      await deleteBusiness(biz.id);
      navigate({ page: isOwner ? 'business' : 'directory' });
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      await signInWithGoogle();
      return;
    }
    if (revTitle.trim().length < 2 || revBody.trim().length < 5) return;
    setRevBusy(true);
    try {
      if (editingReviewId) {
        await updateReview(editingReviewId, {
          rating: revRating,
          title: revTitle,
          body: revBody,
          visitMonth: revMonth,
        });
        setEditingReviewId(null);
      } else {
        await addReview({
          targetType: 'business',
          targetId: biz.id,
          businessOwnerId: biz.ownerId,
          rating: revRating,
          title: revTitle,
          body: revBody,
          visitMonth: revMonth,
        });
      }
      setRevTitle('');
      setRevBody('');
      setRevMonth('');
      setRevRating(5);
    } finally {
      setRevBusy(false);
    }
  };

  const handleReplySubmit = async (reviewId: string) => {
    const text = (replyDrafts[reviewId] ?? '').trim();
    if (!text) return;
    setSavingReplyId(reviewId);
    try {
      await replyToReview(reviewId, text);
      setReplyDrafts((prev) => ({ ...prev, [reviewId]: '' }));
    } finally {
      setSavingReplyId(null);
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      if (!navigator.onLine) {
        showToast('Sign in with Google while online before submitting reports.', 'warning');
        return;
      }
      await signInWithGoogle();
      return;
    }
    if (reportNote.trim().length < 10) return;
    setReportBusy(true);
    try {
      await submitReport({
        category: 'incorrect_business',
        targetSlug: biz.destinationSlug,
        locationName: biz.name,
        description: reportNote.trim(),
      });
      setReportNote('');
      setReportOpen(false);
    } finally {
      setReportBusy(false);
    }
  };

  return (
    <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-8 space-y-10">
      {/* Breadcrumb & Management Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-xs text-slate-600">
          <button
            type="button"
            onClick={() => navigate({ page: 'directory' })}
            className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Directory
          </button>
          {linkedDest && (
            <>
              <span className="text-slate-300">/</span>
              <button
                type="button"
                onClick={() => navigate({ page: 'destination', slug: linkedDest.slug })}
                className="hover:text-red-700 transition-colors"
              >
                {linkedDest.name}
              </button>
            </>
          )}
        </div>

        {(isOwner || isAdmin) && !biz.isSeed && (
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && biz.verificationStatus !== 'verified' && (
              <button
                type="button"
                onClick={() => void moderateBusiness(biz.id, 'verified')}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Approve
              </button>
            )}
            {isAdmin && biz.verificationStatus === 'verified' && (
              <button
                type="button"
                onClick={() => void moderateBusiness(biz.id, 'rejected')}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg"
              >
                <XCircle className="w-3.5 h-3.5" /> Unpublish
              </button>
            )}
            {isOwner && (
              <button
                type="button"
                onClick={() => navigate({ page: 'business' })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
              >
                <Edit3 className="w-3.5 h-3.5" /> Edit in Portal
              </button>
            )}
            {canDelete &&
              (confirmDelete ? (
                <div className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-lg px-2 py-1">
                  <span className="text-[11px] font-medium text-red-900 px-1">Delete permanently?</span>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => void handleDeleteListing()}
                    className="px-2.5 py-1 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-md disabled:opacity-50"
                  >
                    {deleting ? 'Deleting…' : 'Confirm'}
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => setConfirmDelete(false)}
                    className="px-2 py-1 text-xs text-slate-600 hover:text-slate-900"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete listing
                </button>
              ))}
          </div>
        )}
      </div>

      {/* Pending / Rejected Notice for Owner or Admin */}
      {biz.verificationStatus !== 'verified' && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs flex items-center gap-2 ${
            biz.verificationStatus === 'rejected'
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          {biz.verificationStatus === 'rejected' ? (
            <XCircle className="w-4 h-4 shrink-0" />
          ) : (
            <Clock className="w-4 h-4 shrink-0" />
          )}
          <span>
            <strong>
              {biz.verificationStatus === 'rejected'
                ? 'Listing rejected — hidden from public directory.'
                : 'Pending admin verification — preview only.'}
            </strong>{' '}
            Only the listing owner and verified admins can view this page until approved.
          </span>
        </div>
      )}

      {/* Hero Photo & Key Contact Card */}
      <section className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-8 items-stretch">
        <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100 min-h-[300px]">
          <SafeImage
            src={biz.imageUrl}
            alt={biz.name}
            label={biz.name}
            sublabel={`${biz.category} · ${biz.region}`}
            tone="valley"
            loading="eager"
            className="w-full h-full object-cover"
          />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-7 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-slate-500">
                {biz.category} · {biz.region} ·{' '}
                <span className="capitalize">{biz.priceRange}</span>
              </p>
              {biz.isVerified && biz.verificationStatus === 'verified' && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 shrink-0">
                  <ShieldCheck className="w-3.5 h-3.5" /> Verified partner
                </span>
              )}
            </div>

            <h1 className="font-display text-3xl font-semibold text-slate-900 mt-1.5 leading-tight">
              {biz.name}
            </h1>

            <p className="text-xs text-slate-500 mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1 text-slate-700">
                <MapPin className="w-3.5 h-3.5 text-red-700" />
                {linkedDest ? linkedDest.name : biz.destinationSlug}, {biz.region}
              </span>
              {avgRating !== null && (
                <span className="inline-flex items-center gap-1 font-mono-num text-amber-700 font-semibold">
                  <Star className="w-3.5 h-3.5 fill-current" />
                  {avgRating.toFixed(1)}/5 ({bizReviews.length}{' '}
                  {bizReviews.length === 1 ? 'review' : 'reviews'})
                </span>
              )}
            </p>

            <dl className="grid grid-cols-2 gap-4 mt-6 pt-5 border-t border-slate-100 text-xs">
              <div>
                <dt className="text-slate-500">Typical rate (NPR)</dt>
                <dd className="font-mono-num text-sm font-semibold text-slate-900 mt-0.5">
                  {formatCurrency(biz.minPriceNpr, 'NPR')}–{formatCurrency(biz.maxPriceNpr, 'NPR')}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Approx. USD range</dt>
                <dd className="font-mono-num text-sm font-semibold text-slate-900 mt-0.5">
                  {formatCurrency(biz.minPriceNpr, 'USD')}–{formatCurrency(biz.maxPriceNpr, 'USD')}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Opening hours</dt>
                <dd className="text-slate-900 font-medium mt-0.5 flex items-start gap-1">
                  <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>{biz.openingHours || 'Confirm directly'}</span>
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Seasonal availability</dt>
                <dd className="text-slate-900 font-medium mt-0.5 flex items-start gap-1">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>{biz.availabilityNote || 'Open year-round'}</span>
                </dd>
              </div>
            </dl>

            {biz.isSeed && (
              <p className="text-[11px] text-slate-400 mt-4">
                Curated directory record · Contact partner directly for live room or guide slots.
              </p>
            )}
          </div>

          {/* Direct Contact Actions */}
          <div className="mt-6 pt-5 border-t border-slate-100 space-y-2.5">
            <div className="flex flex-wrap gap-2">
              {biz.contactPhone && (
                <a
                  href={`tel:${biz.contactPhone.replace(/[^0-9+]/g, '')}`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Phone className="w-3.5 h-3.5" /> Call {biz.contactPhone}
                </a>
              )}
              {cleanWa && (
                <a
                  href={`https://wa.me/${cleanWa}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                </a>
              )}
              {safeBook && (
                <a
                  href={safeBook}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Website
                </a>
              )}
              {biz.contactPhone && (
                <button
                  type="button"
                  onClick={() => void handleCopyPhone()}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
                >
                  {copiedPhone ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-teal-700" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> Copy phone
                    </>
                  )}
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              Direct booking only — zero platform commission or middleman markup.
            </p>
          </div>
        </div>
      </section>

      {/* Main Details Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-8">
        <div className="space-y-6">
          {/* Full Overview */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-xl font-semibold text-slate-900">
              About {biz.name}
            </h2>
            <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line max-w-prose">
              {biz.description}
            </p>

            {biz.bookingInstructions && (
              <div className="pt-4 border-t border-slate-100">
                <h3 className="font-display text-sm font-semibold text-slate-900 mb-1.5">
                  Direct booking instructions
                </h3>
                <p className="text-sm text-slate-700 bg-slate-50 border border-slate-200/80 rounded-lg px-4 py-3 leading-relaxed">
                  {biz.bookingInstructions}
                </p>
              </div>
            )}
          </section>

          {/* Facilities & Services */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 pb-2.5 border-b border-slate-100">
                Services offered ({biz.services.length})
              </h2>
              {biz.services.length === 0 ? (
                <p className="text-xs text-slate-500 mt-3">
                  Contact partner directly for a tailored service list.
                </p>
              ) : (
                <ul className="mt-3 space-y-2 text-sm text-slate-700">
                  {biz.services.map((srv, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                      <span>{srv}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 pb-2.5 border-b border-slate-100">
                Facilities &amp; amenities ({biz.facilities.length})
              </h2>
              {biz.facilities.length === 0 ? (
                <p className="text-xs text-slate-500 mt-3">
                  Standard local amenities — confirm specific needs ahead of arrival.
                </p>
              ) : (
                <ul className="mt-3 space-y-2 text-sm text-slate-700">
                  {biz.facilities.map((fac, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                      <span>{fac}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {/* Practical Reference Table */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Complete listing profile
            </h2>
            <dl className="divide-y divide-slate-100 text-sm">
              <div className="py-2.5 first:pt-0 grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-1">
                <dt className="text-xs font-medium text-slate-500">Listing category</dt>
                <dd className="text-slate-900">{biz.category}</dd>
              </div>
              <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-1">
                <dt className="text-xs font-medium text-slate-500">Region &amp; hub</dt>
                <dd className="text-slate-900">
                  {linkedDest ? linkedDest.name : biz.destinationSlug} ({biz.region})
                </dd>
              </div>
              <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-1">
                <dt className="text-xs font-medium text-slate-500">Price bracket</dt>
                <dd className="text-slate-900 font-mono-num">
                  <span className="capitalize font-sans">{biz.priceRange}</span> ·{' '}
                  {formatCurrency(biz.minPriceNpr, 'NPR')}–{formatCurrency(biz.maxPriceNpr, 'NPR')}
                </dd>
              </div>
              <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-1">
                <dt className="text-xs font-medium text-slate-500">Phone / WhatsApp</dt>
                <dd className="text-slate-900 font-mono-num">
                  {biz.contactPhone || '—'}
                  {biz.whatsapp ? ` · WhatsApp: ${biz.whatsapp}` : ''}
                </dd>
              </div>
              <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-1">
                <dt className="text-xs font-medium text-slate-500">Hours &amp; seasonality</dt>
                <dd className="text-slate-900">
                  {biz.openingHours || 'Confirm directly'}
                  {biz.availabilityNote ? ` · ${biz.availabilityNote}` : ''}
                </dd>
              </div>
              <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-1">
                <dt className="text-xs font-medium text-slate-500">GPS coordinates</dt>
                <dd className="text-slate-900 font-mono-num flex items-center gap-3 flex-wrap">
                  <span>
                    {biz.lat.toFixed(5)}°N, {biz.lng.toFixed(5)}°E
                  </span>
                  <a
                    href={osmUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-sans text-xs font-medium text-red-700 hover:underline inline-flex items-center gap-1"
                  >
                    OpenStreetMap <ExternalLink className="w-3 h-3" />
                  </a>
                </dd>
              </div>
              <div className="py-2.5 last:pb-0 grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-1">
                <dt className="text-xs font-medium text-slate-500">Verification status</dt>
                <dd className="text-slate-900 capitalize flex items-center gap-4">
                  <span>{biz.verificationStatus}</span>
                  {!biz.isSeed && (
                    <span className="text-xs text-slate-500 inline-flex items-center gap-3 font-mono-num">
                      <span className="inline-flex items-center gap-1">
                        <Eye className="w-3 h-3" /> {biz.viewCount} views
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MessageSquare className="w-3 h-3" /> {biz.enquiryCount} enquiries
                      </span>
                    </span>
                  )}
                </dd>
              </div>
            </dl>
          </section>
        </div>

        {/* Right Column: Map, Linked Destination Card, Report Issue */}
        <div className="space-y-6">
          <section className="space-y-2">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Location map{' '}
              <span className="font-mono-num text-xs font-normal text-slate-500">
                ({biz.lat.toFixed(4)}, {biz.lng.toFixed(4)})
              </span>
            </h2>
            <NepalMap
              pins={[
                {
                  id: biz.id,
                  lat: biz.lat,
                  lng: biz.lng,
                  title: biz.name,
                  subtitle: `${biz.category} · ${formatCurrency(biz.minPriceNpr, 'NPR')}–${formatCurrency(biz.maxPriceNpr, 'NPR')}`,
                  kind: 'business',
                },
                ...(linkedDest
                  ? [
                      {
                        id: linkedDest.slug,
                        lat: linkedDest.lat,
                        lng: linkedDest.lng,
                        title: linkedDest.name,
                        subtitle: `${linkedDest.elevationM.toLocaleString('en-US')}m hub`,
                        kind: 'destination' as const,
                        onSelect: () => navigate({ page: 'destination', slug: linkedDest.slug }),
                      },
                    ]
                  : []),
              ]}
              center={[biz.lat, biz.lng]}
              zoom={13}
              heightClass="h-72"
            />
          </section>

          {linkedDest && (
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="aspect-[16/9] bg-slate-100">
                <SafeImage
                  src={linkedDest.imageUrl}
                  alt={linkedDest.name}
                  label={linkedDest.name}
                  sublabel={`${linkedDest.region} · ${linkedDest.elevationM.toLocaleString('en-US')}m`}
                  tone={pickToneForClimate(linkedDest.climate, linkedDest.category)}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-5 space-y-3">
                <div>
                  <p className="text-[11px] font-medium text-teal-700">Linked destination guide</p>
                  <h3 className="font-display text-lg font-semibold text-slate-900 mt-0.5">
                    {linkedDest.name}
                  </h3>
                  <p className="text-xs text-slate-500 font-mono-num mt-0.5">
                    {linkedDest.elevationM.toLocaleString('en-US')}m · {linkedDest.visitDurationLabel} ·{' '}
                    {formatCurrency(linkedDest.minDailyNpr, 'NPR')}–
                    {formatCurrency(linkedDest.maxDailyNpr, 'NPR')}/day
                  </p>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">
                  {linkedDest.shortDescription}
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => navigate({ page: 'destination', slug: linkedDest.slug })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                  >
                    Read destination guide <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate({ page: 'planner', addSlug: linkedDest.slug })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
                  >
                    <Compass className="w-3.5 h-3.5 text-red-700" /> Add to Trip
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* Flag Outdated Business Details */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold text-slate-900 inline-flex items-center gap-1.5">
                <Flag className="w-3.5 h-3.5 text-slate-400" />
                Spot outdated details?
              </h2>
              <button
                type="button"
                onClick={() => setReportOpen((o) => !o)}
                className="text-xs font-medium text-red-700 hover:underline"
              >
                {reportOpen ? 'Close' : 'Report update'}
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Let our admin team know if the phone number, hours, pricing, or map pin changed.
            </p>
            {reportOpen && (
              <form onSubmit={(e) => void handleReportSubmit(e)} className="space-y-2.5 pt-1">
                <textarea
                  required
                  minLength={10}
                  maxLength={1500}
                  rows={3}
                  value={reportNote}
                  onChange={(e) => setReportNote(e.target.value)}
                  placeholder="Describe what needs correcting (e.g. updated phone number, closed for monsoon)…"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={reportBusy}
                  className="w-full py-2 px-3 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50"
                >
                  {reportBusy
                    ? 'Submitting…'
                    : user
                      ? 'Submit correction'
                      : 'Sign in to submit'}
                </button>
              </form>
            )}
          </section>
        </div>
      </div>

      {/* All Customer Reviews + Owner Reply */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-xl font-semibold text-slate-900">
            Traveler reviews ({bizReviews.length})
          </h2>
          {avgRating !== null && (
            <span className="inline-flex items-center gap-1 text-xs font-mono-num font-semibold text-amber-700">
              <Star className="w-3.5 h-3.5 fill-current" /> {avgRating.toFixed(1)} average
            </span>
          )}
        </div>

        {bizReviews.length === 0 ? (
          <p className="text-sm text-slate-500">
            No traveler reviews yet. Share your honest experience below after visiting.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {bizReviews.map((rev) => {
              const isMine = Boolean(user && rev.authorId === user.uid && !rev.isSeed);
              return (
                <div key={rev.id} className="py-4 first:pt-0 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{rev.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-0.5 text-amber-600 font-mono-num font-semibold">
                          <Star className="w-3 h-3 fill-current" /> {rev.rating}/5
                        </span>
                        <span>·</span>
                        <span>{rev.authorName}</span>
                        {rev.visitMonth && (
                          <>
                            <span>·</span>
                            <span>Visited {rev.visitMonth}</span>
                          </>
                        )}
                      </p>
                    </div>
                    {isMine && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingReviewId(rev.id);
                            setRevRating(rev.rating);
                            setRevTitle(rev.title);
                            setRevBody(rev.body);
                            setRevMonth(rev.visitMonth || '');
                          }}
                          aria-label="Edit review"
                          className="p-1.5 text-slate-500 hover:text-slate-900 border border-slate-200 rounded-md"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {confirmDeleteRevId === rev.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteRevId(null);
                                void deleteReview(rev.id);
                              }}
                              className="px-2 py-1 text-[11px] font-medium text-white bg-red-700 rounded-md"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteRevId(null)}
                              className="px-1.5 py-1 text-[11px] text-slate-500 hover:text-slate-900"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteRevId(rev.id)}
                            aria-label="Delete review"
                            className="p-1.5 text-slate-500 hover:text-red-700 border border-slate-200 rounded-md"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <p className="text-sm text-slate-700 leading-relaxed">{rev.body}</p>

                  {rev.businessResponse && (
                    <div className="text-xs text-teal-900 bg-teal-50/80 border border-teal-100 rounded-lg px-3.5 py-2.5">
                      <strong className="text-teal-800">Partner reply:</strong>{' '}
                      {rev.businessResponse}
                    </div>
                  )}

                  {isOwner && !rev.isSeed && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        maxLength={800}
                        value={replyDrafts[rev.id] ?? ''}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [rev.id]: e.target.value }))
                        }
                        placeholder={
                          rev.businessResponse ? 'Update public reply…' : 'Write a public reply…'
                        }
                        className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                      />
                      <button
                        type="button"
                        disabled={savingReplyId === rev.id || !(replyDrafts[rev.id] ?? '').trim()}
                        onClick={() => void handleReplySubmit(rev.id)}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50"
                      >
                        {savingReplyId === rev.id ? 'Saving…' : 'Reply'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <form
          onSubmit={(e) => void handleReviewSubmit(e)}
          className="pt-5 border-t border-slate-200 space-y-3"
        >
          <h3 className="font-display text-sm font-semibold text-slate-900">
            {editingReviewId ? 'Edit your review' : `Review ${biz.name}`}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={revRating}
              onChange={(e) => setRevRating(Number(e.target.value))}
              className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            >
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n} / 5 stars
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={revTitle}
              onChange={(e) => setRevTitle(e.target.value)}
              placeholder="Short headline"
              className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              maxLength={40}
              value={revMonth}
              onChange={(e) => setRevMonth(e.target.value)}
              placeholder="Visit month (e.g. Nov 2026)"
              className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            />
          </div>
          <textarea
            required
            minLength={5}
            maxLength={1500}
            rows={3}
            value={revBody}
            onChange={(e) => setRevBody(e.target.value)}
            placeholder="Share service quality, cleanliness, pricing accuracy, or communication notes…"
            className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
          />
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={revBusy}
              className="px-4 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors disabled:opacity-55"
            >
              {revBusy
                ? 'Saving…'
                : editingReviewId
                  ? 'Update review'
                  : user
                    ? 'Post review'
                    : 'Sign in to post review'}
            </button>
            {editingReviewId && (
              <button
                type="button"
                onClick={() => {
                  setEditingReviewId(null);
                  setRevTitle('');
                  setRevBody('');
                  setRevMonth('');
                }}
                className="px-3 py-2 text-xs text-slate-600 hover:text-slate-900"
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      </section>

      {/* Related Verified Partners Nearby */}
      {relatedBusinesses.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-xl font-semibold text-slate-900">
              More verified partners nearby
            </h2>
            <button
              type="button"
              onClick={() => navigate({ page: 'directory', destinationSlug: biz.destinationSlug })}
              className="text-xs font-medium text-red-700 hover:underline"
            >
              View all in {linkedDest ? linkedDest.name : biz.region}
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            {relatedBusinesses.map((rb) => (
              <button
                key={rb.id}
                type="button"
                onClick={() => navigate({ page: 'businessDetail', id: rb.id })}
                className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl overflow-hidden transition-colors"
              >
                <div className="aspect-[16/10] bg-slate-100">
                  <SafeImage
                    src={rb.imageUrl}
                    alt={rb.name}
                    label={rb.name}
                    sublabel={`${rb.category} · ${rb.region}`}
                    tone="valley"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-4 space-y-1">
                  <p className="text-xs text-slate-500">
                    {rb.category} ·{' '}
                    <span className="font-mono-num">
                      {formatCurrency(rb.minPriceNpr, 'NPR')}–{formatCurrency(rb.maxPriceNpr, 'NPR')}
                    </span>
                  </p>
                  <p className="font-display text-base font-semibold text-slate-900">{rb.name}</p>
                  <p className="text-xs text-slate-600 line-clamp-2">{rb.description}</p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
