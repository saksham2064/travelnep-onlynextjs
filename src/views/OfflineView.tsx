'use client';

import React, { useState } from 'react';
import {
  ArrowRight,
  CloudOff,
  HardDrive,
  PhoneCall,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Wifi,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { useOnlineStatus } from '../hooks/usePWA.ts';
import { formatBytes } from '../lib/offlineDb.ts';
import { formatCurrency, formatNepalDateTime } from '../data/nepalData.ts';
import { PWAInstallButton } from '../components/PWAInstallButton.tsx';
import { SafeImage } from '../components/SafeImage.tsx';

const EMERGENCY_CONTACTS = [
  { label: 'Nepal Police (Nationwide)', number: '100', note: '24/7 emergency response' },
  { label: 'Tourist Police (Bhrikutimandap)', number: '1144', note: 'Lost documents, safety, trail disputes' },
  { label: 'Ambulance Dispatch', number: '102', note: 'Emergency medical transport' },
  { label: 'Fire Brigade', number: '101', note: 'Urban & district dispatch' },
  {
    label: 'Himalayan Rescue Association (HRA)',
    number: '+977-1-4440292',
    note: 'Seasonal aid posts in Pheriche & Manang for altitude sickness',
  },
];

const TRAIL_CHECKLIST = [
  'Carry physical Nepali Rupees (NPR) — ATMs outside Kathmandu and Pokhara frequently lose power or connectivity.',
  'Download offline maps and save key destination pages & itineraries into this vault before flying to Lukla, Jomsom, or Simikot.',
  'Keep paper photocopies of your passport, visa, TIMS/conservation permits, and travel insurance helicopter-evacuation clause.',
  'Pack a 10,000+ mAh power bank kept inside your sleeping bag at high altitude to preserve lithium battery life in sub-zero nights.',
  'Above 3,000 m, avoid ascending more than 500 m sleeping elevation per day and include scheduled acclimatization rest days.',
  'Check live trailhead conditions with park wardens, lodge owners, or Tourist Police before crossing high passes after snow or heavy rain.',
];

export const OfflineView: React.FC = () => {
  const {
    navigate,
    offlineDestinations,
    offlineTrips,
    queuedActions,
    removeDestinationOffline,
    removeTripOffline,
    clearQueuedOfflineActions,
    refreshOfflineVault,
    setActivePlannerTrip,
    showToast,
  } = useApp();
  const isOnline = useOnlineStatus();
  const [refreshing, setRefreshing] = useState(false);

  const totalBytes =
    offlineDestinations.reduce((sum, d) => sum + (d.bytes || 0), 0) +
    offlineTrips.reduce((sum, t) => sum + (t.bytes || 0), 0);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshOfflineVault();
      showToast('Offline vault refreshed.', 'neutral');
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-10 space-y-10">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
            {isOnline ? (
              <>
                <Wifi className="w-4 h-4 text-teal-700" />
                <span className="text-teal-800">Online · ready to sync &amp; cache</span>
              </>
            ) : (
              <>
                <CloudOff className="w-4 h-4 text-amber-800" />
                <span className="text-amber-900">Offline mode · reading from IndexedDB</span>
              </>
            )}
            <span className="text-slate-300">·</span>
            <span className="font-mono-num">{formatBytes(totalBytes)} stored locally</span>
          </div>
          <h1 className="font-display text-3xl font-bold text-slate-900 tracking-tight">
            Offline Vault
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Destinations and itineraries saved here live inside your browser&apos;s IndexedDB so you
            can open route details, permit notes, and cached Open-Meteo forecasts without cell service.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleRefresh()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh cache
          </button>
          <PWAInstallButton variant="card" />
        </div>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Cached destinations</p>
          <p className="font-display font-mono-num text-2xl font-bold text-slate-900 mt-1">
            {offlineDestinations.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Cached itineraries</p>
          <p className="font-display font-mono-num text-2xl font-bold text-slate-900 mt-1">
            {offlineTrips.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500 flex items-center gap-1.5">
            <HardDrive className="w-3.5 h-3.5 text-slate-400" />
            Local storage used
          </p>
          <p className="font-display font-mono-num text-2xl font-bold text-slate-900 mt-1">
            {formatBytes(totalBytes)}
          </p>
        </div>
      </div>

      {/* Cached Destinations */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold text-slate-900">
            Saved destination guides
          </h2>
          <button
            type="button"
            onClick={() => navigate({ page: 'explore' })}
            className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:text-red-800"
          >
            Browse destinations
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {offlineDestinations.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
            <p className="text-sm font-medium text-slate-900">No destinations cached yet</p>
            <p className="text-xs text-slate-600">
              Open any destination page and tap <strong>Save offline</strong> to store its overview,
              permit rules, entry fees, and latest 7-day forecast.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {offlineDestinations.map((rec) => (
              <article
                key={rec.slug}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
              >
                <div className="h-36 bg-slate-100 overflow-hidden">
                  <SafeImage
                    src={rec.destination.imageUrl}
                    alt={rec.destination.name}
                    label={rec.destination.name}
                    sublabel={rec.destination.region}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      {rec.destination.name}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {rec.destination.region} ·{' '}
                      <span className="font-mono-num">{rec.destination.elevationM} m</span>
                      {rec.weather ? ' · 7-day weather snapshot' : ''}
                    </p>
                    <p className="text-[11px] text-slate-500 font-mono-num mt-1.5">
                      Saved {formatNepalDateTime(rec.savedAt)} · {formatBytes(rec.bytes)}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => navigate({ page: 'destination', slug: rec.slug })}
                      className="text-xs font-medium text-red-700 hover:text-red-800 inline-flex items-center gap-1"
                    >
                      Open guide
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void removeDestinationOffline(rec.slug)}
                      aria-label={`Remove ${rec.destination.name} from offline vault`}
                      className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Cached Itineraries */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold text-slate-900">
            Saved itineraries
          </h2>
          <button
            type="button"
            onClick={() => navigate({ page: 'planner' })}
            className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:text-red-800"
          >
            Open Trip Planner
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {offlineTrips.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
            <p className="text-sm font-medium text-slate-900">No itineraries cached yet</p>
            <p className="text-xs text-slate-600">
              Build a trip in the Planner and tap <strong>Cache offline</strong> to access day-by-day
              activities and budget splits without signal.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {offlineTrips.map((rec) => (
              <div
                key={rec.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-1">
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    {rec.trip.title}
                  </h3>
                  <p className="text-xs text-slate-600">
                    <span className="font-mono-num">{rec.trip.days.length}</span> days ·{' '}
                    <span className="font-mono-num">{rec.trip.travelers}</span> travelers ·{' '}
                    {rec.trip.budgetTier} ·{' '}
                    <span className="font-mono-num">
                      {formatCurrency(rec.trip.estimatedTotalNpr, rec.trip.currency)}
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-500 font-mono-num">
                    Saved {formatNepalDateTime(rec.savedAt)} · {formatBytes(rec.bytes)}
                  </p>
                </div>
                <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setActivePlannerTrip(rec.trip);
                      navigate({ page: 'planner' });
                    }}
                    className="text-xs font-medium text-red-700 hover:text-red-800 inline-flex items-center gap-1"
                  >
                    Load in Planner
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void removeTripOffline(rec.id)}
                    className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-700"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Queued Offline Changes */}
      {queuedActions.length > 0 && (
        <section className="bg-amber-50 border border-amber-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-amber-950">
                Queued offline actions ({queuedActions.length})
              </h2>
              <p className="text-xs text-amber-900">
                Recorded while disconnected. Re-open and save them in the cloud now that you have a
                connection, then clear this log.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void clearQueuedOfflineActions()}
              className="px-3 py-1.5 text-xs font-medium text-amber-950 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg whitespace-nowrap"
            >
              Clear queue
            </button>
          </div>
          <ul className="divide-y divide-amber-200/70 text-xs text-amber-950">
            {queuedActions.map((q) => (
              <li key={q.id} className="py-2 flex items-center justify-between gap-3">
                <span>{q.label}</span>
                <span className="font-mono-num text-[11px] text-amber-800 shrink-0">
                  {formatNepalDateTime(q.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Emergency Contacts & Offline Trail Checklist */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <PhoneCall className="w-4 h-4 text-red-700" />
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Nepal emergency numbers
            </h2>
          </div>
          <ul className="divide-y divide-slate-100 text-sm">
            {EMERGENCY_CONTACTS.map((c) => (
              <li key={c.label} className="py-3 flex items-start justify-between gap-4">
                <div>
                  <p className="font-medium text-slate-900">{c.label}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{c.note}</p>
                </div>
                <span className="font-mono-num text-sm font-semibold text-slate-900 shrink-0">
                  {c.number}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-teal-700" />
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Offline trail readiness checklist
            </h2>
          </div>
          <ul className="space-y-3 text-sm text-slate-700 list-disc pl-5">
            {TRAIL_CHECKLIST.map((tip) => (
              <li key={tip} className="leading-relaxed">
                {tip}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
};
