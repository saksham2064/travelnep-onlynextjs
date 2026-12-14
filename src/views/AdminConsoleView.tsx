'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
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
import { PROVINCE_TO_REGION } from '../data/destinationHelpers.ts';
import { formatNepalDateTime, SEED_DESTINATIONS } from '../data/nepalData.ts';
import { SEED_STORIES } from '../data/seedStories.ts';
import { PRICING_TABLE } from '../lib/billing.ts';
import {
  CONTACT_STATUSES,
  FEEDBACK_STATUSES,
  STORY_CATEGORIES,
  estimateReadingTimeLabel,
  normalizeStorySlug,
  validateTravelStoryInput,
} from '../lib/communityPersistence.ts';
import {
  DESTINATION_VERIFICATION_OPTIONS,
  NEPAL_PROVINCES,
  cleanSlugList,
  cleanStringList,
  normalizeSlugInput,
  resolveProvinceAndRegion,
  validateDestinationInput,
} from '../lib/destinationPersistence.ts';
import { CloudinaryImageUploader } from '../components/CloudinaryImageUploader.tsx';
import { SafeImage } from '../components/SafeImage.tsx';
import type {
  BudgetTier,
  CommentModerationStatus,
  ContactRequestStatus,
  Destination,
  DestinationAccessInfo,
  DestinationBudgetBreakdown,
  DestinationPracticalGuide,
  DestinationVerificationStatus,
  FeedbackStatus,
  NepalProvince,
  ReportConfidence,
  ReportStatus,
  StoryStatus,
  TravelStory,
} from '../types/index.ts';

type AdminTab =
  | 'analytics'
  | 'businesses'
  | 'pro'
  | 'reports'
  | 'reviews'
  | 'destinations'
  | 'stories'
  | 'comments'
  | 'contact'
  | 'feedback'
  | 'audit';

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function parseLines(raw: string, max = 20): string[] {
  return cleanStringList(raw.split('\n'), max, 160);
}

function parseCommaList(raw: string, max = 20): string[] {
  return cleanStringList(raw.split(','), max, 160);
}

function parseSlugCommaList(raw: string, max = 10): string[] {
  return cleanSlugList(raw.split(','), max);
}

function extractReadableError(err: unknown): string {
  if (!(err instanceof Error)) return 'Could not save destination. Please try again.';
  try {
    const parsed = JSON.parse(err.message) as { error?: string };
    if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
      return parsed.error;
    }
  } catch {
    // Non-JSON error message
  }
  return err.message || 'Could not save destination. Please try again.';
}

function emptyDestination(): Destination {
  return {
    slug: '',
    name: '',
    province: 'Gandaki Province',
    region: 'Gandaki',
    district: '',
    municipality: '',
    alternateNames: [],
    category: 'Mountains',
    climate: 'Temperate',
    tagline: '',
    shortDescription: '',
    description: '',
    detailedIntroduction: '',
    whatMakesItSpecial: '',
    whyTravelersVisit: '',
    landscapeGeography: '',
    culturalSignificance: '',
    imageUrl: '',
    imagePublicId: '',
    imageSource: '',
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
    highlights: [],
    attractions: [],
    nearbyAttractions: [],
    activities: [],
    viewpoints: [],
    photographySpots: [],
    adventureActivities: [],
    culturalExperiences: [],
    localFood: [],
    wildlifeNature: [],
    familyActivities: [],
    howToReach: '',
    travelRequirements: '',
    entryFeeNote: '',
    nearbySlugs: [],
    recommendedCombinations: [],
    suggestedRoute: '',
    rating: 0,
    popularityScore: 78,
    featured: false,
    verificationStatus: 'baseline_survey',
    sourceName: 'Nepal Companion Editorial',
    sources: ['Nepal Companion Editorial'],
    lastVerifiedAt: todayIso(),
  };
}

function emptyStory(): TravelStory {
  return {
    id: '',
    slug: '',
    title: '',
    excerpt: '',
    coverImageUrl: '',
    coverImagePublicId: '',
    coverImageAlt: '',
    category: STORY_CATEGORIES[0],
    destinationSlug: '',
    destinationName: '',
    authorName: 'Nepal Companion Editorial',
    readingTimeLabel: '',
    publishedAt: todayIso(),
    status: 'draft',
    bodyText: '',
    verificationNotice:
      'Travel conditions, permits, and local transport arrangements change seasonally. Verify current details before departure.',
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
    patchDestination,
    deleteDestination,
    businesses,
    moderateBusiness,
    deleteBusiness,
    reports,
    moderateReport,
    reviews,
    moderateReview,
    auditLogs,
    adminStories,
    fsStorySlugs,
    upsertStory,
    setStoryStatus,
    deleteStory,
    adminStoryComments,
    moderateStoryComment,
    deleteStoryComment,
    adminContactRequests,
    updateContactRequestStatus,
    deleteContactRequest,
    adminFeedbackSubmissions,
    updateFeedbackStatus,
    deleteFeedbackSubmission,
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
  const [isCreatingDest, setIsCreatingDest] = useState(false);
  const [destError, setDestError] = useState<string | null>(null);
  const [destTags, setDestTags] = useState('');
  const [destMonths, setDestMonths] = useState('');
  const [destThings, setDestThings] = useState('');
  const [destNearby, setDestNearby] = useState('');
  const [destAltNames, setDestAltNames] = useState('');
  const [destHighlights, setDestHighlights] = useState('');
  const [destAttractions, setDestAttractions] = useState('');
  const [destNearbyAttractions, setDestNearbyAttractions] = useState('');
  const [destActivities, setDestActivities] = useState('');
  const [destViewpoints, setDestViewpoints] = useState('');
  const [destPhotoSpots, setDestPhotoSpots] = useState('');
  const [destAdventureActs, setDestAdventureActs] = useState('');
  const [destCulturalExps, setDestCulturalExps] = useState('');
  const [destLocalFood, setDestLocalFood] = useState('');
  const [destWildlife, setDestWildlife] = useState('');
  const [destFamilyActs, setDestFamilyActs] = useState('');
  const [destRecommendedCombos, setDestRecommendedCombos] = useState('');
  const [destSources, setDestSources] = useState('');
  const [destAccessModes, setDestAccessModes] = useState('');
  const [savingDest, setSavingDest] = useState(false);
  const [stampingSlug, setStampingSlug] = useState<string | null>(null);
  const [confirmDeleteBizId, setConfirmDeleteBizId] = useState<string | null>(null);
  const [confirmDeleteDestSlug, setConfirmDeleteDestSlug] = useState<string | null>(null);
  const [destSearch, setDestSearch] = useState('');
  const [destRegionFilter, setDestRegionFilter] = useState('all');

  // Travel Stories, Comments, Contact & Feedback admin state
  const [editingStory, setEditingStory] = useState<TravelStory | null>(null);
  const [isCreatingStory, setIsCreatingStory] = useState(false);
  const [storyError, setStoryError] = useState<string | null>(null);
  const [savingStory, setSavingStory] = useState(false);
  const [storySearch, setStorySearch] = useState('');
  const [confirmDeleteStorySlug, setConfirmDeleteStorySlug] = useState<string | null>(null);
  const [togglingStorySlug, setTogglingStorySlug] = useState<string | null>(null);

  const [commentFilter, setCommentFilter] = useState<'all' | CommentModerationStatus>('all');
  const [confirmDeleteCommentId, setConfirmDeleteCommentId] = useState<string | null>(null);

  const [contactDrafts, setContactDrafts] = useState<
    Record<string, { status: ContactRequestStatus; adminNotes: string }>
  >({});
  const [savingContactId, setSavingContactId] = useState<string | null>(null);
  const [confirmDeleteContactId, setConfirmDeleteContactId] = useState<string | null>(null);

  const [feedbackDrafts, setFeedbackDrafts] = useState<
    Record<string, { status: FeedbackStatus; adminNotes: string }>
  >({});
  const [savingFeedbackId, setSavingFeedbackId] = useState<string | null>(null);
  const [confirmDeleteFeedbackId, setConfirmDeleteFeedbackId] = useState<string | null>(null);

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

  const newContactCount = useMemo(
    () => adminContactRequests.filter((c) => c.status === 'new').length,
    [adminContactRequests]
  );
  const newFeedbackCount = useMemo(
    () => adminFeedbackSubmissions.filter((f) => f.status === 'New').length,
    [adminFeedbackSubmissions]
  );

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

  const openDestEditor = (d: Destination, creating = false) => {
    const resolved = resolveProvinceAndRegion(d.province, d.region);
    setIsCreatingDest(creating);
    setDestError(null);
    setEditingDest({
      ...d,
      province: resolved.province || d.province,
      region: resolved.region || d.region,
      accessInfo: d.accessInfo ? { ...d.accessInfo } : undefined,
      practicalGuide: d.practicalGuide ? { ...d.practicalGuide } : undefined,
      budgetBreakdown: d.budgetBreakdown ? { ...d.budgetBreakdown } : undefined,
    });
    setDestTags((d.tags ?? []).join(', '));
    setDestMonths((d.bestMonths ?? []).join(', '));
    setDestThings((d.thingsToDo ?? []).join('\n'));
    setDestNearby((d.nearbySlugs ?? []).join(', '));
    setDestAltNames((d.alternateNames ?? []).join(', '));
    setDestHighlights((d.highlights ?? []).join('\n'));
    setDestAttractions((d.attractions ?? []).join('\n'));
    setDestNearbyAttractions((d.nearbyAttractions ?? []).join('\n'));
    setDestActivities((d.activities ?? []).join('\n'));
    setDestViewpoints((d.viewpoints ?? []).join('\n'));
    setDestPhotoSpots((d.photographySpots ?? []).join('\n'));
    setDestAdventureActs((d.adventureActivities ?? []).join('\n'));
    setDestCulturalExps((d.culturalExperiences ?? []).join('\n'));
    setDestLocalFood((d.localFood ?? []).join(', '));
    setDestWildlife((d.wildlifeNature ?? []).join(', '));
    setDestFamilyActs((d.familyActivities ?? []).join('\n'));
    setDestRecommendedCombos((d.recommendedCombinations ?? []).join(', '));
    setDestSources((d.sources ?? (d.sourceName ? [d.sourceName] : [])).join(', '));
    setDestAccessModes((d.accessInfo?.accessModes ?? []).join(', '));
  };

  const updateAccessField = <K extends keyof DestinationAccessInfo>(
    key: K,
    val: DestinationAccessInfo[K]
  ) => {
    setEditingDest((prev) =>
      prev
        ? {
            ...prev,
            accessInfo: {
              fromKathmandu: prev.howToReach || '',
              nearestHub: '',
              accessModes: [],
              approxTravelTime: '',
              transportLimitations: '',
              seasonalDisruptions: '',
              seasonalAvailability: '',
              weatherNotes: '',
              ...prev.accessInfo,
              [key]: val,
            },
          }
        : prev
    );
  };

  const updatePracticalField = <K extends keyof DestinationPracticalGuide>(
    key: K,
    val: DestinationPracticalGuide[K]
  ) => {
    setEditingDest((prev) =>
      prev
        ? {
            ...prev,
            practicalGuide: {
              accommodation: '',
              food: '',
              drinkingWater: '',
              internetMobile: '',
              electricity: '',
              medicalFacilities: '',
              atmCash: '',
              accessibility: '',
              localTransport: '',
              safety: '',
              altitudeConsiderations: '',
              requiredPermits: prev.travelRequirements || '',
              guideRequirements: '',
              culturalEtiquette: '',
              environmentalResponsibility: '',
              ...prev.practicalGuide,
              [key]: val,
            },
          }
        : prev
    );
  };

  const updateBudgetField = <K extends keyof DestinationBudgetBreakdown>(
    key: K,
    val: DestinationBudgetBreakdown[K]
  ) => {
    setEditingDest((prev) =>
      prev
        ? {
            ...prev,
            budgetBreakdown: {
              budgetNprRange: '',
              midRangeNprRange: '',
              premiumNprRange: '',
              accommodationEstimate: '',
              foodEstimate: '',
              transportEstimate: '',
              guidePermitEstimate: '',
              activityEstimate: '',
              estimationBasis: '',
              ...prev.budgetBreakdown,
              [key]: val,
            },
          }
        : prev
    );
  };

  const handleSaveDestination = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDest) return;
    setDestError(null);

    const cleanSlug = isCreatingDest
      ? normalizeSlugInput(editingDest.slug, editingDest.name)
      : editingDest.slug;

    const accessModesList = parseCommaList(destAccessModes, 10);
    const nextAccessInfo =
      editingDest.accessInfo || accessModesList.length > 0
        ? {
            fromKathmandu: editingDest.howToReach || '',
            nearestHub: '',
            approxTravelTime: '',
            transportLimitations: '',
            seasonalDisruptions: '',
            seasonalAvailability: '',
            weatherNotes: '',
            ...editingDest.accessInfo,
            accessModes: accessModesList,
          }
        : undefined;

    const candidate: Destination = {
      ...editingDest,
      slug: cleanSlug,
      tags: parseCommaList(destTags, 20),
      bestMonths: parseCommaList(destMonths, 12),
      thingsToDo: parseLines(destThings, 20),
      nearbySlugs: parseSlugCommaList(destNearby, 10),
      alternateNames: parseCommaList(destAltNames, 10),
      highlights: parseLines(destHighlights, 20),
      attractions: parseLines(destAttractions, 20),
      nearbyAttractions: parseLines(destNearbyAttractions, 20),
      activities: parseLines(destActivities, 20),
      viewpoints: parseLines(destViewpoints, 20),
      photographySpots: parseLines(destPhotoSpots, 20),
      adventureActivities: parseLines(destAdventureActs, 20),
      culturalExperiences: parseLines(destCulturalExps, 20),
      localFood: parseCommaList(destLocalFood, 20),
      wildlifeNature: parseCommaList(destWildlife, 20),
      familyActivities: parseLines(destFamilyActs, 20),
      recommendedCombinations: parseSlugCommaList(destRecommendedCombos, 10),
      sources: parseCommaList(destSources, 10),
      accessInfo: nextAccessInfo,
    };

    const validationError = validateDestinationInput(candidate);
    if (validationError) {
      setDestError(validationError);
      showToast(validationError, 'warning');
      return;
    }

    setSavingDest(true);
    try {
      await upsertDestination(candidate);
      setEditingDest(null);
      setIsCreatingDest(false);
    } catch (err) {
      const msg = extractReadableError(err);
      setDestError(msg);
    } finally {
      setSavingDest(false);
    }
  };

  const openStoryEditor = (story: TravelStory, creating = false) => {
    setIsCreatingStory(creating);
    setStoryError(null);
    setEditingStory({
      ...story,
      status: story.isSeed ? 'published' : story.status,
    });
  };

  const handleSaveStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStory) return;
    setStoryError(null);

    const cleanSlug = isCreatingStory
      ? normalizeStorySlug(editingStory.slug, editingStory.title)
      : editingStory.slug;
    const isSeedBaseline = SEED_STORIES.some((s) => s.slug === cleanSlug);
    const candidate: TravelStory = {
      ...editingStory,
      id: cleanSlug,
      slug: cleanSlug,
      status: isSeedBaseline ? 'published' : editingStory.status,
      readingTimeLabel:
        editingStory.readingTimeLabel?.trim() || estimateReadingTimeLabel(editingStory.bodyText),
    };

    const validationError = validateTravelStoryInput(candidate);
    if (validationError) {
      setStoryError(validationError);
      showToast(validationError, 'warning');
      return;
    }

    setSavingStory(true);
    try {
      await upsertStory(candidate);
      setEditingStory(null);
      setIsCreatingStory(false);
    } catch (err) {
      setStoryError(extractReadableError(err));
    } finally {
      setSavingStory(false);
    }
  };

  const tabs: Array<{ id: AdminTab; label: string }> = [
    { id: 'analytics', label: 'Analytics' },
    { id: 'businesses', label: `Businesses (${pendingBusinesses.length})` },
    { id: 'pro', label: `Pro Requests (${pendingPro.length})` },
    { id: 'reports', label: `Reports (${openReports.length})` },
    { id: 'reviews', label: `Reviews (${liveReviews.length})` },
    { id: 'destinations', label: `Destinations (${destinations.length})` },
    { id: 'stories', label: `Stories (${adminStories.length})` },
    { id: 'comments', label: `Comments (${adminStoryComments.length})` },
    { id: 'contact', label: `Contact (${newContactCount})` },
    { id: 'feedback', label: `Feedback (${newFeedbackCount})` },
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
            Review partner listings, verify Pro QR references, moderate reviews &amp; story comments,
            publish Travel Stories, and triage contact or feedback submissions.
          </p>
        </div>
        <span className="text-xs font-mono text-slate-500">{user.email}</span>
      </div>

      {/* Tab Bar */}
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
              onClick={() => openDestEditor(emptyDestination(), true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg shrink-0 self-start sm:self-auto"
            >
              <Plus className="w-3.5 h-3.5" />
              New destination
            </button>
          </div>

          {editingDest && (
            <form
              onSubmit={(e) => void handleSaveDestination(e)}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-6"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900">
                    {isCreatingDest
                      ? 'Create destination'
                      : `Edit: ${editingDest.name || editingDest.slug}`}
                  </h2>
                  {!isCreatingDest && (
                    <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                      Slug: {editingDest.slug} (locked to preserve links &amp; Firestore ID)
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingDest(null);
                    setIsCreatingDest(false);
                    setDestError(null);
                  }}
                  className="text-xs text-slate-500 hover:text-slate-900"
                >
                  Close
                </button>
              </div>

              {destError && (
                <div
                  role="alert"
                  className="bg-red-50 border border-red-200 text-red-800 rounded-lg px-4 py-2.5 text-xs"
                >
                  {destError}
                </div>
              )}

              {/* Group 1: Core Identity, Location & Verification */}
              <div className="space-y-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Identity, location &amp; verification
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <label className="text-xs font-medium text-slate-700">
                    Name *
                    <input
                      type="text"
                      required
                      maxLength={140}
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
                      readOnly={!isCreatingDest}
                      value={editingDest.slug}
                      onChange={(e) => setEditingDest({ ...editingDest, slug: e.target.value })}
                      placeholder="pokhara-phewa-lake"
                      className={`mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg ${
                        !isCreatingDest ? 'bg-slate-50 text-slate-500 cursor-not-allowed' : ''
                      }`}
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Province
                    <select
                      value={editingDest.province ?? ''}
                      onChange={(e) => {
                        const prov = e.target.value as NepalProvince | '';
                        setEditingDest({
                          ...editingDest,
                          province: prov || undefined,
                          region: prov ? PROVINCE_TO_REGION[prov] : editingDest.region,
                        });
                      }}
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="">Select province…</option>
                      {NEPAL_PROVINCES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Region *
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={editingDest.region}
                      onChange={(e) => {
                        const reg = e.target.value;
                        const resolved = resolveProvinceAndRegion(undefined, reg);
                        setEditingDest({
                          ...editingDest,
                          region: reg,
                          province: resolved.province || editingDest.province,
                        });
                      }}
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    District
                    <input
                      type="text"
                      maxLength={80}
                      value={editingDest.district ?? ''}
                      onChange={(e) => setEditingDest({ ...editingDest, district: e.target.value })}
                      placeholder="e.g. Kaski"
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Municipality / Local area
                    <input
                      type="text"
                      maxLength={120}
                      value={editingDest.municipality ?? ''}
                      onChange={(e) =>
                        setEditingDest({ ...editingDest, municipality: e.target.value })
                      }
                      placeholder="e.g. Pokhara Metropolitan City"
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Category *
                    <input
                      type="text"
                      required
                      maxLength={60}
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
                      maxLength={60}
                      value={editingDest.climate}
                      onChange={(e) => setEditingDest({ ...editingDest, climate: e.target.value })}
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Alternate names (comma-separated)
                    <input
                      type="text"
                      value={destAltNames}
                      onChange={(e) => setDestAltNames(e.target.value)}
                      placeholder="e.g. Phewa Tal, Lake City"
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Verification status
                    <select
                      value={editingDest.verificationStatus ?? 'baseline_survey'}
                      onChange={(e) =>
                        setEditingDest({
                          ...editingDest,
                          verificationStatus: e.target.value as DestinationVerificationStatus,
                        })
                      }
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                    >
                      {DESTINATION_VERIFICATION_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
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
                  <div className="flex items-end pb-2">
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={editingDest.featured}
                        onChange={(e) =>
                          setEditingDest({ ...editingDest, featured: e.target.checked })
                        }
                      />
                      Featured on Home page
                    </label>
                  </div>
                </div>
              </div>

              {/* Group 2: Coordinates, Elevation & Metrics */}
              <div className="space-y-4 pt-4 border-t border-slate-100">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Coordinates, elevation &amp; travel metrics
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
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
                      min={50}
                      max={8850}
                      value={editingDest.elevationM}
                      onChange={(e) =>
                        setEditingDest({ ...editingDest, elevationM: Number(e.target.value) })
                      }
                      className="mt-1 w-full px-3 py-2 text-sm font-mono-num border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Difficulty
                    <input
                      type="text"
                      maxLength={40}
                      value={editingDest.difficulty}
                      onChange={(e) =>
                        setEditingDest({ ...editingDest, difficulty: e.target.value })
                      }
                      placeholder="Easy / Moderate / Challenging"
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Recommended days (1–30)
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={editingDest.recommendedDays}
                      onChange={(e) =>
                        setEditingDest({
                          ...editingDest,
                          recommendedDays: Number(e.target.value),
                        })
                      }
                      className="mt-1 w-full px-3 py-2 text-sm font-mono-num border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Visit duration label
                    <input
                      type="text"
                      maxLength={60}
                      value={editingDest.visitDurationLabel}
                      onChange={(e) =>
                        setEditingDest({ ...editingDest, visitDurationLabel: e.target.value })
                      }
                      placeholder="2–4 days"
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Budget tier
                    <select
                      value={editingDest.budgetTier}
                      onChange={(e) =>
                        setEditingDest({
                          ...editingDest,
                          budgetTier: e.target.value as BudgetTier,
                        })
                      }
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="budget">Budget</option>
                      <option value="mid-range">Mid-range</option>
                      <option value="luxury">Luxury</option>
                    </select>
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Min Daily NPR
                    <input
                      type="number"
                      min={0}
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
                      min={0}
                      value={editingDest.maxDailyNpr}
                      onChange={(e) =>
                        setEditingDest({ ...editingDest, maxDailyNpr: Number(e.target.value) })
                      }
                      className="mt-1 w-full px-3 py-2 text-sm font-mono-num border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Rating (0–5)
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      max={5}
                      value={editingDest.rating}
                      onChange={(e) =>
                        setEditingDest({ ...editingDest, rating: Number(e.target.value) })
                      }
                      className="mt-1 w-full px-3 py-2 text-sm font-mono-num border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Popularity score (0–100)
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={editingDest.popularityScore}
                      onChange={(e) =>
                        setEditingDest({
                          ...editingDest,
                          popularityScore: Number(e.target.value),
                        })
                      }
                      className="mt-1 w-full px-3 py-2 text-sm font-mono-num border border-slate-200 rounded-lg"
                    />
                  </label>
                </div>
              </div>

              {/* Group 3: Overview & Editorial Sections */}
              <div className="space-y-4 pt-4 border-t border-slate-100">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Overview &amp; editorial copy
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="text-xs font-medium text-slate-700">
                    Tagline (detail hero subtitle)
                    <input
                      type="text"
                      maxLength={360}
                      value={editingDest.tagline ?? ''}
                      onChange={(e) => setEditingDest({ ...editingDest, tagline: e.target.value })}
                      placeholder="Concise hook displayed on the destination page"
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Short summary (cards &amp; previews) *
                    <input
                      type="text"
                      required
                      maxLength={360}
                      value={editingDest.shortDescription}
                      onChange={(e) =>
                        setEditingDest({ ...editingDest, shortDescription: e.target.value })
                      }
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="text-xs font-medium text-slate-700">
                    Core description *
                    <textarea
                      rows={3}
                      required
                      maxLength={4000}
                      value={editingDest.description}
                      onChange={(e) =>
                        setEditingDest({ ...editingDest, description: e.target.value })
                      }
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Detailed introduction
                    <textarea
                      rows={3}
                      maxLength={4000}
                      value={editingDest.detailedIntroduction ?? ''}
                      onChange={(e) =>
                        setEditingDest({ ...editingDest, detailedIntroduction: e.target.value })
                      }
                      placeholder="Expanded introduction shown in the About section"
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    What makes it special
                    <textarea
                      rows={2}
                      maxLength={1500}
                      value={editingDest.whatMakesItSpecial ?? ''}
                      onChange={(e) =>
                        setEditingDest({ ...editingDest, whatMakesItSpecial: e.target.value })
                      }
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Why travelers visit
                    <textarea
                      rows={2}
                      maxLength={1500}
                      value={editingDest.whyTravelersVisit ?? ''}
                      onChange={(e) =>
                        setEditingDest({ ...editingDest, whyTravelersVisit: e.target.value })
                      }
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Landscape &amp; geography
                    <textarea
                      rows={2}
                      maxLength={1500}
                      value={editingDest.landscapeGeography ?? ''}
                      onChange={(e) =>
                        setEditingDest({ ...editingDest, landscapeGeography: e.target.value })
                      }
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Cultural &amp; heritage significance
                    <textarea
                      rows={2}
                      maxLength={1500}
                      value={editingDest.culturalSignificance ?? ''}
                      onChange={(e) =>
                        setEditingDest({ ...editingDest, culturalSignificance: e.target.value })
                      }
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                </div>
              </div>

              {/* Group 4: Seasonality, Highlights, Attractions & Activities */}
              <div className="space-y-4 pt-4 border-t border-slate-100">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Seasons, attractions &amp; activities
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="text-xs font-medium text-slate-700">
                    Best months (comma-separated, max 12)
                    <input
                      type="text"
                      value={destMonths}
                      onChange={(e) => setDestMonths(e.target.value)}
                      placeholder="Oct, Nov, Mar, Apr"
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Discovery tags (comma-separated)
                    <input
                      type="text"
                      value={destTags}
                      onChange={(e) => setDestTags(e.target.value)}
                      placeholder="lake, sunrise, trekking, family"
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="text-xs font-medium text-slate-700">
                    Core things to do (one per line)
                    <textarea
                      rows={3}
                      value={destThings}
                      onChange={(e) => setDestThings(e.target.value)}
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Top highlights (one per line)
                    <textarea
                      rows={3}
                      value={destHighlights}
                      onChange={(e) => setDestHighlights(e.target.value)}
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Key attractions (one per line)
                    <textarea
                      rows={3}
                      value={destAttractions}
                      onChange={(e) => setDestAttractions(e.target.value)}
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Nearby points of interest (one per line)
                    <textarea
                      rows={3}
                      value={destNearbyAttractions}
                      onChange={(e) => setDestNearbyAttractions(e.target.value)}
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    General activities (one per line)
                    <textarea
                      rows={3}
                      value={destActivities}
                      onChange={(e) => setDestActivities(e.target.value)}
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                </div>

                <details className="border border-slate-200 rounded-lg p-4 bg-slate-50/50">
                  <summary className="text-xs font-semibold text-slate-800 cursor-pointer select-none">
                    Extended activities, viewpoints, local food &amp; wildlife
                  </summary>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
                    <label className="text-xs font-medium text-slate-700">
                      Adventure activities (one per line)
                      <textarea
                        rows={2}
                        value={destAdventureActs}
                        onChange={(e) => setDestAdventureActs(e.target.value)}
                        className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                      />
                    </label>
                    <label className="text-xs font-medium text-slate-700">
                      Cultural experiences (one per line)
                      <textarea
                        rows={2}
                        value={destCulturalExps}
                        onChange={(e) => setDestCulturalExps(e.target.value)}
                        className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                      />
                    </label>
                    <label className="text-xs font-medium text-slate-700">
                      Family activities (one per line)
                      <textarea
                        rows={2}
                        value={destFamilyActs}
                        onChange={(e) => setDestFamilyActs(e.target.value)}
                        className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                      />
                    </label>
                    <label className="text-xs font-medium text-slate-700">
                      Viewpoints (one per line)
                      <textarea
                        rows={2}
                        value={destViewpoints}
                        onChange={(e) => setDestViewpoints(e.target.value)}
                        className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                      />
                    </label>
                    <label className="text-xs font-medium text-slate-700">
                      Photography spots (one per line)
                      <textarea
                        rows={2}
                        value={destPhotoSpots}
                        onChange={(e) => setDestPhotoSpots(e.target.value)}
                        className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                      />
                    </label>
                    <div className="space-y-3">
                      <label className="block text-xs font-medium text-slate-700">
                        Local food &amp; specialties (comma-separated)
                        <input
                          type="text"
                          value={destLocalFood}
                          onChange={(e) => setDestLocalFood(e.target.value)}
                          className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                        />
                      </label>
                      <label className="block text-xs font-medium text-slate-700">
                        Wildlife &amp; nature (comma-separated)
                        <input
                          type="text"
                          value={destWildlife}
                          onChange={(e) => setDestWildlife(e.target.value)}
                          className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                        />
                      </label>
                    </div>
                  </div>
                </details>
              </div>

              {/* Group 5: Travel Logistics, Routing & Guides */}
              <div className="space-y-4 pt-4 border-t border-slate-100">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Travel access, permits &amp; routing
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="text-xs font-medium text-slate-700">
                    How to reach
                    <textarea
                      rows={2}
                      maxLength={1000}
                      value={editingDest.howToReach}
                      onChange={(e) =>
                        setEditingDest({ ...editingDest, howToReach: e.target.value })
                      }
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Travel requirements &amp; permits
                    <textarea
                      rows={2}
                      maxLength={1000}
                      value={editingDest.travelRequirements}
                      onChange={(e) =>
                        setEditingDest({ ...editingDest, travelRequirements: e.target.value })
                      }
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Entry fee note
                    <input
                      type="text"
                      maxLength={600}
                      value={editingDest.entryFeeNote}
                      onChange={(e) =>
                        setEditingDest({ ...editingDest, entryFeeNote: e.target.value })
                      }
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Suggested route &amp; pacing
                    <input
                      type="text"
                      maxLength={1000}
                      value={editingDest.suggestedRoute ?? ''}
                      onChange={(e) =>
                        setEditingDest({ ...editingDest, suggestedRoute: e.target.value })
                      }
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Nearby slugs (comma-separated)
                    <input
                      type="text"
                      value={destNearby}
                      onChange={(e) => setDestNearby(e.target.value)}
                      placeholder="kathmandu, chitwan, mustang"
                      className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Recommended combinations (slugs, comma-separated)
                    <input
                      type="text"
                      value={destRecommendedCombos}
                      onChange={(e) => setDestRecommendedCombos(e.target.value)}
                      placeholder="pokhara, bandipur"
                      className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                    />
                  </label>
                </div>

                <details className="border border-slate-200 rounded-lg p-4 bg-slate-50/50">
                  <summary className="text-xs font-semibold text-slate-800 cursor-pointer select-none">
                    Detailed Access Info, Practical Guide &amp; Daily Budget Breakdown
                  </summary>
                  <div className="space-y-5 mt-4">
                    <div className="space-y-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Access details
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="text-xs font-medium text-slate-700">
                          Nearest hub
                          <input
                            type="text"
                            value={editingDest.accessInfo?.nearestHub ?? ''}
                            onChange={(e) => updateAccessField('nearestHub', e.target.value)}
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Access modes (comma-separated)
                          <input
                            type="text"
                            value={destAccessModes}
                            onChange={(e) => setDestAccessModes(e.target.value)}
                            placeholder="Domestic flight, Tourist bus, 4WD jeep"
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          From Kathmandu details
                          <input
                            type="text"
                            value={editingDest.accessInfo?.fromKathmandu ?? ''}
                            onChange={(e) => updateAccessField('fromKathmandu', e.target.value)}
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Approx. travel time
                          <input
                            type="text"
                            value={editingDest.accessInfo?.approxTravelTime ?? ''}
                            onChange={(e) => updateAccessField('approxTravelTime', e.target.value)}
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Transport limitations
                          <input
                            type="text"
                            value={editingDest.accessInfo?.transportLimitations ?? ''}
                            onChange={(e) =>
                              updateAccessField('transportLimitations', e.target.value)
                            }
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Seasonal disruptions
                          <input
                            type="text"
                            value={editingDest.accessInfo?.seasonalDisruptions ?? ''}
                            onChange={(e) =>
                              updateAccessField('seasonalDisruptions', e.target.value)
                            }
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Seasonal availability summary
                          <input
                            type="text"
                            value={editingDest.accessInfo?.seasonalAvailability ?? ''}
                            onChange={(e) =>
                              updateAccessField('seasonalAvailability', e.target.value)
                            }
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Weather notes
                          <input
                            type="text"
                            value={editingDest.accessInfo?.weatherNotes ?? ''}
                            onChange={(e) => updateAccessField('weatherNotes', e.target.value)}
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                      </div>
                    </div>

                    <div className="space-y-3 pt-3 border-t border-slate-200">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Daily budget breakdown (NPR)
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <label className="text-xs font-medium text-slate-700">
                          Budget range
                          <input
                            type="text"
                            value={editingDest.budgetBreakdown?.budgetNprRange ?? ''}
                            onChange={(e) => updateBudgetField('budgetNprRange', e.target.value)}
                            placeholder="NPR 2,500–4,200/day"
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Mid-range
                          <input
                            type="text"
                            value={editingDest.budgetBreakdown?.midRangeNprRange ?? ''}
                            onChange={(e) => updateBudgetField('midRangeNprRange', e.target.value)}
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Premium range
                          <input
                            type="text"
                            value={editingDest.budgetBreakdown?.premiumNprRange ?? ''}
                            onChange={(e) => updateBudgetField('premiumNprRange', e.target.value)}
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Accommodation estimate
                          <input
                            type="text"
                            value={editingDest.budgetBreakdown?.accommodationEstimate ?? ''}
                            onChange={(e) =>
                              updateBudgetField('accommodationEstimate', e.target.value)
                            }
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Food estimate
                          <input
                            type="text"
                            value={editingDest.budgetBreakdown?.foodEstimate ?? ''}
                            onChange={(e) => updateBudgetField('foodEstimate', e.target.value)}
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Transport estimate
                          <input
                            type="text"
                            value={editingDest.budgetBreakdown?.transportEstimate ?? ''}
                            onChange={(e) =>
                              updateBudgetField('transportEstimate', e.target.value)
                            }
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Guides &amp; permits estimate
                          <input
                            type="text"
                            value={editingDest.budgetBreakdown?.guidePermitEstimate ?? ''}
                            onChange={(e) =>
                              updateBudgetField('guidePermitEstimate', e.target.value)
                            }
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Activities estimate
                          <input
                            type="text"
                            value={editingDest.budgetBreakdown?.activityEstimate ?? ''}
                            onChange={(e) => updateBudgetField('activityEstimate', e.target.value)}
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Estimation basis note
                          <input
                            type="text"
                            value={editingDest.budgetBreakdown?.estimationBasis ?? ''}
                            onChange={(e) => updateBudgetField('estimationBasis', e.target.value)}
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                      </div>
                    </div>

                    <div className="space-y-3 pt-3 border-t border-slate-200">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Practical visitor guide
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        <label className="text-xs font-medium text-slate-700">
                          Accommodation
                          <input
                            type="text"
                            value={editingDest.practicalGuide?.accommodation ?? ''}
                            onChange={(e) =>
                              updatePracticalField('accommodation', e.target.value)
                            }
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Food &amp; dining
                          <input
                            type="text"
                            value={editingDest.practicalGuide?.food ?? ''}
                            onChange={(e) => updatePracticalField('food', e.target.value)}
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Drinking water
                          <input
                            type="text"
                            value={editingDest.practicalGuide?.drinkingWater ?? ''}
                            onChange={(e) =>
                              updatePracticalField('drinkingWater', e.target.value)
                            }
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Internet &amp; mobile
                          <input
                            type="text"
                            value={editingDest.practicalGuide?.internetMobile ?? ''}
                            onChange={(e) =>
                              updatePracticalField('internetMobile', e.target.value)
                            }
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Electricity
                          <input
                            type="text"
                            value={editingDest.practicalGuide?.electricity ?? ''}
                            onChange={(e) => updatePracticalField('electricity', e.target.value)}
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          ATMs &amp; cash
                          <input
                            type="text"
                            value={editingDest.practicalGuide?.atmCash ?? ''}
                            onChange={(e) => updatePracticalField('atmCash', e.target.value)}
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Medical facilities
                          <input
                            type="text"
                            value={editingDest.practicalGuide?.medicalFacilities ?? ''}
                            onChange={(e) =>
                              updatePracticalField('medicalFacilities', e.target.value)
                            }
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Accessibility
                          <input
                            type="text"
                            value={editingDest.practicalGuide?.accessibility ?? ''}
                            onChange={(e) =>
                              updatePracticalField('accessibility', e.target.value)
                            }
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Local transport
                          <input
                            type="text"
                            value={editingDest.practicalGuide?.localTransport ?? ''}
                            onChange={(e) =>
                              updatePracticalField('localTransport', e.target.value)
                            }
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Safety notes
                          <input
                            type="text"
                            value={editingDest.practicalGuide?.safety ?? ''}
                            onChange={(e) => updatePracticalField('safety', e.target.value)}
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Altitude considerations
                          <input
                            type="text"
                            value={editingDest.practicalGuide?.altitudeConsiderations ?? ''}
                            onChange={(e) =>
                              updatePracticalField('altitudeConsiderations', e.target.value)
                            }
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Required permits details
                          <input
                            type="text"
                            value={editingDest.practicalGuide?.requiredPermits ?? ''}
                            onChange={(e) =>
                              updatePracticalField('requiredPermits', e.target.value)
                            }
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Guide requirements
                          <input
                            type="text"
                            value={editingDest.practicalGuide?.guideRequirements ?? ''}
                            onChange={(e) =>
                              updatePracticalField('guideRequirements', e.target.value)
                            }
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Cultural etiquette
                          <input
                            type="text"
                            value={editingDest.practicalGuide?.culturalEtiquette ?? ''}
                            onChange={(e) =>
                              updatePracticalField('culturalEtiquette', e.target.value)
                            }
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Responsible travel
                          <input
                            type="text"
                            value={
                              editingDest.practicalGuide?.environmentalResponsibility ?? ''
                            }
                            onChange={(e) =>
                              updatePracticalField('environmentalResponsibility', e.target.value)
                            }
                            className="mt-1 w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                </details>
              </div>

              {/* Group 6: Imagery & Attribution */}
              <div className="space-y-4 pt-4 border-t border-slate-100">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Imagery &amp; sources
                </h3>
                <CloudinaryImageUploader
                  key={editingDest.slug || 'new-destination'}
                  folder="nepal-companion/destinations"
                  imageUrl={editingDest.imageUrl}
                  imagePublicId={editingDest.imagePublicId}
                  label="Destination hero photo (Cloudinary or /images/...)"
                  onChange={({ imageUrl, imagePublicId }) =>
                    setEditingDest((prev) =>
                      prev ? { ...prev, imageUrl, imagePublicId } : prev
                    )
                  }
                />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="text-xs font-medium text-slate-700">
                    Image source / credit
                    <input
                      type="text"
                      maxLength={200}
                      value={editingDest.imageSource ?? ''}
                      onChange={(e) =>
                        setEditingDest({ ...editingDest, imageSource: e.target.value })
                      }
                      placeholder="e.g. Wikimedia Commons / Field photo"
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Primary editorial source
                    <input
                      type="text"
                      maxLength={160}
                      value={editingDest.sourceName}
                      onChange={(e) =>
                        setEditingDest({ ...editingDest, sourceName: e.target.value })
                      }
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Reference sources (comma-separated)
                    <input
                      type="text"
                      value={destSources}
                      onChange={(e) => setDestSources(e.target.value)}
                      placeholder="Nepal Tourism Board, DNPWC"
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setEditingDest(null);
                    setIsCreatingDest(false);
                    setDestError(null);
                  }}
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
                return `${d.name} ${d.slug} ${d.district ?? ''} ${d.province ?? ''} ${d.region}`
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
                      <span className="text-xs font-normal text-slate-500">
                        · {d.province || d.region}
                      </span>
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
                      disabled={stampingSlug === d.slug}
                      onClick={async () => {
                        setStampingSlug(d.slug);
                        try {
                          await patchDestination(d.slug, { lastVerifiedAt: todayIso() });
                        } catch {
                          // Error toast already surfaced by patchDestination
                        } finally {
                          setStampingSlug(null);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg whitespace-nowrap disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {stampingSlug === d.slug ? 'Stamping…' : 'Stamp verified today'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openDestEditor(d, false)}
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

      {/* 7. Travel Stories */}
      {tab === 'stories' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <input
              type="text"
              value={storySearch}
              onChange={(e) => setStorySearch(e.target.value)}
              placeholder={`Filter ${adminStories.length} stories by title, slug, or category…`}
              className="flex-1 min-w-[220px] px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            />
            <button
              type="button"
              onClick={() => openStoryEditor(emptyStory(), true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg shrink-0 self-start sm:self-auto"
            >
              <Plus className="w-3.5 h-3.5" />
              New Travel Story
            </button>
          </div>

          {editingStory && (
            <form
              onSubmit={(e) => void handleSaveStory(e)}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900">
                    {isCreatingStory
                      ? 'Create Travel Story'
                      : `Edit Story: ${editingStory.title || editingStory.slug}`}
                  </h2>
                  {!isCreatingStory && (
                    <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                      Slug: {editingStory.slug} (locked to preserve links &amp; Firestore ID)
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingStory(null);
                    setIsCreatingStory(false);
                    setStoryError(null);
                  }}
                  className="text-xs text-slate-500 hover:text-slate-900"
                >
                  Close
                </button>
              </div>

              {storyError && (
                <div
                  role="alert"
                  className="bg-red-50 border border-red-200 text-red-800 rounded-lg px-4 py-2.5 text-xs"
                >
                  {storyError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <label className="text-xs font-medium text-slate-700 sm:col-span-2">
                  Title *
                  <input
                    type="text"
                    required
                    maxLength={180}
                    value={editingStory.title}
                    onChange={(e) => setEditingStory({ ...editingStory, title: e.target.value })}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </label>

                <label className="text-xs font-medium text-slate-700">
                  Slug *
                  <input
                    type="text"
                    required
                    readOnly={!isCreatingStory}
                    value={editingStory.slug}
                    onChange={(e) => setEditingStory({ ...editingStory, slug: e.target.value })}
                    placeholder="upper-mustang-travel-guide"
                    className={`mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg ${
                      !isCreatingStory ? 'bg-slate-50 text-slate-500 cursor-not-allowed' : ''
                    }`}
                  />
                </label>

                <label className="text-xs font-medium text-slate-700">
                  Category *
                  <input
                    type="text"
                    required
                    list="story-category-options"
                    maxLength={80}
                    value={editingStory.category}
                    onChange={(e) => setEditingStory({ ...editingStory, category: e.target.value })}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                  <datalist id="story-category-options">
                    {STORY_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat} />
                    ))}
                  </datalist>
                </label>

                <label className="text-xs font-medium text-slate-700">
                  Publication Status *
                  <select
                    disabled={SEED_STORIES.some((s) => s.slug === editingStory.slug)}
                    value={editingStory.status}
                    onChange={(e) =>
                      setEditingStory({
                        ...editingStory,
                        status: e.target.value === 'published' ? 'published' : 'draft',
                      })
                    }
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-50 disabled:text-slate-500"
                  >
                    <option value="draft">Draft (admin only)</option>
                    <option value="published">Published (public)</option>
                  </select>
                </label>

                <label className="text-xs font-medium text-slate-700">
                  Publication Date (YYYY-MM-DD) *
                  <input
                    type="date"
                    required
                    value={editingStory.publishedAt}
                    onChange={(e) =>
                      setEditingStory({ ...editingStory, publishedAt: e.target.value })
                    }
                    className="mt-1 w-full px-3 py-2 text-sm font-mono-num border border-slate-200 rounded-lg"
                  />
                </label>

                <label className="text-xs font-medium text-slate-700">
                  Author Name
                  <input
                    type="text"
                    maxLength={120}
                    value={editingStory.authorName}
                    onChange={(e) =>
                      setEditingStory({ ...editingStory, authorName: e.target.value })
                    }
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </label>

                <label className="text-xs font-medium text-slate-700">
                  Linked Destination Slug (optional)
                  <input
                    type="text"
                    list="story-dest-slug-options"
                    maxLength={120}
                    value={editingStory.destinationSlug ?? ''}
                    onChange={(e) => {
                      const nextSlug = e.target.value;
                      const matched = destinations.find((d) => d.slug === nextSlug);
                      setEditingStory({
                        ...editingStory,
                        destinationSlug: nextSlug,
                        destinationName: matched ? matched.name : editingStory.destinationName,
                      });
                    }}
                    placeholder="e.g. muktinath-temple"
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                  <datalist id="story-dest-slug-options">
                    {destinations.map((d) => (
                      <option key={d.slug} value={d.slug}>
                        {d.name}
                      </option>
                    ))}
                  </datalist>
                </label>

                <label className="text-xs font-medium text-slate-700">
                  Linked Destination Name (optional)
                  <input
                    type="text"
                    maxLength={140}
                    value={editingStory.destinationName ?? ''}
                    onChange={(e) =>
                      setEditingStory({ ...editingStory, destinationName: e.target.value })
                    }
                    placeholder="e.g. Muktinath Sacred Complex (3,710m)"
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </label>
              </div>

              <div className="space-y-4 pt-2 border-t border-slate-100">
                <CloudinaryImageUploader
                  key={editingStory.slug || 'new-story'}
                  folder="nepal-companion/stories"
                  imageUrl={editingStory.coverImageUrl}
                  imagePublicId={editingStory.coverImagePublicId}
                  label="Story cover photo (Cloudinary or /images/...)"
                  onChange={({ imageUrl, imagePublicId }) =>
                    setEditingStory((prev) =>
                      prev ? { ...prev, coverImageUrl: imageUrl, coverImagePublicId: imagePublicId } : prev
                    )
                  }
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="text-xs font-medium text-slate-700">
                    Cover image alt text
                    <input
                      type="text"
                      maxLength={200}
                      value={editingStory.coverImageAlt}
                      onChange={(e) =>
                        setEditingStory({ ...editingStory, coverImageAlt: e.target.value })
                      }
                      placeholder="Descriptive alt text for accessibility"
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Reading time label (auto-calculated if blank)
                    <input
                      type="text"
                      maxLength={40}
                      value={editingStory.readingTimeLabel}
                      onChange={(e) =>
                        setEditingStory({ ...editingStory, readingTimeLabel: e.target.value })
                      }
                      placeholder={estimateReadingTimeLabel(editingStory.bodyText)}
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>
                </div>
              </div>

              <label className="block text-xs font-medium text-slate-700">
                Excerpt * (15–400 characters)
                <textarea
                  rows={2}
                  required
                  maxLength={400}
                  value={editingStory.excerpt}
                  onChange={(e) => setEditingStory({ ...editingStory, excerpt: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </label>

              <label className="block text-xs font-medium text-slate-700">
                Verification &amp; Planning Notice (optional)
                <input
                  type="text"
                  maxLength={400}
                  value={editingStory.verificationNotice ?? ''}
                  onChange={(e) =>
                    setEditingStory({ ...editingStory, verificationNotice: e.target.value })
                  }
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </label>

              <label className="block text-xs font-medium text-slate-700">
                Article Body * (Use <code className="font-mono">## Section Heading</code> and{' '}
                <code className="font-mono">- bullet items</code> — plain text only)
                <textarea
                  rows={12}
                  required
                  maxLength={24000}
                  value={editingStory.bodyText}
                  onChange={(e) => setEditingStory({ ...editingStory, bodyText: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg leading-relaxed"
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                <span className="text-[11px] font-mono-num text-slate-500">
                  {editingStory.bodyText.length}/24000 chars ·{' '}
                  {estimateReadingTimeLabel(editingStory.bodyText)}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingStory(null);
                      setIsCreatingStory(false);
                      setStoryError(null);
                    }}
                    className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingStory}
                    className="px-5 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
                  >
                    {savingStory ? 'Saving…' : 'Save Travel Story'}
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {adminStories
              .filter((s) => {
                const q = storySearch.trim().toLowerCase();
                if (!q) return true;
                return `${s.title} ${s.slug} ${s.category} ${s.destinationName ?? ''}`
                  .toLowerCase()
                  .includes(q);
              })
              .map((s) => {
                const inFirestore = fsStorySlugs.includes(s.slug);
                const isSeed = SEED_STORIES.some((sd) => sd.slug === s.slug);
                return (
                  <div
                    key={s.slug}
                    className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div className="w-20 h-14 rounded-lg overflow-hidden border border-slate-200 shrink-0 bg-slate-100">
                        <SafeImage
                          src={s.coverImageUrl}
                          alt={s.coverImageAlt || s.title}
                          label={s.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="space-y-1 min-w-0">
                        <p className="font-display text-sm font-semibold text-slate-900 truncate">
                          {s.title}
                        </p>
                        <p className="text-xs text-slate-500 font-mono-num">
                          {s.slug} · {s.category} · {s.publishedAt} ·{' '}
                          <strong
                            className={`uppercase ${
                              s.status === 'published' ? 'text-teal-700' : 'text-amber-900'
                            }`}
                          >
                            {s.status}
                          </strong>
                          {isSeed
                            ? inFirestore
                              ? ' · Baseline (Edited)'
                              : ' · Baseline'
                            : ' · Custom'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {s.status === 'published' && (
                        <Link
                          href={`/stories/${encodeURIComponent(s.slug)}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View
                        </Link>
                      )}
                      {!isSeed && (
                        <button
                          type="button"
                          disabled={togglingStorySlug === s.slug}
                          onClick={async () => {
                            setTogglingStorySlug(s.slug);
                            try {
                              await setStoryStatus(
                                s.slug,
                                s.status === 'published' ? 'draft' : 'published'
                              );
                            } finally {
                              setTogglingStorySlug(null);
                            }
                          }}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg border disabled:opacity-50 ${
                            s.status === 'published'
                              ? 'text-amber-900 bg-amber-50 border-amber-200 hover:bg-amber-100'
                              : 'text-white bg-teal-700 border-teal-700 hover:bg-teal-800'
                          }`}
                        >
                          {s.status === 'published' ? 'Unpublish' : 'Publish'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openStoryEditor(s, false)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      {inFirestore &&
                        (confirmDeleteStorySlug === s.slug ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteStorySlug(null);
                                void deleteStory(s.slug);
                              }}
                              className="px-2.5 py-1.5 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg"
                            >
                              {isSeed ? 'Confirm revert' : 'Confirm delete'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteStorySlug(null)}
                              className="px-2 py-1.5 text-xs text-slate-600 hover:text-slate-900"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteStorySlug(s.slug)}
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

      {/* 8. Story Comments Moderation */}
      {tab === 'comments' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(['all', 'approved', 'hidden', 'removed'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setCommentFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border capitalize ${
                  commentFilter === st
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          {adminStoryComments.filter((c) =>
            commentFilter === 'all' ? true : c.moderationStatus === commentFilter
          ).length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
              No Travel Story comments matching this filter.
            </div>
          ) : (
            adminStoryComments
              .filter((c) =>
                commentFilter === 'all' ? true : c.moderationStatus === commentFilter
              )
              .map((cmt) => (
                <div
                  key={cmt.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-start justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      <span className="font-semibold text-slate-900">{cmt.authorName}</span>
                      <span>·</span>
                      <Link
                        href={`/stories/${encodeURIComponent(cmt.storySlug)}#comments`}
                        className="font-mono text-teal-800 hover:underline"
                      >
                        /stories/{cmt.storySlug}
                      </Link>
                      <span>·</span>
                      <span className="font-mono-num">{formatTs(cmt.createdAt)}</span>
                      <span>·</span>
                      <strong
                        className={`uppercase ${
                          cmt.moderationStatus === 'approved'
                            ? 'text-teal-700'
                            : cmt.moderationStatus === 'hidden'
                              ? 'text-amber-900'
                              : 'text-red-700'
                        }`}
                      >
                        {cmt.moderationStatus}
                      </strong>
                    </div>
                    <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line max-w-3xl">
                      {cmt.content}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void moderateStoryComment(cmt.id, 'approved')}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => void moderateStoryComment(cmt.id, 'hidden')}
                      className="px-3 py-1.5 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg"
                    >
                      Hide
                    </button>
                    <button
                      type="button"
                      onClick={() => void moderateStoryComment(cmt.id, 'removed')}
                      className="px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg"
                    >
                      Remove
                    </button>
                    {confirmDeleteCommentId === cmt.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteCommentId(null);
                            void deleteStoryComment(cmt.id);
                          }}
                          className="px-2.5 py-1.5 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg"
                        >
                          Confirm delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCommentId(null)}
                          className="px-2 py-1.5 text-xs text-slate-600 hover:text-slate-900"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteCommentId(cmt.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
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

      {/* 9. Contact Inquiries */}
      {tab === 'contact' && (
        <div className="space-y-4">
          {adminContactRequests.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
              No Contact Us inquiries submitted yet.
            </div>
          ) : (
            adminContactRequests.map((req) => {
              const draft = contactDrafts[req.id] ?? {
                status: req.status,
                adminNotes: req.adminNotes || '',
              };
              return (
                <div
                  key={req.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display text-base font-semibold text-slate-900">
                        {req.subject}
                      </h3>
                      <p className="text-xs text-slate-600 mt-0.5">
                        From <strong>{req.name}</strong> ({req.email})
                        {req.userId ? ` · UID ${req.userId}` : ' · Visitor'} · Status:{' '}
                        <strong
                          className={`uppercase ${
                            req.status === 'new'
                              ? 'text-red-700'
                              : req.status === 'reviewed'
                                ? 'text-teal-700'
                                : 'text-slate-600'
                          }`}
                        >
                          {req.status}
                        </strong>
                      </p>
                    </div>
                    <span className="text-[11px] font-mono-num text-slate-500">
                      {formatTs(req.createdAt)}
                    </span>
                  </div>

                  <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line bg-slate-50 border border-slate-100 rounded-lg p-3.5">
                    {req.message}
                  </p>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
                    <select
                      value={draft.status}
                      onChange={(e) =>
                        setContactDrafts((p) => ({
                          ...p,
                          [req.id]: {
                            ...draft,
                            status: e.target.value as ContactRequestStatus,
                          },
                        }))
                      }
                      className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    >
                      {CONTACT_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      maxLength={500}
                      value={draft.adminNotes}
                      onChange={(e) =>
                        setContactDrafts((p) => ({
                          ...p,
                          [req.id]: { ...draft, adminNotes: e.target.value },
                        }))
                      }
                      placeholder="Internal admin follow-up note…"
                      className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    />
                    <button
                      type="button"
                      disabled={savingContactId === req.id}
                      onClick={async () => {
                        setSavingContactId(req.id);
                        try {
                          await updateContactRequestStatus(req.id, draft);
                        } finally {
                          setSavingContactId(null);
                        }
                      }}
                      className="px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
                    >
                      {savingContactId === req.id ? 'Saving…' : 'Save status'}
                    </button>
                    {confirmDeleteContactId === req.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteContactId(null);
                            void deleteContactRequest(req.id);
                          }}
                          className="px-2.5 py-1.5 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg"
                        >
                          Confirm delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteContactId(null)}
                          className="px-2 py-1.5 text-xs text-slate-600 hover:text-slate-900"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteContactId(req.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* 10. Feedback Submissions */}
      {tab === 'feedback' && (
        <div className="space-y-4">
          {adminFeedbackSubmissions.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
              No product or travel feedback submitted yet.
            </div>
          ) : (
            adminFeedbackSubmissions.map((fb) => {
              const draft = feedbackDrafts[fb.id] ?? {
                status: fb.status,
                adminNotes: fb.adminNotes || '',
              };
              return (
                <div
                  key={fb.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display text-base font-semibold text-slate-900">
                        {fb.feedbackType}
                      </h3>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {fb.email ? `Email: ${fb.email}` : 'Anonymous submission'}
                        {fb.pageReference ? ` · Ref: ${fb.pageReference}` : ''} · Status:{' '}
                        <strong
                          className={`uppercase ${
                            fb.status === 'New'
                              ? 'text-red-700'
                              : fb.status === 'Reviewing'
                                ? 'text-amber-900'
                                : 'text-teal-700'
                          }`}
                        >
                          {fb.status}
                        </strong>
                      </p>
                    </div>
                    <span className="text-[11px] font-mono-num text-slate-500">
                      {formatTs(fb.createdAt)}
                    </span>
                  </div>

                  <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line bg-slate-50 border border-slate-100 rounded-lg p-3.5">
                    {fb.message}
                  </p>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
                    <select
                      value={draft.status}
                      onChange={(e) =>
                        setFeedbackDrafts((p) => ({
                          ...p,
                          [fb.id]: {
                            ...draft,
                            status: e.target.value as FeedbackStatus,
                          },
                        }))
                      }
                      className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    >
                      {FEEDBACK_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      maxLength={500}
                      value={draft.adminNotes}
                      onChange={(e) =>
                        setFeedbackDrafts((p) => ({
                          ...p,
                          [fb.id]: { ...draft, adminNotes: e.target.value },
                        }))
                      }
                      placeholder="Internal triage note…"
                      className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    />
                    <button
                      type="button"
                      disabled={savingFeedbackId === fb.id}
                      onClick={async () => {
                        setSavingFeedbackId(fb.id);
                        try {
                          await updateFeedbackStatus(fb.id, draft);
                        } finally {
                          setSavingFeedbackId(null);
                        }
                      }}
                      className="px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
                    >
                      {savingFeedbackId === fb.id ? 'Saving…' : 'Save status'}
                    </button>
                    {confirmDeleteFeedbackId === fb.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteFeedbackId(null);
                            void deleteFeedbackSubmission(fb.id);
                          }}
                          className="px-2.5 py-1.5 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg"
                        >
                          Confirm delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteFeedbackId(null)}
                          className="px-2 py-1.5 text-xs text-slate-600 hover:text-slate-900"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteFeedbackId(fb.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* 11. Audit Logs */}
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
