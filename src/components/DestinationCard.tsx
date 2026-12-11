'use client';

import React from 'react';
import { ArrowRight, Bookmark, Star } from 'lucide-react';
import { formatCurrency } from '../data/nepalData.ts';
import { pickToneForClimate, SafeImage } from './SafeImage.tsx';
import type { Destination } from '../types/index.ts';

interface DestinationCardProps {
  destination: Destination;
  saved: boolean;
  onSelect: (slug: string) => void;
  onToggleSave: (slug: string, name: string) => void;
  reviewStats?: { average: number; count: number };
  matchReasons?: string[];
  showMatchReasons?: boolean;
  variant?: 'default' | 'featured';
  eyebrow?: string;
  imagePriority?: boolean;
}

export const DestinationCard: React.FC<DestinationCardProps> = ({
  destination: d,
  saved,
  onSelect,
  onToggleSave,
  reviewStats,
  matchReasons = [],
  showMatchReasons = false,
  variant = 'default',
  eyebrow,
  imagePriority = false,
}) => {
  const bestWindow =
    d.bestMonths.length > 0
      ? d.bestMonths.length <= 4
        ? d.bestMonths.join(', ')
        : `${d.bestMonths.slice(0, 3).join(', ')} +${d.bestMonths.length - 3}`
      : 'Year-round';

  const displayRating = reviewStats
    ? reviewStats.count > 0
      ? reviewStats.average
      : 0
    : d.rating > 0
      ? d.rating
      : 0;

  const locationLabel = d.district ? `${d.district} · ${d.region}` : d.region;

  if (variant === 'featured') {
    return (
      <article className="group bg-white border border-slate-200 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 hover:border-slate-300 hover:shadow-[0_12px_32px_-16px_rgba(15,23,42,0.14)] transition-[border-color,box-shadow] duration-200">
        <div className="relative lg:col-span-7 aspect-[16/10] lg:aspect-auto lg:min-h-[360px] bg-slate-100 overflow-hidden">
          <button
            type="button"
            onClick={() => onSelect(d.slug)}
            aria-label={`Explore ${d.name}`}
            className="w-full h-full block text-left"
          >
            <SafeImage
              src={d.imageUrl}
              alt={`${d.name} in ${locationLabel}, Nepal`}
              label={d.name}
              sublabel={`${locationLabel} · ${d.elevationM.toLocaleString('en-US')}m`}
              tone={pickToneForClimate(d.climate, d.category)}
              loading={imagePriority ? 'eager' : 'lazy'}
              className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300 ease-out"
            />
          </button>
          <button
            type="button"
            onClick={() => onToggleSave(d.slug, d.name)}
            aria-label={saved ? `Remove ${d.name} from saved` : `Save ${d.name}`}
            aria-pressed={saved}
            className={`absolute top-3.5 right-3.5 w-10 h-10 inline-flex items-center justify-center rounded-lg border backdrop-blur-xs transition-colors ${
              saved
                ? 'bg-red-700 border-red-700 text-white'
                : 'bg-white/90 border-white/60 text-slate-700 hover:bg-white hover:text-slate-900'
            }`}
          >
            <Bookmark className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
          </button>
        </div>

        <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="font-medium text-red-700">
                {eyebrow || 'Featured destination'}
              </span>
              {displayRating > 0 && (
                <span className="inline-flex items-center gap-1 font-mono-num font-medium text-slate-800 shrink-0">
                  <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                  {displayRating.toFixed(1)}
                </span>
              )}
            </div>

            <p className="text-xs text-slate-500 mt-3">
              {locationLabel} · {d.category} · {d.difficulty}
            </p>

            <h3 className="font-display text-2xl sm:text-[1.75rem] font-semibold tracking-tight text-slate-900 mt-1.5 leading-tight">
              <button
                type="button"
                onClick={() => onSelect(d.slug)}
                className="text-left hover:text-red-700 transition-colors"
              >
                {d.name}
              </button>
            </h3>

            <p className="text-sm text-slate-600 mt-3 leading-relaxed line-clamp-3">
              {d.shortDescription}
            </p>

            {showMatchReasons && matchReasons.length > 0 && (
              <p className="text-xs text-teal-700 mt-3 leading-relaxed">
                {matchReasons.slice(0, 3).join(' · ')}
              </p>
            )}

            <dl className="grid grid-cols-3 gap-3 mt-6 pt-5 border-t border-slate-100 text-xs">
              <div>
                <dt className="text-slate-500">Elevation</dt>
                <dd className="font-mono-num font-semibold text-slate-900 mt-0.5">
                  {d.elevationM.toLocaleString('en-US')}m
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Ideal stay</dt>
                <dd className="font-medium text-slate-900 mt-0.5">{d.visitDurationLabel}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Best months</dt>
                <dd className="font-medium text-slate-900 mt-0.5 truncate" title={d.bestMonths.join(', ')}>
                  {bestWindow}
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-6 pt-5 border-t border-slate-100 flex items-center justify-between gap-4">
            <div>
              <p className="text-[11px] text-slate-500">Est. daily budget</p>
              <p className="font-mono-num text-sm font-semibold text-slate-900 mt-0.5">
                {formatCurrency(d.minDailyNpr, 'NPR')}–{formatCurrency(d.maxDailyNpr, 'NPR')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelect(d.slug)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Read guide
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="group bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col hover:border-slate-300 hover:shadow-[0_10px_28px_-14px_rgba(15,23,42,0.13)] transition-[border-color,box-shadow] duration-200">
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
        <button
          type="button"
          onClick={() => onSelect(d.slug)}
          aria-label={`Explore ${d.name}`}
          className="w-full h-full block text-left"
        >
          <SafeImage
            src={d.imageUrl}
            alt={`${d.name} in ${locationLabel}, Nepal`}
            label={d.name}
            sublabel={`${locationLabel} · ${d.elevationM.toLocaleString('en-US')}m`}
            tone={pickToneForClimate(d.climate, d.category)}
            loading={imagePriority ? 'eager' : 'lazy'}
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300 ease-out"
          />
        </button>

        <button
          type="button"
          onClick={() => onToggleSave(d.slug, d.name)}
          aria-label={saved ? `Remove ${d.name} from saved` : `Save ${d.name}`}
          aria-pressed={saved}
          className={`absolute top-3 right-3 w-10 h-10 inline-flex items-center justify-center rounded-lg border backdrop-blur-xs transition-colors ${
            saved
              ? 'bg-red-700 border-red-700 text-white'
              : 'bg-white/90 border-white/60 text-slate-700 hover:bg-white hover:text-slate-900'
          }`}
        >
          <Bookmark className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
        </button>
      </div>

      <div className="p-5 flex-1 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2 text-xs">
            <p className="text-slate-500 truncate">
              {locationLabel} · {d.category} ·{' '}
              <span className="font-mono-num">{d.elevationM.toLocaleString('en-US')}m</span>
            </p>
            {displayRating > 0 && (
              <span className="inline-flex items-center gap-1 font-mono-num font-medium text-slate-800 shrink-0">
                <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                {displayRating.toFixed(1)}
              </span>
            )}
          </div>

          <h3 className="font-display text-lg font-semibold text-slate-900 mt-1.5 leading-snug">
            <button
              type="button"
              onClick={() => onSelect(d.slug)}
              className="text-left hover:text-red-700 transition-colors"
            >
              {d.name}
            </button>
          </h3>

          <p className="text-sm text-slate-600 mt-2 leading-relaxed line-clamp-2">
            {d.shortDescription}
          </p>

          {showMatchReasons && matchReasons.length > 0 && (
            <p className="text-xs text-teal-700 mt-2.5 truncate" title={matchReasons.join(' · ')}>
              {matchReasons.slice(0, 2).join(' · ')}
            </p>
          )}
        </div>

        <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
          <span className="font-mono-num font-medium text-slate-900">
            {formatCurrency(d.minDailyNpr, 'NPR')}–{formatCurrency(d.maxDailyNpr, 'NPR')}
            <span className="text-slate-500 font-normal">/day</span>
          </span>
          <span className="text-slate-500 whitespace-nowrap shrink-0">
            {d.visitDurationLabel}
          </span>
        </div>
      </div>
    </article>
  );
};
