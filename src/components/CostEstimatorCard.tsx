'use client';

import React, { useMemo, useState } from 'react';
import { calculateTransparentCostEstimate, formatCurrency } from '../data/nepalData.ts';
import type { BudgetTier, Destination, DisplayCurrency } from '../types/index.ts';

interface CostEstimatorCardProps {
  destinationSlugs: string[];
  initialDays?: number;
  initialTravelers?: number;
  initialCurrency?: DisplayCurrency;
  activeTier?: BudgetTier;
  catalog?: Destination[];
  compact?: boolean;
  onCurrencyChange?: (c: DisplayCurrency) => void;
}

const CURRENCIES: DisplayCurrency[] = ['NPR', 'USD', 'EUR', 'GBP', 'INR', 'AUD'];

export const CostEstimatorCard: React.FC<CostEstimatorCardProps> = ({
  destinationSlugs,
  initialDays = 4,
  initialTravelers = 2,
  initialCurrency = 'NPR',
  activeTier = 'mid-range',
  catalog,
  compact = false,
  onCurrencyChange,
}) => {
  const [days, setDays] = useState(initialDays);
  const [travelers, setTravelers] = useState(initialTravelers);
  const [currency, setCurrency] = useState<DisplayCurrency>(initialCurrency);
  const [includeGuide, setIncludeGuide] = useState(false);
  const [includeFlight, setIncludeFlight] = useState(false);

  const effectiveDays = compact ? initialDays : days;
  const effectiveTravelers = compact ? initialTravelers : travelers;
  const effectiveCurrency = onCurrencyChange ? initialCurrency : currency;

  const estimate = useMemo(
    () =>
      calculateTransparentCostEstimate({
        destinationSlugs: destinationSlugs.length > 0 ? destinationSlugs : ['pokhara-phewa-lake'],
        days: effectiveDays,
        travelers: effectiveTravelers,
        includeGuide,
        includeDomesticFlight: includeFlight,
        catalog,
      }),
    [destinationSlugs, effectiveDays, effectiveTravelers, includeGuide, includeFlight, catalog]
  );

  const changeCurrency = (next: DisplayCurrency) => {
    setCurrency(next);
    onCurrencyChange?.(next);
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900">
            Transparent Budget Estimator
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Planning estimate for {effectiveDays} day{effectiveDays === 1 ? '' : 's'} ·{' '}
            {effectiveTravelers} traveler{effectiveTravelers === 1 ? '' : 's'} (verify live local rates)
          </p>
        </div>
        <select
          aria-label="Display currency"
          value={effectiveCurrency}
          onChange={(e) => changeCurrency(e.target.value as DisplayCurrency)}
          className="px-2.5 py-1.5 text-xs font-mono-num bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
        >
          {CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {!compact && (
        <div className="grid grid-cols-2 gap-3 mt-4">
          <label className="text-xs text-slate-600">
            Days
            <input
              type="number"
              min={1}
              max={30}
              value={days}
              onChange={(e) => setDays(Math.max(1, Math.min(30, Number(e.target.value) || 1)))}
              className="mt-1 w-full px-3 py-1.5 text-sm font-mono-num border border-slate-200 rounded-lg text-slate-900"
            />
          </label>
          <label className="text-xs text-slate-600">
            Travelers
            <input
              type="number"
              min={1}
              max={30}
              value={travelers}
              onChange={(e) =>
                setTravelers(Math.max(1, Math.min(30, Number(e.target.value) || 1)))
              }
              className="mt-1 w-full px-3 py-1.5 text-sm font-mono-num border border-slate-200 rounded-lg text-slate-900"
            />
          </label>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-4 mt-4 text-xs text-slate-700">
        <label className="inline-flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={includeGuide}
            onChange={(e) => setIncludeGuide(e.target.checked)}
            className="rounded border-slate-300 text-red-700 focus:ring-red-700"
          />
          Include licensed guide
        </label>
        <label className="inline-flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={includeFlight}
            onChange={(e) => setIncludeFlight(e.target.checked)}
            className="rounded border-slate-300 text-red-700 focus:ring-red-700"
          />
          Include domestic flight leg
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-5">
        {estimate.tiers.map((tier) => {
          const isSelected = tier.tier === activeTier;
          return (
            <div
              key={tier.tier}
              className={`rounded-lg p-4 border ${
                isSelected ? 'border-slate-900 bg-slate-50/70' : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">{tier.label}</span>
                {isSelected && <span className="text-[11px] font-medium text-teal-700">Selected</span>}
              </div>
              <p className="font-mono-num text-lg font-semibold text-slate-900 mt-1">
                {formatCurrency(tier.totalNpr, effectiveCurrency)}
              </p>
              <p className="font-mono-num text-[11px] text-slate-500 mt-0.5">
                {formatCurrency(tier.perPersonNpr, effectiveCurrency)} / person ·{' '}
                {formatCurrency(tier.perDayNpr, effectiveCurrency)} / day
              </p>
              <dl className="mt-3 pt-3 border-t border-slate-100 space-y-1 text-[11px] text-slate-600">
                <div className="flex justify-between gap-2">
                  <dt>Stay</dt>
                  <dd className="font-mono-num">{formatCurrency(tier.accommodationNpr, effectiveCurrency)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>Food</dt>
                  <dd className="font-mono-num">{formatCurrency(tier.foodNpr, effectiveCurrency)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>Transport</dt>
                  <dd className="font-mono-num">{formatCurrency(tier.transportNpr, effectiveCurrency)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>Permits / Acts</dt>
                  <dd className="font-mono-num">{formatCurrency(tier.activitiesPermitsNpr, effectiveCurrency)}</dd>
                </div>
                {tier.guideNpr > 0 && (
                  <div className="flex justify-between gap-2">
                    <dt>Guide</dt>
                    <dd className="font-mono-num">{formatCurrency(tier.guideNpr, effectiveCurrency)}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-2 text-slate-500">
                  <dt>Buffer (8%)</dt>
                  <dd className="font-mono-num">{formatCurrency(tier.contingencyNpr, effectiveCurrency)}</dd>
                </div>
              </dl>
            </div>
          );
        })}
      </div>
    </section>
  );
};
