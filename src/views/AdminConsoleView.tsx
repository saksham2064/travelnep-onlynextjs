'use client';

import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Edit3,
  Eye,
  Plus,
  RotateCcw,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { useWallet } from '../context/WalletContext.tsx';
import { formatNepalDateTime, SEED_DESTINATIONS } from '../data/nepalData.ts';
import { PRICING_TABLE } from '../lib/billing.ts';
import { CloudinaryImageUploader } from '../components/CloudinaryImageUploader.tsx';
import { SafeImage } from '../components/SafeImage.tsx';
import type {
  BudgetTier,
  Destination,
  ReportConfidence,
  ReportStatus,
} from '../types/index.ts';

type AdminTab =
  | 'analytics'
  | 'businesses'
  | 'pro'
  | 'reports'
  | 'reviews'
  | 'destinations'
  | 'audit';

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function emptyDestination(): Destination {
  return {
    slug: '',
    name: '',
    region: 'Gandaki',
    category: 'Mountains',
    climate: 'Temperate',
    shortDescription: '',
    description: '',
    imageUrl: '',
    imagePublicId: '',
    lat: 28.2096,
    lng: 83.9856,
    elevationM: 1400,
    budgetTier: 'mid-range',
    minDailyNpr: 3000,
    maxDailyNpr: 7500,
    recommendedDays: 3,
    visitDurationLabel: '2–4 days',
    difficulty: 'Moderate',
    bestMonths: ['Oct', 'Nov', 'Mar', 'Apr'],
    tags: [],
    thingsToDo: [],
    howToReach: '',
    travelRequirements: '',
    entryFeeNote: '',
    nearbySlugs: [],
    rating: 0,
    popularityScore: 78,
    featured: false,
    sourceName: 'Nepal Companion Editorial',
    lastVerifiedAt: todayIso(),
  };
}

function formatTs(raw: unknown): string {
  if (!raw) return '—';
  if (typeof raw === 'number') return formatNepalDateTime(raw);
  if (typeof raw === 'object' && raw !== null && 'seconds' in raw) {
    const s = (raw as { seconds?: number }).seconds;
    if (typeof s === 'number') return formatNepalDateTime(s * 1000);
  }
  return '—';
}

export const AdminConsoleView: React.FC = () => {
  const {
    user,
    isAdmin,
    navigate,
    signInWithGoogle,
    destinations,
    fsDestinationSlugs,
    upsertDestination,
    deleteDestination,
    businesses,
    moderateBusiness,
    deleteBusiness,
    reports,
    moderateReport,
    reviews,
    moderateReview,
    auditLogs,
    showToast,
  } = useApp();
  const { adminUpgradeRequests, resolveUpgradeRequest } = useWallet();

  const [tab, setTab] = useState<AdminTab>('analytics');
  const [proNotes, setProNotes] = useState<Record<string, string>>({});
  const [resolvingProId, setResolvingProId] = useState<string | null>(null);

  const [reportDrafts, setReportDrafts] = useState<
    Record<string, { confidence: ReportConfidence; expiresAt: string; adminNotes: string }>
  >({});

  const [editingDest, setEditingDest] = useState<Destination | null>(null);
  const [destTags, setDestTags] = useState('');
  const [destMonths, setDestMonths] = useState('');
  const [destThings, setDestThings] = useState('');
  const [destNearby, setDestNearby] = useState('');
  const [savingDest, setSavingDest] = useState(false);
  const [confirmDeleteBizId, setConfirmDeleteBizId] = useState<string | null>(null);
  const [confirmDeleteDestSlug, setConfirmDeleteDestSlug] = useState<string | null>(null);
  const [destSearch, setDestSearch] = useState('');
  const [destRegionFilter, setDestRegionFilter] = useState('all');

  const liveBusinesses = useMemo(() => businesses.filter((b) => !b.isSeed), [businesses]);
  const pendingBusinesses = useMemo(
    () => liveBusinesses.filter((b) => b.verificationStatus === 'pending'),
    [liveBusinesses]
  );
  const pendingPro = useMemo(
    () => adminUpgradeRequests.filter((r) => r.status === 'pending'),
    [adminUpgradeRequests]
  );
  const liveReports = useMemo(() => reports.filter((r) => !r.isSeed), [reports]);
  const openReports = useMemo(
    () => liveReports.filter((r) => r.status === 'open'),
    [liveReports]
  );
  const liveReviews = useMemo(() => reviews.filter((r) => !r.isSeed), [reviews]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of businesses) {
      map.set(b.category, (map.get(b.category) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [businesses]);

  const topDestinations = useMemo(
    () => [...destinations].sort((a, b) => b.popularityScore - a.popularityScore).slice(0, 8),
    [destinations]
  );

  if (!user || !isAdmin) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 mx-auto flex items-center justify-center text-slate-600">
          <Shield className="w-6 h-6" />
        </div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Admin access required</h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          This moderation and catalog console is restricted to verified administrators defined in
          Firestore security rules.
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          {!user ? (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="px-4 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg"
            >
              Sign in with Google
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => navigate({ page: 'home' })}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
          >
            Back to Home
          </button>
        </div>
      </div>
    );
  }

  const openDestEditor = (d: Destination) => {
    setEditingDest({ ...d });
    setDestTags(d.tags.join(', '));
    setDestMonths(d.bestMonths.join(', '));
    setDestThings(d.thingsToDo.join('\n'));
    setDestNearby(d.nearbySlugs.join(', '));
  };

  const handleSaveDestination = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDest) return;
    if (
      editingDest.lat < 26 ||
      editingDest.lat > 31 ||
      editingDest.lng < 80 ||
      editingDest.lng > 89
    ) {
      showToast('Coordinates must stay inside Nepal (lat 26–31, lng 80–89).', 'warning');
      return;
    }
    setSavingDest(true);
    try {
      await upsertDestination({
        ...editingDest,
        slug:
          editingDest.slug.trim() ||
          editingDest.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
        tags: destTags
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        bestMonths: destMonths
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        thingsToDo: destThings
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        nearbySlugs: destNearby
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
      });
      setEditingDest(null);
    } finally {
      setSavingDest(false);
    }
  };

  const tabs: Array<{ id: AdminTab; label: string }> = [
    { id: 'analytics', label: 'Analytics' },
    { id: 'businesses', label: `Businesses (${pendingBusinesses.length})` },
    { id: 'pro', label: `Pro Requests (${pendingPro.length})` },
    { id: 'reports', label: `Reports (${openReports.length})` },
    { id: 'reviews', label: `Reviews (${liveReviews.length})` },
    { id: 'destinations', label: `Destinations (${destinations.length})` },
    { id: 'audit', label: 'Audit Logs' },
  ];

  const maxCatCount = Math.max(1, ...categoryBreakdown.map(([, c]) => c));

  return (
    <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="pb-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-teal-800">Verified Administrator</p>
          <h1 className="font-display text-3xl font-bold text-slate-900 tracking-tight mt-1">
            Admin Moderation Console
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Review partner listings, verify manual Pro QR payment references, triage field condition
            reports, moderate reviews, and maintain the destination catalog.
          </p>
        </div>
        <span className="text-xs font-mono text-slate-500">{user.email}</span>
      </div>

      {/* 7-Tab Bar */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-3">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              tab === t.id
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 1. Analytics */}
      {tab === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Catalog destinations</p>
              <p className="font-display font-mono-num text-3xl font-bold text-slate-900 mt-1">
                {destinations.length}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Pending businesses</p>
              <p className="font-display font-mono-num text-3xl font-bold text-amber-900 mt-1">
                {pendingBusinesses.length}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Pending Pro QR requests</p>
              <p className="font-display font-mono-num text-3xl font-bold text-red-700 mt-1">
                {pendingPro.length}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Open condition reports</p>
              <p className="font-display font-mono-num text-3xl font-bold text-slate-900 mt-1">
                {openReports.length}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Directory listings by category
              </h2>
              <div className="space-y-3">
                {categoryBreakdown.map(([cat, count]) => (
                  <div key={cat} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-700 font-medium">{cat}</span>
                      <span className="font-mono-num text-slate-500">{count}</span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-teal-700 rounded-full"
                        style={{ width: `${Math.round((count / maxCatCount) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Top destinations by popularity index
              </h2>
              <div className="space-y-3">
                {topDestinations.map((d) => (
                  <div key={d.slug} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-700 font-medium">{d.name}</span>
                      <span className="font-mono-num text-slate-500">{d.popularityScore}/100</span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-red-700 rounded-full"
                        style={{ width: `${Math.min(100, d.popularityScore)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. Businesses */}
      {tab === 'businesses' && (
        <div className="space-y-4">
          {liveBusinesses.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
              No partner-submitted business listings in Firestore yet.
            </div>
          ) : (
            liveBusinesses.map((b) => (
              <div
                key={b.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-4">
                  <div className="w-20 h-16 rounded-lg overflow-hidden border border-slate-200 shrink-0 bg-slate-100">
                    <SafeImage
                      src={b.imageUrl}
                      alt={b.name}
                      label={b.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      {b.name}
                    </h3>
                    <p className="text-xs text-slate-600">
                      {b.category} · {b.region} · {b.destinationSlug} · Status:{' '}
                      <strong className="uppercase">{b.verificationStatus}</strong>
                    </p>
                    <p className="text-xs text-slate-500 line-clamp-2 max-w-2xl">{b.description}</p>
                    <p className="text-[11px] font-mono text-slate-500">
                      Phone: {b.contactPhone} · Coords: {b.lat.toFixed(4)}, {b.lng.toFixed(4)}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => navigate({ page: 'businessDetail', id: b.id })}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    View
                  </button>
                  <button
                    type="button"
                    onClick={() => void moderateBusiness(b.id, 'verified')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => void moderateBusiness(b.id, 'rejected')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg"
                  >
                    <X className="w-3.5 h-3.5" />
                    Reject
                  </button>
                  {confirmDeleteBizId === b.id ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteBizId(null);
                          void deleteBusiness(b.id);
                        }}
                        className="px-2.5 py-1.5 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg"
                      >
                        Confirm delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteBizId(null)}
                        className="px-2 py-1.5 text-xs text-slate-600 hover:text-slate-900"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteBizId(b.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 3. Pro Upgrade Requests */}
      {tab === 'pro' && (
        <div className="space-y-4">
          {adminUpgradeRequests.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
              No manual QR Pro upgrade requests submitted yet.
            </div>
          ) : (
            adminUpgradeRequests.map((req) => {
              const priceLabel = PRICING_TABLE[req.region_currency].displayPrice;
              const noteVal = proNotes[req.id] ?? req.admin_note ?? '';
              return (
                <div
                  key={req.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-display text-base font-semibold text-slate-900">
                        {req.display_name}{' '}
                        <span className="text-xs font-normal text-slate-500">
                          ({req.user_email})
                        </span>
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Ref:{' '}
                        <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-slate-900">
                          {req.reference_code}
                        </code>{' '}
                        · Plan: <strong className="font-mono-num">{priceLabel}</strong> · Submitted{' '}
                        {formatTs(req.createdAt)}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-semibold uppercase ${
                        req.status === 'approved'
                          ? 'text-teal-700'
                          : req.status === 'rejected'
                            ? 'text-red-700'
                            : 'text-amber-900'
                      }`}
                    >
                      {req.status}
                    </span>
                  </div>

                  {req.status === 'pending' ? (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2 border-t border-slate-100">
                      <input
                        type="text"
                        maxLength={500}
                        value={noteVal}
                        onChange={(e) =>
                          setProNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        placeholder="Optional admin verification note…"
                        className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                      />
                      <button
                        type="button"
                        disabled={resolvingProId === req.id}
                        onClick={async () => {
                          setResolvingProId(req.id);
                          try {
                            await resolveUpgradeRequest(req, 'approved', noteVal);
                          } finally {
                            setResolvingProId(null);
                          }
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50 whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve Pro (+2,500 cr · 30d)
                      </button>
                      <button
                        type="button"
                        disabled={resolvingProId === req.id}
                        onClick={async () => {
                          setResolvingProId(req.id);
                          try {
                            await resolveUpgradeRequest(req, 'rejected', noteVal);
                          } finally {
                            setResolvingProId(null);
                          }
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg disabled:opacity-50"
                      >
                        <X className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  ) : req.admin_note ? (
                    <p className="text-xs text-slate-500 pt-1 border-t border-slate-100">
                      Admin note: {req.admin_note}
                    </p>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* 4. Condition Reports */}
      {tab === 'reports' && (
        <div className="space-y-4">
          {liveReports.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
              No community condition reports in Firestore yet.
            </div>
          ) : (
            liveReports.map((rep) => {
              const draft = reportDrafts[rep.id] ?? {
                confidence: rep.confidence,
                expiresAt: rep.expiresAt || '',
                adminNotes: rep.adminNotes || '',
              };
              const applyStatus = (status: ReportStatus) =>
                void moderateReport(rep.id, {
                  status,
                  confidence: draft.confidence,
                  expiresAt: draft.expiresAt || undefined,
                  adminNotes: draft.adminNotes,
                });

              return (
                <div
                  key={rep.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display text-base font-semibold text-slate-900">
                        {rep.locationName}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {rep.category.replace(/_/g, ' ')} · target: {rep.targetSlug} · by{' '}
                        {rep.reporterType} · Status:{' '}
                        <strong className="uppercase text-slate-800">{rep.status}</strong>
                      </p>
                    </div>
                    <span className="text-[11px] font-mono-num text-slate-500">
                      {formatTs(rep.createdAt)}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700 leading-relaxed">{rep.description}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100">
                    <select
                      value={draft.confidence}
                      onChange={(e) =>
                        setReportDrafts((p) => ({
                          ...p,
                          [rep.id]: { ...draft, confidence: e.target.value as ReportConfidence },
                        }))
                      }
                      className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    >
                      <option value="unverified">Unverified</option>
                      <option value="community">Community corroborated</option>
                      <option value="verified_official">Verified official</option>
                    </select>
                    <input
                      type="date"
                      value={draft.expiresAt}
                      onChange={(e) =>
                        setReportDrafts((p) => ({
                          ...p,
                          [rep.id]: { ...draft, expiresAt: e.target.value },
                        }))
                      }
                      className="px-2.5 py-1.5 text-xs font-mono-num bg-white border border-slate-200 rounded-lg"
                    />
                    <input
                      type="text"
                      value={draft.adminNotes}
                      onChange={(e) =>
                        setReportDrafts((p) => ({
                          ...p,
                          [rep.id]: { ...draft, adminNotes: e.target.value },
                        }))
                      }
                      placeholder="Admin notes / source…"
                      className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => applyStatus('verified')}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                    >
                      Verify
                    </button>
                    <button
                      type="button"
                      onClick={() => applyStatus('resolved')}
                      className="px-3 py-1.5 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg"
                    >
                      Resolve
                    </button>
                    <button
                      type="button"
                      onClick={() => applyStatus('dismissed')}
                      className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* 5. Reviews */}
      {tab === 'reviews' && (
        <div className="space-y-4">
          {liveReviews.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
              No traveler-submitted reviews in Firestore yet.
            </div>
          ) : (
            liveReviews.map((rev) => (
              <div
                key={rev.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-start justify-between gap-4"
              >
                <div className="space-y-1">
                  <p className="font-display text-base font-semibold text-slate-900">
                    {rev.title} · <span className="font-mono-num">{rev.rating}/5</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {rev.authorName} · {rev.targetType}: {rev.targetId} · Status:{' '}
                    <strong className="uppercase text-slate-800">{rev.moderationStatus}</strong>
                  </p>
                  <p className="text-sm text-slate-700 leading-relaxed max-w-2xl">{rev.body}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void moderateReview(rev.id, 'approved')}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => void moderateReview(rev.id, 'flagged')}
                    className="px-3 py-1.5 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg"
                  >
                    Flag
                  </button>
                  <button
                    type="button"
                    onClick={() => void moderateReview(rev.id, 'removed')}
                    className="px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 6. Destinations */}
      {tab === 'destinations' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <input
                type="text"
                value={destSearch}
                onChange={(e) => setDestSearch(e.target.value)}
                placeholder={`Filter ${destinations.length} destinations by name, slug, or district…`}
                className="flex-1 min-w-[220px] px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              />
              <select
                value={destRegionFilter}
                onChange={(e) => setDestRegionFilter(e.target.value)}
                className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="all">All provinces</option>
                {Array.from(new Set(destinations.map((d) => d.region)))
                  .sort()
                  .map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => openDestEditor(emptyDestination())}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg shrink-0 self-start sm:self-auto"
            >
              <Plus className="w-3.5 h-3.5" />
              New destination
            </button>
          </div>

          {editingDest && (
            <form
              onSubmit={(e) => void handleSaveDestination(e)}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  {editingDest.slug ? `Edit: ${editingDest.name || editingDest.slug}` : 'Create destination'}
                </h2>
                <button
                  type="button"
                  onClick={() => setEditingDest(null)}
                  className="text-xs text-slate-500 hover:text-slate-900"
                >
                  Close
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <label className="text-xs font-medium text-slate-700">
                  Name *
                  <input
                    type="text"
                    required
                    value={editingDest.name}
                    onChange={(e) => setEditingDest({ ...editingDest, name: e.target.value })}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Slug *
                  <input
                    type="text"
                    required
                    value={editingDest.slug}
                    onChange={(e) => setEditingDest({ ...editingDest, slug: e.target.value })}
                    placeholder="pokhara-phewa-lake"
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Region *
                  <input
                    type="text"
                    required
                    value={editingDest.region}
                    onChange={(e) => setEditingDest({ ...editingDest, region: e.target.value })}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Category *
                  <input
                    type="text"
                    required
                    value={editingDest.category}
                    onChange={(e) => setEditingDest({ ...editingDest, category: e.target.value })}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Climate *
                  <input
                    type="text"
                    required
                    value={editingDest.climate}
                    onChange={(e) => setEditingDest({ ...editingDest, climate: e.target.value })}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Budget tier
                  <select
                    value={editingDest.budgetTier}
                    onChange={(e) =>
                      setEditingDest({ ...editingDest, budgetTier: e.target.value as BudgetTier })
                    }
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="budget">Budget</option>
                    <option value="mid-range">Mid-range</option>
                    <option value="luxury">Luxury</option>
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Latitude (26–31)
                  <input
                    type="number"
                    step="0.0001"
                    min={26}
                    max={31}
                    value={editingDest.lat}
                    onChange={(e) =>
                      setEditingDest({ ...editingDest, lat: Number(e.target.value) })
                    }
                    className="mt-1 w-full px-3 py-2 text-sm font-mono-num border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Longitude (80–89)
                  <input
                    type="number"
                    step="0.0001"
                    min={80}
                    max={89}
                    value={editingDest.lng}
                    onChange={(e) =>
                      setEditingDest({ ...editingDest, lng: Number(e.target.value) })
                    }
                    className="mt-1 w-full px-3 py-2 text-sm font-mono-num border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Elevation (m)
                  <input
                    type="number"
                    value={editingDest.elevationM}
                    onChange={(e) =>
                      setEditingDest({ ...editingDest, elevationM: Number(e.target.value) })
                    }
                    className="mt-1 w-full px-3 py-2 text-sm font-mono-num border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Min Daily NPR
                  <input
                    type="number"
                    value={editingDest.minDailyNpr}
                    onChange={(e) =>
                      setEditingDest({ ...editingDest, minDailyNpr: Number(e.target.value) })
                    }
                    className="mt-1 w-full px-3 py-2 text-sm font-mono-num border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Max Daily NPR
                  <input
                    type="number"
                    value={editingDest.maxDailyNpr}
                    onChange={(e) =>
                      setEditingDest({ ...editingDest, maxDailyNpr: Number(e.target.value) })
                    }
                    className="mt-1 w-full px-3 py-2 text-sm font-mono-num border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Last verified date
                  <input
                    type="date"
                    value={editingDest.lastVerifiedAt.slice(0, 10)}
                    onChange={(e) =>
                      setEditingDest({ ...editingDest, lastVerifiedAt: e.target.value })
                    }
                    className="mt-1 w-full px-3 py-2 text-sm font-mono-num border border-slate-200 rounded-lg"
                  />
                </label>
              </div>

              <label className="block text-xs font-medium text-slate-700">
                Short summary
                <input
                  type="text"
                  required
                  value={editingDest.shortDescription}
                  onChange={(e) =>
                    setEditingDest({ ...editingDest, shortDescription: e.target.value })
                  }
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </label>

              <label className="block text-xs font-medium text-slate-700">
                Full description
                <textarea
                  rows={3}
                  required
                  value={editingDest.description}
                  onChange={(e) => setEditingDest({ ...editingDest, description: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="text-xs font-medium text-slate-700">
                  How to reach
                  <input
                    type="text"
                    value={editingDest.howToReach}
                    onChange={(e) => setEditingDest({ ...editingDest, howToReach: e.target.value })}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Entry fee / permit note
                  <input
                    type="text"
                    value={editingDest.entryFeeNote}
                    onChange={(e) =>
                      setEditingDest({ ...editingDest, entryFeeNote: e.target.value })
                    }
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Best months (comma-separated)
                  <input
                    type="text"
                    value={destMonths}
                    onChange={(e) => setDestMonths(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Tags (comma-separated)
                  <input
                    type="text"
                    value={destTags}
                    onChange={(e) => setDestTags(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="text-xs font-medium text-slate-700">
                  Things to do (one per line)
                  <textarea
                    rows={3}
                    value={destThings}
                    onChange={(e) => setDestThings(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Nearby slugs (comma-separated)
                  <input
                    type="text"
                    value={destNearby}
                    onChange={(e) => setDestNearby(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                  <span className="mt-3 inline-flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={editingDest.featured}
                      onChange={(e) =>
                        setEditingDest({ ...editingDest, featured: e.target.checked })
                      }
                    />
                    Featured on Home page
                  </span>
                </label>
              </div>

              <CloudinaryImageUploader
                folder="nepal-companion/destinations"
                imageUrl={editingDest.imageUrl}
                imagePublicId={editingDest.imagePublicId}
                label="Destination hero photo (Cloudinary)"
                onChange={({ imageUrl, imagePublicId }) =>
                  setEditingDest((prev) =>
                    prev ? { ...prev, imageUrl, imagePublicId } : prev
                  )
                }
              />

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingDest(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingDest}
                  className="px-5 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
                >
                  {savingDest ? 'Saving…' : 'Save destination'}
                </button>
              </div>
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {destinations
              .filter((d) => {
                if (destRegionFilter !== 'all' && d.region !== destRegionFilter) return false;
                const q = destSearch.trim().toLowerCase();
                if (!q) return true;
                return `${d.name} ${d.slug} ${d.district ?? ''} ${d.region}`
                  .toLowerCase()
                  .includes(q);
              })
              .map((d) => {
              const inFirestore = fsDestinationSlugs.includes(d.slug);
              const isSeed = SEED_DESTINATIONS.some((sd) => sd.slug === d.slug);
              return (
                <div
                  key={d.slug}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-display text-sm font-semibold text-slate-900">
                      {d.name}{' '}
                      <span className="text-xs font-normal text-slate-500">· {d.region}</span>
                    </p>
                    <p className="text-xs text-slate-500 font-mono-num">
                      {d.slug} · {d.elevationM} m · Verified {d.lastVerifiedAt}
                      {inFirestore && !isSeed ? ' · Custom' : inFirestore ? ' · Edited' : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => navigate({ page: 'destination', slug: d.slug })}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      View
                    </button>
                    <button
                      type="button"
                      onClick={() => void upsertDestination({ ...d, lastVerifiedAt: todayIso() })}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Stamp verified today
                    </button>
                    <button
                      type="button"
                      onClick={() => openDestEditor(d)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    {inFirestore &&
                      (confirmDeleteDestSlug === d.slug ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteDestSlug(null);
                              void deleteDestination(d.slug);
                            }}
                            className="px-2.5 py-1.5 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg"
                          >
                            {isSeed ? 'Confirm revert' : 'Confirm delete'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteDestSlug(null)}
                            className="px-2 py-1.5 text-xs text-slate-600 hover:text-slate-900"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteDestSlug(d.slug)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg"
                        >
                          {isSeed ? (
                            <>
                              <RotateCcw className="w-3.5 h-3.5" /> Revert
                            </>
                          ) : (
                            <>
                              <Trash2 className="w-3.5 h-3.5" /> Delete
                            </>
                          )}
                        </button>
                      ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 7. Audit Logs */}
      {tab === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {auditLogs.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-600">
              No immutable admin actions logged yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Timestamp</th>
                    <th className="px-4 py-3 font-semibold">Action</th>
                    <th className="px-4 py-3 font-semibold">Target</th>
                    <th className="px-4 py-3 font-semibold">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-4 py-3 font-mono-num whitespace-nowrap text-slate-500">
                        {formatTs(log.createdAt)}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-900 whitespace-nowrap">
                        {log.action}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600 whitespace-nowrap">
                        {log.targetCollection}/{log.targetId}
                      </td>
                      <td className="px-4 py-3">{log.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
