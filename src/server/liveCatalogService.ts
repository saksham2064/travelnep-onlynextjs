import {
  compareStringsDeterministic,
  SEED_BUSINESSES,
  SEED_DESTINATIONS,
  SEED_REPORTS,
} from '../data/nepalData.ts';
import { mergeDestinationRecord, normalizeSlugInput } from '../lib/destinationPersistence.ts';
import type {
  CatalogSourceState,
  LiveCatalogStatus,
} from '../lib/aiGrounding.ts';
import { getFirebaseProjectMeta } from './creditService.ts';
import type {
  Business,
  BusinessCategory,
  BusinessPriceRange,
  ConditionReport,
  Destination,
  ReportCategory,
  ReportConfidence,
  ReportStatus,
} from '../types/index.ts';

interface FirestoreRestValue {
  nullValue?: null;
  booleanValue?: boolean;
  integerValue?: string;
  doubleValue?: number;
  timestampValue?: string;
  stringValue?: string;
  bytesValue?: string;
  referenceValue?: string;
  geoPointValue?: { latitude?: number; longitude?: number };
  arrayValue?: { values?: FirestoreRestValue[] };
  mapValue?: { fields?: Record<string, FirestoreRestValue> };
}

interface FirestoreRestDocument {
  name?: string;
  fields?: Record<string, FirestoreRestValue>;
  createTime?: string;
  updateTime?: string;
}

export interface LiveCatalogSnapshot {
  destinations: Destination[];
  businesses: Business[];
  reports: ConditionReport[];
  status: LiveCatalogStatus;
}

export interface LiveCatalogDeps {
  fetchImpl?: typeof fetch;
  bypassCache?: boolean;
  nowMs?: () => number;
  timeoutMs?: number;
}

const DEFAULT_CACHE_TTL_MS = 15_000;
const DEFAULT_TIMEOUT_MS = 3500;

let cachedSnapshot: LiveCatalogSnapshot | null = null;
let cachedExpiresAtMs = 0;

export function __clearLiveCatalogCacheForTest(): void {
  cachedSnapshot = null;
  cachedExpiresAtMs = 0;
}

export function parseFirestoreRestValue(val?: FirestoreRestValue): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('nullValue' in val) return null;
  if (typeof val.booleanValue === 'boolean') return val.booleanValue;
  if (typeof val.stringValue === 'string') return val.stringValue;
  if (typeof val.timestampValue === 'string') return val.timestampValue;
  if (typeof val.referenceValue === 'string') return val.referenceValue;
  if (typeof val.bytesValue === 'string') return val.bytesValue;
  if (typeof val.integerValue === 'string') {
    const num = Number(val.integerValue);
    return Number.isFinite(num) ? num : 0;
  }
  if (typeof val.doubleValue === 'number') {
    return Number.isFinite(val.doubleValue) ? val.doubleValue : 0;
  }
  if (val.geoPointValue && typeof val.geoPointValue === 'object') {
    return {
      lat: Number(val.geoPointValue.latitude) || 0,
      lng: Number(val.geoPointValue.longitude) || 0,
    };
  }
  if (val.arrayValue && typeof val.arrayValue === 'object') {
    const items = Array.isArray(val.arrayValue.values) ? val.arrayValue.values : [];
    return items.map((item) => parseFirestoreRestValue(item)).filter((v) => v !== undefined);
  }
  if (val.mapValue && typeof val.mapValue === 'object') {
    const out: Record<string, unknown> = {};
    const fields = val.mapValue.fields ?? {};
    for (const [k, v] of Object.entries(fields)) {
      const parsed = parseFirestoreRestValue(v);
      if (parsed !== undefined) out[k] = parsed;
    }
    return out;
  }
  return undefined;
}

export function parseFirestoreDocumentFields(
  doc: FirestoreRestDocument
): { id: string; data: Record<string, unknown> } | null {
  if (!doc || !doc.fields || typeof doc.fields !== 'object') return null;
  const docName = typeof doc.name === 'string' ? doc.name : '';
  const rawId = docName ? decodeURIComponent(docName.split('/').pop() || '') : '';
  const data: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(doc.fields)) {
    const parsed = parseFirestoreRestValue(val);
    if (parsed !== undefined) {
      data[key] = parsed;
    }
  }
  return { id: rawId, data };
}

function asStringArray(val: unknown): string[] | undefined {
  if (!Array.isArray(val)) return undefined;
  return val.filter((x): x is string => typeof x === 'string');
}

function asFiniteNumber(val: unknown): number | undefined {
  return typeof val === 'number' && Number.isFinite(val) ? val : undefined;
}

function parseDestinationFromFirestore(
  id: string,
  data: Record<string, unknown>
): (Partial<Destination> & { slug: string }) | null {
  const rawSlug = typeof data.slug === 'string' && data.slug.trim() ? data.slug : id;
  const slug = normalizeSlugInput(rawSlug, typeof data.name === 'string' ? data.name : '');
  if (!slug || !/^[a-z0-9-]{2,120}$/.test(slug)) {
    return null;
  }

  const out: Partial<Destination> & { slug: string } = { slug };
  const stringKeys = [
    'name',
    'region',
    'category',
    'climate',
    'shortDescription',
    'description',
    'imageUrl',
    'imagePublicId',
    'imageSource',
    'visitDurationLabel',
    'difficulty',
    'howToReach',
    'travelRequirements',
    'entryFeeNote',
    'sourceName',
    'lastVerifiedAt',
    'district',
    'municipality',
    'tagline',
    'detailedIntroduction',
    'whatMakesItSpecial',
    'whyTravelersVisit',
    'landscapeGeography',
    'culturalSignificance',
    'suggestedRoute',
  ] as const;

  for (const key of stringKeys) {
    if (typeof data[key] === 'string') {
      (out as Record<string, unknown>)[key] = data[key];
    }
  }

  if (typeof data.province === 'string' && data.province.trim()) {
    out.province = data.province as Destination['province'];
  }
  if (
    data.budgetTier === 'budget' ||
    data.budgetTier === 'mid-range' ||
    data.budgetTier === 'luxury'
  ) {
    out.budgetTier = data.budgetTier;
  }
  if (
    data.verificationStatus === 'baseline_survey' ||
    data.verificationStatus === 'partially_verified' ||
    data.verificationStatus === 'needs_field_verification' ||
    data.verificationStatus === 'verified'
  ) {
    out.verificationStatus = data.verificationStatus;
  }

  const numKeys = [
    'lat',
    'lng',
    'elevationM',
    'minDailyNpr',
    'maxDailyNpr',
    'recommendedDays',
    'rating',
    'popularityScore',
  ] as const;
  for (const key of numKeys) {
    const n = asFiniteNumber(data[key]);
    if (n !== undefined) {
      (out as Record<string, unknown>)[key] = n;
    }
  }
  if (typeof data.featured === 'boolean') {
    out.featured = data.featured;
  }

  const arrayKeys = [
    'bestMonths',
    'tags',
    'thingsToDo',
    'nearbySlugs',
    'alternateNames',
    'highlights',
    'attractions',
    'nearbyAttractions',
    'activities',
    'photographySpots',
    'viewpoints',
    'adventureActivities',
    'culturalExperiences',
    'localFood',
    'wildlifeNature',
    'familyActivities',
    'recommendedCombinations',
    'sources',
  ] as const;
  for (const key of arrayKeys) {
    const arr = asStringArray(data[key]);
    if (arr !== undefined) {
      (out as Record<string, unknown>)[key] = arr;
    }
  }

  if (data.budgetBreakdown && typeof data.budgetBreakdown === 'object' && !Array.isArray(data.budgetBreakdown)) {
    out.budgetBreakdown = data.budgetBreakdown as Destination['budgetBreakdown'];
  }
  if (data.accessInfo && typeof data.accessInfo === 'object' && !Array.isArray(data.accessInfo)) {
    out.accessInfo = data.accessInfo as Destination['accessInfo'];
  }
  if (data.practicalGuide && typeof data.practicalGuide === 'object' && !Array.isArray(data.practicalGuide)) {
    out.practicalGuide = data.practicalGuide as Destination['practicalGuide'];
  }
  if (data.updatedAt !== undefined) {
    out.updatedAt = data.updatedAt;
  }

  return out;
}

const VALID_BUSINESS_CATEGORIES = new Set<BusinessCategory>([
  'Hotel',
  'Restaurant',
  'Trekking Agency',
  'Guide',
  'Transport',
]);
const VALID_PRICE_RANGES = new Set<BusinessPriceRange>(['budget', 'mid-range', 'premium']);

function parseBusinessFromFirestore(
  id: string,
  data: Record<string, unknown>
): Business | null {
  const docId = id || (typeof data.id === 'string' ? data.id : '');
  const name = typeof data.name === 'string' ? data.name.trim() : '';
  const destinationSlug =
    typeof data.destinationSlug === 'string' ? data.destinationSlug.trim().toLowerCase() : '';
  if (!docId || !name || !destinationSlug) return null;

  // Enforce public verified-only defense-in-depth
  if (data.isVerified !== true || data.verificationStatus !== 'verified') {
    return null;
  }

  const category: BusinessCategory = VALID_BUSINESS_CATEGORIES.has(data.category as BusinessCategory)
    ? (data.category as BusinessCategory)
    : 'Hotel';
  const priceRange: BusinessPriceRange = VALID_PRICE_RANGES.has(data.priceRange as BusinessPriceRange)
    ? (data.priceRange as BusinessPriceRange)
    : 'mid-range';

  const minPriceNpr = Math.max(0, Math.round(asFiniteNumber(data.minPriceNpr) ?? 0));
  const maxPriceNpr = Math.max(
    minPriceNpr,
    Math.round(asFiniteNumber(data.maxPriceNpr) ?? minPriceNpr)
  );

  return {
    id: docId,
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : '',
    name,
    category,
    region: typeof data.region === 'string' ? data.region : 'Bagmati',
    destinationSlug,
    description: typeof data.description === 'string' ? data.description : '',
    priceRange,
    minPriceNpr,
    maxPriceNpr,
    contactPhone: typeof data.contactPhone === 'string' ? data.contactPhone : '',
    whatsapp: typeof data.whatsapp === 'string' ? data.whatsapp : '',
    bookingUrl: typeof data.bookingUrl === 'string' ? data.bookingUrl : '',
    bookingInstructions:
      typeof data.bookingInstructions === 'string' ? data.bookingInstructions : '',
    openingHours: typeof data.openingHours === 'string' ? data.openingHours : '',
    facilities: asStringArray(data.facilities) ?? [],
    services: asStringArray(data.services) ?? [],
    lat: asFiniteNumber(data.lat) ?? 27.7172,
    lng: asFiniteNumber(data.lng) ?? 85.324,
    imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl : '',
    imagePublicId: typeof data.imagePublicId === 'string' ? data.imagePublicId : undefined,
    availabilityNote: typeof data.availabilityNote === 'string' ? data.availabilityNote : '',
    verificationStatus: 'verified',
    isVerified: true,
    rating: asFiniteNumber(data.rating),
    reviewCount: asFiniteNumber(data.reviewCount),
    viewCount: asFiniteNumber(data.viewCount) ?? 0,
    enquiryCount: asFiniteNumber(data.enquiryCount) ?? 0,
    updatedAt: data.updatedAt,
  };
}

const VALID_REPORT_CATEGORIES = new Set<ReportCategory>([
  'closed_destination',
  'incorrect_price',
  'road_blockage',
  'unsafe_conditions',
  'wrong_location',
  'incorrect_business',
  'outdated_info',
  'other',
]);
const VALID_REPORT_CONFIDENCE = new Set<ReportConfidence>([
  'unverified',
  'community',
  'verified_official',
]);

function parseReportFromFirestore(
  id: string,
  data: Record<string, unknown>
): ConditionReport | null {
  const status = data.status;
  if (status !== 'open' && status !== 'verified') {
    return null;
  }
  const docId = id || (typeof data.id === 'string' ? data.id : '');
  const description = typeof data.description === 'string' ? data.description.trim() : '';
  if (!docId || !description) return null;

  const category: ReportCategory = VALID_REPORT_CATEGORIES.has(data.category as ReportCategory)
    ? (data.category as ReportCategory)
    : 'other';
  const confidence: ReportConfidence = VALID_REPORT_CONFIDENCE.has(
    data.confidence as ReportConfidence
  )
    ? (data.confidence as ReportConfidence)
    : 'unverified';
  const reporterType =
    data.reporterType === 'admin' || data.reporterType === 'business'
      ? data.reporterType
      : 'tourist';

  return {
    id: docId,
    reporterId: typeof data.reporterId === 'string' ? data.reporterId : '',
    reporterType,
    category,
    targetSlug: typeof data.targetSlug === 'string' ? data.targetSlug.trim().toLowerCase() : '',
    locationName: typeof data.locationName === 'string' ? data.locationName : 'Nepal route',
    description,
    status: status as ReportStatus,
    confidence,
    adminNotes: typeof data.adminNotes === 'string' ? data.adminNotes : '',
    expiresAt: typeof data.expiresAt === 'string' ? data.expiresAt : undefined,
    updatedAt: data.updatedAt,
  };
}

async function runPublicFirestoreQuery(
  runQueryUrl: string,
  structuredQuery: Record<string, unknown>,
  fetchImpl: typeof fetch,
  timeoutMs: number
): Promise<{ status: CatalogSourceState; docs: FirestoreRestDocument[] }> {
  try {
    const res = await fetchImpl(runQueryUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ structuredQuery }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      console.warn(`[liveCatalogService] Firestore query failed (${res.status}): ${detail.slice(0, 140)}`);
      return { status: 'fallback_error', docs: [] };
    }
    const rows = (await res.json()) as Array<{ document?: FirestoreRestDocument }>;
    if (!Array.isArray(rows)) {
      return { status: 'fallback_error', docs: [] };
    }
    const docs = rows
      .map((r) => r?.document)
      .filter((d): d is FirestoreRestDocument => Boolean(d && d.fields));
    return { status: 'live', docs };
  } catch (err) {
    console.warn(
      '[liveCatalogService] Firestore query error:',
      err instanceof Error ? err.message : 'Network error'
    );
    return { status: 'fallback_error', docs: [] };
  }
}

function buildBaselineSnapshot(
  now: number,
  destStatus: CatalogSourceState,
  bizStatus: CatalogSourceState,
  repStatus: CatalogSourceState
): LiveCatalogSnapshot {
  return {
    destinations: [...SEED_DESTINATIONS],
    businesses: SEED_BUSINESSES.filter(
      (b) => b.isVerified === true && b.verificationStatus === 'verified'
    ),
    reports: SEED_REPORTS.filter((r) => r.status === 'open' || r.status === 'verified'),
    status: {
      destinations: destStatus,
      businesses: bizStatus,
      reports: repStatus,
      isAllLive: false,
      anyLive: destStatus === 'live' || bizStatus === 'live' || repStatus === 'live',
      loadedAt: now,
    },
  };
}

/**
 * Loads live Firestore destination, verified business, and active report records server-side
 * over Firestore REST using public read rules (no Firebase Admin IAM required on Spark tier),
 * deep-merging live documents over the static seed baseline and tracking honest data provenance.
 */
export async function loadLiveCatalog(deps: LiveCatalogDeps = {}): Promise<LiveCatalogSnapshot> {
  const nowFn = deps.nowMs ?? (() => Date.now());
  const now = nowFn();
  const useCache = !deps.bypassCache && !deps.fetchImpl;
  if (useCache && cachedSnapshot && now < cachedExpiresAtMs) {
    return cachedSnapshot;
  }

  const meta = getFirebaseProjectMeta();
  if (!meta.projectId) {
    return buildBaselineSnapshot(now, 'unavailable', 'unavailable', 'unavailable');
  }

  const fetchImpl = deps.fetchImpl ?? fetch;
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const dbEnc = encodeURIComponent(meta.databaseId || '(default)');
  const apiKeySuffix = meta.apiKey ? `?key=${encodeURIComponent(meta.apiKey)}` : '';
  const runQueryUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(meta.projectId)}/databases/${dbEnc}/documents:runQuery${apiKeySuffix}`;

  const [destResult, bizResult, repResult] = await Promise.all([
    runPublicFirestoreQuery(
      runQueryUrl,
      {
        from: [{ collectionId: 'destinations' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'budgetTier' },
            op: 'IN',
            value: {
              arrayValue: {
                values: [
                  { stringValue: 'budget' },
                  { stringValue: 'mid-range' },
                  { stringValue: 'luxury' },
                ],
              },
            },
          },
        },
        limit: 200,
      },
      fetchImpl,
      timeoutMs
    ),
    runPublicFirestoreQuery(
      runQueryUrl,
      {
        from: [{ collectionId: 'businesses' }],
        where: {
          compositeFilter: {
            op: 'AND',
            filters: [
              {
                fieldFilter: {
                  field: { fieldPath: 'isVerified' },
                  op: 'EQUAL',
                  value: { booleanValue: true },
                },
              },
              {
                fieldFilter: {
                  field: { fieldPath: 'verificationStatus' },
                  op: 'EQUAL',
                  value: { stringValue: 'verified' },
                },
              },
            ],
          },
        },
        limit: 100,
      },
      fetchImpl,
      timeoutMs
    ),
    runPublicFirestoreQuery(
      runQueryUrl,
      {
        from: [{ collectionId: 'reports' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'status' },
            op: 'IN',
            value: {
              arrayValue: {
                values: [{ stringValue: 'open' }, { stringValue: 'verified' }],
              },
            },
          },
        },
        limit: 60,
      },
      fetchImpl,
      timeoutMs
    ),
  ]);

  // Merge destinations (live Firestore overrides seed baseline cleanly)
  const destMap = new Map<string, Destination>();
  for (const d of SEED_DESTINATIONS) {
    destMap.set(d.slug, d);
  }
  for (const rawDoc of destResult.docs) {
    const parsedDoc = parseFirestoreDocumentFields(rawDoc);
    if (!parsedDoc) continue;
    const fsDest = parseDestinationFromFirestore(parsedDoc.id, parsedDoc.data);
    if (!fsDest) continue;
    const seedBase = destMap.get(fsDest.slug);
    if (!seedBase && (!fsDest.name || fsDest.name.trim().length < 2)) {
      continue;
    }
    destMap.set(fsDest.slug, mergeDestinationRecord(seedBase, fsDest));
  }
  const destinations = Array.from(destMap.values()).sort(
    (a, b) =>
      Number(b.featured) - Number(a.featured) ||
      b.popularityScore - a.popularityScore ||
      compareStringsDeterministic(a.name, b.name)
  );

  // Merge verified businesses
  const bizMap = new Map<string, Business>();
  for (const b of SEED_BUSINESSES) {
    if (b.isVerified === true && b.verificationStatus === 'verified') {
      bizMap.set(b.id, b);
    }
  }
  for (const rawDoc of bizResult.docs) {
    const parsedDoc = parseFirestoreDocumentFields(rawDoc);
    if (!parsedDoc) continue;
    const fsBiz = parseBusinessFromFirestore(parsedDoc.id, parsedDoc.data);
    if (!fsBiz) continue;
    bizMap.set(fsBiz.id, fsBiz);
  }
  const businesses = Array.from(bizMap.values()).filter(
    (b) => b.isVerified === true && b.verificationStatus === 'verified'
  );

  // Merge active reports
  const repMap = new Map<string, ConditionReport>();
  for (const r of SEED_REPORTS) {
    if (r.status === 'open' || r.status === 'verified') {
      repMap.set(r.id, r);
    }
  }
  for (const rawDoc of repResult.docs) {
    const parsedDoc = parseFirestoreDocumentFields(rawDoc);
    if (!parsedDoc) continue;
    const fsRep = parseReportFromFirestore(parsedDoc.id, parsedDoc.data);
    if (!fsRep) continue;
    repMap.set(fsRep.id, fsRep);
  }
  const reports = Array.from(repMap.values()).filter(
    (r) => r.status === 'open' || r.status === 'verified'
  );

  const status: LiveCatalogStatus = {
    destinations: destResult.status,
    businesses: bizResult.status,
    reports: repResult.status,
    isAllLive:
      destResult.status === 'live' &&
      bizResult.status === 'live' &&
      repResult.status === 'live',
    anyLive:
      destResult.status === 'live' ||
      bizResult.status === 'live' ||
      repResult.status === 'live',
    loadedAt: now,
  };

  const snapshot: LiveCatalogSnapshot = {
    destinations,
    businesses,
    reports,
    status,
  };

  if (useCache && status.isAllLive) {
    cachedSnapshot = snapshot;
    cachedExpiresAtMs = now + DEFAULT_CACHE_TTL_MS;
  }

  return snapshot;
}
