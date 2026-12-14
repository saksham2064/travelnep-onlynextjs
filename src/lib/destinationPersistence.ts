import { PROVINCE_TO_REGION } from '../data/destinationHelpers.ts';
import { safeImageUrl } from '../data/nepalData.ts';
import type {
  BudgetTier,
  Destination,
  DestinationAccessInfo,
  DestinationBudgetBreakdown,
  DestinationPracticalGuide,
  DestinationVerificationStatus,
  NepalProvince,
} from '../types/index.ts';

export const NEPAL_PROVINCES: readonly NepalProvince[] = [
  'Koshi Province',
  'Madhesh Province',
  'Bagmati Province',
  'Gandaki Province',
  'Lumbini Province',
  'Karnali Province',
  'Sudurpashchim Province',
] as const;

export const REGION_TO_PROVINCE: Record<string, NepalProvince> = {
  Koshi: 'Koshi Province',
  Madhesh: 'Madhesh Province',
  Bagmati: 'Bagmati Province',
  Gandaki: 'Gandaki Province',
  Lumbini: 'Lumbini Province',
  Karnali: 'Karnali Province',
  Sudurpashchim: 'Sudurpashchim Province',
};

export const DESTINATION_VERIFICATION_OPTIONS: ReadonlyArray<{
  value: DestinationVerificationStatus;
  label: string;
}> = [
  { value: 'baseline_survey', label: 'Curated editorial baseline' },
  { value: 'partially_verified', label: 'Partially field-verified' },
  { value: 'needs_field_verification', label: 'Needs on-site confirmation' },
  { value: 'verified', label: 'Field-verified guide' },
];

const VALID_PROVINCE_SET = new Set<string>(NEPAL_PROVINCES);
const VALID_BUDGET_TIERS = new Set<BudgetTier>(['budget', 'mid-range', 'luxury']);
const VALID_VERIFICATION_STATUSES = new Set<DestinationVerificationStatus>([
  'baseline_survey',
  'partially_verified',
  'needs_field_verification',
  'verified',
]);

export function normalizeSlugInput(raw: string, fallbackName = ''): string {
  const source = (raw || '').trim() || (fallbackName || '').trim();
  return source
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

export function cleanStringList(
  items: readonly string[] | undefined | null,
  maxItems = 20,
  maxItemLen = 160
): string[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim().slice(0, maxItemLen);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function cleanSlugList(
  items: readonly string[] | undefined | null,
  maxItems = 10
): string[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    if (typeof raw !== 'string') continue;
    const cleaned = raw.trim().toLowerCase();
    if (!/^[a-z0-9-]{2,120}$/.test(cleaned) || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function clampFloat(val: unknown, fallback: number, min: number, max: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Number(num.toFixed(4))));
}

function boundStr(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback.slice(0, maxLen);
  return val.trim().slice(0, maxLen);
}

export function resolveProvinceAndRegion(
  provinceInput?: string,
  regionInput?: string
): { province: NepalProvince | ''; region: string } {
  const trimmedProv = (provinceInput || '').trim();
  const trimmedRegion = (regionInput || '').trim();

  if (VALID_PROVINCE_SET.has(trimmedProv)) {
    const prov = trimmedProv as NepalProvince;
    return {
      province: prov,
      region: (trimmedRegion || PROVINCE_TO_REGION[prov]).slice(0, 80),
    };
  }

  const inferredProv = REGION_TO_PROVINCE[trimmedRegion];
  if (inferredProv) {
    return {
      province: inferredProv,
      region: trimmedRegion.slice(0, 80),
    };
  }

  return {
    province: '',
    region: trimmedRegion.slice(0, 80),
  };
}

function hasPopulatedObjectValue(obj: Record<string, unknown> | undefined): boolean {
  if (!obj) return false;
  for (const val of Object.values(obj)) {
    if (typeof val === 'string' && val.trim().length > 0) return true;
    if (Array.isArray(val) && val.some((item) => typeof item === 'string' && item.trim().length > 0)) {
      return true;
    }
  }
  return false;
}

function sanitizeBudgetBreakdown(
  input: Partial<DestinationBudgetBreakdown> | undefined,
  fallback?: DestinationBudgetBreakdown
): DestinationBudgetBreakdown | undefined {
  if (!fallback && !hasPopulatedObjectValue(input as Record<string, unknown> | undefined)) {
    return undefined;
  }
  const merged = input ? { ...fallback, ...input } : fallback;
  if (!merged) return undefined;
  return {
    budgetNprRange: boundStr(merged.budgetNprRange, 200),
    midRangeNprRange: boundStr(merged.midRangeNprRange, 200),
    premiumNprRange: boundStr(merged.premiumNprRange, 200),
    accommodationEstimate: boundStr(merged.accommodationEstimate, 600),
    foodEstimate: boundStr(merged.foodEstimate, 600),
    transportEstimate: boundStr(merged.transportEstimate, 600),
    guidePermitEstimate: boundStr(merged.guidePermitEstimate, 600),
    activityEstimate: boundStr(merged.activityEstimate, 600),
    estimationBasis: boundStr(merged.estimationBasis, 600),
  };
}

function sanitizeAccessInfo(
  input: Partial<DestinationAccessInfo> | undefined,
  fallback: DestinationAccessInfo | undefined,
  howToReachFallback: string
): DestinationAccessInfo | undefined {
  if (!fallback && !hasPopulatedObjectValue(input as Record<string, unknown> | undefined)) {
    return undefined;
  }
  const merged = input ? { ...fallback, ...input } : fallback;
  if (!merged) return undefined;
  return {
    fromKathmandu: boundStr(merged.fromKathmandu, 1000) || boundStr(howToReachFallback, 1000),
    nearestHub: boundStr(merged.nearestHub, 160),
    accessModes: cleanStringList(merged.accessModes, 10, 160),
    approxTravelTime: boundStr(merged.approxTravelTime, 240),
    transportLimitations: boundStr(merged.transportLimitations, 600),
    seasonalDisruptions: boundStr(merged.seasonalDisruptions, 600),
    seasonalAvailability: boundStr(merged.seasonalAvailability, 400),
    weatherNotes: boundStr(merged.weatherNotes, 600),
  };
}

function sanitizePracticalGuide(
  input: Partial<DestinationPracticalGuide> | undefined,
  fallback: DestinationPracticalGuide | undefined,
  travelReqFallback: string
): DestinationPracticalGuide | undefined {
  if (!fallback && !hasPopulatedObjectValue(input as Record<string, unknown> | undefined)) {
    return undefined;
  }
  const merged = input ? { ...fallback, ...input } : fallback;
  if (!merged) return undefined;
  return {
    accommodation: boundStr(merged.accommodation, 600),
    food: boundStr(merged.food, 600),
    drinkingWater: boundStr(merged.drinkingWater, 600),
    internetMobile: boundStr(merged.internetMobile, 600),
    electricity: boundStr(merged.electricity, 600),
    medicalFacilities: boundStr(merged.medicalFacilities, 600),
    atmCash: boundStr(merged.atmCash, 600),
    accessibility: boundStr(merged.accessibility, 600),
    localTransport: boundStr(merged.localTransport, 600),
    safety: boundStr(merged.safety, 600),
    altitudeConsiderations: boundStr(merged.altitudeConsiderations, 600),
    requiredPermits: boundStr(merged.requiredPermits, 1000) || boundStr(travelReqFallback, 1000),
    guideRequirements: boundStr(merged.guideRequirements, 600),
    culturalEtiquette: boundStr(merged.culturalEtiquette, 600),
    environmentalResponsibility: boundStr(merged.environmentalResponsibility, 600),
  };
}

export function validateDestinationInput(dest: Partial<Destination>): string | null {
  const slug = normalizeSlugInput(dest.slug || '', dest.name || '');
  if (!/^[a-z0-9-]{2,120}$/.test(slug)) {
    return 'Slug must be 2–120 lowercase letters, numbers, or hyphens.';
  }
  const name = (dest.name || '').trim();
  if (name.length < 2 || name.length > 140) {
    return 'Destination name must be 2–140 characters.';
  }
  const { region } = resolveProvinceAndRegion(dest.province, dest.region);
  if (region.length < 2) {
    return 'Province or region is required (at least 2 characters).';
  }
  if ((dest.category || '').trim().length < 2) {
    return 'Category is required (at least 2 characters).';
  }
  if ((dest.climate || '').trim().length < 2) {
    return 'Climate is required (at least 2 characters).';
  }
  if ((dest.shortDescription || '').trim().length < 2) {
    return 'Short summary must be at least 2 characters.';
  }
  if ((dest.description || '').trim().length < 10) {
    return 'Full description must be at least 10 characters.';
  }
  const lat = Number(dest.lat);
  const lng = Number(dest.lng);
  if (!Number.isFinite(lat) || lat < 26 || lat > 31 || !Number.isFinite(lng) || lng < 80 || lng > 89) {
    return 'Coordinates must stay inside Nepal (lat 26–31, lng 80–89).';
  }
  const elev = Number(dest.elevationM);
  if (!Number.isFinite(elev) || elev < 50 || elev > 8850) {
    return 'Elevation must be between 50 m and 8,850 m.';
  }
  const minNpr = Number(dest.minDailyNpr ?? 0);
  const maxNpr = Number(dest.maxDailyNpr ?? 0);
  if (Number.isFinite(minNpr) && Number.isFinite(maxNpr) && maxNpr < minNpr) {
    return 'Max daily NPR must be greater than or equal to Min daily NPR.';
  }
  const rawImg = (dest.imageUrl || '').trim();
  if (rawImg && !safeImageUrl(rawImg)) {
    return 'Image URL must be an https://, http://, or /images/... path.';
  }
  return null;
}

/**
 * Serializes a Destination into a Firestore-valid payload matching `firestore.rules` `isValidDestination`.
 * Preserves existing rich fields from `existingDoc` when they are omitted (`undefined`) on `dest`.
 */
export function serializeDestinationForFirestore(
  dest: Destination,
  existingDoc?: Destination | null,
  updatedAtValue?: unknown
): Record<string, unknown> {
  const merged: Destination = existingDoc ? { ...existingDoc, ...dest } : { ...dest };
  const cleanSlug = normalizeSlugInput(merged.slug, merged.name);
  const { province, region } = resolveProvinceAndRegion(merged.province, merged.region);

  const minDailyNpr = clampInt(merged.minDailyNpr, 2500, 0, 500000);
  const maxDailyNpr = clampInt(merged.maxDailyNpr, minDailyNpr, minDailyNpr, 1000000);
  const howToReach = boundStr(merged.howToReach, 1000);
  const travelRequirements = boundStr(merged.travelRequirements, 1000);
  const rawImageUrl = boundStr(merged.imageUrl, 1000);
  const imageUrl = rawImageUrl ? safeImageUrl(rawImageUrl) ?? '' : '';
  const sourceName = boundStr(merged.sourceName, 160, 'Nepal Companion Editorial') || 'Nepal Companion Editorial';
  const lastVerifiedAt =
    boundStr(merged.lastVerifiedAt, 40) || new Date().toISOString().slice(0, 10);

  const payload: Record<string, unknown> = {
    slug: cleanSlug,
    name: boundStr(merged.name, 140),
    region: region || 'Gandaki',
    category: boundStr(merged.category, 60, 'Mountains') || 'Mountains',
    climate: boundStr(merged.climate, 60, 'Temperate') || 'Temperate',
    shortDescription: boundStr(merged.shortDescription, 360),
    description: boundStr(merged.description, 4000),
    imageUrl,
    lat: clampFloat(merged.lat, 28.2096, 26, 31),
    lng: clampFloat(merged.lng, 83.9856, 80, 89),
    elevationM: clampInt(merged.elevationM, 1400, 50, 8850),
    budgetTier: VALID_BUDGET_TIERS.has(merged.budgetTier) ? merged.budgetTier : 'mid-range',
    minDailyNpr,
    maxDailyNpr,
    recommendedDays: clampInt(merged.recommendedDays, 3, 1, 30),
    visitDurationLabel: boundStr(merged.visitDurationLabel, 60, '2–4 days') || '2–4 days',
    difficulty: boundStr(merged.difficulty, 40, 'Moderate') || 'Moderate',
    bestMonths: cleanStringList(merged.bestMonths, 12, 160),
    tags: cleanStringList(merged.tags, 20, 160),
    thingsToDo: cleanStringList(merged.thingsToDo, 20, 160),
    howToReach,
    travelRequirements,
    entryFeeNote: boundStr(merged.entryFeeNote, 600),
    nearbySlugs: cleanSlugList(merged.nearbySlugs, 10),
    rating: clampFloat(merged.rating, 0, 0, 5),
    popularityScore: clampInt(merged.popularityScore, 75, 0, 100),
    featured: Boolean(merged.featured),
    sourceName,
    lastVerifiedAt,
  };

  if (updatedAtValue !== undefined) {
    payload.updatedAt = updatedAtValue;
  }

  if (merged.imagePublicId !== undefined) {
    payload.imagePublicId = boundStr(merged.imagePublicId, 300);
  }
  if (merged.imageSource !== undefined) {
    payload.imageSource = boundStr(merged.imageSource, 200);
  }

  if (province) {
    payload.province = province;
  } else if (merged.province !== undefined) {
    payload.province = '';
  }

  if (merged.district !== undefined) payload.district = boundStr(merged.district, 80);
  if (merged.municipality !== undefined) payload.municipality = boundStr(merged.municipality, 120);
  if (merged.alternateNames !== undefined) {
    payload.alternateNames = cleanStringList(merged.alternateNames, 10, 160);
  }
  if (merged.tagline !== undefined) payload.tagline = boundStr(merged.tagline, 360);
  if (merged.detailedIntroduction !== undefined) {
    payload.detailedIntroduction = boundStr(merged.detailedIntroduction, 4000);
  }
  if (merged.whatMakesItSpecial !== undefined) {
    payload.whatMakesItSpecial = boundStr(merged.whatMakesItSpecial, 1500);
  }
  if (merged.whyTravelersVisit !== undefined) {
    payload.whyTravelersVisit = boundStr(merged.whyTravelersVisit, 1500);
  }
  if (merged.landscapeGeography !== undefined) {
    payload.landscapeGeography = boundStr(merged.landscapeGeography, 1500);
  }
  if (merged.culturalSignificance !== undefined) {
    payload.culturalSignificance = boundStr(merged.culturalSignificance, 1500);
  }

  if (merged.highlights !== undefined) {
    payload.highlights = cleanStringList(merged.highlights, 20, 160);
  }
  if (merged.attractions !== undefined) {
    payload.attractions = cleanStringList(merged.attractions, 20, 160);
  }
  if (merged.nearbyAttractions !== undefined) {
    payload.nearbyAttractions = cleanStringList(merged.nearbyAttractions, 20, 160);
  }
  if (merged.activities !== undefined) {
    payload.activities = cleanStringList(merged.activities, 20, 160);
  }
  if (merged.photographySpots !== undefined) {
    payload.photographySpots = cleanStringList(merged.photographySpots, 20, 160);
  }
  if (merged.viewpoints !== undefined) {
    payload.viewpoints = cleanStringList(merged.viewpoints, 20, 160);
  }
  if (merged.adventureActivities !== undefined) {
    payload.adventureActivities = cleanStringList(merged.adventureActivities, 20, 160);
  }
  if (merged.culturalExperiences !== undefined) {
    payload.culturalExperiences = cleanStringList(merged.culturalExperiences, 20, 160);
  }
  if (merged.localFood !== undefined) {
    payload.localFood = cleanStringList(merged.localFood, 20, 160);
  }
  if (merged.wildlifeNature !== undefined) {
    payload.wildlifeNature = cleanStringList(merged.wildlifeNature, 20, 160);
  }
  if (merged.familyActivities !== undefined) {
    payload.familyActivities = cleanStringList(merged.familyActivities, 20, 160);
  }

  const budgetBreakdown = sanitizeBudgetBreakdown(dest.budgetBreakdown, existingDoc?.budgetBreakdown);
  if (budgetBreakdown) payload.budgetBreakdown = budgetBreakdown;

  const accessInfo = sanitizeAccessInfo(dest.accessInfo, existingDoc?.accessInfo, howToReach);
  if (accessInfo) payload.accessInfo = accessInfo;

  const practicalGuide = sanitizePracticalGuide(
    dest.practicalGuide,
    existingDoc?.practicalGuide,
    travelRequirements
  );
  if (practicalGuide) payload.practicalGuide = practicalGuide;

  if (merged.recommendedCombinations !== undefined) {
    payload.recommendedCombinations = cleanSlugList(merged.recommendedCombinations, 10);
  }
  if (merged.suggestedRoute !== undefined) {
    payload.suggestedRoute = boundStr(merged.suggestedRoute, 1000);
  }
  if (
    merged.verificationStatus !== undefined &&
    VALID_VERIFICATION_STATUSES.has(merged.verificationStatus)
  ) {
    payload.verificationStatus = merged.verificationStatus;
  }
  if (merged.sources !== undefined) {
    payload.sources = cleanStringList(merged.sources, 10, 160);
  }

  return payload;
}

/**
 * Builds a minimal partial patch when updating only selected fields on an already-persisted
 * Firestore destination document (e.g., stamping `lastVerifiedAt` or updating a single section)
 * so unrelated existing fields are never overwritten or cleared.
 */
export function buildPartialDestinationPatch(
  existingDoc: Destination,
  patch: Partial<Destination>,
  updatedAtValue?: unknown
): Record<string, unknown> {
  const candidate: Destination = {
    ...existingDoc,
    ...patch,
    slug: existingDoc.slug,
    accessInfo: patch.accessInfo
      ? { ...(existingDoc.accessInfo ?? {}), ...patch.accessInfo } as DestinationAccessInfo
      : existingDoc.accessInfo,
    practicalGuide: patch.practicalGuide
      ? { ...(existingDoc.practicalGuide ?? {}), ...patch.practicalGuide } as DestinationPracticalGuide
      : existingDoc.practicalGuide,
    budgetBreakdown: patch.budgetBreakdown
      ? { ...(existingDoc.budgetBreakdown ?? {}), ...patch.budgetBreakdown } as DestinationBudgetBreakdown
      : existingDoc.budgetBreakdown,
  };

  const fullSerialized = serializeDestinationForFirestore(candidate, existingDoc, updatedAtValue);
  const partialOut: Record<string, unknown> = {};
  for (const key of Object.keys(patch) as Array<keyof Destination>) {
    if (key === 'slug') continue;
    if (key in fullSerialized) {
      partialOut[key] = fullSerialized[key];
    }
  }
  if (patch.province !== undefined && 'region' in fullSerialized) {
    partialOut.region = fullSerialized.region;
  }
  if (updatedAtValue !== undefined) {
    partialOut.updatedAt = updatedAtValue;
  }
  return partialOut;
}

function sameStringArray(a?: readonly string[], b?: readonly string[]): boolean {
  const aa = a ?? [];
  const bb = b ?? [];
  if (aa.length !== bb.length) return false;
  for (let i = 0; i < aa.length; i++) {
    if (aa[i] !== bb[i]) return false;
  }
  return true;
}

/**
 * Deep-merges a Firestore destination record on top of an optional curated seed record,
 * keeping backward compatibility with legacy/partial Firestore records and ensuring edits
 * to core fields (`description`, `shortDescription`, `thingsToDo`, `sourceName`, `bestMonths`)
 * are not masked by stale duplicate seed fields.
 */
export function mergeDestinationRecord(
  seedBase: Destination | undefined,
  fsDoc: Partial<Destination> & { slug: string }
): Destination {
  if (!seedBase) {
    const { province, region } = resolveProvinceAndRegion(fsDoc.province, fsDoc.region);
    const howToReach = fsDoc.howToReach ?? '';
    const travelRequirements = fsDoc.travelRequirements ?? '';
    const bestMonths = Array.isArray(fsDoc.bestMonths) ? fsDoc.bestMonths : [];
    const thingsToDo = Array.isArray(fsDoc.thingsToDo) ? fsDoc.thingsToDo : [];
    const sourceName = fsDoc.sourceName || 'Nepal Companion Editorial';

    return {
      slug: fsDoc.slug,
      name: fsDoc.name || fsDoc.slug,
      region: region || 'Gandaki',
      province: province || undefined,
      district: fsDoc.district,
      municipality: fsDoc.municipality,
      alternateNames: fsDoc.alternateNames,
      category: fsDoc.category || 'Mountains',
      climate: fsDoc.climate || 'Temperate',
      tagline: fsDoc.tagline || fsDoc.shortDescription || '',
      shortDescription: fsDoc.shortDescription || '',
      description: fsDoc.description || '',
      detailedIntroduction: fsDoc.detailedIntroduction || fsDoc.description || '',
      whatMakesItSpecial: fsDoc.whatMakesItSpecial,
      whyTravelersVisit: fsDoc.whyTravelersVisit,
      landscapeGeography: fsDoc.landscapeGeography,
      culturalSignificance: fsDoc.culturalSignificance,
      imageUrl: fsDoc.imageUrl || '',
      imagePublicId: fsDoc.imagePublicId,
      imageSource: fsDoc.imageSource,
      lat: typeof fsDoc.lat === 'number' ? fsDoc.lat : 28.2096,
      lng: typeof fsDoc.lng === 'number' ? fsDoc.lng : 83.9856,
      elevationM: typeof fsDoc.elevationM === 'number' ? fsDoc.elevationM : 1400,
      budgetTier: fsDoc.budgetTier || 'mid-range',
      minDailyNpr: typeof fsDoc.minDailyNpr === 'number' ? fsDoc.minDailyNpr : 2500,
      maxDailyNpr: typeof fsDoc.maxDailyNpr === 'number' ? fsDoc.maxDailyNpr : 6500,
      recommendedDays: typeof fsDoc.recommendedDays === 'number' ? fsDoc.recommendedDays : 3,
      visitDurationLabel: fsDoc.visitDurationLabel || '2–4 days',
      difficulty: fsDoc.difficulty || 'Moderate',
      bestMonths,
      tags: Array.isArray(fsDoc.tags) ? fsDoc.tags : [],
      thingsToDo,
      highlights: fsDoc.highlights?.length ? fsDoc.highlights : thingsToDo,
      attractions: fsDoc.attractions?.length ? fsDoc.attractions : thingsToDo,
      nearbyAttractions: fsDoc.nearbyAttractions,
      activities: fsDoc.activities?.length ? fsDoc.activities : thingsToDo,
      photographySpots: fsDoc.photographySpots,
      viewpoints: fsDoc.viewpoints,
      adventureActivities: fsDoc.adventureActivities,
      culturalExperiences: fsDoc.culturalExperiences,
      localFood: fsDoc.localFood,
      wildlifeNature: fsDoc.wildlifeNature,
      familyActivities: fsDoc.familyActivities,
      budgetBreakdown: fsDoc.budgetBreakdown,
      accessInfo: sanitizeAccessInfo(fsDoc.accessInfo, undefined, howToReach),
      practicalGuide: sanitizePracticalGuide(fsDoc.practicalGuide, undefined, travelRequirements),
      recommendedCombinations: fsDoc.recommendedCombinations,
      suggestedRoute: fsDoc.suggestedRoute,
      howToReach,
      travelRequirements,
      entryFeeNote: fsDoc.entryFeeNote ?? '',
      nearbySlugs: Array.isArray(fsDoc.nearbySlugs) ? fsDoc.nearbySlugs : [],
      rating: typeof fsDoc.rating === 'number' ? fsDoc.rating : 0,
      popularityScore: typeof fsDoc.popularityScore === 'number' ? fsDoc.popularityScore : 75,
      featured: Boolean(fsDoc.featured),
      verificationStatus: fsDoc.verificationStatus,
      sourceName,
      sources: fsDoc.sources?.length ? fsDoc.sources : [sourceName],
      lastVerifiedAt: fsDoc.lastVerifiedAt || '',
      updatedAt: fsDoc.updatedAt,
    };
  }

  const { province, region } = resolveProvinceAndRegion(
    fsDoc.province ?? seedBase.province,
    fsDoc.region ?? seedBase.region
  );

  const nextDescription = fsDoc.description ?? seedBase.description;
  const detailedWasExplicitlyChanged =
    typeof fsDoc.detailedIntroduction === 'string' &&
    fsDoc.detailedIntroduction.trim().length > 0 &&
    fsDoc.detailedIntroduction !== seedBase.detailedIntroduction;
  const detailedIntroduction = detailedWasExplicitlyChanged
    ? fsDoc.detailedIntroduction
    : nextDescription !== seedBase.description
      ? nextDescription
      : fsDoc.detailedIntroduction || seedBase.detailedIntroduction || nextDescription;

  const nextShortDesc = fsDoc.shortDescription ?? seedBase.shortDescription;
  const taglineWasExplicitlyChanged =
    typeof fsDoc.tagline === 'string' &&
    fsDoc.tagline.trim().length > 0 &&
    fsDoc.tagline !== seedBase.tagline;
  const tagline = taglineWasExplicitlyChanged
    ? fsDoc.tagline
    : nextShortDesc !== seedBase.shortDescription
      ? nextShortDesc
      : fsDoc.tagline || seedBase.tagline || nextShortDesc;

  const nextThings = Array.isArray(fsDoc.thingsToDo) ? fsDoc.thingsToDo : seedBase.thingsToDo;
  const thingsChanged = !sameStringArray(nextThings, seedBase.thingsToDo);

  const highlightsExplicit =
    Array.isArray(fsDoc.highlights) &&
    !sameStringArray(fsDoc.highlights, seedBase.highlights);
  const highlights = highlightsExplicit
    ? fsDoc.highlights
    : thingsChanged
      ? nextThings
      : fsDoc.highlights ?? seedBase.highlights;

  const attractionsExplicit =
    Array.isArray(fsDoc.attractions) &&
    !sameStringArray(fsDoc.attractions, seedBase.attractions);
  const attractions = attractionsExplicit
    ? fsDoc.attractions
    : thingsChanged
      ? nextThings
      : fsDoc.attractions ?? seedBase.attractions;

  const activitiesExplicit =
    Array.isArray(fsDoc.activities) &&
    !sameStringArray(fsDoc.activities, seedBase.activities);
  const activities = activitiesExplicit
    ? fsDoc.activities
    : thingsChanged
      ? nextThings
      : fsDoc.activities ?? seedBase.activities;

  const nextSourceName = fsDoc.sourceName ?? seedBase.sourceName;
  const sourcesExplicit =
    Array.isArray(fsDoc.sources) && !sameStringArray(fsDoc.sources, seedBase.sources);
  const sources = sourcesExplicit
    ? fsDoc.sources
    : nextSourceName !== seedBase.sourceName
      ? [nextSourceName]
      : fsDoc.sources ?? seedBase.sources;

  const nextBestMonths = Array.isArray(fsDoc.bestMonths) ? fsDoc.bestMonths : seedBase.bestMonths;
  const bestMonthsChanged = !sameStringArray(nextBestMonths, seedBase.bestMonths);

  const mergedAccessInfo = sanitizeAccessInfo(
    fsDoc.accessInfo,
    seedBase.accessInfo,
    fsDoc.howToReach ?? seedBase.howToReach
  );
  if (
    mergedAccessInfo &&
    bestMonthsChanged &&
    (!fsDoc.accessInfo?.seasonalAvailability ||
      fsDoc.accessInfo.seasonalAvailability === seedBase.accessInfo?.seasonalAvailability)
  ) {
    mergedAccessInfo.seasonalAvailability =
      nextBestMonths.length >= 9
        ? `Accessible year-round; peak clarity in ${nextBestMonths.slice(0, 4).join(', ')}`
        : nextBestMonths.length > 0
          ? `Prime season: ${nextBestMonths.join(', ')}`
          : mergedAccessInfo.seasonalAvailability;
  }

  return {
    ...seedBase,
    ...fsDoc,
    slug: seedBase.slug,
    region: region || seedBase.region,
    province: province || seedBase.province,
    shortDescription: nextShortDesc,
    tagline,
    description: nextDescription,
    detailedIntroduction,
    bestMonths: nextBestMonths,
    tags: Array.isArray(fsDoc.tags) ? fsDoc.tags : seedBase.tags,
    thingsToDo: nextThings,
    highlights,
    attractions,
    activities,
    nearbySlugs: Array.isArray(fsDoc.nearbySlugs) ? fsDoc.nearbySlugs : seedBase.nearbySlugs,
    sourceName: nextSourceName,
    sources,
    budgetBreakdown: sanitizeBudgetBreakdown(fsDoc.budgetBreakdown, seedBase.budgetBreakdown),
    accessInfo: mergedAccessInfo,
    practicalGuide: sanitizePracticalGuide(
      fsDoc.practicalGuide,
      seedBase.practicalGuide,
      fsDoc.travelRequirements ?? seedBase.travelRequirements
    ),
  };
}
