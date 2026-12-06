'use client';

import React, { useMemo, useState } from 'react';
import { ArrowRight, Bookmark, Compass, Map as MapIcon, MessageSquare, Search, WifiOff } from 'lucide-react';
import {
  formatCurrency,
  HERO_IMAGE_URL,
  QUICK_SEARCH_KEYWORDS,
  searchAndRankDestinations,
} from '../data/nepalData.ts';
import { useApp } from '../context/AppContext.tsx';
import { OnboardingPanel } from '../components/OnboardingPanel.tsx';
import { pickToneForClimate, SafeImage } from '../components/SafeImage.tsx';

export const HomeView: React.FC = () => {
  const { destinations, profile, savedSlugs, toggleSaveDestination, navigate, user } = useApp();
  const [query, setQuery] = useState('');
  const [dismissedOnboarding, setDismissedOnboarding] = useState(false);

  const showOnboarding = !dismissedOnboarding && (!profile || !profile.onboardingCompleted);

  const personalizedSix = useMemo(() => {
    const ranked = searchAndRankDestinations(destinations, {
      profile,
      sortBy: 'relevance',
    });
    return ranked.slice(0, 6);
  }, [destinations, profile]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    navigate({ page: 'explore', query: query.trim() || undefined });
  };

  return (
    <div>
      {/* Full-bleed Editorial Himalayan Hero */}
      <section className="relative bg-slate-900 text-white overflow-hidden">
        <div className="absolute inset-0">
          <SafeImage
            src={HERO_IMAGE_URL}
            alt="Sunrise over the Annapurna and Machapuchare Himalayan peaks in Nepal"
            loading="eager"
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/50 to-slate-950/30" />
        </div>

        <div className="relative z-10 max-w-[1240px] mx-auto px-4 sm:px-6 py-20 sm:py-28 lg:py-32">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-slate-200 tracking-wide mb-3">
              Curated Nepal Catalog · Live Open-Meteo Forecasts · Offline Trail Vault
            </p>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-semibold tracking-tight leading-[1.08] text-white">
              Plan honest Himalayan journeys across Nepal.
            </h1>
            <p className="mt-4 text-base sm:text-lg text-slate-200 leading-relaxed max-w-xl">
              Explore 12 verified regions, compare transparent budgets, build grounded multi-day
              itineraries, and carry your maps and notes offline.
            </p>

            {/* Instant One-Word Search Bar */}
            <form
              onSubmit={handleSearch}
              className="mt-7 flex flex-col sm:flex-row gap-2 max-w-xl"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Try one word: Snow, Lake, Culture, Cheap, Mustang…"
                  aria-label="Search Nepal destinations"
                  className="w-full pl-10 pr-4 py-3 text-sm bg-white text-slate-900 placeholder:text-slate-400 rounded-lg border border-white/20 shadow-sm"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-3 text-sm font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Explore
              </button>
            </form>

            {/* Clean Typographic Quick Keyword Links */}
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
          </div>
        </div>
      </section>

      <div className="max-w-[1240px] mx-auto px-4 sm:px-6 space-y-14 mt-10">
        {/* Dismissible Personalization Panel */}
        {showOnboarding && (
          <OnboardingPanel mode="banner" onDismiss={() => setDismissedOnboarding(true)} />
        )}

        {/* Personalized 6-Card Destination Grid */}
        <section>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900">
                {user && profile?.onboardingCompleted
                  ? 'Recommended for your travel style'
                  : 'Curated destinations across Nepal'}
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Verified elevations, best seasonal windows, and transparent daily planning ranges.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate({ page: 'explore' })}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-red-700 hover:text-red-800 whitespace-nowrap shrink-0"
            >
              View all {destinations.length} destinations
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mt-7">
            {personalizedSix.map(({ destination: d, matchReasons }) => {
              const saved = savedSlugs.includes(d.slug);
              return (
                <article
                  key={d.slug}
                  className="group bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col hover:border-slate-300 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => navigate({ page: 'destination', slug: d.slug })}
                    className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100 text-left block"
                  >
                    <SafeImage
                      src={d.imageUrl}
                      alt={d.name}
                      label={d.name}
                      sublabel={`${d.region} · ${d.elevationM.toLocaleString()}m`}
                      tone={pickToneForClimate(d.climate, d.category)}
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                    />
                  </button>

                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs text-slate-500">
                            {d.region} · {d.category} ·{' '}
                            <span className="font-mono-num">{d.elevationM.toLocaleString()}m</span>
                          </p>
                          <h3 className="font-display text-lg font-semibold text-slate-900 mt-1 leading-snug">
                            <button
                              type="button"
                              onClick={() => navigate({ page: 'destination', slug: d.slug })}
                              className="text-left hover:text-red-700 transition-colors"
                            >
                              {d.name}
                            </button>
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => void toggleSaveDestination(d.slug, d.name)}
                          aria-label={saved ? `Remove ${d.name} bookmark` : `Bookmark ${d.name}`}
                          className={`p-1.5 rounded-md border transition-colors shrink-0 ${
                            saved
                              ? 'border-red-200 bg-red-50 text-red-700'
                              : 'border-slate-200 text-slate-500 hover:text-slate-900'
                          }`}
                        >
                          <Bookmark className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
                        </button>
                      </div>

                      <p className="text-sm text-slate-600 mt-2.5 leading-relaxed line-clamp-3">
                        {d.shortDescription}
                      </p>
                    </div>

                    <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-600">
                      <span className="font-mono-num">
                        {formatCurrency(d.minDailyNpr, 'NPR')}–{formatCurrency(d.maxDailyNpr, 'NPR')}/day
                      </span>
                      <span className="text-slate-500 truncate">
                        {matchReasons[0] || d.visitDurationLabel}
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* 2-Column Editorial Capability Band */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          <div className="bg-white border border-slate-200 rounded-xl p-7 flex flex-col justify-between">
            <div>
              <p className="text-xs font-medium text-teal-700">Staged AI Trip Architecture</p>
              <h2 className="font-display text-2xl font-semibold text-slate-900 mt-2">
                Build multi-day Nepal itineraries you control
              </h2>
              <p className="text-sm text-slate-600 mt-2.5 leading-relaxed">
                Generate grounded 1–14 day routes with realistic overland drive hours, altitude notes,
                and per-day NPR estimates. AI drafts are always staged for your manual approval
                before touching your saved trip.
              </p>
              <dl className="mt-6 grid grid-cols-2 gap-4 pt-5 border-t border-slate-100 text-xs">
                <div>
                  <dt className="text-slate-500">Multi-stop route maps</dt>
                  <dd className="font-medium text-slate-900 mt-0.5 flex items-center gap-1.5">
                    <MapIcon className="w-3.5 h-3.5 text-red-700" /> Numbered Leaflet pins
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Trail-ready storage</dt>
                  <dd className="font-medium text-slate-900 mt-0.5 flex items-center gap-1.5">
                    <WifiOff className="w-3.5 h-3.5 text-teal-700" /> IndexedDB offline vault
                  </dd>
                </div>
              </dl>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => navigate({ page: 'planner' })}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
              >
                <Compass className="w-3.5 h-3.5" />
                Open Trip Planner
              </button>
              <button
                type="button"
                onClick={() => navigate({ page: 'directory' })}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
              >
                Browse verified local partners
              </button>
            </div>
          </div>

          <div className="bg-slate-900 text-white rounded-xl p-7 flex flex-col justify-between">
            <div>
              <p className="text-xs font-medium text-teal-300">Hybrid Cloud &amp; Local AI</p>
              <h2 className="font-display text-2xl font-semibold text-white mt-2">
                Ask Nepal Companion with honest grounding
              </h2>
              <p className="text-sm text-slate-300 mt-2.5 leading-relaxed">
                Stream answers powered by Gemini Cloud AI (50 free welcome credits + 10 daily) or
                switch to your local Ollama <code className="font-mono text-slate-100">qwen3:4b</code>{' '}
                instance for unlimited free chat with automatic reasoning-tag sanitization.
              </p>
              <div className="mt-6 grid grid-cols-3 gap-3 pt-5 border-t border-white/10 text-xs">
                <div>
                  <p className="font-mono-num text-base font-semibold text-white">0 cr</p>
                  <p className="text-slate-400 mt-0.5">Local Ollama</p>
                </div>
                <div>
                  <p className="font-mono-num text-base font-semibold text-white">50 cr</p>
                  <p className="text-slate-400 mt-0.5">Welcome bonus</p>
                </div>
                <div>
                  <p className="font-mono-num text-base font-semibold text-white">+10/day</p>
                  <p className="text-slate-400 mt-0.5">Up to 100 free</p>
                </div>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => navigate({ page: 'assistant' })}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-900 bg-white hover:bg-slate-100 rounded-lg transition-colors"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                Start AI Assistant
              </button>
              <button
                type="button"
                onClick={() => navigate({ page: 'offline' })}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-200 border border-white/20 hover:bg-white/10 rounded-lg transition-colors"
              >
                Manage Offline Vault
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
