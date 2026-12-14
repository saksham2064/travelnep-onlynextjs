'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  ExternalLink,
  List,
  Map as MapIcon,
  MessageCircle,
  Phone,
  Search,
  ShieldCheck,
  Star,
  Trash2,
} from 'lucide-react';
import { formatCurrency, safeExternalHttpUrl } from '../data/nepalData.ts';
import { useApp } from '../context/AppContext.tsx';
import { NepalMap } from '../components/NepalMap.tsx';
import { SafeImage } from '../components/SafeImage.tsx';
import type { BusinessCategory } from '../types/index.ts';

const CATEGORIES: Array<BusinessCategory | 'all'> = [
  'all',
  'Hotel',
  'Restaurant',
  'Trekking Agency',
  'Guide',
  'Transport',
];

export const DirectoryView: React.FC<{ initialDestinationSlug?: string }> = ({
  initialDestinationSlug = 'all',
}) => {
  const {
    businesses,
    destinations,
    reviews,
    addReview,
    deleteBusiness,
    user,
    isAdmin,
    signInWithGoogle,
    navigate,
  } = useApp();

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<BusinessCategory | 'all'>('all');
  const [region, setRegion] = useState('all');
  const [destSlug, setDestSlug] = useState(initialDestinationSlug || 'all');
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [reviewingBizId, setReviewingBizId] = useState<string | null>(null);
  const [revRating, setRevRating] = useState(5);
  const [revTitle, setRevTitle] = useState('');
  const [revBody, setRevBody] = useState('');
  const [revBusy, setRevBusy] = useState(false);

  const verifiedList = useMemo(
    () =>
      businesses.filter((b) => {
        if (!b.isVerified || b.verificationStatus !== 'verified') return false;
        if (category !== 'all' && b.category !== category) return false;
        if (region !== 'all' && b.region !== region) return false;
        if (destSlug !== 'all' && b.destinationSlug !== destSlug) return false;
        if (query.trim()) {
          const q = query.toLowerCase();
          const hay = `${b.name} ${b.category} ${b.region} ${b.description} ${b.services.join(' ')} ${b.facilities.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      }),
    [businesses, category, region, destSlug, query]
  );

  const regions = useMemo(
    () => Array.from(new Set(destinations.map((d) => d.region))).sort((a, b) => a.localeCompare(b, 'en-US')),
    [destinations]
  );

  const handleSubmitReview = async (bizId: string, ownerId: string, e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      await signInWithGoogle();
      return;
    }
    if (revTitle.trim().length < 2 || revBody.trim().length < 5) return;
    setRevBusy(true);
    try {
      await addReview({
        targetType: 'business',
        targetId: bizId,
        businessOwnerId: ownerId,
        rating: revRating,
        title: revTitle,
        body: revBody,
      });
      setReviewingBizId(null);
      setRevTitle('');
      setRevBody('');
      setRevRating(5);
    } finally {
      setRevBusy(false);
    }
  };

  return (
    <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-slate-900">
            Verified Local Directory
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Admin-reviewed hotels, restaurants, trekking agencies, guides, and transport. Contact partners directly — no middleman fees.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start md:self-auto">
          <button
            type="button"
            onClick={() => navigate({ page: 'business' })}
            className="px-3.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            Business Portal
          </button>
          <div className="inline-flex p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md ${
                viewMode === 'list' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <List className="w-3.5 h-3.5" /> List
            </button>
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md ${
                viewMode === 'map' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" /> Map
            </button>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search partner or service…"
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as BusinessCategory | 'all')}
          className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
        >
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c === 'all' ? 'All categories' : c}
            </option>
          ))}
        </select>
        <select
          value={region}
          onChange={(e) => setRegion(e.target.value)}
          className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
        >
          <option value="all">All regions</option>
          {regions.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <select
          value={destSlug}
          onChange={(e) => setDestSlug(e.target.value)}
          className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
        >
          <option value="all">All destinations</option>
          {destinations.map((d) => (
            <option key={d.slug} value={d.slug}>
              {d.name}
            </option>
          ))}
        </select>
      </div>

      {viewMode === 'map' ? (
        <NepalMap
          pins={verifiedList.map((b) => ({
            id: b.id,
            lat: b.lat,
            lng: b.lng,
            title: b.name,
            subtitle: `${b.category} · ${formatCurrency(b.minPriceNpr, 'NPR')}–${formatCurrency(b.maxPriceNpr, 'NPR')}`,
            kind: 'business',
            onSelect: () => navigate({ page: 'businessDetail', id: b.id }),
          }))}
          heightClass="h-[520px]"
        />
      ) : verifiedList.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-600">
          No verified partners match those filters yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {verifiedList.map((b) => {
            const destName =
              destinations.find((d) => d.slug === b.destinationSlug)?.name || b.destinationSlug;
            const bizReviews = reviews.filter(
              (r) =>
                r.targetType === 'business' &&
                r.targetId === b.id &&
                r.moderationStatus === 'approved'
            );
            const safeBook = safeExternalHttpUrl(b.bookingUrl);
            const cleanWa = b.whatsapp.replace(/[^0-9]/g, '');

            const canDelete = Boolean(
              !b.isSeed && ((user && b.ownerId === user.uid) || isAdmin)
            );

            return (
              <article
                key={b.id}
                className="group bg-white border border-slate-200 hover:border-slate-300 rounded-xl overflow-hidden flex flex-col transition-colors"
              >
                <button
                  type="button"
                  onClick={() => navigate({ page: 'businessDetail', id: b.id })}
                  className="aspect-[16/9] w-full bg-slate-100 overflow-hidden text-left block"
                >
                  <SafeImage
                    src={b.imageUrl}
                    alt={b.name}
                    label={b.name}
                    sublabel={`${b.category} · ${b.region}`}
                    tone="valley"
                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                  />
                </button>
                <div className="p-6 flex-1 flex flex-col justify-between space-y-4">
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs text-slate-500">
                          {b.category} ·{' '}
                          <button
                            type="button"
                            onClick={() =>
                              navigate({ page: 'destination', slug: b.destinationSlug })
                            }
                            className="hover:text-red-700 underline-offset-2 hover:underline"
                          >
                            {destName}
                          </button>{' '}
                          · {b.priceRange}
                        </p>
                        <h2 className="font-display text-xl font-semibold text-slate-900 mt-0.5">
                          <button
                            type="button"
                            onClick={() => navigate({ page: 'businessDetail', id: b.id })}
                            className="text-left hover:text-red-700 transition-colors"
                          >
                            {b.name}
                          </button>
                        </h2>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 shrink-0">
                        <ShieldCheck className="w-3.5 h-3.5" /> Verified
                      </span>
                    </div>

                    <p className="text-sm text-slate-600 leading-relaxed">{b.description}</p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-700 pt-1">
                      <span className="font-mono-num font-semibold text-slate-900">
                        {formatCurrency(b.minPriceNpr, 'NPR')}–{formatCurrency(b.maxPriceNpr, 'NPR')}
                      </span>
                      {b.openingHours && (
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <Clock className="w-3 h-3" /> {b.openingHours}
                        </span>
                      )}
                    </div>

                    {b.services.length > 0 && (
                      <p className="text-xs text-slate-500">
                        Services: <span className="text-slate-700">{b.services.join(' · ')}</span>
                      </p>
                    )}
                    {b.facilities.length > 0 && (
                      <p className="text-xs text-slate-500">
                        Facilities:{' '}
                        <span className="text-slate-700">{b.facilities.slice(0, 5).join(' · ')}</span>
                        {b.facilities.length > 5 && ` +${b.facilities.length - 5} more`}
                      </p>
                    )}

                    {b.bookingInstructions && (
                      <p className="text-xs text-slate-600 bg-slate-50 border border-slate-100 rounded-lg px-3 py-2">
                        {b.bookingInstructions}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                      {b.contactPhone && (
                        <a
                          href={`tel:${b.contactPhone.replace(/[^0-9+]/g, '')}`}
                          className="inline-flex items-center gap-1.5 font-mono-num text-slate-800 hover:text-red-700"
                        >
                          <Phone className="w-3.5 h-3.5 text-slate-400" /> {b.contactPhone}
                        </a>
                      )}
                      {cleanWa && (
                        <a
                          href={`https://wa.me/${cleanWa}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-teal-700 font-medium hover:underline"
                        >
                          <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                        </a>
                      )}
                      {safeBook && (
                        <a
                          href={safeBook}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-red-700 font-medium hover:underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> Direct website
                        </a>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
                      <button
                        type="button"
                        onClick={() => navigate({ page: 'businessDetail', id: b.id })}
                        className="inline-flex items-center gap-1.5 font-medium text-slate-900 hover:text-red-700 transition-colors"
                      >
                        Explore full details <ArrowRight className="w-3.5 h-3.5" />
                      </button>

                      {canDelete &&
                        (confirmDeleteId === b.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteId(null);
                                void deleteBusiness(b.id);
                              }}
                              className="px-2 py-1 text-[11px] font-medium text-white bg-red-700 hover:bg-red-800 rounded-md"
                            >
                              Confirm delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-1.5 py-1 text-[11px] text-slate-500 hover:text-slate-900"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(b.id)}
                            className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-red-700"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Delete
                          </button>
                        ))}
                    </div>
                  </div>

                  {/* Customer reviews & partner replies */}
                  <div className="pt-4 border-t border-slate-100 space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">
                        Reviews ({bizReviews.length})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setReviewingBizId((cur) => (cur === b.id ? null : b.id))
                        }
                        className="text-red-700 font-medium hover:underline"
                      >
                        {reviewingBizId === b.id ? 'Close' : 'Write a review'}
                      </button>
                    </div>

                    {bizReviews.slice(0, 2).map((rev) => (
                      <div key={rev.id} className="text-xs space-y-1 bg-slate-50 rounded-lg p-3">
                        <p className="font-semibold text-slate-900 flex items-center gap-2">
                          <span className="inline-flex items-center gap-0.5 text-amber-600 font-mono-num">
                            <Star className="w-3 h-3 fill-current" /> {rev.rating}
                          </span>
                          <span>{rev.title}</span>
                          <span className="font-normal text-slate-500">· {rev.authorName}</span>
                        </p>
                        <p className="text-slate-600 leading-relaxed">{rev.body}</p>
                        {rev.businessResponse && (
                          <p className="text-teal-800 bg-teal-50/80 rounded px-2.5 py-1.5 mt-1">
                            <strong>Partner reply:</strong> {rev.businessResponse}
                          </p>
                        )}
                      </div>
                    ))}

                    {reviewingBizId === b.id && (
                      <form
                        onSubmit={(e) => void handleSubmitReview(b.id, b.ownerId, e)}
                        className="space-y-2 pt-1"
                      >
                        <div className="flex gap-2">
                          <select
                            value={revRating}
                            onChange={(e) => setRevRating(Number(e.target.value))}
                            className="px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                          >
                            {[5, 4, 3, 2, 1].map((n) => (
                              <option key={n} value={n}>
                                {n}★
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
                            placeholder="Short title"
                            className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                          />
                        </div>
                        <textarea
                          required
                          minLength={5}
                          maxLength={1500}
                          rows={2}
                          value={revBody}
                          onChange={(e) => setRevBody(e.target.value)}
                          placeholder="Your experience…"
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                        />
                        <button
                          type="submit"
                          disabled={revBusy}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg"
                        >
                          {revBusy ? 'Posting…' : user ? 'Post review' : 'Sign in to review'}
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
