import { searchAndRankDestinations } from '../data/nepalData.ts';
import type {
  BudgetTier,
  Business,
  ConditionReport,
  Destination,
  UserProfile,
} from '../types/index.ts';

export type CatalogSourceState = 'live' | 'fallback_error' | 'unavailable';

export interface LiveCatalogStatus {
  destinations: CatalogSourceState;
  businesses: CatalogSourceState;
  reports: CatalogSourceState;
  isAllLive: boolean;
  anyLive: boolean;
  loadedAt: number;
}

export interface GroundedDestinationRecord {
  slug: string;
  name: string;
  region: string;
  province?: string;
  district?: string;
  municipality?: string;
  alternateNames?: string[];
  category: string;
  climate: string;
  elevationM: number;
  difficulty: string;
  recommendedDays: number;
  visitDurationLabel: string;
  bestMonths: string[];
  budgetTier: string;
  minDailyNpr: number;
  maxDailyNpr: number;
  tagline?: string;
  shortDescription: string;
  overview: string;
  whatMakesItSpecial?: string;
  highlights?: string[];
  attractions?: string[];
  activities?: string[];
  localFood?: string[];
  culturalExperiences?: string[];
  wildlifeNature?: string[];
  howToReach?: string;
  travelRequirements?: string;
  entryFeeNote?: string;
  suggestedRoute?: string;
  accessInfo?: Record<string, string | string[]>;
  practicalGuide?: Record<string, string>;
  budgetBreakdown?: Record<string, string>;
  verificationStatus?: string;
  lastVerifiedAt?: string;
}

export interface GroundedBusinessRecord {
  name: string;
  category: string;
  destinationSlug: string;
  region: string;
  priceRange: string;
  minPriceNpr: number;
  maxPriceNpr: number;
  description?: string;
  services?: string[];
  facilities?: string[];
  openingHours?: string;
  contactPhone?: string;
  bookingInstructions?: string;
  availabilityNote?: string;
  verified: true;
}

export interface GroundedReportRecord {
  category: string;
  targetSlug: string;
  locationName: string;
  confidence: string;
  status: 'open' | 'verified';
  description: string;
  adminNotes?: string;
  expiresAt?: string;
}

export interface RelevantGroundingBundle {
  destinations: GroundedDestinationRecord[];
  businesses: GroundedBusinessRecord[];
  reports: GroundedReportRecord[];
  matchedSlugs: string[];
}

const DELIMITER_TAG_REGEX =
  /<(\/?\s*(?:UNTRUSTED_[A-Z0-9_]*|SYSTEM|ASSISTANT|DEVELOPER|INSTRUCTIONS|PROMPT)[^>]*)>/gi;

const ROLE_LINE_PREFIX_REGEX =
  /^(\s*)(system|assistant|developer|instructions?|override)\s*:/gim;

/**
 * Sanitizes untrusted strings (from Firestore records, business profiles, or user inputs)
 * before placing them inside structured prompt data blocks. Neutralizes control characters,
 * delimiter-tag escapes, and role-impersonation line prefixes.
 */
export function sanitizeUntrustedText(raw: unknown, maxLen = 600): string {
  if (raw === null || raw === undefined) return '';
  const asStr =
    typeof raw === 'string'
      ? raw
      : typeof raw === 'number' || typeof raw === 'boolean'
        ? String(raw)
        : '';
  if (!asStr) return '';

  const cleaned = asStr
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ' ')
    .replace(DELIMITER_TAG_REGEX, '[$1]')
    .replace(ROLE_LINE_PREFIX_REGEX, '$1[data-$2]:')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, Math.max(0, maxLen - 1)).trimEnd()}…`;
}

export function sanitizeUntrustedList(
  items: readonly string[] | undefined | null,
  maxItems = 12,
  maxItemLen = 140
): string[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const clean = sanitizeUntrustedText(item, maxItemLen);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

function compactStringRecord(
  entries: Array<[string, string | undefined]>
): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  let count = 0;
  for (const [key, value] of entries) {
    if (value && value.trim().length > 0) {
      out[key] = value;
      count += 1;
    }
  }
  return count > 0 ? out : undefined;
}

export function formatCatalogProvenanceNotice(status?: LiveCatalogStatus | null): string {
  if (!status) {
    return (
      'DATABASE SOURCE STATUS: Using provided catalog snapshot. Clearly distinguish catalog facts from general advice and remind travelers to verify time-sensitive local conditions.'
    );
  }
  if (status.isAllLive) {
    return (
      'DATABASE SOURCE STATUS: Live Firestore travel catalog (destinations, verified businesses, and active condition reports) was retrieved and merged over the editorial baseline. Prefer these live database records over general model memory.'
    );
  }

  const failed: string[] = [];
  if (status.destinations !== 'live') failed.push('destinations');
  if (status.businesses !== 'live') failed.push('verified businesses');
  if (status.reports !== 'live') failed.push('condition reports');

  if (status.anyLive) {
    return (
      `DATABASE SOURCE STATUS WARNING: Partial live Firestore retrieval. Live data could NOT be fetched for [${failed.join(', ')}], which fell back to the bundled baseline snapshot. Do NOT claim live database data was retrieved for [${failed.join(', ')}]; inform the user about unverified/potentially stale areas and advise checking locally.`
    );
  }

  return (
    'DATABASE SOURCE STATUS WARNING: Live Firestore database could not be reached right now; using only the bundled baseline snapshot. Do NOT claim live Firestore data was retrieved. Clearly state that recent catalog edits, verified business listings, or condition reports could not be checked live and advise local verification.'
  );
}

export function toGroundedDestinationRecord(d: Destination): GroundedDestinationRecord {
  const activities = sanitizeUntrustedList(
    [...(d.thingsToDo ?? []), ...(d.activities ?? []), ...(d.adventureActivities ?? [])],
    14,
    140
  );
  const highlights = sanitizeUntrustedList(d.highlights, 10, 140);
  const attractions = sanitizeUntrustedList(d.attractions, 12, 140);
  const alternateNames = sanitizeUntrustedList(d.alternateNames, 6, 80);
  const localFood = sanitizeUntrustedList(d.localFood, 8, 100);
  const culturalExperiences = sanitizeUntrustedList(d.culturalExperiences, 8, 120);
  const wildlifeNature = sanitizeUntrustedList(d.wildlifeNature, 8, 120);

  const accessOut: Record<string, string | string[]> = {};
  if (d.accessInfo) {
    const scalarAccess: Array<[string, string | undefined]> = [
      ['nearestHub', sanitizeUntrustedText(d.accessInfo.nearestHub, 140)],
      ['fromKathmandu', sanitizeUntrustedText(d.accessInfo.fromKathmandu, 360)],
      ['approxTravelTime', sanitizeUntrustedText(d.accessInfo.approxTravelTime, 180)],
      ['transportLimitations', sanitizeUntrustedText(d.accessInfo.transportLimitations, 260)],
      ['seasonalAvailability', sanitizeUntrustedText(d.accessInfo.seasonalAvailability, 220)],
      ['seasonalDisruptions', sanitizeUntrustedText(d.accessInfo.seasonalDisruptions, 260)],
      ['weatherNotes', sanitizeUntrustedText(d.accessInfo.weatherNotes, 260)],
    ];
    for (const [k, v] of scalarAccess) {
      if (v) accessOut[k] = v;
    }
    const modes = sanitizeUntrustedList(d.accessInfo.accessModes, 8, 100);
    if (modes.length > 0) accessOut.accessModes = modes;
  }

  const practicalGuide = d.practicalGuide
    ? compactStringRecord([
        ['accommodation', sanitizeUntrustedText(d.practicalGuide.accommodation, 240)],
        ['food', sanitizeUntrustedText(d.practicalGuide.food, 220)],
        ['drinkingWater', sanitizeUntrustedText(d.practicalGuide.drinkingWater, 200)],
        ['internetMobile', sanitizeUntrustedText(d.practicalGuide.internetMobile, 200)],
        ['electricity', sanitizeUntrustedText(d.practicalGuide.electricity, 200)],
        ['medicalFacilities', sanitizeUntrustedText(d.practicalGuide.medicalFacilities, 220)],
        ['atmCash', sanitizeUntrustedText(d.practicalGuide.atmCash, 220)],
        ['accessibility', sanitizeUntrustedText(d.practicalGuide.accessibility, 240)],
        ['localTransport', sanitizeUntrustedText(d.practicalGuide.localTransport, 220)],
        ['safety', sanitizeUntrustedText(d.practicalGuide.safety, 240)],
        ['altitudeConsiderations', sanitizeUntrustedText(d.practicalGuide.altitudeConsiderations, 260)],
        ['requiredPermits', sanitizeUntrustedText(d.practicalGuide.requiredPermits, 320)],
        ['guideRequirements', sanitizeUntrustedText(d.practicalGuide.guideRequirements, 240)],
      ])
    : undefined;

  const budgetBreakdown = d.budgetBreakdown
    ? compactStringRecord([
        ['budgetNprRange', sanitizeUntrustedText(d.budgetBreakdown.budgetNprRange, 120)],
        ['midRangeNprRange', sanitizeUntrustedText(d.budgetBreakdown.midRangeNprRange, 120)],
        ['premiumNprRange', sanitizeUntrustedText(d.budgetBreakdown.premiumNprRange, 120)],
        ['accommodationEstimate', sanitizeUntrustedText(d.budgetBreakdown.accommodationEstimate, 220)],
        ['foodEstimate', sanitizeUntrustedText(d.budgetBreakdown.foodEstimate, 220)],
        ['transportEstimate', sanitizeUntrustedText(d.budgetBreakdown.transportEstimate, 220)],
        ['guidePermitEstimate', sanitizeUntrustedText(d.budgetBreakdown.guidePermitEstimate, 220)],
        ['activityEstimate', sanitizeUntrustedText(d.budgetBreakdown.activityEstimate, 220)],
      ])
    : undefined;

  const record: GroundedDestinationRecord = {
    slug: sanitizeUntrustedText(d.slug, 120),
    name: sanitizeUntrustedText(d.name, 140),
    region: sanitizeUntrustedText(d.region, 80),
    category: sanitizeUntrustedText(d.category, 60),
    climate: sanitizeUntrustedText(d.climate, 60),
    elevationM: Number.isFinite(d.elevationM) ? d.elevationM : 0,
    difficulty: sanitizeUntrustedText(d.difficulty, 40),
    recommendedDays: Number.isFinite(d.recommendedDays) ? d.recommendedDays : 2,
    visitDurationLabel: sanitizeUntrustedText(d.visitDurationLabel, 60),
    bestMonths: sanitizeUntrustedList(d.bestMonths, 12, 24),
    budgetTier: sanitizeUntrustedText(d.budgetTier, 24),
    minDailyNpr: Number.isFinite(d.minDailyNpr) ? d.minDailyNpr : 0,
    maxDailyNpr: Number.isFinite(d.maxDailyNpr) ? d.maxDailyNpr : 0,
    shortDescription: sanitizeUntrustedText(d.shortDescription, 320),
    overview: sanitizeUntrustedText(d.detailedIntroduction || d.description, 750),
  };

  const province = sanitizeUntrustedText(d.province, 80);
  if (province) record.province = province;
  const district = sanitizeUntrustedText(d.district, 80);
  if (district) record.district = district;
  const municipality = sanitizeUntrustedText(d.municipality, 120);
  if (municipality) record.municipality = municipality;
  if (alternateNames.length > 0) record.alternateNames = alternateNames;
  const tagline = sanitizeUntrustedText(d.tagline, 240);
  if (tagline) record.tagline = tagline;
  const special = sanitizeUntrustedText(d.whatMakesItSpecial, 420);
  if (special) record.whatMakesItSpecial = special;
  if (highlights.length > 0) record.highlights = highlights;
  if (attractions.length > 0) record.attractions = attractions;
  if (activities.length > 0) record.activities = activities;
  if (localFood.length > 0) record.localFood = localFood;
  if (culturalExperiences.length > 0) record.culturalExperiences = culturalExperiences;
  if (wildlifeNature.length > 0) record.wildlifeNature = wildlifeNature;
  const howToReach = sanitizeUntrustedText(d.howToReach, 400);
  if (howToReach) record.howToReach = howToReach;
  const travelRequirements = sanitizeUntrustedText(d.travelRequirements, 400);
  if (travelRequirements) record.travelRequirements = travelRequirements;
  const entryFeeNote = sanitizeUntrustedText(d.entryFeeNote, 320);
  if (entryFeeNote) record.entryFeeNote = entryFeeNote;
  const suggestedRoute = sanitizeUntrustedText(d.suggestedRoute, 400);
  if (suggestedRoute) record.suggestedRoute = suggestedRoute;
  if (Object.keys(accessOut).length > 0) record.accessInfo = accessOut;
  if (practicalGuide) record.practicalGuide = practicalGuide;
  if (budgetBreakdown) record.budgetBreakdown = budgetBreakdown;
  if (d.verificationStatus) {
    record.verificationStatus = sanitizeUntrustedText(d.verificationStatus, 40);
  }
  const lastVerifiedAt = sanitizeUntrustedText(d.lastVerifiedAt, 40);
  if (lastVerifiedAt) record.lastVerifiedAt = lastVerifiedAt;

  return record;
}

export function toGroundedBusinessRecord(b: Business): GroundedBusinessRecord | null {
  if (b.isVerified !== true || b.verificationStatus !== 'verified') {
    return null;
  }
  const out: GroundedBusinessRecord = {
    name: sanitizeUntrustedText(b.name, 140),
    category: sanitizeUntrustedText(b.category, 60),
    destinationSlug: sanitizeUntrustedText(b.destinationSlug, 120),
    region: sanitizeUntrustedText(b.region, 80),
    priceRange: sanitizeUntrustedText(b.priceRange, 32),
    minPriceNpr: Number.isFinite(b.minPriceNpr) ? b.minPriceNpr : 0,
    maxPriceNpr: Number.isFinite(b.maxPriceNpr) ? b.maxPriceNpr : 0,
    verified: true,
  };
  const description = sanitizeUntrustedText(b.description, 320);
  if (description) out.description = description;
  const services = sanitizeUntrustedList(b.services, 10, 120);
  if (services.length > 0) out.services = services;
  const facilities = sanitizeUntrustedList(b.facilities, 10, 100);
  if (facilities.length > 0) out.facilities = facilities;
  const openingHours = sanitizeUntrustedText(b.openingHours, 140);
  if (openingHours) out.openingHours = openingHours;
  const contactPhone = sanitizeUntrustedText(b.contactPhone, 60);
  if (contactPhone) out.contactPhone = contactPhone;
  const bookingInstructions = sanitizeUntrustedText(b.bookingInstructions, 260);
  if (bookingInstructions) out.bookingInstructions = bookingInstructions;
  const availabilityNote = sanitizeUntrustedText(b.availabilityNote, 220);
  if (availabilityNote) out.availabilityNote = availabilityNote;
  return out;
}

export function toGroundedReportRecord(r: ConditionReport): GroundedReportRecord | null {
  if (r.status !== 'open' && r.status !== 'verified') {
    return null;
  }
  const out: GroundedReportRecord = {
    category: sanitizeUntrustedText(r.category, 60),
    targetSlug: sanitizeUntrustedText(r.targetSlug, 120),
    locationName: sanitizeUntrustedText(r.locationName, 140),
    confidence: sanitizeUntrustedText(r.confidence, 40),
    status: r.status,
    description: sanitizeUntrustedText(r.description, 360),
  };
  const adminNotes = sanitizeUntrustedText(r.adminNotes, 220);
  if (adminNotes) out.adminNotes = adminNotes;
  const expiresAt = sanitizeUntrustedText(r.expiresAt, 40);
  if (expiresAt) out.expiresAt = expiresAt;
  return out;
}

export interface SelectRelevantGroundingOptions {
  destinations: Destination[];
  businesses: Business[];
  reports: ConditionReport[];
  queryText?: string;
  explicitSlugs?: readonly string[];
  filters?: {
    region?: string;
    category?: string;
    budgetTier?: BudgetTier | '';
    climate?: string;
    seasonMonth?: string;
    interests?: string[];
    profile?: Partial<UserProfile> | null;
  };
  maxDestinations?: number;
  maxBusinesses?: number;
  maxReports?: number;
}

/**
 * Selects only the relevant destinations, verified businesses, and active condition reports
 * for a given user request instead of dumping the full database into the prompt.
 */
export function selectRelevantGroundingBundle(
  opts: SelectRelevantGroundingOptions
): RelevantGroundingBundle {
  const maxDestinations = Math.max(1, opts.maxDestinations ?? 4);
  const maxBusinesses = Math.max(0, opts.maxBusinesses ?? 6);
  const maxReports = Math.max(0, opts.maxReports ?? 6);

  const bySlug = new Map<string, Destination>();
  for (const d of opts.destinations) {
    bySlug.set(d.slug.toLowerCase(), d);
  }

  const chosenMap = new Map<string, Destination>();
  const pushDest = (d: Destination | undefined) => {
    if (!d || chosenMap.size >= maxDestinations) return;
    if (!chosenMap.has(d.slug)) chosenMap.set(d.slug, d);
  };

  // 1. Explicit slugs (e.g. activeTrip stops, itinerary destinationSlugs, pre-ranked candidates)
  for (const rawSlug of opts.explicitSlugs ?? []) {
    const clean = String(rawSlug || '').trim().toLowerCase();
    if (!clean) continue;
    pushDest(bySlug.get(clean));
  }

  const queryRaw = (opts.queryText || '').trim();
  const queryLower = queryRaw.toLowerCase();

  // 2. Direct entity mentions in conversation / notes (slug, name, district, municipality, alternateNames)
  if (queryLower.length >= 2 && chosenMap.size < maxDestinations) {
    for (const d of opts.destinations) {
      if (chosenMap.size >= maxDestinations) break;
      const baseName = d.name.toLowerCase().split(/[(&]/)[0].trim();
      const altMatch = (d.alternateNames ?? []).some(
        (alt) => alt.trim().length >= 4 && queryLower.includes(alt.trim().toLowerCase())
      );
      const districtClean = (d.district || '').trim().toLowerCase();
      const muniClean = (d.municipality || '').trim().toLowerCase();
      if (
        queryLower.includes(d.slug.toLowerCase()) ||
        queryLower.includes(d.name.toLowerCase()) ||
        (baseName.length >= 4 && queryLower.includes(baseName)) ||
        (districtClean.length >= 4 && queryLower.includes(districtClean)) ||
        (muniClean.length >= 4 && queryLower.includes(muniClean)) ||
        altMatch
      ) {
        pushDest(d);
      }
    }

    // Also pull destinations referenced via mentioned verified businesses
    for (const b of opts.businesses) {
      if (chosenMap.size >= maxDestinations) break;
      if (b.isVerified !== true || b.verificationStatus !== 'verified') continue;
      if (b.name && b.name.length >= 4 && queryLower.includes(b.name.toLowerCase())) {
        pushDest(bySlug.get(b.destinationSlug.toLowerCase()));
      }
    }
  }

  // 3. Keyword / mood / filter search across live merged catalog
  if (chosenMap.size < maxDestinations && (queryRaw.length >= 2 || opts.filters)) {
    const querySnippet = queryRaw
      .slice(0, 260)
      .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
      .trim();
    const ranked = searchAndRankDestinations(opts.destinations, {
      query: querySnippet || undefined,
      region: opts.filters?.region,
      category: opts.filters?.category,
      budgetTier: opts.filters?.budgetTier,
      climate: opts.filters?.climate,
      seasonMonth: opts.filters?.seasonMonth,
      interests: opts.filters?.interests,
      profile: opts.filters?.profile ?? null,
      sortBy: 'relevance',
    });
    for (const item of ranked) {
      if (chosenMap.size >= maxDestinations) break;
      pushDest(item.destination);
    }
  }

  const matchedDestinations = Array.from(chosenMap.values());
  const matchedSlugs = matchedDestinations.map((d) => d.slug);
  const matchedSlugSet = new Set(matchedSlugs);
  const matchedRegionSet = new Set(matchedDestinations.map((d) => d.region.toLowerCase()));

  // 4. Select relevant verified businesses (never include unverified businesses)
  const verifiedBusinesses = opts.businesses
    .map((b) => ({ raw: b, grounded: toGroundedBusinessRecord(b) }))
    .filter((x): x is { raw: Business; grounded: GroundedBusinessRecord } => x.grounded !== null);

  const selectedBusinesses: GroundedBusinessRecord[] = [];
  const seenBizNames = new Set<string>();
  const addBiz = (entry: GroundedBusinessRecord) => {
    const key = `${entry.destinationSlug}::${entry.name}`;
    if (seenBizNames.has(key) || selectedBusinesses.length >= maxBusinesses) return;
    seenBizNames.add(key);
    selectedBusinesses.push(entry);
  };

  // Priority A: Exact destinationSlug match OR direct business name mention
  for (const { grounded } of verifiedBusinesses) {
    if (
      matchedSlugSet.has(grounded.destinationSlug) ||
      (queryLower && grounded.name.length >= 4 && queryLower.includes(grounded.name.toLowerCase()))
    ) {
      addBiz(grounded);
    }
  }

  // Priority B: Category + region match if query asks for hotel/guide/restaurant/transport/trekking
  const asksBusinessCategory =
    /\b(hotel|lodge|guesthouse|stay|homestay|restaurant|food|eat|guide|agency|trekking|jeep|transport|bus|flight|hire|tour)\b/i.test(
      queryLower
    );
  if (selectedBusinesses.length < maxBusinesses && asksBusinessCategory) {
    for (const { grounded } of verifiedBusinesses) {
      if (matchedRegionSet.size === 0 || matchedRegionSet.has(grounded.region.toLowerCase())) {
        addBiz(grounded);
      }
    }
  }

  // 5. Select relevant active reports ('open' | 'verified')
  const activeReports = opts.reports
    .map((r) => toGroundedReportRecord(r))
    .filter((r): r is GroundedReportRecord => r !== null)
    .sort((a, b) => {
      const aVerified = a.status === 'verified' ? 1 : 0;
      const bVerified = b.status === 'verified' ? 1 : 0;
      return bVerified - aVerified;
    });

  const selectedReports: GroundedReportRecord[] = [];
  const seenReports = new Set<string>();
  const addReport = (rep: GroundedReportRecord) => {
    const key = `${rep.targetSlug}::${rep.locationName}`;
    if (seenReports.has(key) || selectedReports.length >= maxReports) return;
    seenReports.add(key);
    selectedReports.push(rep);
  };

  for (const rep of activeReports) {
    if (
      matchedSlugSet.has(rep.targetSlug) ||
      (queryLower && rep.locationName.length >= 4 && queryLower.includes(rep.locationName.toLowerCase()))
    ) {
      addReport(rep);
    }
  }

  // Include top verified active reports if user mentions road/safety/condition/flight/weather
  if (
    selectedReports.length < maxReports &&
    /\b(road|highway|flight|trail|closure|closed|safe|safety|weather|condition|status|warning|delay)\b/i.test(
      queryLower
    )
  ) {
    for (const rep of activeReports) {
      addReport(rep);
    }
  }

  return {
    destinations: matchedDestinations.map(toGroundedDestinationRecord),
    businesses: selectedBusinesses,
    reports: selectedReports,
    matchedSlugs,
  };
}
