'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CloudSun,
  Compass,
  Download,
  Edit3,
  Loader2,
  Phone,
  ShieldCheck,
  Star,
  Trash2,
  Wind,
} from 'lucide-react';
import { formatCurrency } from '../data/nepalData.ts';
import { useApp } from '../context/AppContext.tsx';
import { CostEstimatorCard } from '../components/CostEstimatorCard.tsx';
import { NepalMap } from '../components/NepalMap.tsx';
import { pickToneForClimate, SafeImage } from '../components/SafeImage.tsx';
import type { ConditionReport, WeatherForecast } from '../types/index.ts';

export const DestinationDetailView: React.FC<{ slug: string }> = ({ slug }) => {
  const {
    destinations,
    businesses,
    reviews,
    reports,
    savedSlugs,
    offlineDestinations,
    toggleSaveDestination,
    saveDestinationOffline,
    addReview,
    updateReview,
    deleteReview,
    submitReport,
    user,
    signInWithGoogle,
    navigate,
  } = useApp();

  const dest = destinations.find((d) => d.slug === slug);
  const offlineRec = offlineDestinations.find((o) => o.slug === slug);

  const [weather, setWeather] = useState<WeatherForecast | null>(offlineRec?.weather ?? null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  // Review form
  const [revRating, setRevRating] = useState(5);
  const [revTitle, setRevTitle] = useState('');
  const [revBody, setRevBody] = useState('');
  const [revMonth, setRevMonth] = useState('');
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [revBusy, setRevBusy] = useState(false);

  // Report form
  const [repCategory, setRepCategory] = useState<ConditionReport['category']>('road_blockage');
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
            setWeatherError('Showing last cached offline forecast.');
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

  const destReviews = useMemo(
    () =>
      reviews.filter(
        (r) =>
          r.targetType === 'destination' &&
          r.targetId === slug &&
          (r.moderationStatus === 'approved' || (user && r.authorId === user.uid))
      ),
    [reviews, slug, user]
  );

  const destReports = useMemo(
    () =>
      reports.filter(
        (r) => r.targetSlug === slug && (r.status === 'open' || r.status === 'verified')
      ),
    [reports, slug]
  );

  const nearbyDests = useMemo(
    () =>
      (dest?.nearbySlugs || [])
        .map((s) => destinations.find((d) => d.slug === s))
        .filter((d): d is NonNullable<typeof d> => Boolean(d)),
    [dest, destinations]
  );

  if (!dest) {
    return (
      <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-16 text-center">
        <h1 className="font-display text-2xl font-semibold text-slate-900">Destination not found</h1>
        <button
          type="button"
          onClick={() => navigate({ page: 'explore' })}
          className="mt-4 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg"
        >
          Back to Explore
        </button>
      </div>
    );
  }

  const isSaved = savedSlugs.includes(dest.slug);
  const isCachedOffline = Boolean(offlineRec);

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
    if (!user && navigator.onLine) {
      await signInWithGoogle();
      return;
    }
    if (repDesc.trim().length < 10) return;
    setRepBusy(true);
    try {
      await submitReport({
        category: repCategory,
        targetSlug: dest.slug,
        locationName: repLocation || dest.name,
        description: repDesc,
      });
      setRepDesc('');
    } finally {
      setRepBusy(false);
    }
  };

  return (
    <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-8 space-y-10">
      <button
        type="button"
        onClick={() => navigate({ page: 'explore' })}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="w-3.5 h-3.5" /> Back to Explore
      </button>

      {/* Hero Photo & Primary Info */}
      <section className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-8 items-stretch">
        <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100 min-h-[300px]">
          <SafeImage
            src={dest.imageUrl}
            alt={dest.name}
            label={dest.name}
            sublabel={`${dest.region} · ${dest.elevationM.toLocaleString()}m`}
            tone={pickToneForClimate(dest.climate, dest.category)}
            loading="eager"
            className="w-full h-full object-cover"
          />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-7 flex flex-col justify-between">
          <div>
            <p className="text-xs text-slate-500">
              {dest.region} · {dest.category} · {dest.climate}
            </p>
            <h1 className="font-display text-3xl font-semibold text-slate-900 mt-1.5 leading-tight">
              {dest.name}
            </h1>
            <p className="text-sm text-slate-600 mt-3 leading-relaxed">{dest.shortDescription}</p>

            <dl className="grid grid-cols-2 gap-4 mt-6 pt-5 border-t border-slate-100 text-xs">
              <div>
                <dt className="text-slate-500">Elevation</dt>
                <dd className="font-mono-num text-sm font-semibold text-slate-900 mt-0.5">
                  {dest.elevationM.toLocaleString()} m
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Typical stay</dt>
                <dd className="text-sm font-semibold text-slate-900 mt-0.5">
                  {dest.visitDurationLabel}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Daily budget range ({dest.budgetTier})</dt>
                <dd className="font-mono-num text-sm font-semibold text-slate-900 mt-0.5">
                  {formatCurrency(dest.minDailyNpr, 'NPR')}–{formatCurrency(dest.maxDailyNpr, 'NPR')}
                  <span className="block text-[11px] font-normal text-slate-500">
                    ≈ {formatCurrency(dest.minDailyNpr, 'USD')}–{formatCurrency(dest.maxDailyNpr, 'USD')}/day
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Rating / Difficulty</dt>
                <dd className="font-mono-num text-sm font-semibold text-slate-900 mt-0.5">
                  {dest.rating.toFixed(1)}/5 · {dest.difficulty}
                </dd>
              </div>
            </dl>

            <p className="text-xs text-slate-500 mt-4">
              Best months: <span className="text-slate-800 font-medium">{dest.bestMonths.join(', ')}</span>
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              Source: {dest.sourceName} · Verified {dest.lastVerifiedAt}
            </p>
          </div>

          <div className="mt-6 flex flex-wrap gap-2">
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
            <button
              type="button"
              onClick={() => void saveDestinationOffline(dest, weather)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-teal-700" />
              {isCachedOffline ? 'Update offline copy' : 'Save offline'}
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

      {/* Overview + Highlights + Practicalities */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-8">
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-xl font-semibold text-slate-900">Overview</h2>
            <p className="text-sm text-slate-700 leading-relaxed max-w-prose">{dest.description}</p>
            <div className="pt-4 border-t border-slate-100">
              <h3 className="font-display text-sm font-semibold text-slate-900 mb-2.5">
                Highlights &amp; things to do
              </h3>
              <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-700">
                {dest.thingsToDo.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            </div>
            {dest.tags.length > 0 && (
              <div className="pt-4 border-t border-slate-100 text-xs text-slate-500">
                <span className="font-medium text-slate-700">Themes &amp; keywords: </span>
                <span>{dest.tags.join(' · ')}</span>
              </div>
            )}
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Access, permits &amp; entry fees
            </h2>
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-xs font-medium text-slate-500">How to reach</dt>
                <dd className="text-slate-700 mt-0.5 leading-relaxed">{dest.howToReach}</dd>
              </div>
              <div className="pt-3 border-t border-slate-100">
                <dt className="text-xs font-medium text-slate-500">Travel requirements &amp; permits</dt>
                <dd className="text-slate-700 mt-0.5 leading-relaxed">{dest.travelRequirements}</dd>
              </div>
              <div className="pt-3 border-t border-slate-100">
                <dt className="text-xs font-medium text-slate-500">Entry fee baseline</dt>
                <dd className="text-slate-700 mt-0.5 leading-relaxed">{dest.entryFeeNote}</dd>
              </div>
            </dl>
          </section>

          {/* Live 7-day Open-Meteo Weather Card */}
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

          <CostEstimatorCard
            destinationSlugs={[dest.slug]}
            initialDays={dest.recommendedDays}
            catalog={destinations}
          />
        </div>

        {/* Right Column: Map, Local Verified Businesses, Submit Report */}
        <div className="space-y-6">
          <section className="space-y-2">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Location map{' '}
              <span className="font-mono-num text-xs font-normal text-slate-500">
                ({dest.lat.toFixed(3)}, {dest.lng.toFixed(3)})
              </span>
            </h2>
            <NepalMap
              pins={[
                {
                  id: dest.slug,
                  lat: dest.lat,
                  lng: dest.lng,
                  title: dest.name,
                  subtitle: `${dest.elevationM.toLocaleString()}m`,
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
              heightClass="h-72"
              zoom={11}
            />
          </section>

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
                No verified listings linked yet. Own a local service? Add it via the Business Portal.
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

          {/* Submit Road / Trail Condition Report */}
          <form
            onSubmit={(e) => void handleReportSubmit(e)}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
          >
            <h2 className="font-display text-base font-semibold text-slate-900">
              Report road, trail, or price update
            </h2>
            <p className="text-xs text-slate-500">
              Help keep travelers informed. Admin reviews reports before marking them verified.
            </p>
            <select
              value={repCategory}
              onChange={(e) => setRepCategory(e.target.value as ConditionReport['category'])}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value="road_blockage">Road blockage / delay</option>
              <option value="unsafe_conditions">Unsafe trail / weather conditions</option>
              <option value="closed_destination">Closed attraction / trail</option>
              <option value="incorrect_price">Incorrect permit / entry fee</option>
              <option value="outdated_info">Outdated practical info</option>
              <option value="wrong_location">Wrong map pin</option>
              <option value="other">Other</option>
            </select>
            <input
              type="text"
              required
              minLength={2}
              maxLength={140}
              value={repLocation}
              onChange={(e) => setRepLocation(e.target.value)}
              placeholder="Specific stretch or checkpoint"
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
        <h2 className="font-display text-xl font-semibold text-slate-900">
          Community reviews ({destReviews.length})
        </h2>

        <div className="divide-y divide-slate-100">
          {destReviews.map((rev) => {
            const isMine = Boolean(user && rev.authorId === user.uid && !rev.isSeed);
            return (
              <div key={rev.id} className="py-4 first:pt-0">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{rev.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-2">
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
                    <div className="flex items-center gap-1.5">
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
                      <button
                        type="button"
                        onClick={() => void deleteReview(rev.id)}
                        aria-label="Delete review"
                        className="p-1.5 text-slate-500 hover:text-red-700 border border-slate-200 rounded-md"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
                <p className="text-sm text-slate-700 mt-2 leading-relaxed">{rev.body}</p>
              </div>
            );
          })}
        </div>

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
                }}
                className="px-3 py-2 text-xs text-slate-600 hover:text-slate-900"
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      </section>

      {/* Nearby Destinations */}
      {nearbyDests.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-xl font-semibold text-slate-900">
            Combine with nearby regions
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            {nearbyDests.map((nd) => (
              <button
                key={nd.slug}
                type="button"
                onClick={() => navigate({ page: 'destination', slug: nd.slug })}
                className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl overflow-hidden transition-colors"
              >
                <div className="aspect-[16/10] bg-slate-100">
                  <SafeImage
                    src={nd.imageUrl}
                    alt={nd.name}
                    label={nd.name}
                    sublabel={`${nd.region} · ${nd.elevationM.toLocaleString()}m`}
                    tone={pickToneForClimate(nd.climate, nd.category)}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-4">
                  <p className="text-xs text-slate-500">
                    {nd.region} · {nd.visitDurationLabel}
                  </p>
                  <p className="font-display text-base font-semibold text-slate-900 mt-0.5">
                    {nd.name}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
