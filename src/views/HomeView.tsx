'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Compass,
  Map as MapIcon,
  MapPin,
  MessageSquare,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  WifiOff,
  X,
} from 'lucide-react';
import {
  calculateTransparentCostEstimate,
  formatCurrency,
  HERO_IMAGE_URL,
  QUICK_SEARCH_KEYWORDS,
  searchAndRankDestinations,
} from '../data/nepalData.ts';
import { useApp } from '../context/AppContext.tsx';
import { DestinationCard } from '../components/DestinationCard.tsx';
import { OnboardingPanel } from '../components/OnboardingPanel.tsx';
import { pickToneForClimate, SafeImage } from '../components/SafeImage.tsx';
import type { BudgetTier, Destination, ReportCategory, ReportConfidence } from '../types/index.ts';

type TravelStyleId =
  | 'all'
  | 'mountains'
  | 'lakes_nature'
  | 'culture'
  | 'wildlife_spiritual'
  | 'budget'
  | 'short_trips';

const HERO_ROTATING_PHRASES = [
  'Himalayan journeys',
  'alpine lake escapes',
  'high-pass treks',
  'heritage valley trips',
  'low-cost adventures',
] as const;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const MONTH_FULL: Record<string, string> = {
  Jan: 'January',
  Feb: 'February',
  Mar: 'March',
  Apr: 'April',
  May: 'May',
  Jun: 'June',
  Jul: 'July',
  Aug: 'August',
  Sep: 'September',
  Oct: 'October',
  Nov: 'November',
  Dec: 'December',
};

const REPORT_CATEGORY_LABEL: Record<ReportCategory, string> = {
  road_blockage: 'Road advisory',
  unsafe_conditions: 'Trail condition',
  closed_destination: 'Access closure',
  incorrect_price: 'Fee update',
  wrong_location: 'Map note',
  incorrect_business: 'Listing note',
  outdated_info: 'Info update',
  other: 'Field note',
};

const CONFIDENCE_META: Record<ReportConfidence, { label: string; className: string }> = {
  verified_official: { label: 'Official notice', className: 'text-teal-700' },
  community: { label: 'Community report', className: 'text-amber-700' },
  unverified: { label: 'Unverified note', className: 'text-slate-500' },
};

const TRAVEL_STYLES: Array<{
  id: TravelStyleId;
  label: string;
  description: string;
  match: (d: Destination) => boolean;
}> = [
  {
    id: 'all',
    label: 'All destinations',
    description: 'Verified elevations, best seasonal windows, and transparent daily planning ranges.',
    match: () => true,
  },
  {
    id: 'mountains',
    label: 'Mountains & treks',
    description: 'High passes, ridge walks, and Himalayan valleys across Nepal.',
    match: (d) =>
      /trek|alpine|mountain|trans-himalayan/i.test(d.category) ||
      d.tags.some((t) => ['trekking', 'glacier', 'high-altitude'].includes(t.toLowerCase())),
  },
  {
    id: 'lakes_nature',
    label: 'Lakes & nature',
    description: 'Glacial lakes, emerald tea ridges, and scenic hill retreats.',
    match: (d) =>
      /lake|wilderness|tea|hill station/i.test(d.category) ||
      d.tags.some((t) => ['lake', 'tea', 'boating'].includes(t.toLowerCase())),
  },
  {
    id: 'culture',
    label: 'Culture & heritage',
    description: 'UNESCO valley squares, car-free Newari bazaars, and living monasteries.',
    match: (d) =>
      /culture|heritage|hilltown/i.test(d.category) ||
      d.tags.some((t) => ['heritage', 'architecture', 'culture'].includes(t.toLowerCase())),
  },
  {
    id: 'wildlife_spiritual',
    label: 'Wildlife & spiritual',
    description: 'Terai jungle reserves, pilgrimage gardens, and peaceful monastic zones.',
    match: (d) =>
      /wildlife|safari|spiritual/i.test(d.category) ||
      d.tags.some((t) => ['wildlife', 'safari', 'spiritual', 'monastery'].includes(t.toLowerCase())),
  },
  {
    id: 'budget',
    label: 'Budget friendly',
    description: 'Destinations where comfortable local travel starts under NPR 4,000/day.',
    match: (d) => d.budgetTier === 'budget' || d.minDailyNpr < 4000,
  },
  {
    id: 'short_trips',
    label: 'Short trips',
    description: 'High-reward 1 to 3 day escapes ideal for weekends or tight schedules.',
    match: (d) => d.recommendedDays <= 3,
  },
];

const DURATION_OPTIONS = [3, 5, 7, 10] as const;
const TRAVELER_OPTIONS = [1, 2, 4] as const;

export const HomeView: React.FC = () => {
  const {
    destinations,
    businesses,
    reviews,
    reports,
    profile,
    savedSlugs,
    toggleSaveDestination,
    navigate,
    user,
  } = useApp();

  // Smooth rotating hero phrase (starts at exact original "Himalayan journeys")
  const [phraseIndex, setPhraseIndex] = useState(0);
  const [phrasePaused, setPhrasePaused] = useState(false);

  // Search workbench state
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState('all');
  const [budget, setBudget] = useState<BudgetTier | ''>('');
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  // Interactive travel style tab & personalization disclosure
  const [activeStyle, setActiveStyle] = useState<TravelStyleId>('all');
  const [onboardingExpanded, setOnboardingExpanded] = useState(false);
  const [dismissedOnboarding, setDismissedOnboarding] = useState(false);

  // Hydration-safe current month (fixed default for SSR, synced on mount)
  const [currentMonth, setCurrentMonth] = useState<string>('Dec');

  // Quick budget estimator state
  const [estSlug, setEstSlug] = useState<string>(() => destinations[0]?.slug || 'pokhara-phewa-lake');
  const [estDays, setEstDays] = useState<number>(5);
  const [estTravelers, setEstTravelers] = useState<number>(2);
  const [estTier, setEstTier] = useState<BudgetTier>('mid-range');

  useEffect(() => {
    setCurrentMonth(MONTHS[new Date().getMonth()] ?? 'Dec');
  }, []);

  useEffect(() => {
    if (phrasePaused) return;
    const mq =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    if (mq?.matches) return;

    const timer = window.setInterval(() => {
      setPhraseIndex((prev) => (prev + 1) % HERO_ROTATING_PHRASES.length);
    }, 3800);
    return () => window.clearInterval(timer);
  }, [phrasePaused]);

  useEffect(() => {
    if (destinations.length > 0 && !destinations.some((d) => d.slug === estSlug)) {
      setEstSlug(destinations[0].slug);
    }
  }, [destinations, estSlug]);

  useEffect(() => {
    if (!suggestionsOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSuggestionsOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSuggestionsOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [suggestionsOpen]);

  const showOnboardingPrompt = !dismissedOnboarding && (!profile || !profile.onboardingCompleted);

  const regionSummaries = useMemo(() => {
    const map = new Map<string, { count: number; maxElev: number; minDaily: number }>();
    for (const d of destinations) {
      const prev = map.get(d.region);
      if (!prev) {
        map.set(d.region, { count: 1, maxElev: d.elevationM, minDaily: d.minDailyNpr });
      } else {
        map.set(d.region, {
          count: prev.count + 1,
          maxElev: Math.max(prev.maxElev, d.elevationM),
          minDaily: Math.min(prev.minDaily, d.minDailyNpr),
        });
      }
    }
    return Array.from(map.entries())
      .map(([name, meta]) => ({ name, ...meta }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [destinations]);

  const regions = useMemo(
    () => regionSummaries.map((r) => r.name).sort(),
    [regionSummaries]
  );

  // Ranked master catalog (honors signed-in user preferences when available)
  const rankedAll = useMemo(
    () =>
      searchAndRankDestinations(destinations, {
        profile,
        sortBy: 'relevance',
      }),
    [destinations, profile]
  );

  // Live instant-match autocomplete suggestions
  const quickMatches = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) return [];
    return searchAndRankDestinations(destinations, {
      query: trimmed,
      region: region === 'all' ? undefined : region,
      budgetTier: budget,
      sortBy: 'relevance',
      profile,
    }).slice(0, 5);
  }, [destinations, query, region, budget, profile]);

  const styleCounts = useMemo(() => {
    const counts = new Map<TravelStyleId, number>();
    for (const style of TRAVEL_STYLES) {
      counts.set(style.id, destinations.filter(style.match).length);
    }
    return counts;
  }, [destinations]);

  const currentStyleDef = useMemo(
    () => TRAVEL_STYLES.find((s) => s.id === activeStyle) ?? TRAVEL_STYLES[0],
    [activeStyle]
  );

  const visibleDestinations = useMemo(() => {
    if (activeStyle === 'all') return rankedAll;
    return rankedAll.filter(({ destination }) => currentStyleDef.match(destination));
  }, [rankedAll, activeStyle, currentStyleDef]);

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

  const featuredEntry = activeStyle === 'all' ? visibleDestinations[0] ?? null : null;
  const gridEntries =
    activeStyle === 'all' ? visibleDestinations.slice(1, 7) : visibleDestinations.slice(0, 6);

  // Curated collections computed strictly from real destination records with unique covers
  const curatedCollections = useMemo(() => {
    const usedSlugs = new Set<string>();
    const pickCover = (items: Destination[], preferredSlugs: string[] = []): Destination | undefined => {
      for (const slug of preferredSlugs) {
        const match = items.find((d) => d.slug === slug && d.imageUrl && !usedSlugs.has(d.slug));
        if (match) {
          usedSlugs.add(match.slug);
          return match;
        }
      }
      const freshWithImg = items.find((d) => d.imageUrl && !usedSlugs.has(d.slug));
      if (freshWithImg) {
        usedSlugs.add(freshWithImg.slug);
        return freshWithImg;
      }
      return items.find((d) => d.imageUrl) ?? items[0];
    };

    const seasonalItems = destinations.filter((d) => d.bestMonths.includes(currentMonth));
    const budgetItems = destinations.filter((d) => d.budgetTier === 'budget' || d.minDailyNpr < 4000);
    const trekItems = destinations.filter(
      (d) =>
        /trek/i.test(d.category) ||
        d.tags.some((t) => t.toLowerCase() === 'trekking')
    );
    const shortItems = destinations.filter((d) => d.recommendedDays <= 3);

    return [
      {
        id: 'seasonal',
        title: `Best for ${MONTH_FULL[currentMonth] || currentMonth}`,
        subtitle: 'Clear-sky windows matched to the current month.',
        count: seasonalItems.length,
        cover: pickCover(seasonalItems, ['ghorepani-poon-hill', 'pokhara-phewa-lake', 'chitwan-national-park']),
        onOpen: () => navigate({ page: 'explore', month: currentMonth }),
      },
      {
        id: 'treks',
        title: 'Classic Himalayan treks',
        subtitle: 'Teahouse valleys, alpine passes, and sunrise ridges.',
        count: trekItems.length,
        cover: pickCover(trekItems, ['everest-khumbu-namche', 'langtang-valley', 'ghorepani-poon-hill']),
        onOpen: () => navigate({ page: 'explore', query: 'trekking' }),
      },
      {
        id: 'budget',
        title: 'Under NPR 4,000/day',
        subtitle: 'High-value destinations with affordable local stays.',
        count: budgetItems.length,
        cover: pickCover(budgetItems, ['ilam-tea-gardens', 'bandipur-hilltop', 'lumbini-sacred-garden']),
        onOpen: () => navigate({ page: 'explore', budget: 'budget' }),
      },
      {
        id: 'short',
        title: 'Short escapes (1–3 days)',
        subtitle: 'Easy-access heritage towns, tea hills, and safaris.',
        count: shortItems.length,
        cover: pickCover(shortItems, ['bandipur-hilltop', 'lumbini-sacred-garden', 'kathmandu-bhaktapur-valley']),
        onOpen: () => navigate({ page: 'explore', maxDays: 3 }),
      },
    ];
  }, [destinations, currentMonth, navigate]);

  const allVerifiedBusinesses = useMemo(
    () => businesses.filter((b) => b.isVerified || b.verificationStatus === 'verified'),
    [businesses]
  );

  const verifiedBusinesses = useMemo(
    () => allVerifiedBusinesses.slice(0, 4),
    [allVerifiedBusinesses]
  );

  // Active trail & road advisories (real reports)
  const activeReports = useMemo(() => {
    const live = reports.filter((r) => r.status === 'verified' || r.status === 'open');
    const source = live.length > 0 ? live : reports;
    return source.slice(0, 4);
  }, [reports]);

  // Quick trip budget estimate (real formula from nepalData)
  const selectedEstDest = useMemo(
    () => destinations.find((d) => d.slug === estSlug) ?? destinations[0],
    [destinations, estSlug]
  );

  const estimate = useMemo(() => {
    const result = calculateTransparentCostEstimate({
      destinationSlugs: selectedEstDest ? [selectedEstDest.slug] : [],
      days: estDays,
      travelers: estTravelers,
      catalog: destinations,
    });
    if (estTier === 'budget') return result.budget;
    if (estTier === 'luxury') return result.luxury;
    return result.midRange;
  }, [selectedEstDest, estDays, estTravelers, estTier, destinations]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSuggestionsOpen(false);
    navigate({
      page: 'explore',
      query: query.trim() || undefined,
      region: region !== 'all' ? region : undefined,
      budget: budget || undefined,
    });
  };

  return (
    <div>
      {/* Enhanced Full-Bleed Editorial Himalayan Hero */}
      <section
        aria-label="Nepal Companion hero"
        className="relative bg-slate-950 text-white"
      >
        {/* Background photography clipped cleanly while allowing autocomplete dropdown to overflow */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <SafeImage
            src={HERO_IMAGE_URL}
            alt="Sunrise over the Annapurna and Machapuchare Himalayan peaks in Nepal"
            loading="eager"
            className="w-full h-full object-cover object-[58%_30%] sm:object-[50%_28%] scale-[1.01]"
          />
          {/* Dual-directional editorial scrim: protects left typography while keeping golden right peaks luminous */}
          <div className="absolute inset-0 bg-gradient-to-r from-slate-950/88 via-slate-950/58 to-slate-950/18" />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/92 via-slate-950/24 to-slate-950/32" />
        </div>

        <div className="relative z-10 max-w-[1240px] mx-auto px-4 sm:px-6 pt-14 pb-10 sm:pt-20 sm:pb-12 lg:pt-24 lg:pb-14 min-h-[540px] sm:min-h-[600px] lg:min-h-[650px] flex flex-col justify-between">
          {/* Subtle top geographic caption row */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-200/95">
            <p className="font-medium tracking-wide">
              Curated Nepal Catalog · Live Open-Meteo Forecasts · Offline Trail Vault
            </p>
            <p className="hidden md:block font-mono-num text-[11px] text-white/75 tracking-wide">
              Annapurna &amp; Machapuchare · Dawn
            </p>
          </div>

          {/* Primary Headline, Rotating Focus Phrase & Discovery Search */}
          <div className="my-auto py-8 sm:py-10 max-w-3xl">
            <h1
              className="font-display text-[2.25rem] sm:text-[3.2rem] lg:text-[3.75rem] font-semibold tracking-[-0.025em] leading-[1.07] text-white drop-shadow-[0_2px_18px_rgba(2,6,23,0.45)]"
              onMouseEnter={() => setPhrasePaused(true)}
              onMouseLeave={() => setPhrasePaused(false)}
            >
              <span className="sr-only">Plan honest Himalayan journeys across Nepal.</span>
              <span aria-hidden="true" className="block">
                Plan honest
              </span>
              <span
                aria-hidden="true"
                className="inline-grid align-bottom overflow-hidden py-0.5 text-amber-100"
              >
                {HERO_ROTATING_PHRASES.map((phrase, idx) => {
                  const active = idx === phraseIndex;
                  const previous =
                    idx === (phraseIndex - 1 + HERO_ROTATING_PHRASES.length) % HERO_ROTATING_PHRASES.length;
                  return (
                    <span
                      key={phrase}
                      className={`col-start-1 row-start-1 transition-[opacity,transform] duration-500 ease-out will-change-[opacity,transform] ${
                        active
                          ? 'opacity-100 translate-y-0'
                          : previous
                            ? 'opacity-0 -translate-y-4 pointer-events-none select-none'
                            : 'opacity-0 translate-y-4 pointer-events-none select-none'
                      }`}
                    >
                      {phrase}
                    </span>
                  );
                })}
              </span>
              <span aria-hidden="true" className="block">
                across Nepal.
              </span>
            </h1>

            <p className="mt-4 sm:mt-5 text-[15px] sm:text-lg text-slate-200 leading-relaxed max-w-2xl">
              Explore <span className="font-mono-num text-white font-medium">{destinations.length}</span>{' '}
              verified regions across{' '}
              <span className="font-mono-num text-white font-medium">{regions.length}</span>{' '}
              provinces, compare transparent budgets, build grounded multi-day itineraries, and
              carry your maps and notes offline.
            </p>

            {/* Elevated Multi-Field Search Bar (preserves instant one-word search + Explore button) */}
            <div ref={searchBoxRef} className="relative mt-7 sm:mt-8 max-w-3xl">
              <form
                onSubmit={handleSearchSubmit}
                className="bg-white rounded-2xl p-1.5 sm:p-2 shadow-[0_24px_48px_-16px_rgba(2,6,23,0.65)] border border-white/90 flex flex-col md:flex-row md:items-center gap-1.5 md:gap-0"
              >
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={query}
                    onFocus={() => setSuggestionsOpen(true)}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setSuggestionsOpen(true);
                    }}
                    placeholder="Try one word: Snow, Lake, Culture, Cheap, Mustang…"
                    aria-label="Search Nepal destinations"
                    aria-autocomplete="list"
                    className="w-full pl-10 pr-9 py-2.5 sm:py-3 text-sm bg-transparent text-slate-900 placeholder:text-slate-400 rounded-xl focus:outline-none"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery('');
                        setSuggestionsOpen(false);
                      }}
                      aria-label="Clear search query"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="hidden md:block w-px h-7 bg-slate-200 mx-1.5 shrink-0" />

                <div className="grid grid-cols-2 md:flex md:items-center gap-1.5 md:gap-0">
                  <div className="md:w-40">
                    <label className="sr-only" htmlFor="hero-search-region">
                      Region or province
                    </label>
                    <select
                      id="hero-search-region"
                      value={region}
                      onChange={(e) => setRegion(e.target.value)}
                      className="w-full px-3 py-2.5 sm:py-3 text-xs sm:text-sm bg-slate-50 md:bg-transparent border border-slate-200 md:border-0 rounded-xl text-slate-800 font-medium focus:outline-none"
                    >
                      <option value="all">All regions</option>
                      {regions.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="hidden md:block w-px h-7 bg-slate-200 mx-1.5 shrink-0" />

                  <div className="md:w-36">
                    <label className="sr-only" htmlFor="hero-search-budget">
                      Budget tier
                    </label>
                    <select
                      id="hero-search-budget"
                      value={budget}
                      onChange={(e) => setBudget(e.target.value as BudgetTier | '')}
                      className="w-full px-3 py-2.5 sm:py-3 text-xs sm:text-sm bg-slate-50 md:bg-transparent border border-slate-200 md:border-0 rounded-xl text-slate-800 font-medium focus:outline-none"
                    >
                      <option value="">Any budget</option>
                      <option value="budget">Budget</option>
                      <option value="mid-range">Mid-range</option>
                      <option value="luxury">Luxury</option>
                    </select>
                  </div>
                </div>

                <button
                  type="submit"
                  className="md:ml-2 px-6 py-3 text-sm font-medium text-white bg-red-700 hover:bg-red-800 rounded-xl transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
                >
                  Explore
                </button>
              </form>

              {/* Live Instant-Match Autocomplete Dropdown */}
              {suggestionsOpen && query.trim().length > 0 && (
                <div
                  role="listbox"
                  aria-label="Matching destinations"
                  className="absolute left-0 right-0 mt-2 bg-white text-slate-900 border border-slate-200 rounded-xl shadow-2xl overflow-hidden z-40"
                >
                  {quickMatches.length === 0 ? (
                    <div className="px-4 py-3.5 text-xs text-slate-600 flex items-center justify-between gap-3">
                      <span>No direct destination match for &ldquo;{query.trim()}&rdquo;.</span>
                      <button
                        type="button"
                        onClick={() => {
                          setSuggestionsOpen(false);
                          navigate({ page: 'explore', query: query.trim() });
                        }}
                        className="text-red-700 font-medium hover:text-red-800 whitespace-nowrap"
                      >
                        Search catalog →
                      </button>
                    </div>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {quickMatches.map(({ destination: d }) => (
                        <li key={d.slug}>
                          <button
                            type="button"
                            onClick={() => {
                              setSuggestionsOpen(false);
                              navigate({ page: 'destination', slug: d.slug });
                            }}
                            className="w-full px-4 py-2.5 flex items-center gap-3.5 text-left hover:bg-slate-50 transition-colors"
                          >
                            <div className="w-11 h-11 rounded-lg overflow-hidden bg-slate-100 shrink-0">
                              <SafeImage
                                src={d.imageUrl}
                                alt={d.name}
                                label={d.name}
                                tone={pickToneForClimate(d.climate, d.category)}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold text-slate-900 truncate">{d.name}</p>
                              <p className="text-xs text-slate-500 truncate">
                                {d.region} · {d.category} ·{' '}
                                <span className="font-mono-num">{d.elevationM.toLocaleString()}m</span>
                              </p>
                            </div>
                            <span className="text-xs font-mono-num text-slate-700 whitespace-nowrap shrink-0">
                              {formatCurrency(d.minDailyNpr, 'NPR')}+/day
                            </span>
                          </button>
                        </li>
                      ))}
                      <li>
                        <button
                          type="button"
                          onClick={() => {
                            setSuggestionsOpen(false);
                            navigate({
                              page: 'explore',
                              query: query.trim(),
                              region: region !== 'all' ? region : undefined,
                              budget: budget || undefined,
                            });
                          }}
                          className="w-full px-4 py-2.5 text-xs font-medium text-red-700 hover:bg-red-50/50 text-left flex items-center justify-between transition-colors"
                        >
                          <span>View all results for &ldquo;{query.trim()}&rdquo;</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* Clean Typographic Quick Keyword Links (original functionality preserved) */}
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-200">
              <span className="text-slate-300">Quick moods:</span>
              {QUICK_SEARCH_KEYWORDS.map((kw) => (
                <button
                  key={kw}
                  type="button"
                  onClick={() => navigate({ page: 'explore', query: kw })}
                  className="hover:text-white underline underline-offset-4 decoration-white/40 hover:decoration-white transition-colors whitespace-nowrap"
                >
                  {kw}
                </button>
              ))}
            </div>

            {/* Subtle Secondary Direct Navigation Links */}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => navigate({ page: 'planner' })}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-950/55 hover:bg-slate-950/75 border border-white/25 rounded-lg transition-colors whitespace-nowrap min-h-[38px]"
              >
                <Compass className="w-3.5 h-3.5 text-amber-200" />
                Open Trip Planner
              </button>
              <button
                type="button"
                onClick={() => navigate({ page: 'assistant' })}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-100 hover:text-white bg-slate-950/35 hover:bg-slate-950/60 border border-white/20 rounded-lg transition-colors whitespace-nowrap min-h-[38px]"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                Ask AI Assistant
              </button>
            </div>
          </div>

          {/* Grounded Bottom Bar: Real Catalog Anchors + Manual Phrase Controls */}
          <div className="pt-5 border-t border-white/15 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-slate-200">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <span>
                <strong className="font-mono-num font-semibold text-white">
                  {destinations.length}
                </strong>{' '}
                verified destinations
              </span>
              <span>
                <strong className="font-mono-num font-semibold text-white">
                  {allVerifiedBusinesses.length}
                </strong>{' '}
                verified local partners
              </span>
              <span>
                <strong className="font-mono-num font-semibold text-white">50 cr</strong> free
                welcome AI
              </span>
              <span className="hidden md:inline">
                <strong className="font-mono-num font-semibold text-teal-300">+10 cr</strong> daily
                login bonus
              </span>
            </div>

            <div
              className="flex items-center gap-0.5 shrink-0"
              role="group"
              aria-label="Hero theme selector"
            >
              {HERO_ROTATING_PHRASES.map((phrase, idx) => {
                const active = idx === phraseIndex;
                return (
                  <button
                    key={phrase}
                    type="button"
                    onClick={() => setPhraseIndex(idx)}
                    onFocus={() => setPhrasePaused(true)}
                    onBlur={() => setPhrasePaused(false)}
                    aria-label={`Show hero phrase: ${phrase}`}
                    aria-pressed={active}
                    className="py-3 px-1 inline-flex items-center justify-center rounded-md"
                  >
                    <span
                      className={`block h-1.5 rounded-full transition-[width,background-color] duration-300 ${
                        active ? 'w-7 bg-amber-200' : 'w-2.5 bg-white/40 hover:bg-white/70'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Explore by Travel Style Bar */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-3.5">
          <div
            role="tablist"
            aria-label="Filter homepage destinations by travel style"
            className="flex items-center gap-2 overflow-x-auto pb-0.5 -mx-4 px-4 sm:mx-0 sm:px-0"
          >
            {TRAVEL_STYLES.map((style) => {
              const isActive = activeStyle === style.id;
              const count = styleCounts.get(style.id) ?? 0;
              return (
                <button
                  key={style.id}
                  role="tab"
                  type="button"
                  aria-selected={isActive}
                  onClick={() => setActiveStyle(style.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                    isActive
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  <span>{style.label}</span>
                  <span
                    className={`font-mono-num text-[11px] ${
                      isActive ? 'text-slate-300' : 'text-slate-400'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Content Container */}
      <div className="max-w-[1240px] mx-auto px-4 sm:px-6 space-y-16 mt-9 sm:mt-11">
        {/* Compact Dismissible Personalization Disclosure Bar */}
        {showOnboardingPrompt && (
          <div>
            {onboardingExpanded ? (
              <OnboardingPanel
                mode="banner"
                onDismiss={() => {
                  setOnboardingExpanded(false);
                  setDismissedOnboarding(true);
                }}
              />
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-700 min-w-0">
                  <SlidersHorizontal className="w-4 h-4 text-teal-700 shrink-0" />
                  <p className="truncate sm:whitespace-normal">
                    <span className="font-medium text-slate-900">Tailor Nepal Companion to your trip.</span>{' '}
                    Set budget tier, travel pace, and interests to rank destinations personally.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setOnboardingExpanded(true)}
                    className="px-3.5 py-1.5 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap min-h-[36px]"
                  >
                    Personalize
                  </button>
                  <button
                    type="button"
                    onClick={() => setDismissedOnboarding(true)}
                    aria-label="Dismiss personalization prompt"
                    className="p-2 text-slate-400 hover:text-slate-700 rounded-md"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Featured & Popular Destinations */}
        <section aria-labelledby="home-destinations-heading">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
            <div>
              <h2
                id="home-destinations-heading"
                className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900"
              >
                {activeStyle === 'all'
                  ? user && profile?.onboardingCompleted
                    ? 'Recommended for your travel style'
                    : 'Curated destinations across Nepal'
                  : currentStyleDef.label}
              </h2>
              <p className="text-sm text-slate-600 mt-1">{currentStyleDef.description}</p>
            </div>
            <div className="flex items-center gap-4 shrink-0">
              {activeStyle !== 'all' && (
                <button
                  type="button"
                  onClick={() => setActiveStyle('all')}
                  className="text-xs font-medium text-slate-500 hover:text-slate-900 underline underline-offset-4 whitespace-nowrap"
                >
                  Show all
                </button>
              )}
              <button
                type="button"
                onClick={() => navigate({ page: 'explore' })}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-red-700 hover:text-red-800 whitespace-nowrap"
              >
                View all {destinations.length} destinations
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {visibleDestinations.length === 0 ? (
            <div className="mt-7 bg-white border border-slate-200 rounded-xl p-12 text-center">
              <p className="font-display text-lg font-semibold text-slate-900">
                No destinations in this style yet
              </p>
              <p className="text-sm text-slate-600 mt-1">
                Switch back to all destinations or explore the full catalog with custom filters.
              </p>
              <button
                type="button"
                onClick={() => setActiveStyle('all')}
                className="mt-4 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
              >
                Reset style filter
              </button>
            </div>
          ) : (
            <div className="mt-7 space-y-6">
              {featuredEntry && (
                <DestinationCard
                  variant="featured"
                  eyebrow={
                    user && profile?.onboardingCompleted
                      ? 'Top match for your profile'
                      : 'Editor’s spotlight'
                  }
                  destination={featuredEntry.destination}
                  saved={savedSlugs.includes(featuredEntry.destination.slug)}
                  reviewStats={reviewStatsBySlug.get(featuredEntry.destination.slug)}
                  matchReasons={featuredEntry.matchReasons}
                  showMatchReasons={Boolean(user && profile?.onboardingCompleted)}
                  onSelect={(slug) => navigate({ page: 'destination', slug })}
                  onToggleSave={(slug, name) => void toggleSaveDestination(slug, name)}
                />
              )}

              {gridEntries.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {gridEntries.map(({ destination: d, matchReasons }) => (
                    <DestinationCard
                      key={d.slug}
                      destination={d}
                      saved={savedSlugs.includes(d.slug)}
                      reviewStats={reviewStatsBySlug.get(d.slug)}
                      matchReasons={matchReasons}
                      showMatchReasons={Boolean(user && profile?.onboardingCompleted)}
                      onSelect={(slug) => navigate({ page: 'destination', slug })}
                      onToggleSave={(slug, name) => void toggleSaveDestination(slug, name)}
                    />
                  ))}
                </div>
              )}

              {visibleDestinations.length > gridEntries.length + (featuredEntry ? 1 : 0) && (
                <div className="pt-2 flex justify-center">
                  <button
                    type="button"
                    onClick={() => navigate({ page: 'explore' })}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 hover:border-slate-400 rounded-lg transition-colors whitespace-nowrap min-h-[42px]"
                  >
                    <MapIcon className="w-3.5 h-3.5 text-red-700" />
                    Browse all {destinations.length} destinations &amp; interactive map
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Explore by Province / Region Strip */}
        {regionSummaries.length > 0 && (
          <section aria-labelledby="home-regions-heading">
            <div className="flex items-end justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <h2
                  id="home-regions-heading"
                  className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-slate-900"
                >
                  Explore by province
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                  Jump directly into Nepal’s regions with real peak elevations and starting daily rates.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 mt-5">
              {regionSummaries.map((reg) => (
                <button
                  key={reg.name}
                  type="button"
                  onClick={() => navigate({ page: 'explore', region: reg.name })}
                  className="group bg-white border border-slate-200 hover:border-slate-300 hover:shadow-[0_6px_20px_-14px_rgba(15,23,42,0.16)] rounded-xl p-4 text-left transition-[border-color,box-shadow] duration-200 flex flex-col justify-between"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-display text-base font-semibold text-slate-900 group-hover:text-red-700 transition-colors">
                      {reg.name}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-red-700 group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
                  </div>
                  <p className="text-xs text-slate-500 mt-2.5 font-mono-num">
                    {reg.count} {reg.count === 1 ? 'place' : 'places'} · up to{' '}
                    {reg.maxElev.toLocaleString()}m
                  </p>
                  <p className="text-[11px] text-slate-600 mt-0.5 font-mono-num">
                    From {formatCurrency(reg.minDaily, 'NPR')}/day
                  </p>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Curated Travel Collections */}
        <section aria-labelledby="home-collections-heading">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
            <div>
              <h2
                id="home-collections-heading"
                className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900"
              >
                Curated travel collections
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Start from real trip constraints—season, terrain, daily budget, or available days.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mt-7">
            {curatedCollections.map((col) => (
              <button
                key={col.id}
                type="button"
                onClick={col.onOpen}
                className="group relative aspect-[4/3] sm:aspect-square rounded-xl overflow-hidden bg-slate-900 text-left block border border-slate-200/80"
              >
                {col.cover && (
                  <SafeImage
                    src={col.cover.imageUrl}
                    alt={`${col.title} featuring ${col.cover.name}`}
                    label={col.cover.name}
                    tone={pickToneForClimate(col.cover.climate, col.cover.category)}
                    className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-300 ease-out"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/92 via-slate-950/38 to-slate-950/10" />
                <div className="absolute inset-x-0 bottom-0 p-5 text-white">
                  <p className="font-mono-num text-[11px] font-medium text-slate-200 tracking-wide">
                    {col.count} {col.count === 1 ? 'destination' : 'destinations'}
                  </p>
                  <h3 className="font-display text-lg font-semibold leading-snug mt-1 text-white">
                    {col.title}
                  </h3>
                  <p className="text-xs text-slate-200/90 mt-1 line-clamp-2 leading-relaxed">
                    {col.subtitle}
                  </p>
                  <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-white/95 group-hover:translate-x-0.5 transition-transform">
                    Explore collection
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* AI Trip Planning & Live Budget Estimator Focal Band */}
        <section
          aria-labelledby="home-planner-heading"
          className="bg-slate-900 text-white rounded-2xl overflow-hidden border border-slate-800"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 p-6 sm:p-10 lg:p-12 items-stretch">
            {/* Left column: Staged AI Trip Architecture & Gemini AI */}
            <div className="lg:col-span-6 flex flex-col justify-between">
              <div>
                <p className="text-xs font-medium text-teal-300 tracking-wide">
                  Staged AI Trip Architecture · Powered by Gemini AI
                </p>
                <h2
                  id="home-planner-heading"
                  className="font-display text-2xl sm:text-3xl lg:text-[2.15rem] font-semibold tracking-tight leading-[1.13] text-white mt-2.5"
                >
                  Build multi-day Nepal itineraries you control.
                </h2>
                <p className="text-sm sm:text-[15px] text-slate-300 mt-3.5 leading-relaxed max-w-xl">
                  Generate grounded 1–14 day routes with realistic overland drive hours, altitude
                  notes, and numbered Leaflet map pins. AI drafts are always staged for your manual
                  approval before touching your saved trip.
                </p>

                <p className="text-xs text-slate-400 mt-3 leading-relaxed max-w-xl">
                  Stream grounded answers powered by Gemini AI with live catalog verification,
                  transparent NPR cost tables, and optional Pro priority reasoning.
                </p>

                <dl className="mt-7 pt-6 border-t border-white/10 grid grid-cols-3 gap-4 text-xs">
                  <div>
                    <dt className="text-slate-400">Standard AI</dt>
                    <dd className="font-mono-num text-lg font-semibold text-teal-300 mt-0.5">1 cr</dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Welcome bonus</dt>
                    <dd className="font-mono-num text-lg font-semibold text-white mt-0.5">50 cr</dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Up to 100 free</dt>
                    <dd className="font-mono-num text-lg font-semibold text-white mt-0.5">+10/day</dd>
                  </div>
                </dl>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => navigate({ page: 'planner' })}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-medium text-slate-900 bg-white hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap min-h-[42px]"
                >
                  <Compass className="w-4 h-4 text-red-700" />
                  Open Trip Planner
                </button>
                <button
                  type="button"
                  onClick={() => navigate({ page: 'assistant' })}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-medium text-white border border-white/25 hover:bg-white/10 rounded-lg transition-colors whitespace-nowrap min-h-[42px]"
                >
                  <MessageSquare className="w-4 h-4" />
                  Start AI Assistant
                </button>
              </div>
            </div>

            {/* Right column: Interactive Quick Budget Estimator */}
            <div className="lg:col-span-6 bg-slate-800/75 border border-white/10 rounded-xl p-5 sm:p-6 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-semibold text-white">
                      Quick trip budget estimator
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Calculated live from catalog daily planning rates.
                    </p>
                  </div>
                  <span className="font-mono-num text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                    NPR baseline
                  </span>
                </div>

                <div>
                  <label htmlFor="est-dest" className="block text-xs text-slate-300 mb-1.5">
                    Destination
                  </label>
                  <select
                    id="est-dest"
                    value={estSlug}
                    onChange={(e) => setEstSlug(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm bg-slate-900 border border-white/15 rounded-lg text-white focus:outline-none focus:border-teal-400"
                  >
                    {destinations.map((d) => (
                      <option key={d.slug} value={d.slug}>
                        {d.name} ({d.region})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <span className="block text-xs text-slate-300 mb-1.5">Duration</span>
                    <div className="grid grid-cols-4 gap-1 bg-slate-900 p-1 rounded-lg border border-white/10">
                      {DURATION_OPTIONS.map((days) => (
                        <button
                          key={days}
                          type="button"
                          onClick={() => setEstDays(days)}
                          className={`py-1.5 text-xs font-mono-num font-medium rounded-md transition-colors ${
                            estDays === days
                              ? 'bg-white text-slate-900'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {days}d
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs text-slate-300 mb-1.5">Travelers</span>
                    <div className="grid grid-cols-3 gap-1 bg-slate-900 p-1 rounded-lg border border-white/10">
                      {TRAVELER_OPTIONS.map((count) => (
                        <button
                          key={count}
                          type="button"
                          onClick={() => setEstTravelers(count)}
                          className={`py-1.5 text-xs font-mono-num font-medium rounded-md transition-colors ${
                            estTravelers === count
                              ? 'bg-white text-slate-900'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {count} {count === 1 ? 'solo' : 'ppl'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <span className="block text-xs text-slate-300 mb-1.5">Budget tier</span>
                  <div className="grid grid-cols-3 gap-1 bg-slate-900 p-1 rounded-lg border border-white/10">
                    {(
                      [
                        { id: 'budget', label: 'Budget' },
                        { id: 'mid-range', label: 'Mid-range' },
                        { id: 'luxury', label: 'Luxury' },
                      ] as const
                    ).map((tier) => (
                      <button
                        key={tier.id}
                        type="button"
                        onClick={() => setEstTier(tier.id)}
                        className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                          estTier === tier.id
                            ? 'bg-red-700 text-white'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {tier.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-4 mt-2 border-t border-white/10">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <p className="text-[11px] text-slate-400">
                        Estimated total ({estDays} days · {estTravelers}{' '}
                        {estTravelers === 1 ? 'traveler' : 'travelers'})
                      </p>
                      <p className="font-mono-num text-2xl sm:text-3xl font-semibold text-white mt-0.5">
                        {formatCurrency(estimate.totalNpr, 'NPR')}
                      </p>
                    </div>
                    <p className="text-xs font-mono-num text-teal-300">
                      {formatCurrency(estimate.perPersonNpr, 'NPR')} / person
                    </p>
                  </div>

                  <dl className="grid grid-cols-3 gap-3 mt-4 pt-3.5 border-t border-white/10 text-[11px]">
                    <div>
                      <dt className="text-slate-400">Stay</dt>
                      <dd className="font-mono-num text-slate-100 mt-0.5">
                        {formatCurrency(estimate.accommodationNpr, 'NPR')}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-400">Food &amp; transit</dt>
                      <dd className="font-mono-num text-slate-100 mt-0.5">
                        {formatCurrency(estimate.foodNpr + estimate.transportNpr, 'NPR')}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-400">Permits &amp; buffer</dt>
                      <dd className="font-mono-num text-slate-100 mt-0.5">
                        {formatCurrency(estimate.activitiesPermitsNpr + estimate.contingencyNpr, 'NPR')}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>

              {selectedEstDest && (
                <button
                  type="button"
                  onClick={() => navigate({ page: 'planner', addSlug: selectedEstDest.slug })}
                  className="mt-5 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors min-h-[42px]"
                >
                  <span className="truncate">
                    Plan {estDays} days in {selectedEstDest.name}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Verified Local Partners & Active Trail Conditions */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* Left: Verified Local Partners */}
          <div className="lg:col-span-7">
            <div className="flex items-end justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-slate-900">
                  Verified local partners
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                  Direct phone and WhatsApp bookings with reviewed stays, guides, and operators.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate({ page: 'directory' })}
                className="inline-flex items-center gap-1 text-xs sm:text-sm font-medium text-red-700 hover:text-red-800 whitespace-nowrap shrink-0"
              >
                Browse directory
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {verifiedBusinesses.length === 0 ? (
              <div className="mt-5 bg-white border border-slate-200 rounded-xl p-8 text-center">
                <p className="text-sm font-medium text-slate-900">No verified partner listings yet</p>
                <p className="text-xs text-slate-600 mt-1">
                  Run a lodge, café, or trekking outfit in Nepal? Submit your listing for review.
                </p>
                <button
                  type="button"
                  onClick={() => navigate({ page: 'business' })}
                  className="mt-3 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
                >
                  Open Business Portal
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5">
                {verifiedBusinesses.map((biz) => (
                  <button
                    key={biz.id}
                    type="button"
                    onClick={() => navigate({ page: 'businessDetail', id: biz.id })}
                    className="group bg-white border border-slate-200 rounded-xl overflow-hidden text-left flex flex-col hover:border-slate-300 hover:shadow-[0_8px_22px_-14px_rgba(15,23,42,0.14)] transition-[border-color,box-shadow] duration-200"
                  >
                    <div className="aspect-[16/9] w-full bg-slate-100 overflow-hidden">
                      <SafeImage
                        src={biz.imageUrl}
                        alt={`${biz.name} in ${biz.region}`}
                        label={biz.name}
                        sublabel={`${biz.category} · ${biz.region}`}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300 ease-out"
                      />
                    </div>
                    <div className="p-4 flex-1 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-slate-500 truncate">
                            {biz.category} · {biz.region}
                          </span>
                          <span className="inline-flex items-center gap-1 text-teal-700 font-medium shrink-0">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Verified
                          </span>
                        </div>
                        <h3 className="font-display text-base font-semibold text-slate-900 mt-1 group-hover:text-red-700 transition-colors leading-snug">
                          {biz.name}
                        </h3>
                        <p className="text-xs text-slate-600 mt-1.5 line-clamp-2 leading-relaxed">
                          {biz.description}
                        </p>
                      </div>
                      <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono-num font-medium text-slate-900">
                          From {formatCurrency(biz.minPriceNpr, 'NPR')}
                        </span>
                        {typeof biz.rating === 'number' && (
                          <span className="inline-flex items-center gap-1 font-mono-num text-slate-700">
                            <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                            {biz.rating.toFixed(1)}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right: Active Trail & Road Advisories */}
          <div className="lg:col-span-5">
            <div className="flex items-end justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-slate-900">
                  Trail &amp; road advisories
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                  Recent condition updates across key routes and checkpoints.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate({ page: 'offline' })}
                className="inline-flex items-center gap-1 text-xs sm:text-sm font-medium text-slate-700 hover:text-slate-900 whitespace-nowrap shrink-0"
              >
                Offline vault
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="mt-5 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
              {activeReports.length === 0 ? (
                <div className="p-6 text-xs text-slate-600">
                  No active trail or road advisories reported right now. Always verify highway and
                  flight status locally before departure.
                </div>
              ) : (
                activeReports.map((rep) => {
                  const conf = CONFIDENCE_META[rep.confidence] ?? CONFIDENCE_META.unverified;
                  const linkedDest = destinations.find((d) => d.slug === rep.targetSlug);
                  return (
                    <div key={rep.id} className="p-4 sm:p-5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-500">
                          {REPORT_CATEGORY_LABEL[rep.category] || 'Field note'}
                        </span>
                        <span className={`font-medium ${conf.className}`}>{conf.label}</span>
                      </div>
                      <p className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{rep.locationName}</span>
                      </p>
                      <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                        {rep.description}
                      </p>
                      {linkedDest && (
                        <button
                          type="button"
                          onClick={() => navigate({ page: 'destination', slug: linkedDest.slug })}
                          className="pt-0.5 inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:text-red-800 transition-colors"
                        >
                          View {linkedDest.name}
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  );
                })
              )}

              <div className="p-4 sm:p-5 bg-slate-50/70 rounded-b-xl flex items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <WifiOff className="w-4 h-4 text-teal-700 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900">Manage Offline Vault</p>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      Cache destination guides, forecasts, and trips locally in IndexedDB.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate({ page: 'offline' })}
                  className="px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Open Vault
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
