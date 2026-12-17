'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  FileDown,
  FileText,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  estimateIntercityTravelHours,
  formatCurrency,
  INTEREST_OPTIONS,
} from '../data/nepalData.ts';
import { downloadMarkdownFile, exportTextAsPdf, tripToMarkdown } from '../lib/exportUtils.ts';
import { useApp } from '../context/AppContext.tsx';
import { useWallet } from '../context/WalletContext.tsx';
import { CostEstimatorCard } from '../components/CostEstimatorCard.tsx';
import { NepalMap } from '../components/NepalMap.tsx';
import type { BudgetTier, DisplayCurrency, Trip, TripActivity, TripDay } from '../types/index.ts';

function defaultStartDate(): string {
  const d = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

function addDaysIso(startIso: string, delta: number): string {
  const base = Date.parse(startIso);
  const d = new Date((Number.isFinite(base) ? base : Date.now()) + delta * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

function calcDaysBetween(startIso: string, endIso: string): number {
  const s = Date.parse(startIso);
  const e = Date.parse(endIso);
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return 5;
  return Math.max(1, Math.min(14, Math.round((e - s) / (24 * 60 * 60 * 1000)) + 1));
}

export const PlannerView: React.FC<{ addSlug?: string }> = ({ addSlug }) => {
  const {
    destinations,
    trips,
    saveTrip,
    deleteTrip,
    setActivePlannerTrip,
    user,
    signInWithGoogle,
    navigate,
    showToast,
  } = useApp();
  const {
    isPro,
    fetchAiWithAuthRetry,
    handleAiBillingError,
    syncBillingMeta,
    requireProOrOpenModal,
  } = useWallet();

  const [tripId, setTripId] = useState<string>('');
  const [title, setTitle] = useState('Autumn Annapurna & Valley Loop');
  const [startLocation, setStartLocation] = useState('Kathmandu');
  const [currency, setCurrency] = useState<DisplayCurrency>('NPR');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [travelers, setTravelers] = useState(2);
  const [budgetTier, setBudgetTier] = useState<BudgetTier>('mid-range');
  const [travelStyle, setTravelStyle] = useState('Balanced culture & scenic walks');
  const [transportPref, setTransportPref] = useState('Private car & short flight');
  const [accommodationPref, setAccommodationPref] = useState('Boutique guesthouse / lodge');
  const [specialRequirements, setSpecialRequirements] = useState('');
  const [destinationSlugs, setDestinationSlugs] = useState<string[]>([
    'kathmandu-bhaktapur-valley',
    'pokhara-phewa-lake',
  ]);
  const [interests, setInterests] = useState<string[]>(['Mountain Views', 'UNESCO Heritage']);
  const [days, setDays] = useState<TripDay[]>([]);
  const [priorityRouting, setPriorityRouting] = useState(false);

  // Mandatory staged draft before applying any AI generation
  const [stagedDraft, setStagedDraft] = useState<{
    mode: 'full' | 'day';
    dayNumber?: number;
    days: TripDay[];
    note: string;
  } | null>(null);

  const [generating, setGenerating] = useState(false);
  const [regenDayBusy, setRegenDayBusy] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Add manual activity modal-less inline state
  const [addingActDay, setAddingActDay] = useState<number | null>(null);
  const [newActSlot, setNewActSlot] = useState<TripActivity['timeOfDay']>('Afternoon');
  const [newActTitle, setNewActTitle] = useState('');
  const [newActDesc, setNewActDesc] = useState('');
  const [newActCost, setNewActCost] = useState(1200);
  const [stopQuery, setStopQuery] = useState('');
  const [stopRegion, setStopRegion] = useState('all');

  const prevPlannerUidRef = useRef<string | null>(null);

  useEffect(() => {
    const initialStart = defaultStartDate();
    setStartDate((prev) => prev || initialStart);
    setEndDate((prev) => prev || addDaysIso(initialStart, 4));
  }, []);

  useEffect(() => {
    const currentUid = user?.uid ?? null;
    const prevUid = prevPlannerUidRef.current;
    if (prevUid !== currentUid) {
      prevPlannerUidRef.current = currentUid;
      if (prevUid !== null) {
        setTripId('');
        setTitle('Autumn Annapurna & Valley Loop');
        setStartLocation('Kathmandu');
        setSpecialRequirements('');
        setDays([]);
        setStagedDraft(null);
        setAiError(null);
        setAddingActDay(null);
      } else {
        setStagedDraft(null);
        setAiError(null);
      }
    }
  }, [user?.uid]);

  useEffect(() => {
    if (!addSlug) return;
    setDestinationSlugs((prev) => (prev.includes(addSlug) ? prev : [...prev, addSlug]));
  }, [addSlug]);

  const daysCount = useMemo(() => calcDaysBetween(startDate, endDate), [startDate, endDate]);
  const estimatedTotalNpr = useMemo(
    () => days.reduce((sum, d) => sum + (Number(d.estimatedDayCostNpr) || 0), 0),
    [days]
  );

  // Build snapshot object for saving/exporting/assistant sync
  const currentTripSnapshot = useMemo<Trip>(
    () => ({
      id: tripId || '',
      ownerId: user?.uid || 'guest',
      title,
      startLocation,
      region:
        destinations.find((d) => d.slug === destinationSlugs[0])?.region || 'Multi-region',
      destinationSlugs,
      startDate,
      endDate,
      travelers,
      budgetTier,
      currency,
      estimatedTotalNpr,
      interests,
      travelStyle,
      transportPref,
      accommodationPref,
      specialRequirements,
      days,
      status: days.length > 0 ? 'planned' : 'draft',
    }),
    [
      tripId,
      user?.uid,
      title,
      startLocation,
      destinations,
      destinationSlugs,
      startDate,
      endDate,
      travelers,
      budgetTier,
      currency,
      estimatedTotalNpr,
      interests,
      travelStyle,
      transportPref,
      accommodationPref,
      specialRequirements,
      days,
    ]
  );

  useEffect(() => {
    setActivePlannerTrip(currentTripSnapshot);
  }, [currentTripSnapshot, setActivePlannerTrip]);

  const loadTrip = (t: Trip) => {
    setTripId(t.id);
    setTitle(t.title);
    setStartLocation(t.startLocation || 'Kathmandu');
    setCurrency(t.currency || 'NPR');
    setStartDate(t.startDate || defaultStartDate());
    setEndDate(t.endDate || addDaysIso(defaultStartDate(), Math.max(0, t.days.length - 1)));
    setTravelers(t.travelers || 2);
    setBudgetTier(t.budgetTier || 'mid-range');
    setTravelStyle(t.travelStyle || '');
    setTransportPref(t.transportPref || '');
    setAccommodationPref(t.accommodationPref || '');
    setSpecialRequirements(t.specialRequirements || '');
    setDestinationSlugs(t.destinationSlugs || []);
    setInterests(t.interests || []);
    setDays(t.days || []);
    setStagedDraft(null);
    showToast(`Loaded "${t.title}".`, 'neutral');
  };

  const resetNewTrip = () => {
    setTripId('');
    setTitle('New Nepal Itinerary');
    setDays([]);
    setStagedDraft(null);
  };

  const toggleStop = (slug: string) => {
    setDestinationSlugs((prev) =>
      prev.includes(slug)
        ? prev.length > 1
          ? prev.filter((x) => x !== slug)
          : prev
        : prev.length < 10
          ? [...prev, slug]
          : prev
    );
  };

  const handleGenerateFull = async () => {
    if (destinationSlugs.length === 0) {
      showToast('Select at least one destination stop first.', 'warning');
      return;
    }
    setGenerating(true);
    setAiError(null);
    try {
      const res = await fetchAiWithAuthRetry('/api/v1/ai/itinerary', {
        method: 'POST',
        body: JSON.stringify({
          title,
          startLocation,
          destinationSlugs,
          startDate,
          endDate,
          daysCount,
          travelers,
          budgetTier,
          travelStyle,
          transportPref,
          accommodationPref,
          interests,
          specialRequirements,
          priorityRouting: priorityRouting && isPro,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (!handleAiBillingError(res.status, data)) {
          setAiError(data.error || 'Could not generate itinerary.');
        }
        return;
      }
      setStagedDraft({
        mode: 'full',
        days: data.days || [],
        note: data.planningNote || 'Review draft below before applying to your itinerary.',
      });
      syncBillingMeta(data.credits);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Network error.');
    } finally {
      setGenerating(false);
    }
  };

  const handleRegenerateDay = async (dayNumber: number) => {
    setRegenDayBusy(dayNumber);
    setAiError(null);
    try {
      const res = await fetchAiWithAuthRetry('/api/v1/ai/itinerary', {
        method: 'POST',
        body: JSON.stringify({
          title,
          startLocation,
          destinationSlugs,
          startDate,
          endDate,
          daysCount: Math.max(days.length, daysCount),
          travelers,
          budgetTier,
          travelStyle,
          transportPref,
          accommodationPref,
          interests,
          specialRequirements,
          regenerateDayNumber: dayNumber,
          priorityRouting: priorityRouting && isPro,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (!handleAiBillingError(res.status, data)) {
          setAiError(data.error || 'Could not regenerate day.');
        }
        return;
      }
      setStagedDraft({
        mode: 'day',
        dayNumber,
        days: data.days || [],
        note: `Proposed alternative for Day ${dayNumber}. Approve to replace or discard.`,
      });
      syncBillingMeta(data.credits);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Network error.');
    } finally {
      setRegenDayBusy(null);
    }
  };

  const approveStagedDraft = () => {
    if (!stagedDraft) return;
    if (stagedDraft.mode === 'full') {
      setDays(stagedDraft.days);
    } else if (stagedDraft.dayNumber && stagedDraft.days[0]) {
      setDays((prev) =>
        prev.map((d) => (d.dayNumber === stagedDraft.dayNumber ? stagedDraft.days[0] : d))
      );
    }
    setStagedDraft(null);
    showToast('AI draft approved and applied. Remember to save your trip.', 'success');
  };

  const moveDay = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= days.length) return;
    setDays((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next.map((d, i) => ({
        ...d,
        dayNumber: i + 1,
        date: addDaysIso(startDate, i),
      }));
    });
  };

  const deleteActivity = (dayIndex: number, actIndex: number) => {
    setDays((prev) =>
      prev.map((d, i) => {
        if (i !== dayIndex) return d;
        const removed = d.activities[actIndex];
        const nextActs = d.activities.filter((_, j) => j !== actIndex);
        return {
          ...d,
          activities: nextActs,
          estimatedDayCostNpr: Math.max(0, d.estimatedDayCostNpr - (removed?.estimatedCostNpr || 0)),
        };
      })
    );
  };

  const addManualActivity = (dayIndex: number) => {
    if (!newActTitle.trim()) return;
    const cost = Math.max(0, Math.round(Number(newActCost) || 0));
    setDays((prev) =>
      prev.map((d, i) =>
        i === dayIndex
          ? {
              ...d,
              activities: [
                ...d.activities,
                {
                  timeOfDay: newActSlot,
                  title: newActTitle.trim().slice(0, 120),
                  description: newActDesc.trim().slice(0, 360),
                  estimatedCostNpr: cost,
                },
              ],
              estimatedDayCostNpr: d.estimatedDayCostNpr + cost,
            }
          : d
      )
    );
    setNewActTitle('');
    setNewActDesc('');
    setNewActCost(1200);
    setAddingActDay(null);
  };

  const handleSaveCloud = async () => {
    if (!user) {
      if (!navigator.onLine) {
        showToast('Sign in with Google while online before saving cloud trips.', 'warning');
        return;
      }
      await signInWithGoogle();
      return;
    }
    setSaving(true);
    try {
      const savedId = await saveTrip({
        id: tripId,
        title,
        startLocation,
        region: currentTripSnapshot.region,
        destinationSlugs,
        startDate,
        endDate,
        travelers,
        budgetTier,
        currency,
        estimatedTotalNpr,
        interests,
        travelStyle,
        transportPref,
        accommodationPref,
        specialRequirements,
        days,
        status: days.length > 0 ? 'planned' : 'draft',
      });
      setTripId(savedId);
    } finally {
      setSaving(false);
    }
  };

  const handleExportMd = () => {
    if (!requireProOrOpenModal('Export itinerary to Markdown (.md)')) return;
    downloadMarkdownFile(title, tripToMarkdown(currentTripSnapshot));
    showToast('Downloaded Markdown itinerary.', 'success');
  };

  const handleExportPdf = () => {
    if (!requireProOrOpenModal('Export itinerary as PDF')) return;
    exportTextAsPdf(
      title,
      `${startDate} to ${endDate} · ${travelers} travelers · ${budgetTier} · Est. ${formatCurrency(estimatedTotalNpr, currency)}`,
      tripToMarkdown(currentTripSnapshot)
    );
  };

  const routeStops = useMemo(() => {
    return destinationSlugs
      .map((s) => destinations.find((d) => d.slug === s))
      .filter((d): d is NonNullable<typeof d> => Boolean(d));
  }, [destinationSlugs, destinations]);

  const mapPins = useMemo(
    () =>
      routeStops.map((d, idx) => ({
        id: d.slug,
        lat: d.lat,
        lng: d.lng,
        title: d.name,
        subtitle: `${d.region} · ${d.elevationM.toLocaleString('en-US')}m`,
        kind: 'stop' as const,
        orderNumber: idx + 1,
        onSelect: () => navigate({ page: 'destination', slug: d.slug }),
      })),
    [routeStops, navigate]
  );

  const polyline = useMemo<Array<[number, number]>>(
    () => routeStops.map((d) => [d.lat, d.lng]),
    [routeStops]
  );

  const transitLegs = useMemo(() => {
    const out = [];
    let prev = startLocation || 'Kathmandu';
    for (const slug of destinationSlugs) {
      out.push(estimateIntercityTravelHours(prev, slug, destinations));
      prev = slug;
    }
    return out;
  }, [startLocation, destinationSlugs, destinations]);

  return (
    <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-slate-900">
            Trip Planner
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Build realistic multi-day Nepal routes. AI drafts are always staged for approval before overwriting your plan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportMd}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-200 hover:bg-slate-50 rounded-lg text-slate-800 whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            Export .md
            {!isPro && <span className="text-[10px] font-mono-num text-red-700 font-semibold">PRO</span>}
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-200 hover:bg-slate-50 rounded-lg text-slate-800 whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            Export PDF
            {!isPro && <span className="text-[10px] font-mono-num text-red-700 font-semibold">PRO</span>}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveCloud()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-55 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving…' : user ? 'Save trip' : 'Sign in to save'}
          </button>
        </div>
      </div>

      {/* Saved Cloud Trips Switcher */}
      {user && trips.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500 mr-1">Saved trips:</span>
          {trips.map((t) => (
            <div key={t.id} className="inline-flex items-center border border-slate-200 rounded-lg overflow-hidden">
              <button
                type="button"
                onClick={() => loadTrip(t)}
                className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  tripId === t.id ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {t.title} ({t.days.length}d)
              </button>
              <button
                type="button"
                onClick={() => {
                  void deleteTrip(t.id);
                  if (tripId === t.id) resetNewTrip();
                }}
                aria-label={`Delete ${t.title}`}
                className="px-2 py-1.5 text-slate-400 hover:text-red-700 bg-slate-50 border-l border-slate-200"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={resetNewTrip}
            className="ml-auto text-xs font-medium text-red-700 hover:underline whitespace-nowrap"
          >
            + New trip
          </button>
        </div>
      )}

      {/* Config Form + Route Map */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-6 items-start">
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="text-xs font-medium text-slate-700 sm:col-span-2">
              Trip title
              <input
                type="text"
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              />
            </label>

            <label className="text-xs font-medium text-slate-700">
              Starting hub
              <input
                type="text"
                maxLength={100}
                value={startLocation}
                onChange={(e) => setStartLocation(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              />
            </label>

            <label className="text-xs font-medium text-slate-700">
              Display currency
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as DisplayCurrency)}
                className="mt-1 w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-200 rounded-lg"
              >
                {(['NPR', 'USD', 'EUR', 'GBP', 'INR', 'AUD'] as DisplayCurrency[]).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs font-medium text-slate-700">
              Start date
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  const next = e.target.value;
                  setStartDate(next);
                  if (Date.parse(endDate) < Date.parse(next)) {
                    setEndDate(addDaysIso(next, 3));
                  }
                }}
                className="mt-1 w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-200 rounded-lg"
              />
            </label>

            <label className="text-xs font-medium text-slate-700">
              End date (max 14 days · currently {daysCount}d)
              <input
                type="date"
                value={endDate}
                min={startDate || undefined}
                max={startDate ? addDaysIso(startDate, 13) : undefined}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-200 rounded-lg"
              />
            </label>

            <label className="text-xs font-medium text-slate-700">
              Travelers
              <input
                type="number"
                min={1}
                max={30}
                value={travelers}
                onChange={(e) =>
                  setTravelers(Math.max(1, Math.min(30, Number(e.target.value) || 1)))
                }
                className="mt-1 w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-200 rounded-lg"
              />
            </label>

            <label className="text-xs font-medium text-slate-700">
              Budget tier
              <select
                value={budgetTier}
                onChange={(e) => setBudgetTier(e.target.value as BudgetTier)}
                className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value="budget">Budget</option>
                <option value="mid-range">Mid-range</option>
                <option value="luxury">Luxury / Premium</option>
              </select>
            </label>

            <label className="text-xs font-medium text-slate-700">
              Travel style
              <input
                type="text"
                maxLength={60}
                value={travelStyle}
                onChange={(e) => setTravelStyle(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              />
            </label>

            <label className="text-xs font-medium text-slate-700">
              Transport preference
              <input
                type="text"
                maxLength={60}
                value={transportPref}
                onChange={(e) => setTransportPref(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              />
            </label>

            <label className="text-xs font-medium text-slate-700 sm:col-span-2">
              Accommodation preference
              <input
                type="text"
                maxLength={60}
                value={accommodationPref}
                onChange={(e) => setAccommodationPref(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              />
            </label>

            <label className="text-xs font-medium text-slate-700 sm:col-span-2">
              Special requirements (altitude buffer, diet, kids, seniors)
              <input
                type="text"
                maxLength={600}
                value={specialRequirements}
                onChange={(e) => setSpecialRequirements(e.target.value)}
                placeholder="Optional: vegetarian meals, avoid night buses, include 1 weather buffer day"
                className="mt-1 w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              />
            </label>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-700">
                Destinations in route order ({destinationSlugs.length} selected)
              </p>
              <span className="text-[11px] text-slate-500">
                Click to add or remove from route
              </span>
            </div>

            {destinationSlugs.length > 0 && (
              <div className="flex flex-wrap gap-1.5 p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                {destinationSlugs.map((slug, idx) => {
                  const destObj = destinations.find((d) => d.slug === slug);
                  return (
                    <span
                      key={slug}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-red-700 text-white rounded-md"
                    >
                      <span className="font-mono-num">{idx + 1}.</span>
                      <span>{destObj?.name.split('&')[0].trim() || slug}</span>
                      <button
                        type="button"
                        onClick={() => toggleStop(slug)}
                        aria-label={`Remove ${destObj?.name || slug}`}
                        className="hover:text-red-200 transition-colors"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-[1fr_165px] gap-2">
              <input
                type="text"
                value={stopQuery}
                onChange={(e) => setStopQuery(e.target.value)}
                placeholder={`Filter ${destinations.length} destinations by name, district, or tag…`}
                aria-label="Filter trip stops"
                className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
              />
              <select
                aria-label="Filter stops by region"
                value={stopRegion}
                onChange={(e) => setStopRegion(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="all">All provinces</option>
                {Array.from(new Set(destinations.map((d) => d.region)))
                  .sort((a, b) => a.localeCompare(b, 'en-US'))
                  .map((reg) => (
                    <option key={reg} value={reg}>
                      {reg}
                    </option>
                  ))}
              </select>
            </div>

            <div className="max-h-44 overflow-y-auto border border-slate-200 rounded-lg p-2 flex flex-wrap gap-1.5 bg-white">
              {destinations
                .filter((d) => {
                  if (stopRegion !== 'all' && d.region !== stopRegion) return false;
                  const q = stopQuery.trim().toLowerCase();
                  if (!q) return true;
                  return `${d.name} ${d.district ?? ''} ${d.region} ${d.category} ${d.tags.join(' ')}`
                    .toLowerCase()
                    .includes(q);
                })
                .map((d) => {
                  const idx = destinationSlugs.indexOf(d.slug);
                  const selected = idx !== -1;
                  return (
                    <button
                      key={d.slug}
                      type="button"
                      onClick={() => toggleStop(d.slug)}
                      className={`px-2.5 py-1.5 text-xs rounded-md border transition-colors whitespace-nowrap ${
                        selected
                          ? 'bg-red-700 text-white border-red-700 font-medium'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      {selected ? `${idx + 1}. ` : ''}
                      {d.name.split('&')[0].trim()}
                      {d.district ? ` (${d.district})` : ''}
                    </button>
                  );
                })}
            </div>
          </div>

          <div>
            <p className="text-xs font-medium text-slate-700 mb-2">Focus interests</p>
            <div className="flex flex-wrap gap-1.5">
              {INTEREST_OPTIONS.slice(0, 12).map((item) => {
                const active = interests.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() =>
                      setInterests((p) =>
                        p.includes(item) ? p.filter((x) => x !== item) : [...p, item]
                      )
                    }
                    className={`px-2.5 py-1 text-xs rounded-md border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-400'
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={priorityRouting && isPro}
                onChange={(e) => {
                  if (e.target.checked && !requireProOrOpenModal('Priority AI Model Routing')) {
                    return;
                  }
                  setPriorityRouting(e.target.checked);
                }}
                className="rounded border-slate-300 text-red-700"
              />
              <span>Priority AI routing</span>
              {!isPro && (
                <span className="text-[10px] font-mono-num font-semibold text-red-700">PRO</span>
              )}
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  navigate({
                    page: 'assistant',
                    prompt: `Review my ${daysCount}-day Nepal trip "${title}" covering ${destinationSlugs.join(', ')} for ${travelers} travelers (${budgetTier} budget). Check pacing, permits, and transit risks.`,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
              >
                <MessageSquare className="w-3.5 h-3.5" /> Ask Travel Assistance
              </button>
              <button
                type="button"
                disabled={generating}
                onClick={() => void handleGenerateFull()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors disabled:opacity-55 whitespace-nowrap"
              >
                {generating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                {generating ? 'Generating draft…' : `Generate ${daysCount}-day AI itinerary (3 cr)`}
              </button>
            </div>
          </div>

          {aiError && (
            <p className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
              {aiError}
            </p>
          )}
        </section>

        {/* Right: Numbered Leaflet Route Map & Transit Legs */}
        <div className="space-y-4">
          <NepalMap pins={mapPins} routePolyline={polyline} heightClass="h-80" />

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Estimated intercity transit times
            </h2>
            <div className="divide-y divide-slate-100 text-xs">
              {transitLegs.map((leg, i) => (
                <div key={i} className="py-2 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2 font-medium text-slate-900">
                    <span>
                      {leg.from} → {leg.to}
                    </span>
                    <span className="font-mono-num text-slate-700 whitespace-nowrap">
                      {leg.overlandHoursMin}–{leg.overlandHoursMax}h road
                      {leg.flightMinutes ? ` · ${leg.flightMinutes}m flight` : ''}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">{leg.note}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Mandatory Staged Approval Banner */}
      {stagedDraft && (
        <section className="bg-amber-50 border border-amber-300 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-amber-900">
                Staged AI draft — not yet applied to your itinerary
              </p>
              <p className="text-xs text-amber-800 mt-0.5">{stagedDraft.note}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setStagedDraft(null)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-amber-950 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" /> Discard draft
              </button>
              <button
                type="button"
                onClick={approveStagedDraft}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap"
              >
                <Check className="w-3.5 h-3.5" /> Approve &amp; apply
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-80 overflow-y-auto pr-1">
            {stagedDraft.days.map((d) => (
              <div key={d.dayNumber} className="bg-white border border-amber-200 rounded-lg p-3.5 text-xs">
                <p className="font-semibold text-slate-900">
                  Day {d.dayNumber}: {d.title}
                </p>
                <p className="text-slate-500 mt-0.5 font-mono-num">
                  {d.date} · {d.estimatedTravelTime} · Est.{' '}
                  {formatCurrency(d.estimatedDayCostNpr, currency)}
                </p>
                <ul className="mt-2 space-y-1 text-slate-700">
                  {d.activities.map((a, i) => (
                    <li key={i}>
                      <strong>{a.timeOfDay}:</strong> {a.title}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Day-by-Day Editable Itinerary */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-xl font-semibold text-slate-900">
            Day-by-day plan{' '}
            {days.length > 0 && (
              <span className="font-mono-num text-sm font-normal text-slate-500">
                · {days.length} days · Est. {formatCurrency(estimatedTotalNpr, currency)}
              </span>
            )}
          </h2>
          <button
            type="button"
            onClick={() =>
              setDays((prev) => [
                ...prev,
                {
                  dayNumber: prev.length + 1,
                  date: addDaysIso(startDate, prev.length),
                  title: `Day ${prev.length + 1} exploration`,
                  destinationSlug: destinationSlugs[0] || 'pokhara-phewa-lake',
                  accommodationArea: 'Central lodge area',
                  transportSuggestion: transportPref || 'Local transit',
                  estimatedTravelTime: '1–2 hours',
                  estimatedDayCostNpr: 6000 * travelers,
                  practicalNotes: 'Carry small NPR notes and layered clothing.',
                  uncertaintyNote: 'Verify opening hours and local road status ahead of time.',
                  activities: [],
                },
              ])
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 hover:bg-slate-50 rounded-lg text-slate-800 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" /> Add blank day
          </button>
        </div>

        {days.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-600">
            No days added yet. Generate an AI itinerary draft above (3 cr) or add a blank day to build manually.
          </div>
        ) : (
          <div className="space-y-4">
            {days.map((day, dIdx) => (
              <article
                key={`${day.dayNumber}-${dIdx}`}
                className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3.5 border-b border-slate-100">
                  <div>
                    <p className="text-xs text-slate-500 font-mono-num">
                      Day {day.dayNumber} · {day.date} · {day.destinationSlug} · Stay:{' '}
                      {day.accommodationArea}
                    </p>
                    <h3 className="font-display text-lg font-semibold text-slate-900 mt-0.5">
                      {day.title}
                    </h3>
                    <p className="text-xs text-slate-600 mt-1">
                      Transit: {day.transportSuggestion} ({day.estimatedTravelTime}) · Est.{' '}
                      <span className="font-mono-num font-semibold text-slate-900">
                        {formatCurrency(day.estimatedDayCostNpr, currency)}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={dIdx === 0}
                      onClick={() => moveDay(dIdx, -1)}
                      aria-label="Move day up"
                      className="p-1.5 border border-slate-200 rounded-md text-slate-600 hover:text-slate-900 disabled:opacity-35"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={dIdx === days.length - 1}
                      onClick={() => moveDay(dIdx, 1)}
                      aria-label="Move day down"
                      className="p-1.5 border border-slate-200 rounded-md text-slate-600 hover:text-slate-900 disabled:opacity-35"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={regenDayBusy === day.dayNumber}
                      onClick={() => void handleRegenerateDay(day.dayNumber)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 bg-slate-50 hover:bg-slate-100 rounded-md text-slate-800 whitespace-nowrap"
                    >
                      {regenDayBusy === day.dayNumber ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3 h-3" />
                      )}
                      Regenerate (1 cr)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDays((prev) =>
                          prev
                            .filter((_, i) => i !== dIdx)
                            .map((x, i) => ({ ...x, dayNumber: i + 1 }))
                        )
                      }
                      aria-label={`Remove day ${day.dayNumber}`}
                      className="p-1.5 border border-slate-200 rounded-md text-slate-500 hover:text-red-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-slate-100">
                  {day.activities.map((act, aIdx) => (
                    <div key={aIdx} className="py-2.5 first:pt-0 flex items-start justify-between gap-3">
                      <div className="text-sm">
                        <p className="font-medium text-slate-900">
                          <span className="text-xs font-mono-num text-red-700 mr-2">
                            {act.timeOfDay}
                          </span>
                          {act.title}
                        </p>
                        {act.description && (
                          <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                            {act.description}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono-num text-xs text-slate-700">
                          {formatCurrency(act.estimatedCostNpr, currency)}
                        </span>
                        <button
                          type="button"
                          onClick={() => deleteActivity(dIdx, aIdx)}
                          aria-label="Remove activity"
                          className="p-1 text-slate-400 hover:text-red-700"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {addingActDay === dIdx ? (
                  <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr_1fr_110px_auto] gap-2 pt-2">
                    <select
                      value={newActSlot}
                      onChange={(e) => setNewActSlot(e.target.value as TripActivity['timeOfDay'])}
                      className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="Morning">Morning</option>
                      <option value="Afternoon">Afternoon</option>
                      <option value="Evening">Evening</option>
                    </select>
                    <input
                      type="text"
                      value={newActTitle}
                      onChange={(e) => setNewActTitle(e.target.value)}
                      placeholder="Activity title"
                      className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                    />
                    <input
                      type="text"
                      value={newActDesc}
                      onChange={(e) => setNewActDesc(e.target.value)}
                      placeholder="Short note"
                      className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                    />
                    <input
                      type="number"
                      min={0}
                      value={newActCost}
                      onChange={(e) => setNewActCost(Number(e.target.value))}
                      placeholder="NPR"
                      className="px-2.5 py-1.5 text-xs font-mono-num border border-slate-200 rounded-lg"
                    />
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => addManualActivity(dIdx)}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg"
                      >
                        Add
                      </button>
                      <button
                        type="button"
                        onClick={() => setAddingActDay(null)}
                        className="px-2 py-1.5 text-xs text-slate-600"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAddingActDay(dIdx)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add activity
                  </button>
                )}

                {(day.practicalNotes || day.uncertaintyNote) && (
                  <div className="pt-3 border-t border-slate-100 text-xs text-slate-500 space-y-1">
                    {day.practicalNotes && <p>Note: {day.practicalNotes}</p>}
                    {day.uncertaintyNote && (
                      <p className="text-slate-400">Verify locally: {day.uncertaintyNote}</p>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      <CostEstimatorCard
        destinationSlugs={destinationSlugs}
        initialDays={Math.max(days.length, daysCount)}
        initialTravelers={travelers}
        initialCurrency={currency}
        activeTier={budgetTier}
        catalog={destinations}
        compact
        onCurrencyChange={setCurrency}
      />
    </div>
  );
};
