'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Calendar,
  Check,
  CheckCircle2,
  CloudSun,
  Compass,
  Copy,
  Edit3,
  ExternalLink,
  Flag,
  Loader2,
  MapPin,
  Mountain,
  Phone,
  ShieldCheck,
  Star,
  Trash2,
  Wind,
} from 'lucide-react';
import { formatCurrency, formatNumber } from '../data/nepalData.ts';
import { useApp } from '../context/AppContext.tsx';
import { CostEstimatorCard } from '../components/CostEstimatorCard.tsx';
import { NepalMap } from '../components/NepalMap.tsx';
import { pickToneForClimate, SafeImage } from '../components/SafeImage.tsx';
import type { ConditionReport, WeatherForecast } from '../types/index.ts';

type DetailReportOption = ConditionReport['category'] | 'incorrect_image';

const VERIFICATION_LABELS: Record<string, string> = {
  baseline_survey: 'Curated editorial baseline',
  partially_verified: 'Partially field-verified',
  needs_field_verification: 'Needs on-site confirmation',
  verified: 'Field-verified guide',
};

export const DestinationDetailView: React.FC<{ slug: string }> = ({ slug }) => {
  const {
    destinations,
    businesses,
    reviews,
    reports,
    savedSlugs,
    offlineDestinations,
    toggleSaveDestination,
    addReview,
    updateReview,
    deleteReview,
    submitReport,
    user,
    signInWithGoogle,
    navigate,
    showToast,
  } = useApp();

  const dest = destinations.find((d) => d.slug === slug);
  const offlineRec = offlineDestinations.find((o) => o.slug === slug);

  const [weather, setWeather] = useState<WeatherForecast | null>(offlineRec?.weather ?? null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [copiedCoords, setCopiedCoords] = useState(false);

  // Review state
  const [revRating, setRevRating] = useState(5);
  const [revTitle, setRevTitle] = useState('');
  const [revBody, setRevBody] = useState('');
  const [revMonth, setRevMonth] = useState('');
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [revBusy, setRevBusy] = useState(false);
  const [confirmDeleteRevId, setConfirmDeleteRevId] = useState<string | null>(null);

  // Report outdated / correction form
  const [repOption, setRepOption] = useState<DetailReportOption>('road_blockage');
  const [repLocation, setRepLocation] = useState('');
  const [repDesc, setRepDesc] = useState('');
  const [repBusy, setRepBusy] = useState(false);

  useEffect(() => {
    if (!dest) return;
    setRepLocation(dest.name);
    let active = true;
    setWeatherLoading(true);
    setWeatherError(null);
    void fetch(`/api/v1/weather?lat=${dest.lat}&lng=${dest.lng}`)
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error || 'Weather unavailable');
        return json as WeatherForecast;
      })
      .then((fc) => {
        if (active) setWeather(fc);
      })
      .catch((err) => {
        if (active) {
          if (offlineRec?.weather) {
            setWeather(offlineRec.weather);
            setWeatherError('Showing last cached forecast.');
          } else {
            setWeatherError(err instanceof Error ? err.message : 'Live forecast unavailable.');
          }
        }
      })
      .finally(() => {
        if (active) setWeatherLoading(false);
      });
    return () => {
      active = false;
    };
  }, [dest?.slug, dest?.lat, dest?.lng]);

  const localBusinesses = useMemo(
    () =>
      businesses.filter(
        (b) => b.destinationSlug === slug && b.isVerified && b.verificationStatus === 'verified'
      ),
    [businesses, slug]
  );

  const visibleReviews = useMemo(
    () =>
      reviews.filter(
        (r) =>
          r.targetType === 'destination' &&
          r.targetId === slug &&
          (r.moderationStatus === 'approved' || (user && r.authorId === user.uid))
      ),
    [reviews, slug, user]
  );

  const approvedReviews = useMemo(
    () => visibleReviews.filter((r) => r.moderationStatus === 'approved'),
    [visibleReviews]
  );

  const avgRating = useMemo(() => {
    if (approvedReviews.length === 0) return null;
    const sum = approvedReviews.reduce((acc, r) => acc + r.rating, 0);
    return sum / approvedReviews.length;
  }, [approvedReviews]);

  const destReports = useMemo(
    () =>
      reports.filter(
        (r) => r.targetSlug === slug && (r.status === 'open' || r.status === 'verified')
      ),
    [reports, slug]
  );

  const nearbyDests = useMemo(() => {
    if (!dest) return [];
    const candidateSlugs = Array.from(
      new Set([...(dest.nearbySlugs || []), ...(dest.recommendedCombinations || [])])
    );
    const direct = candidateSlugs
      .map((s) => destinations.find((d) => d.slug === s))
      .filter((d): d is NonNullable<typeof d> => Boolean(d));
    if (direct.length >= 3) return direct.slice(0, 3);
    const seen = new Set([dest.slug, ...direct.map((d) => d.slug)]);
    const regionalExtras = destinations.filter(
      (d) => !seen.has(d.slug) && d.region === dest.region
    );
    return [...direct, ...regionalExtras].slice(0, 3);
  }, [dest, destinations]);

  if (!dest) {
    return (
      <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-20 text-center space-y-4">
        <h1 className="font-display text-2xl font-semibold text-slate-900">Destination not found</h1>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          This destination guide may have moved or is not in the catalog yet.
        </p>
        <button
          type="button"
          onClick={() => navigate({ page: 'explore' })}
          className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
        >
          Back to Explore
        </button>
      </div>
    );
  }

  const isSaved = savedSlugs.includes(dest.slug);
  const provinceLabel = dest.province || `${dest.region} Province`;
  const osmUrl = `https://www.openstreetmap.org/?mlat=${encodeURIComponent(dest.lat.toFixed(5))}&mlon=${encodeURIComponent(dest.lng.toFixed(5))}#map=12/${encodeURIComponent(dest.lat.toFixed(5))}/${encodeURIComponent(dest.lng.toFixed(5))}`;

  const handleCopyCoords = async () => {
    const coordStr = `${dest.lat.toFixed(5)}, ${dest.lng.toFixed(5)}`;
    try {
      await navigator.clipboard.writeText(coordStr);
      setCopiedCoords(true);
      showToast('GPS coordinates copied to clipboard.', 'success');
      setTimeout(() => setCopiedCoords(false), 2000);
    } catch {
      showToast(`GPS: ${coordStr}`, 'neutral');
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
          targetType: 'destination',
          targetId: dest.slug,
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
    if (repDesc.trim().length < 10) return;
    setRepBusy(true);
    try {
      const normalizedCategory: ConditionReport['category'] =
        repOption === 'incorrect_image' ? 'outdated_info' : repOption;
      const descriptionPayload =
        repOption === 'incorrect_image' ? `[Incorrect image] ${repDesc.trim()}` : repDesc.trim();
      await submitReport({
        category: normalizedCategory,
        targetSlug: dest.slug,
        locationName: repLocation || dest.name,
        description: descriptionPayload,
      });
      setRepDesc('');
    } finally {
      setRepBusy(false);
    }
  };

  const attractionsList =
    dest.attractions && dest.attractions.length > 0 ? dest.attractions : dest.thingsToDo;
  const highlightsList =
    dest.highlights && dest.highlights.length > 0 ? dest.highlights : dest.thingsToDo;
  const verificationText =
    VERIFICATION_LABELS[dest.verificationStatus || 'baseline_survey'] ||
    'Curated editorial baseline';

  const hasSpecificActivities =
    (dest.adventureActivities?.length ?? 0) > 0 ||
    (dest.culturalExperiences?.length ?? 0) > 0 ||
    (dest.familyActivities?.length ?? 0) > 0;
  const quickActivities = Array.from(
    new Set([
      ...(dest.adventureActivities ?? []),
      ...(dest.culturalExperiences ?? []),
      ...(dest.familyActivities ?? []),
      ...(!hasSpecificActivities
        ? (dest.activities?.length ? dest.activities : dest.thingsToDo)
        : []),
    ])
  ).slice(0, 6);

  const viewpointsAndPhoto = Array.from(
    new Set([...(dest.viewpoints ?? []), ...(dest.photographySpots ?? [])])
  ).slice(0, 5);

  const localFoodAndWildlife = Array.from(
    new Set([...(dest.localFood ?? []), ...(dest.wildlifeNature ?? [])])
  ).slice(0, 5);

  const bestSeasonSummary =
    dest.accessInfo?.seasonalAvailability ||
    (dest.bestMonths.length > 0 ? dest.bestMonths.join(', ') : 'Confirm seasonal conditions');

  const hasBudgetBreakdown = Boolean(
    dest.budgetBreakdown &&
      Object.values(dest.budgetBreakdown).some(
        (v) => typeof v === 'string' && v.trim().length > 0
      )
  );

  return (
    <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-8 space-y-10">
      {/* Breadcrumb & Utility Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-600">
          <button
            type="button"
            onClick={() => navigate({ page: 'explore' })}
            className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Explore
          </button>
          <span className="text-slate-300">/</span>
          <button
            type="button"
            onClick={() => navigate({ page: 'explore', region: dest.region })}
            className="hover:text-red-700 transition-colors"
          >
            {provinceLabel}
          </button>
          {dest.district && (
            <>
              <span className="text-slate-300">/</span>
              <span className="text-slate-700 font-medium">{dest.district}</span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <a
            href={osmUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-3 py-1.5 text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
          >
            OpenStreetMap <ExternalLink className="w-3 h-3" />
          </a>
          <button
            type="button"
            onClick={() => void handleCopyCoords()}
            className="inline-flex items-center gap-1 px-3 py-1.5 font-mono-num text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg transition-colors"
          >
            {copiedCoords ? (
              <>
                <Check className="w-3.5 h-3.5 text-teal-700" /> Copied GPS
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" /> {dest.lat.toFixed(3)}, {dest.lng.toFixed(3)}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Hero Photo & Primary Info Card (matched to BusinessDetailView structure) */}
      <section className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-8 items-stretch">
        <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100 min-h-[320px] lg:min-h-[420px]">
          <SafeImage
            src={dest.imageUrl}
            alt={`${dest.name} in ${dest.district || dest.region}, Nepal`}
            label={dest.name}
            sublabel={`${dest.district ? `${dest.district} · ` : ''}${dest.region} · ${formatNumber(dest.elevationM)}m`}
            tone={pickToneForClimate(dest.climate, dest.category)}
            loading="eager"
            className="w-full h-full object-cover"
          />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-7 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <p className="text-slate-500">
                {provinceLabel} · {dest.category} · {dest.climate}
              </p>
              <span className="text-[11px] font-medium text-teal-700">
                {verificationText}
              </span>
            </div>

            <h1 className="font-display text-3xl font-semibold text-slate-900 mt-1.5 leading-tight">
              {dest.name}
            </h1>

            {dest.alternateNames && dest.alternateNames.length > 0 && (
              <p className="text-xs text-slate-500 mt-1">
                Also known as: {dest.alternateNames.join(', ')}
              </p>
            )}

            <div className="text-xs text-slate-500 mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1 text-slate-700">
                <MapPin className="w-3.5 h-3.5 text-red-700" />
                {[dest.municipality, dest.district, provinceLabel].filter(Boolean).join(', ')}
              </span>
              {avgRating !== null ? (
                <span className="inline-flex items-center gap-1 font-mono-num text-amber-700 font-semibold">
                  <Star className="w-3.5 h-3.5 fill-current" />
                  {avgRating.toFixed(1)}/5 ({approvedReviews.length}{' '}
                  {approvedReviews.length === 1 ? 'review' : 'reviews'})
                </span>
              ) : (
                <span className="text-slate-400">No traveler reviews yet</span>
              )}
            </div>

            <p className="text-sm text-slate-600 mt-3.5 leading-relaxed">
              {dest.tagline || dest.shortDescription}
            </p>

            <dl className="grid grid-cols-2 gap-4 mt-6 pt-5 border-t border-slate-100 text-xs">
              <div>
                <dt className="text-slate-500">Elevation</dt>
                <dd className="font-mono-num text-sm font-semibold text-slate-900 mt-0.5 flex items-center gap-1.5">
                  <Mountain className="w-3.5 h-3.5 text-slate-400" />
                  {formatNumber(dest.elevationM)} m
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Typical stay</dt>
                <dd className="text-sm font-semibold text-slate-900 mt-0.5">
                  {dest.visitDurationLabel}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Est. daily budget ({dest.budgetTier})</dt>
                <dd className="font-mono-num text-sm font-semibold text-slate-900 mt-0.5">
                  {formatCurrency(dest.minDailyNpr, 'NPR')}–{formatCurrency(dest.maxDailyNpr, 'NPR')}
                  <span className="block text-[11px] font-normal text-slate-500">
                    ≈ {formatCurrency(dest.minDailyNpr, 'USD')}–{formatCurrency(dest.maxDailyNpr, 'USD')}/day
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Best season &amp; difficulty</dt>
                <dd className="text-slate-900 font-medium mt-0.5 flex items-start gap-1">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>
                    {[dest.bestMonths.slice(0, 4).join(', '), dest.difficulty]
                      .filter(Boolean)
                      .join(' · ') || 'See guide'}
                  </span>
                </dd>
              </div>
            </dl>

            <p className="text-[11px] text-slate-400 mt-4">
              Source: {dest.sourceName} · Updated {dest.lastVerifiedAt}
              {dest.imageSource ? ` · Photo: ${dest.imageSource}` : ''}
            </p>
          </div>

          <div className="mt-6 pt-5 border-t border-slate-100 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => navigate({ page: 'planner', addSlug: dest.slug })}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <Compass className="w-3.5 h-3.5" /> Add to Trip Planner
            </button>
            <button
              type="button"
              onClick={() => void toggleSaveDestination(dest.slug, dest.name)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                isSaved
                  ? 'border-red-200 bg-red-50 text-red-700'
                  : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
              }`}
            >
              <Bookmark className={`w-3.5 h-3.5 ${isSaved ? 'fill-current' : ''}`} />
              {isSaved ? 'Bookmarked' : 'Bookmark'}
            </button>
          </div>
        </div>
      </section>

      {/* Active Road / Trail Condition Reports */}
      {destReports.length > 0 && (
        <section className="bg-amber-50 border border-amber-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-amber-900">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <h2 className="font-display text-sm font-semibold">
              Active condition notices ({destReports.length})
            </h2>
          </div>
          <div className="divide-y divide-amber-200/70">
            {destReports.map((rep) => (
              <div key={rep.id} className="py-2.5 first:pt-0 last:pb-0 text-xs text-amber-950">
                <p className="font-semibold">
                  {rep.locationName}{' '}
                  <span className="font-normal text-amber-800">
                    · {rep.confidence.replace('_', ' ')} · {rep.status}
                  </span>
                </p>
                <p className="mt-0.5 leading-relaxed text-amber-900">{rep.description}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Main Details Grid (matching BusinessDetailView 1.4fr / 1fr proportions) */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-8">
        <div className="space-y-6">
          {/* 1. Editorial Overview, Geography & Culture */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div>
              <h2 className="font-display text-xl font-semibold text-slate-900">
                About {dest.name}
              </h2>
              <p className="text-sm text-slate-700 mt-3 leading-relaxed whitespace-pre-line max-w-prose">
                {dest.detailedIntroduction || dest.description}
              </p>
            </div>

            {(dest.whatMakesItSpecial || dest.whyTravelersVisit) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-100">
                {dest.whatMakesItSpecial && (
                  <div className="bg-slate-50/80 border border-slate-200/70 rounded-lg p-4">
                    <h3 className="font-display text-xs font-semibold uppercase tracking-wide text-slate-600">
                      What makes it special
                    </h3>
                    <p className="text-sm text-slate-700 mt-1.5 leading-relaxed">
                      {dest.whatMakesItSpecial}
                    </p>
                  </div>
                )}
                {dest.whyTravelersVisit && (
                  <div className="bg-slate-50/80 border border-slate-200/70 rounded-lg p-4">
                    <h3 className="font-display text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Why travelers visit
                    </h3>
                    <p className="text-sm text-slate-700 mt-1.5 leading-relaxed">
                      {dest.whyTravelersVisit}
                    </p>
                  </div>
                )}
              </div>
            )}

            {(dest.landscapeGeography || dest.culturalSignificance) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-100 text-sm">
                {dest.landscapeGeography && (
                  <div>
                    <h3 className="font-display text-xs font-semibold text-slate-900">
                      Landscape &amp; geography
                    </h3>
                    <p className="text-slate-700 mt-1 leading-relaxed">{dest.landscapeGeography}</p>
                  </div>
                )}
                {dest.culturalSignificance && (
                  <div>
                    <h3 className="font-display text-xs font-semibold text-slate-900">
                      Cultural &amp; heritage significance
                    </h3>
                    <p className="text-slate-700 mt-1 leading-relaxed">{dest.culturalSignificance}</p>
                  </div>
                )}
              </div>
            )}

            {highlightsList.length > 0 && (
              <div className="pt-4 border-t border-slate-100">
                <h3 className="font-display text-sm font-semibold text-slate-900 mb-2.5">
                  Top highlights &amp; experiences
                </h3>
                <ul className="space-y-2 text-sm text-slate-700">
                  {highlightsList.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {dest.tags.length > 0 && (
              <div className="pt-4 border-t border-slate-100 text-xs text-slate-500">
                <span className="font-medium text-slate-700">Themes &amp; discovery tags: </span>
                <span>{dest.tags.join(' · ')}</span>
              </div>
            )}
          </section>

          {/* 2. Attractions, Viewpoints, Culture & Local Food (2-column matching BusinessDetailView) */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 pb-2.5 border-b border-slate-100">
                  Key attractions ({attractionsList.length})
                </h2>
                {attractionsList.length > 0 ? (
                  <ul className="mt-3 space-y-2 text-sm text-slate-700">
                    {attractionsList.map((attr, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                        <span>{attr}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-xs text-slate-500">
                    Attractions and highlights are being updated for this destination.
                  </p>
                )}

                {dest.nearbyAttractions && dest.nearbyAttractions.length > 0 && (
                  <div className="mt-4 pt-3 border-t border-slate-100">
                    <p className="text-xs font-semibold text-slate-700 mb-1.5">
                      Nearby points of interest
                    </p>
                    <ul className="space-y-1.5 text-xs text-slate-600">
                      {dest.nearbyAttractions.map((item, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <span className="text-slate-400">·</span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 pb-2.5 border-b border-slate-100">
                  Activities &amp; local experiences
                </h2>
                {quickActivities.length > 0 ? (
                  <ul className="mt-3 space-y-2 text-sm text-slate-700">
                    {quickActivities.map((act, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                        <span>{act}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-xs text-slate-500">
                    Ask local partners or check seasonal advisories for current activities.
                  </p>
                )}

                {viewpointsAndPhoto.length > 0 && (
                  <div className="mt-4 pt-3 border-t border-slate-100">
                    <p className="text-xs font-semibold text-slate-700 mb-1.5">
                      Viewpoints &amp; photography spots
                    </p>
                    <ul className="space-y-1.5 text-xs text-slate-600">
                      {viewpointsAndPhoto.map((vp, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <span className="text-slate-400">·</span>
                          <span>{vp}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>

            {localFoodAndWildlife.length > 0 && (
              <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                {dest.localFood && dest.localFood.length > 0 && (
                  <div>
                    <h3 className="font-semibold text-slate-800 mb-1">Local food &amp; specialties</h3>
                    <p className="text-slate-600 leading-relaxed">{dest.localFood.join(' · ')}</p>
                  </div>
                )}
                {dest.wildlifeNature && dest.wildlifeNature.length > 0 && (
                  <div>
                    <h3 className="font-semibold text-slate-800 mb-1">Nature &amp; wildlife</h3>
                    <p className="text-slate-600 leading-relaxed">{dest.wildlifeNature.join(' · ')}</p>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 3. Transparent Daily Budget Breakdown + Interactive Cost Estimator */}
          {hasBudgetBreakdown && dest.budgetBreakdown && (
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-slate-100">
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Estimated daily travel budget (NPR)
                </h2>
                <span className="text-[11px] text-slate-500">
                  Planning estimate · verify rates on site
                </span>
              </div>

              {(dest.budgetBreakdown.budgetNprRange ||
                dest.budgetBreakdown.midRangeNprRange ||
                dest.budgetBreakdown.premiumNprRange) && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/60">
                    <p className="text-slate-500 font-medium">Budget</p>
                    <p className="font-mono-num text-sm font-semibold text-slate-900 mt-1">
                      {dest.budgetBreakdown.budgetNprRange || '—'}
                    </p>
                  </div>
                  <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/60">
                    <p className="text-slate-500 font-medium">Mid-range</p>
                    <p className="font-mono-num text-sm font-semibold text-slate-900 mt-1">
                      {dest.budgetBreakdown.midRangeNprRange || '—'}
                    </p>
                  </div>
                  <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/60">
                    <p className="text-slate-500 font-medium">Premium</p>
                    <p className="font-mono-num text-sm font-semibold text-slate-900 mt-1">
                      {dest.budgetBreakdown.premiumNprRange || '—'}
                    </p>
                  </div>
                </div>
              )}

              <dl className="divide-y divide-slate-100 text-sm">
                {dest.budgetBreakdown.accommodationEstimate && (
                  <div className="py-2.5 first:pt-0 grid grid-cols-1 sm:grid-cols-[170px_1fr] gap-1">
                    <dt className="text-xs font-medium text-slate-500">Accommodation est.</dt>
                    <dd className="text-slate-700">{dest.budgetBreakdown.accommodationEstimate}</dd>
                  </div>
                )}
                {dest.budgetBreakdown.foodEstimate && (
                  <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[170px_1fr] gap-1">
                    <dt className="text-xs font-medium text-slate-500">Food &amp; meals est.</dt>
                    <dd className="text-slate-700">{dest.budgetBreakdown.foodEstimate}</dd>
                  </div>
                )}
                {dest.budgetBreakdown.transportEstimate && (
                  <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[170px_1fr] gap-1">
                    <dt className="text-xs font-medium text-slate-500">Transport est.</dt>
                    <dd className="text-slate-700">{dest.budgetBreakdown.transportEstimate}</dd>
                  </div>
                )}
                {dest.budgetBreakdown.guidePermitEstimate && (
                  <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[170px_1fr] gap-1">
                    <dt className="text-xs font-medium text-slate-500">Permits &amp; guides</dt>
                    <dd className="text-slate-700">{dest.budgetBreakdown.guidePermitEstimate}</dd>
                  </div>
                )}
                {dest.budgetBreakdown.activityEstimate && (
                  <div className="py-2.5 last:pb-0 grid grid-cols-1 sm:grid-cols-[170px_1fr] gap-1">
                    <dt className="text-xs font-medium text-slate-500">Activities est.</dt>
                    <dd className="text-slate-700">{dest.budgetBreakdown.activityEstimate}</dd>
                  </div>
                )}
              </dl>

              {dest.budgetBreakdown.estimationBasis && (
                <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200/80 rounded-lg px-3.5 py-2.5 leading-relaxed">
                  {dest.budgetBreakdown.estimationBasis}
                </p>
              )}
            </section>
          )}

          <CostEstimatorCard
            destinationSlugs={[dest.slug]}
            initialDays={dest.recommendedDays}
            catalog={destinations}
          />

          {/* 4. Travel Information, Access & Permits */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              How to reach, transit &amp; permits
            </h2>
            <dl className="divide-y divide-slate-100 text-sm">
              <div className="py-2.5 first:pt-0 grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-1">
                <dt className="text-xs font-medium text-slate-500">Nearest hub &amp; modes</dt>
                <dd className="text-slate-800">
                  {dest.accessInfo &&
                  (dest.accessInfo.nearestHub || dest.accessInfo.accessModes.length > 0)
                    ? [
                        dest.accessInfo.nearestHub,
                        dest.accessInfo.accessModes.join(', '),
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    : dest.region}
                </dd>
              </div>
              {(dest.howToReach || dest.accessInfo?.fromKathmandu) && (
                <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-1">
                  <dt className="text-xs font-medium text-slate-500">From Kathmandu</dt>
                  <dd className="text-slate-700 leading-relaxed">
                    {dest.howToReach || dest.accessInfo?.fromKathmandu}
                  </dd>
                </div>
              )}
              {dest.accessInfo?.approxTravelTime && (
                <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-1">
                  <dt className="text-xs font-medium text-slate-500">Est. travel time</dt>
                  <dd className="text-slate-800 font-mono-num text-xs sm:text-sm">
                    {dest.accessInfo.approxTravelTime}
                  </dd>
                </div>
              )}
              {dest.accessInfo?.transportLimitations && (
                <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-1">
                  <dt className="text-xs font-medium text-slate-500">Transport notes</dt>
                  <dd className="text-slate-700 leading-relaxed">
                    {dest.accessInfo.transportLimitations}
                  </dd>
                </div>
              )}
              <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-1">
                <dt className="text-xs font-medium text-slate-500">Permits &amp; entry</dt>
                <dd className="text-slate-700 leading-relaxed">
                  {[dest.travelRequirements, dest.entryFeeNote]
                    .filter(Boolean)
                    .join(' · ') || 'Confirm locally prior to departure.'}
                </dd>
              </div>
              <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-1">
                <dt className="text-xs font-medium text-slate-500">Best seasons</dt>
                <dd className="text-slate-700 leading-relaxed">{bestSeasonSummary}</dd>
              </div>
              {dest.accessInfo?.seasonalDisruptions && (
                <div className="py-2.5 last:pb-0 grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-1">
                  <dt className="text-xs font-medium text-slate-500">Seasonal risks</dt>
                  <dd className="text-slate-700 leading-relaxed">
                    {dest.accessInfo.seasonalDisruptions}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          {/* 5. Live 7-day Open-Meteo Weather Card */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <CloudSun className="w-4 h-4 text-teal-700" />
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Live 7-day Weather Forecast
                </h2>
              </div>
              <span className="text-[11px] text-slate-500">Open-Meteo · Asia/Kathmandu</span>
            </div>

            {dest.accessInfo?.weatherNotes && (
              <p className="text-xs text-slate-600 mt-3">{dest.accessInfo.weatherNotes}</p>
            )}

            {weatherLoading ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading live forecast…
              </div>
            ) : weather ? (
              <div className="mt-4 space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-4">
                  <div>
                    <p className="font-mono-num text-3xl font-semibold text-slate-900">
                      {weather.current.tempC}°C
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">{weather.current.label}</p>
                  </div>
                  <p className="text-xs text-slate-600 inline-flex items-center gap-1.5 font-mono-num">
                    <Wind className="w-3.5 h-3.5 text-slate-400" />
                    Wind {weather.current.windKmh} km/h
                  </p>
                </div>

                {weather.alerts.length > 0 && (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-1 text-xs text-amber-900">
                    {weather.alerts.map((a, i) => (
                      <p key={i}>{a}</p>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-7 gap-2">
                  {weather.daily.map((day) => (
                    <div
                      key={day.date}
                      className="border border-slate-200 rounded-lg p-2.5 text-center bg-slate-50/60"
                    >
                      <p className="text-[11px] font-medium text-slate-700 font-mono-num">
                        {day.date.slice(5)}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-1 truncate" title={day.label}>
                        {day.label}
                      </p>
                      <p className="font-mono-num text-xs font-semibold text-slate-900 mt-1.5">
                        {day.tempMaxC}° / {day.tempMinC}°
                      </p>
                      <p className="font-mono-num text-[10px] text-slate-500 mt-0.5">
                        {day.precipProbPct}% rain
                        {day.snowfallCm > 0 ? ` · ${day.snowfallCm}cm` : ''}
                      </p>
                    </div>
                  ))}
                </div>
                {weatherError && <p className="text-[11px] text-amber-800">{weatherError}</p>}
              </div>
            ) : (
              <p className="py-6 text-xs text-slate-500">{weatherError || 'Forecast unavailable.'}</p>
            )}
          </section>

          {/* 6. Complete Practical Visitor Guide & Destination Reference Table */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Practical visitor guide &amp; field reference
            </h2>
            <dl className="divide-y divide-slate-100 text-sm">
              {dest.practicalGuide && (
                <>
                  {dest.practicalGuide.accommodation && (
                    <div className="py-2.5 first:pt-0 grid grid-cols-1 sm:grid-cols-[185px_1fr] gap-1">
                      <dt className="text-xs font-medium text-slate-500">Accommodation</dt>
                      <dd className="text-slate-700">{dest.practicalGuide.accommodation}</dd>
                    </div>
                  )}
                  {dest.practicalGuide.food && (
                    <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[185px_1fr] gap-1">
                      <dt className="text-xs font-medium text-slate-500">Food &amp; dining</dt>
                      <dd className="text-slate-700">{dest.practicalGuide.food}</dd>
                    </div>
                  )}
                  {dest.practicalGuide.drinkingWater && (
                    <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[185px_1fr] gap-1">
                      <dt className="text-xs font-medium text-slate-500">Drinking water</dt>
                      <dd className="text-slate-700">{dest.practicalGuide.drinkingWater}</dd>
                    </div>
                  )}
                  {dest.practicalGuide.internetMobile && (
                    <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[185px_1fr] gap-1">
                      <dt className="text-xs font-medium text-slate-500">Internet &amp; mobile</dt>
                      <dd className="text-slate-700">{dest.practicalGuide.internetMobile}</dd>
                    </div>
                  )}
                  {dest.practicalGuide.electricity && (
                    <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[185px_1fr] gap-1">
                      <dt className="text-xs font-medium text-slate-500">Electricity</dt>
                      <dd className="text-slate-700">{dest.practicalGuide.electricity}</dd>
                    </div>
                  )}
                  {dest.practicalGuide.atmCash && (
                    <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[185px_1fr] gap-1">
                      <dt className="text-xs font-medium text-slate-500">ATMs &amp; cash</dt>
                      <dd className="text-slate-700">{dest.practicalGuide.atmCash}</dd>
                    </div>
                  )}
                  {dest.practicalGuide.medicalFacilities && (
                    <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[185px_1fr] gap-1">
                      <dt className="text-xs font-medium text-slate-500">Medical facilities</dt>
                      <dd className="text-slate-700">{dest.practicalGuide.medicalFacilities}</dd>
                    </div>
                  )}
                  {dest.practicalGuide.accessibility && (
                    <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[185px_1fr] gap-1">
                      <dt className="text-xs font-medium text-slate-500">Accessibility</dt>
                      <dd className="text-slate-700">{dest.practicalGuide.accessibility}</dd>
                    </div>
                  )}
                  {dest.practicalGuide.localTransport && (
                    <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[185px_1fr] gap-1">
                      <dt className="text-xs font-medium text-slate-500">Local transport</dt>
                      <dd className="text-slate-700">{dest.practicalGuide.localTransport}</dd>
                    </div>
                  )}
                  {(dest.practicalGuide.altitudeConsiderations || dest.practicalGuide.safety) && (
                    <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[185px_1fr] gap-1">
                      <dt className="text-xs font-medium text-slate-500">Altitude &amp; safety</dt>
                      <dd className="text-slate-700">
                        {[dest.practicalGuide.altitudeConsiderations, dest.practicalGuide.safety]
                          .filter(Boolean)
                          .join(' ')}
                      </dd>
                    </div>
                  )}
                  {dest.practicalGuide.guideRequirements && (
                    <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[185px_1fr] gap-1">
                      <dt className="text-xs font-medium text-slate-500">Guide requirement</dt>
                      <dd className="text-slate-700">{dest.practicalGuide.guideRequirements}</dd>
                    </div>
                  )}
                  {dest.practicalGuide.culturalEtiquette && (
                    <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[185px_1fr] gap-1">
                      <dt className="text-xs font-medium text-slate-500">Cultural etiquette</dt>
                      <dd className="text-slate-700">{dest.practicalGuide.culturalEtiquette}</dd>
                    </div>
                  )}
                  {dest.practicalGuide.environmentalResponsibility && (
                    <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[185px_1fr] gap-1">
                      <dt className="text-xs font-medium text-slate-500">Responsible travel</dt>
                      <dd className="text-slate-700">{dest.practicalGuide.environmentalResponsibility}</dd>
                    </div>
                  )}
                </>
              )}
              <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[185px_1fr] gap-1">
                <dt className="text-xs font-medium text-slate-500">Province / District</dt>
                <dd className="text-slate-900">
                  {[provinceLabel, dest.district, dest.municipality].filter(Boolean).join(' · ')}
                </dd>
              </div>
              <div className="py-2.5 grid grid-cols-1 sm:grid-cols-[185px_1fr] gap-1">
                <dt className="text-xs font-medium text-slate-500">GPS coordinates</dt>
                <dd className="text-slate-900 font-mono-num flex items-center gap-3 flex-wrap">
                  <span>
                    {dest.lat.toFixed(5)}°N, {dest.lng.toFixed(5)}°E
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
              <div className="py-2.5 last:pb-0 grid grid-cols-1 sm:grid-cols-[185px_1fr] gap-1">
                <dt className="text-xs font-medium text-slate-500">Sources &amp; status</dt>
                <dd className="text-slate-700 text-xs leading-relaxed">
                  {(dest.sources && dest.sources.length > 0 ? dest.sources : [dest.sourceName]).join(' · ')}{' '}
                  · {verificationText} · Updated{' '}
                  <span className="font-mono-num">{dest.lastVerifiedAt}</span>
                </dd>
              </div>
            </dl>
          </section>
        </div>

        {/* Right Column: Map, Verified Partners, Suggested Route, Report Issue */}
        <div className="space-y-6">
          <section className="space-y-2">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Location map{' '}
              <span className="font-mono-num text-xs font-normal text-slate-500">
                ({dest.lat.toFixed(4)}, {dest.lng.toFixed(4)})
              </span>
            </h2>
            <NepalMap
              pins={[
                {
                  id: dest.slug,
                  lat: dest.lat,
                  lng: dest.lng,
                  title: dest.name,
                  subtitle: `${formatNumber(dest.elevationM)}m`,
                  kind: 'destination',
                },
                ...localBusinesses.map((b) => ({
                  id: b.id,
                  lat: b.lat,
                  lng: b.lng,
                  title: b.name,
                  subtitle: b.category,
                  kind: 'business' as const,
                  onSelect: () => navigate({ page: 'businessDetail', id: b.id }),
                })),
              ]}
              center={[dest.lat, dest.lng]}
              zoom={11}
              heightClass="h-72"
            />
          </section>

          {dest.suggestedRoute && (
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Suggested routing &amp; pacing
              </h2>
              <p className="text-xs text-slate-700 leading-relaxed">{dest.suggestedRoute}</p>
              <button
                type="button"
                onClick={() => navigate({ page: 'planner', addSlug: dest.slug })}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 hover:underline pt-1"
              >
                <Compass className="w-3.5 h-3.5" /> Start itinerary from {dest.name}
              </button>
            </section>
          )}

          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Verified local partners
              </h2>
              <button
                type="button"
                onClick={() => navigate({ page: 'directory', destinationSlug: dest.slug })}
                className="text-xs font-medium text-red-700 hover:underline"
              >
                Directory
              </button>
            </div>
            {localBusinesses.length === 0 ? (
              <p className="text-xs text-slate-500">
                No verified listings linked yet. Own a lodge, eatery, or guide service here?{' '}
                <button
                  type="button"
                  onClick={() => navigate({ page: 'business' })}
                  className="text-red-700 font-medium hover:underline"
                >
                  Submit via Business Portal
                </button>
                .
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {localBusinesses.map((b) => (
                  <div key={b.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => navigate({ page: 'businessDetail', id: b.id })}
                        className="text-left text-sm font-semibold text-slate-900 hover:text-red-700 transition-colors"
                      >
                        {b.name}
                      </button>
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 shrink-0">
                        <ShieldCheck className="w-3 h-3" /> Verified
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {b.category} ·{' '}
                      <span className="font-mono-num">
                        {formatCurrency(b.minPriceNpr, 'NPR')}–{formatCurrency(b.maxPriceNpr, 'NPR')}
                      </span>
                    </p>
                    <p className="text-xs text-slate-600 line-clamp-2">{b.description}</p>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      {b.contactPhone ? (
                        <p className="text-[11px] font-mono-num text-slate-700 inline-flex items-center gap-1">
                          <Phone className="w-3 h-3 text-slate-400" /> {b.contactPhone}
                        </p>
                      ) : (
                        <span />
                      )}
                      <button
                        type="button"
                        onClick={() => navigate({ page: 'businessDetail', id: b.id })}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-red-700 hover:underline whitespace-nowrap"
                      >
                        Full details <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Submit Road / Trail / Destination Correction Report */}
          <form
            onSubmit={(e) => void handleReportSubmit(e)}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
          >
            <h2 className="font-display text-base font-semibold text-slate-900 inline-flex items-center gap-1.5">
              <Flag className="w-3.5 h-3.5 text-slate-400" />
              Report outdated info or trail update
            </h2>
            <p className="text-xs text-slate-500">
              Help keep travelers informed about closures, fee changes, route hazards, or missing details.
            </p>
            <select
              value={repOption}
              onChange={(e) => setRepOption(e.target.value as DetailReportOption)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value="road_blockage">Road blockage / delay</option>
              <option value="unsafe_conditions">Seasonal access or weather hazard</option>
              <option value="closed_destination">Closed attraction / trail</option>
              <option value="incorrect_price">Incorrect fee or budget estimate</option>
              <option value="wrong_location">Wrong map pin / coordinates</option>
              <option value="incorrect_image">Incorrect image / visual mismatch</option>
              <option value="outdated_info">Outdated transport or practical info</option>
              <option value="other">Missing attractions / other detail</option>
            </select>
            <input
              type="text"
              required
              minLength={2}
              maxLength={140}
              value={repLocation}
              onChange={(e) => setRepLocation(e.target.value)}
              placeholder="Specific stretch, checkpoint, or detail"
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            />
            <textarea
              required
              minLength={10}
              maxLength={1500}
              rows={3}
              value={repDesc}
              onChange={(e) => setRepDesc(e.target.value)}
              placeholder="Describe what you observed and when…"
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            />
            <button
              type="submit"
              disabled={repBusy}
              className="w-full py-2 px-4 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-55"
            >
              {repBusy ? 'Submitting…' : user ? 'Submit report' : 'Sign in to submit report'}
            </button>
          </form>
        </div>
      </div>

      {/* Community Reviews */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-xl font-semibold text-slate-900">
            Community reviews ({visibleReviews.length})
          </h2>
          {avgRating !== null && (
            <span className="inline-flex items-center gap-1 text-xs font-mono-num font-semibold text-amber-700">
              <Star className="w-3.5 h-3.5 fill-current" /> {avgRating.toFixed(1)} average
            </span>
          )}
        </div>

        {visibleReviews.length === 0 ? (
          <p className="text-sm text-slate-500">
            No traveler reviews yet. Share a first-hand field note below after visiting.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {visibleReviews.map((rev) => {
              const isMine = Boolean(user && rev.authorId === user.uid && !rev.isSeed);
              return (
                <div key={rev.id} className="py-4 first:pt-0">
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
                  <p className="text-sm text-slate-700 mt-2 leading-relaxed">{rev.body}</p>
                </div>
              );
            })}
          </div>
        )}

        <form onSubmit={(e) => void handleReviewSubmit(e)} className="pt-5 border-t border-slate-200 space-y-3">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            {editingReviewId ? 'Edit your review' : 'Share a first-hand field note'}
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
              placeholder="Visit month (e.g. Oct 2026)"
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
            placeholder="Timing, trail tips, layers, or costs that help fellow travelers…"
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

      {/* Nearby & Combinable Destinations */}
      {nearbyDests.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-xl font-semibold text-slate-900">
              Combine with nearby destinations
            </h2>
            <button
              type="button"
              onClick={() => navigate({ page: 'explore', region: dest.region })}
              className="text-xs font-medium text-red-700 hover:underline"
            >
              View all in {provinceLabel}
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            {nearbyDests.map((nd) => (
              <div
                key={nd.slug}
                className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl overflow-hidden flex flex-col justify-between transition-colors"
              >
                <div>
                  <button
                    type="button"
                    onClick={() => navigate({ page: 'destination', slug: nd.slug })}
                    className="block w-full aspect-[16/10] bg-slate-100 overflow-hidden"
                  >
                    <SafeImage
                      src={nd.imageUrl}
                      alt={nd.name}
                      label={nd.name}
                      sublabel={`${nd.district ? `${nd.district} · ` : ''}${nd.region} · ${formatNumber(nd.elevationM)}m`}
                      tone={pickToneForClimate(nd.climate, nd.category)}
                      className="w-full h-full object-cover"
                    />
                  </button>
                  <div className="p-4 space-y-1.5">
                    <p className="text-xs text-slate-500">
                      {nd.district || nd.region} · {nd.visitDurationLabel}
                    </p>
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      <button
                        type="button"
                        onClick={() => navigate({ page: 'destination', slug: nd.slug })}
                        className="text-left hover:text-red-700 transition-colors"
                      >
                        {nd.name}
                      </button>
                    </h3>
                    <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                      {nd.shortDescription}
                    </p>
                  </div>
                </div>
                <div className="px-4 pb-4 pt-1 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => navigate({ page: 'destination', slug: nd.slug })}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                  >
                    Read guide <ArrowRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate({ page: 'planner', addSlug: nd.slug })}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
                  >
                    <Compass className="w-3 h-3 text-red-700" /> Add
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
