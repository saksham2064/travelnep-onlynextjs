'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  List,
  Loader2,
  Map as MapIcon,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import {
  formatCurrency,
  INTEREST_OPTIONS,
  QUICK_SEARCH_KEYWORDS,
  searchAndRankDestinations,
} from '../data/nepalData.ts';
import { useApp } from '../context/AppContext.tsx';
import { useWallet } from '../context/WalletContext.tsx';
import { DestinationCard } from '../components/DestinationCard.tsx';
import { NepalMap } from '../components/NepalMap.tsx';
import type { BudgetTier } from '../types/index.ts';

interface AiExplanation {
  slug: string;
  whyItFits: string;
  practicalTip: string;
  uncertaintyNote: string;
}

export interface ExploreViewProps {
  initialQuery?: string;
  initialRegion?: string;
  initialBudget?: BudgetTier;
  initialCategory?: string;
  initialMonth?: string;
  initialMaxDays?: number;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const PAGE_SIZE = 12;

export const ExploreView: React.FC<ExploreViewProps> = ({
  initialQuery = '',
  initialRegion = 'all',
  initialBudget,
  initialCategory = 'all',
  initialMonth = 'all',
  initialMaxDays = 0,
}) => {
  const { user, destinations, reviews, profile, savedSlugs, toggleSaveDestination, navigate } = useApp();
  const { fetchAiWithAuthRetry, handleAiBillingError, syncBillingMeta, isPro } = useWallet();

  const hasInitialFacet = Boolean(
    (initialRegion && initialRegion !== 'all') ||
      initialBudget ||
      (initialCategory && initialCategory !== 'all') ||
      (initialMonth && initialMonth !== 'all') ||
      (initialMaxDays && initialMaxDays > 0)
  );

  const [query, setQuery] = useState(initialQuery);
  const [region, setRegion] = useState(initialRegion || 'all');
  const [category, setCategory] = useState(initialCategory || 'all');
  const [budgetTier, setBudgetTier] = useState<BudgetTier | ''>(initialBudget ?? '');
  const [climate, setClimate] = useState('all');
  const [seasonMonth, setSeasonMonth] = useState(initialMonth || 'all');
  const [maxDays, setMaxDays] = useState<number>(initialMaxDays || 0);
  const [selectedInterests, setSelectedInterests] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<'relevance' | 'rating' | 'popularity' | 'cost_asc' | 'cost_desc'>('relevance');
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [filtersOpen, setFiltersOpen] = useState(hasInitialFacet);
  const [page, setPage] = useState(1);

  // Grounded AI Recommendation Engine state
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [aiExplanations, setAiExplanations] = useState<AiExplanation[]>([]);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    setAiSummary(null);
    setAiExplanations([]);
    setAiError(null);
  }, [user?.uid]);

  useEffect(() => {
    setQuery(initialQuery);
    setRegion(initialRegion || 'all');
    setBudgetTier(initialBudget ?? '');
    setCategory(initialCategory || 'all');
    setSeasonMonth(initialMonth || 'all');
    setMaxDays(initialMaxDays || 0);
    if (
      (initialRegion && initialRegion !== 'all') ||
      initialBudget ||
      (initialCategory && initialCategory !== 'all') ||
      (initialMonth && initialMonth !== 'all') ||
      (initialMaxDays && initialMaxDays > 0)
    ) {
      setFiltersOpen(true);
    }
    setPage(1);
  }, [initialQuery, initialRegion, initialBudget, initialCategory, initialMonth, initialMaxDays]);

  const regions = useMemo(
    () => Array.from(new Set(destinations.map((d) => d.region))).sort((a, b) => a.localeCompare(b, 'en-US')),
    [destinations]
  );
  const categories = useMemo(
    () => Array.from(new Set(destinations.map((d) => d.category))).sort((a, b) => a.localeCompare(b, 'en-US')),
    [destinations]
  );
  const climates = useMemo(
    () => Array.from(new Set(destinations.map((d) => d.climate))).sort((a, b) => a.localeCompare(b, 'en-US')),
    [destinations]
  );

  const ranked = useMemo(
    () =>
      searchAndRankDestinations(destinations, {
        query,
        region,
        category,
        budgetTier,
        climate,
        seasonMonth,
        maxDays: maxDays > 0 ? maxDays : undefined,
        interests: selectedInterests,
        sortBy,
        profile,
      }),
    [destinations, query, region, category, budgetTier, climate, seasonMonth, maxDays, selectedInterests, sortBy, profile]
  );

  const reviewStatsBySlug = useMemo(() => {
    const acc = new Map<string, { sum: number; count: number }>();
    for (const r of reviews) {
      if (r.targetType === 'destination' && r.moderationStatus === 'approved') {
        const prev = acc.get(r.targetId) ?? { sum: 0, count: 0 };
        acc.set(r.targetId, { sum: prev.sum + r.rating, count: prev.count + 1 });
      }
    }
    const out = new Map<string, { average: number; count: number }>();
    for (const [slug, { sum, count }] of acc.entries()) {
      out.set(slug, { average: sum / count, count });
    }
    return out;
  }, [reviews]);

  const totalPages = Math.max(1, Math.ceil(ranked.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = ranked.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const activeFilterCount =
    (region !== 'all' ? 1 : 0) +
    (category !== 'all' ? 1 : 0) +
    (budgetTier ? 1 : 0) +
    (climate !== 'all' ? 1 : 0) +
    (seasonMonth !== 'all' ? 1 : 0) +
    (maxDays > 0 ? 1 : 0) +
    selectedInterests.length;

  const resetFilters = () => {
    setQuery('');
    setRegion('all');
    setCategory('all');
    setBudgetTier('');
    setClimate('all');
    setSeasonMonth('all');
    setMaxDays(0);
    setSelectedInterests([]);
    setSortBy('relevance');
    setPage(1);
  };

  const toggleInterest = (item: string) => {
    setPage(1);
    setSelectedInterests((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]
    );
  };

  const handleExplainAi = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetchAiWithAuthRetry('/api/v1/ai/recommendations', {
        method: 'POST',
        body: JSON.stringify({
          query,
          region: region === 'all' ? undefined : region,
          category: category === 'all' ? undefined : category,
          budgetTier,
          climate: climate === 'all' ? undefined : climate,
          seasonMonth: seasonMonth === 'all' ? undefined : seasonMonth,
          interests: selectedInterests,
          priorityRouting: isPro,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (!handleAiBillingError(res.status, data)) {
          setAiError(data.error || 'Could not generate AI explanation.');
        }
        return;
      }
      setAiSummary(data.summary || null);
      setAiExplanations(Array.isArray(data.explanations) ? data.explanations : []);
      syncBillingMeta(data.credits);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Network error.');
    } finally {
      setAiLoading(false);
    }
  };

  const mapPins = useMemo(
    () =>
      ranked.map(({ destination: d }) => ({
        id: d.slug,
        lat: d.lat,
        lng: d.lng,
        title: d.name,
        subtitle: `${d.region} · ${d.elevationM.toLocaleString('en-US')}m · ${formatCurrency(d.minDailyNpr, 'NPR')}+/day`,
        kind: 'destination' as const,
        onSelect: () => navigate({ page: 'destination', slug: d.slug }),
      })),
    [ranked, navigate]
  );

  const activeFacetButtons: Array<{ key: string; label: string; onClear: () => void }> = [];
  if (region !== 'all') {
    activeFacetButtons.push({ key: 'region', label: `Region: ${region}`, onClear: () => { setRegion('all'); setPage(1); } });
  }
  if (category !== 'all') {
    activeFacetButtons.push({ key: 'category', label: category, onClear: () => { setCategory('all'); setPage(1); } });
  }
  if (budgetTier) {
    activeFacetButtons.push({ key: 'budget', label: `Budget: ${budgetTier}`, onClear: () => { setBudgetTier(''); setPage(1); } });
  }
  if (climate !== 'all') {
    activeFacetButtons.push({ key: 'climate', label: climate, onClear: () => { setClimate('all'); setPage(1); } });
  }
  if (seasonMonth !== 'all') {
    activeFacetButtons.push({ key: 'month', label: `Best in ${seasonMonth}`, onClear: () => { setSeasonMonth('all'); setPage(1); } });
  }
  if (maxDays > 0) {
    activeFacetButtons.push({ key: 'days', label: `Up to ${maxDays} days`, onClear: () => { setMaxDays(0); setPage(1); } });
  }

  return (
    <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900">
            Explore Nepal
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Synonym search across <span className="font-mono-num">{destinations.length}</span> curated regions ·{' '}
            <span className="font-mono-num font-medium text-slate-900">{ranked.length}</span> shown
          </p>
        </div>

        <div className="inline-flex p-1 bg-slate-200/75 rounded-lg self-start md:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              viewMode === 'list' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <List className="w-3.5 h-3.5" /> List
          </button>
          <button
            type="button"
            onClick={() => setViewMode('map')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              viewMode === 'map' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MapIcon className="w-3.5 h-3.5" /> Map
          </button>
        </div>
      </div>

      {/* Search + Controls */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search mood or place: Mountain, Cold, Snow, Lake, Waterfall, Peaceful, Cheap…"
              aria-label="Search destinations"
              className="w-full pl-10 pr-9 py-2.5 text-sm bg-white border border-slate-200 hover:border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 transition-colors min-h-[42px]"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setPage(1);
                }}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setFiltersOpen((o) => !o)}
            aria-expanded={filtersOpen}
            className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[42px] ${
              filtersOpen || activeFilterCount > 0
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
          </button>

          <select
            aria-label="Sort destinations"
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value as typeof sortBy);
              setPage(1);
            }}
            className="px-3.5 py-2.5 text-xs font-medium bg-white border border-slate-200 hover:border-slate-300 rounded-lg text-slate-800 min-h-[42px]"
          >
            <option value="relevance">Sort: Relevance</option>
            <option value="popularity">Sort: Popularity</option>
            <option value="rating">Sort: Highest rated</option>
            <option value="cost_asc">Sort: Daily cost (low–high)</option>
            <option value="cost_desc">Sort: Daily cost (high–low)</option>
          </select>
        </div>

        {/* Synonym keyword shortcuts */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
          <span className="text-slate-400">Mood synonyms:</span>
          {[...QUICK_SEARCH_KEYWORDS, 'Cold', 'Waterfall', 'Peaceful', 'Adventure'].map((kw) => (
            <button
              key={kw}
              type="button"
              onClick={() => {
                setQuery(kw);
                setPage(1);
              }}
              className={`hover:text-red-700 transition-colors whitespace-nowrap ${
                query.toLowerCase() === kw.toLowerCase()
                  ? 'text-red-700 font-semibold underline underline-offset-4'
                  : ''
              }`}
            >
              {kw}
            </button>
          ))}
          {(activeFilterCount > 0 || query) && (
            <button
              type="button"
              onClick={resetFilters}
              className="ml-auto text-slate-500 hover:text-slate-900 underline underline-offset-2 whitespace-nowrap"
            >
              Reset all
            </button>
          )}
        </div>

        {/* Interactive clear buttons for active facets */}
        {activeFacetButtons.length > 0 && !filtersOpen && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {activeFacetButtons.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={f.onClear}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 rounded-md transition-colors"
              >
                <span>{f.label}</span>
                <X className="w-3 h-3 text-slate-400" />
              </button>
            ))}
          </div>
        )}

        {/* Collapsible multi-facet filters */}
        {filtersOpen && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <label className="text-xs text-slate-600">
                Region
                <select
                  value={region}
                  onChange={(e) => {
                    setRegion(e.target.value);
                    setPage(1);
                  }}
                  className="mt-1 w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900"
                >
                  <option value="all">All regions</option>
                  {regions.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-xs text-slate-600">
                Category
                <select
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value);
                    setPage(1);
                  }}
                  className="mt-1 w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900"
                >
                  <option value="all">All categories</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-xs text-slate-600">
                Budget tier
                <select
                  value={budgetTier}
                  onChange={(e) => {
                    setBudgetTier(e.target.value as BudgetTier | '');
                    setPage(1);
                  }}
                  className="mt-1 w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900"
                >
                  <option value="">Any budget</option>
                  <option value="budget">Budget</option>
                  <option value="mid-range">Mid-range</option>
                  <option value="luxury">Luxury</option>
                </select>
              </label>

              <label className="text-xs text-slate-600">
                Climate
                <select
                  value={climate}
                  onChange={(e) => {
                    setClimate(e.target.value);
                    setPage(1);
                  }}
                  className="mt-1 w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900"
                >
                  <option value="all">All climates</option>
                  {climates.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-xs text-slate-600">
                Best month
                <select
                  value={seasonMonth}
                  onChange={(e) => {
                    setSeasonMonth(e.target.value);
                    setPage(1);
                  }}
                  className="mt-1 w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900"
                >
                  <option value="all">Any month</option>
                  {MONTHS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-xs text-slate-600">
                Max days
                <select
                  value={maxDays}
                  onChange={(e) => {
                    setMaxDays(Number(e.target.value));
                    setPage(1);
                  }}
                  className="mt-1 w-full px-2.5 py-2 text-xs font-mono-num bg-white border border-slate-200 rounded-lg text-slate-900"
                >
                  <option value={0}>Any duration</option>
                  <option value={2}>Up to 2 days</option>
                  <option value={3}>Up to 3 days</option>
                  <option value={5}>Up to 5 days</option>
                  <option value={7}>Up to 7 days</option>
                </select>
              </label>
            </div>

            <div>
              <p className="text-xs font-medium text-slate-700 mb-2">Filter by interests</p>
              <div className="flex flex-wrap gap-1.5">
                {INTEREST_OPTIONS.slice(0, 14).map((item) => {
                  const active = selectedInterests.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggleInterest(item)}
                      className={`px-2.5 py-1.5 text-xs rounded-md border transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      {item}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Dark Slate Grounded AI Recommendation Engine Card */}
      <section className="bg-slate-900 text-white rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              AI-Powered Travel Recommendations
            </h2>
            <p className="text-xs text-slate-300 mt-1">
              We filter the database catalog first, then Travel Assistance explains why the top matches fit
              your filters with practical tips and honest uncertainties.
            </p>
          </div>
          <button
            type="button"
            disabled={aiLoading || ranked.length === 0}
            onClick={() => void handleExplainAi()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium bg-white text-slate-900 hover:bg-slate-100 rounded-lg transition-colors disabled:opacity-55 whitespace-nowrap shrink-0 min-h-[40px]"
          >
            {aiLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-red-700" />
            )}
            {aiLoading ? 'Explaining…' : 'Explain (1 cr)'}
          </button>
        </div>

        {aiError && (
          <p className="mt-4 text-xs text-amber-200 bg-amber-950/60 border border-amber-800 rounded-lg px-3.5 py-2.5">
            {aiError}
          </p>
        )}

        {aiSummary && (
          <div className="mt-5 pt-5 border-t border-white/10 space-y-4">
            <p className="text-sm text-slate-100 leading-relaxed">{aiSummary}</p>
            {aiExplanations.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {aiExplanations.map((exp) => {
                  const dest = destinations.find((d) => d.slug === exp.slug);
                  return (
                    <div
                      key={exp.slug}
                      className="bg-slate-800/80 border border-white/10 rounded-lg p-4 space-y-1.5"
                    >
                      <button
                        type="button"
                        onClick={() => navigate({ page: 'destination', slug: exp.slug })}
                        className="font-display text-sm font-semibold text-white hover:text-teal-300 transition-colors text-left"
                      >
                        {dest?.name || exp.slug}
                      </button>
                      <p className="text-xs text-slate-200 leading-relaxed">{exp.whyItFits}</p>
                      <p className="text-xs text-teal-300 leading-relaxed">
                        Tip: {exp.practicalTip}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Verify locally: {exp.uncertaintyNote}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Results: Map or Paginated List */}
      {ranked.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <p className="font-display text-lg font-semibold text-slate-900">
            No destinations match these filters
          </p>
          <p className="text-sm text-slate-600 mt-1">
            Try clearing a season or interest filter, or use a broad mood word like Mountain or Lake.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-4 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
          >
            Reset filters
          </button>
        </div>
      ) : viewMode === 'map' ? (
        <NepalMap pins={mapPins} heightClass="h-[540px]" />
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {pageItems.map(({ destination: d, matchReasons }, idx) => (
              <DestinationCard
                key={d.slug}
                destination={d}
                saved={savedSlugs.includes(d.slug)}
                reviewStats={reviewStatsBySlug.get(d.slug)}
                matchReasons={matchReasons}
                showMatchReasons
                imagePriority={safePage === 1 && idx < 3}
                onSelect={(slug) => navigate({ page: 'destination', slug })}
                onToggleSave={(slug, name) => void toggleSaveDestination(slug, name)}
              />
            ))}
          </div>

          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200 text-xs">
              <span className="text-slate-600 font-mono-num">
                Page {safePage} of {totalPages}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-45 transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Previous
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1)
                  .filter(
                    (num) =>
                      num === 1 ||
                      num === totalPages ||
                      Math.abs(num - safePage) <= 1
                  )
                  .map((num, idx, arr) => {
                    const prev = arr[idx - 1];
                    const showEllipsis = prev && num - prev > 1;
                    return (
                      <React.Fragment key={num}>
                        {showEllipsis && (
                          <span className="px-1.5 text-slate-400 font-mono-num">…</span>
                        )}
                        <button
                          type="button"
                          onClick={() => setPage(num)}
                          aria-current={num === safePage ? 'page' : undefined}
                          className={`min-w-[34px] px-2.5 py-2 rounded-lg font-mono-num border transition-colors ${
                            num === safePage
                              ? 'bg-slate-900 text-white border-slate-900 font-semibold'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {num}
                        </button>
                      </React.Fragment>
                    );
                  })}
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-45 transition-colors"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
