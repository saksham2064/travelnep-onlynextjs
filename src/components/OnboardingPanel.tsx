'use client';

import React, { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { INTEREST_OPTIONS } from '../data/nepalData.ts';
import { useApp } from '../context/AppContext.tsx';
import type { BudgetTier, TravelPace, VisitorType } from '../types/index.ts';

interface OnboardingPanelProps {
  mode?: 'banner' | 'account';
  onDismiss?: () => void;
}

export const OnboardingPanel: React.FC<OnboardingPanelProps> = ({
  mode = 'banner',
  onDismiss,
}) => {
  const { user, profile, saveUserProfile, signInWithGoogle } = useApp();
  const [visitorType, setVisitorType] = useState<VisitorType>(profile?.visitorType ?? '');
  const [country, setCountry] = useState(profile?.country ?? '');
  const [budgetTier, setBudgetTier] = useState<BudgetTier | ''>(profile?.budgetTier ?? 'mid-range');
  const [travelPace, setTravelPace] = useState<TravelPace>(profile?.travelPace ?? 'balanced');
  const [travelersCount, setTravelersCount] = useState(profile?.travelersCount ?? 2);
  const [tripDurationDays, setTripDurationDays] = useState(profile?.tripDurationDays ?? 7);
  const [preferredDates, setPreferredDates] = useState(profile?.preferredDates ?? '');
  const [accommodationType, setAccommodationType] = useState(
    profile?.accommodationType ?? 'Guesthouse / Lodge'
  );
  const [transportPref, setTransportPref] = useState(
    profile?.transportPref ?? 'Mixed overland & flights'
  );
  const [accessibilityNotes, setAccessibilityNotes] = useState(profile?.accessibilityNotes ?? '');
  const [interests, setInterests] = useState<string[]>(profile?.interests ?? []);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setVisitorType(profile.visitorType ?? '');
    setCountry(profile.country ?? '');
    setBudgetTier(profile.budgetTier ?? 'mid-range');
    setTravelPace(profile.travelPace ?? 'balanced');
    setTravelersCount(profile.travelersCount ?? 2);
    setTripDurationDays(profile.tripDurationDays ?? 7);
    setPreferredDates(profile.preferredDates ?? '');
    setAccommodationType(profile.accommodationType ?? 'Guesthouse / Lodge');
    setTransportPref(profile.transportPref ?? 'Mixed overland & flights');
    setAccessibilityNotes(profile.accessibilityNotes ?? '');
    setInterests(profile.interests ?? []);
  }, [profile]);

  const toggleInterest = (item: string) => {
    setInterests((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : prev.length < 20 ? [...prev, item] : prev
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      await signInWithGoogle();
      return;
    }
    setSaving(true);
    try {
      await saveUserProfile({
        visitorType,
        country: visitorType === 'domestic' && !country ? 'Nepal' : country,
        budgetTier,
        travelPace,
        travelersCount,
        tripDurationDays,
        preferredDates,
        accommodationType,
        transportPref,
        accessibilityNotes,
        interests,
        onboardingCompleted: true,
      });
      onDismiss?.();
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSave(e)}
      className={`bg-white border border-slate-200 p-6 ${
        mode === 'banner' ? 'rounded-2xl shadow-[0_8px_24px_-16px_rgba(15,23,42,0.12)]' : 'rounded-xl'
      }`}
    >
      <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            {mode === 'banner' ? 'Tailor Nepal Companion to your trip' : 'Travel Preferences'}
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Your selections boost relevant destinations, set regional currency pricing, and ground AI itineraries.
          </p>
        </div>
        {mode === 'banner' && onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss personalization panel"
            className="p-1.5 text-slate-400 hover:text-slate-800 rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-5">
        <label className="text-xs font-medium text-slate-700">
          Visitor type
          <select
            value={visitorType}
            onChange={(e) => {
              const v = e.target.value as VisitorType;
              setVisitorType(v);
              if (v === 'domestic' && !country) setCountry('Nepal');
            }}
            className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900"
          >
            <option value="">Not specified</option>
            <option value="domestic">Nepal resident / Domestic</option>
            <option value="international">International visitor</option>
          </select>
        </label>

        <label className="text-xs font-medium text-slate-700">
          Budget style
          <select
            value={budgetTier}
            onChange={(e) => setBudgetTier(e.target.value as BudgetTier | '')}
            className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900"
          >
            <option value="budget">Budget</option>
            <option value="mid-range">Mid-range</option>
            <option value="luxury">Luxury / Premium</option>
          </select>
        </label>

        <label className="text-xs font-medium text-slate-700">
          Travel pace
          <select
            value={travelPace}
            onChange={(e) => setTravelPace(e.target.value as TravelPace)}
            className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900"
          >
            <option value="relaxed">Relaxed</option>
            <option value="balanced">Balanced</option>
            <option value="fast">Fast-paced</option>
          </select>
        </label>

        <label className="text-xs font-medium text-slate-700">
          Country / Origin
          <input
            type="text"
            maxLength={80}
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            placeholder="e.g. Nepal, USA, UK"
            className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400"
          />
        </label>
      </div>

      {mode === 'account' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
          <label className="text-xs font-medium text-slate-700">
            Usual group size
            <input
              type="number"
              min={1}
              max={30}
              value={travelersCount}
              onChange={(e) =>
                setTravelersCount(Math.max(1, Math.min(30, Number(e.target.value) || 1)))
              }
              className="mt-1.5 w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-200 rounded-lg"
            />
          </label>
          <label className="text-xs font-medium text-slate-700">
            Typical days
            <input
              type="number"
              min={1}
              max={60}
              value={tripDurationDays}
              onChange={(e) =>
                setTripDurationDays(Math.max(1, Math.min(60, Number(e.target.value) || 1)))
              }
              className="mt-1.5 w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-200 rounded-lg"
            />
          </label>
          <label className="text-xs font-medium text-slate-700">
            Preferred season / dates
            <input
              type="text"
              maxLength={100}
              value={preferredDates}
              onChange={(e) => setPreferredDates(e.target.value)}
              placeholder="e.g. Late October"
              className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            />
          </label>
          <label className="text-xs font-medium text-slate-700">
            Transport preference
            <input
              type="text"
              maxLength={80}
              value={transportPref}
              onChange={(e) => setTransportPref(e.target.value)}
              placeholder="Tourist bus / 4WD / Flights"
              className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            />
          </label>
          <label className="text-xs font-medium text-slate-700 sm:col-span-2">
            Accommodation style
            <input
              type="text"
              maxLength={80}
              value={accommodationType}
              onChange={(e) => setAccommodationType(e.target.value)}
              placeholder="Teahouse, boutique heritage lodge, family hotel"
              className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            />
          </label>
          <label className="text-xs font-medium text-slate-700 sm:col-span-2">
            Accessibility or dietary notes
            <input
              type="text"
              maxLength={500}
              value={accessibilityNotes}
              onChange={(e) => setAccessibilityNotes(e.target.value)}
              placeholder="Optional: knee-friendly routes, vegetarian meals, altitude buffer"
              className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            />
          </label>
        </div>
      )}

      <div className="mt-5">
        <p className="text-xs font-medium text-slate-700 mb-2">
          Interests ({interests.length} selected)
        </p>
        <div className="flex flex-wrap gap-1.5">
          {INTEREST_OPTIONS.map((item) => {
            const active = interests.includes(item);
            return (
              <button
                key={item}
                type="button"
                onClick={() => toggleInterest(item)}
                className={`px-2.5 py-1.5 text-xs rounded-md border transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900 font-medium'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                }`}
              >
                {item}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
        {mode === 'banner' && onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            Skip for now
          </button>
        )}
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
        >
          <Check className="w-3.5 h-3.5" />
          {!user ? 'Sign in to save preferences' : saving ? 'Saving…' : 'Save preferences'}
        </button>
      </div>
    </form>
  );
};
