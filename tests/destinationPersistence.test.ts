import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SEED_DESTINATIONS } from '../src/data/nepalData.ts';
import {
  buildPartialDestinationPatch,
  mergeDestinationRecord,
  normalizeSlugInput,
  resolveProvinceAndRegion,
  serializeDestinationForFirestore,
  validateDestinationInput,
} from '../src/lib/destinationPersistence.ts';
import type { Destination } from '../src/types/index.ts';

const rulesSrc = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf-8');
const blueprintJson = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf-8')
) as {
  entities?: {
    Destination?: {
      required?: string[];
      properties?: Record<string, unknown>;
    };
  };
};

test('serializeDestinationForFirestore preserves all rich destination fields and matches blueprint & rules allowlist', () => {
  const input: Destination = {
    slug: 'Rara-Lake-Test!',
    name: 'Rara Lake Sanctuary',
    province: 'Karnali Province',
    region: 'Karnali',
    district: 'Mugu',
    municipality: 'Chhayanath Rara Municipality',
    alternateNames: ['Mahendra Daha', 'Queen of Lakes'],
    category: 'Mountains',
    climate: 'Alpine',
    tagline: 'Remote alpine mirror ringed by spruce and snow peaks.',
    shortDescription: 'High-altitude lake in western Nepal.',
    description: 'Rara Lake sits at 2,990 meters inside Rara National Park in Mugu district.',
    detailedIntroduction: 'Located in remote Karnali Province, Rara Lake offers clear alpine waters and pine trails.',
    whatMakesItSpecial: 'Largest freshwater lake in Nepal surrounded by pristine subalpine forest.',
    whyTravelersVisit: 'Quiet trails, wildlife spotting, and clear Himalayan reflections.',
    landscapeGeography: 'Tectonic high-altitude basin ringed by Chuchemara Ridge.',
    culturalSignificance: 'Revered across Karnali Khas heritage settlements and seasonal festivals.',
    imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/nepal-companion/destinations/rara.jpg',
    imagePublicId: 'nepal-companion/destinations/rara',
    imageSource: 'Field photography by Nepal Companion team',
    lat: 29.529,
    lng: 82.078,
    elevationM: 2990,
    budgetTier: 'mid-range',
    minDailyNpr: 3500,
    maxDailyNpr: 9000,
    recommendedDays: 5,
    visitDurationLabel: '4–6 days',
    difficulty: 'Moderate',
    bestMonths: ['Apr', 'May', 'Sep', 'Oct', 'Nov'],
    tags: ['lake', 'alpine', 'karnali', 'wildlife'],
    thingsToDo: ['Walk the 14km lakeshore circuit', 'Hike Murma Top viewpoint'],
    highlights: ['Sunrise over Rara Lake', 'Murma Top panorama'],
    attractions: ['Rara National Park', 'Murma Top'],
    nearbyAttractions: ['Sinja Valley', 'Chuchemara Peak'],
    activities: ['Lakeshore trekking', 'Birdwatching'],
    viewpoints: ['Murma Top (3,630m)'],
    photographySpots: ['Wooden jetty at dawn'],
    adventureActivities: ['Multi-day circuit hike'],
    culturalExperiences: ['Khas heritage village walk'],
    localFood: ['Buckwheat dhido', 'Marsya bean curry'],
    wildlifeNature: ['Red panda', 'Danphe pheasant'],
    familyActivities: ['Easy shoreline walk'],
    budgetBreakdown: {
      budgetNprRange: 'NPR 3,500–5,000/day',
      midRangeNprRange: 'NPR 5,500–9,000/day',
      premiumNprRange: 'NPR 12,000+/day',
      accommodationEstimate: 'Simple park lodges NPR 1,500–3,000/night',
      foodEstimate: 'Dal bhat & tea NPR 1,200–2,000/day',
      transportEstimate: 'Talcha flight + jeep transfer',
      guidePermitEstimate: 'Rara National Park entry fee',
      activityEstimate: 'Boat crossing & horse hire optional',
      estimationBasis: 'Based on 2026 field lodging and domestic flight tariffs',
    },
    accessInfo: {
      fromKathmandu: 'Fly Kathmandu -> Nepalgunj -> Talcha Airport, then 2.5h hike or jeep.',
      nearestHub: 'Talcha Airport / Gamgadhi',
      accessModes: ['Domestic flight', 'Mountain jeep', 'Foot trail'],
      approxTravelTime: '1.5 days including connections',
      transportLimitations: 'Morning mountain flights depend on visibility.',
      seasonalDisruptions: 'Winter snow on trails Jan–Feb; monsoon road delays Jul–Aug.',
      seasonalAvailability: 'Best clarity Apr–Jun & Sep–Nov',
      weatherNotes: 'Sub-zero nights possible from November to March.',
    },
    practicalGuide: {
      accommodation: 'Park lodges at Hutu and Murma.',
      food: 'Fresh organic trout, buckwheat, and local beans.',
      drinkingWater: 'Carry filtration or boil water.',
      internetMobile: 'NTC 4G near Gamgadhi and park headquarters.',
      electricity: 'Solar power at homestays.',
      medicalFacilities: 'Basic health post at Gamgadhi.',
      atmCash: 'Withdraw cash in Nepalgunj or Kathmandu beforehand.',
      accessibility: 'Gravel & forest trail; uneven terrain.',
      localTransport: 'Shared jeeps from Gamgadhi.',
      safety: 'Register at national park checkpost.',
      altitudeConsiderations: 'Moderate elevation (2,990m); dress for cold wind.',
      requiredPermits: 'Rara National Park Entry Permit.',
      guideRequirements: 'Recommended for Chuchemara ridge.',
      culturalEtiquette: 'Ask before photographing village shrines.',
      environmentalResponsibility: 'Pack out all plastic waste.',
    },
    recommendedCombinations: ['pokhara', 'kathmandu'],
    suggestedRoute: 'Kathmandu -> Nepalgunj -> Talcha -> Rara (3 nights) -> Sinja',
    howToReach: 'Fly via Nepalgunj to Talcha or drive overland via Surkhet-Jumla road.',
    travelRequirements: 'Rara National Park entry ticket.',
    entryFeeNote: 'NPR 3,000 foreign nationals / NPR 1,500 SAARC / NPR 100 Nepali.',
    nearbySlugs: ['pokhara', 'mustang'],
    rating: 4.9,
    popularityScore: 88,
    featured: true,
    verificationStatus: 'verified',
    sourceName: 'DNPWC & Nepal Companion Field Team',
    sources: ['Department of National Parks', 'Nepal Tourism Board'],
    lastVerifiedAt: '2026-12-12',
  };

  const payload = serializeDestinationForFirestore(input, null, 'SERVER_TIMESTAMP');

  assert.equal(payload.slug, 'rara-lake-test');
  assert.equal(payload.province, 'Karnali Province');
  assert.equal(payload.region, 'Karnali');
  assert.equal(payload.district, 'Mugu');
  assert.equal(payload.verificationStatus, 'verified');
  assert.equal(payload.imageSource, 'Field photography by Nepal Companion team');
  assert.deepEqual(payload.highlights, ['Sunrise over Rara Lake', 'Murma Top panorama']);
  assert.deepEqual(payload.attractions, ['Rara National Park', 'Murma Top']);
  assert.deepEqual(payload.localFood, ['Buckwheat dhido', 'Marsya bean curry']);
  assert.equal((payload.budgetBreakdown as Record<string, unknown>).budgetNprRange, 'NPR 3,500–5,000/day');
  assert.equal((payload.accessInfo as Record<string, unknown>).nearestHub, 'Talcha Airport / Gamgadhi');
  assert.equal((payload.practicalGuide as Record<string, unknown>).atmCash, 'Withdraw cash in Nepalgunj or Kathmandu beforehand.');

  // Ensure every required blueprint key exists and every serialized key is allowed by blueprint + firestore.rules
  const blueprintProps = Object.keys(blueprintJson.entities?.Destination?.properties ?? {});
  const blueprintRequired = blueprintJson.entities?.Destination?.required ?? [];
  for (const reqKey of blueprintRequired) {
    assert.ok(reqKey in payload, `Missing required Destination field: ${reqKey}`);
  }
  for (const key of Object.keys(payload)) {
    assert.ok(blueprintProps.includes(key), `Key "${key}" missing from firebase-blueprint.json`);
    assert.ok(rulesSrc.includes(`'${key}'`), `Key "${key}" missing from firestore.rules isValidDestination`);
  }
});

test('serializeDestinationForFirestore omits blank optional nested maps on new destinations and rejects unsafe URLs', () => {
  const newMinimal: Destination = {
    slug: 'bandipur-bazaar',
    name: 'Bandipur Heritage Ridge',
    region: 'Gandaki',
    category: 'Culture',
    climate: 'Subtropical',
    shortDescription: 'Preserved Newar hilltop bazaar overlooking the Marsyangdi valley.',
    description: 'Bandipur is a pedestrian-friendly hilltop town halfway between Kathmandu and Pokhara.',
    imageUrl: '/images/bandipur.jpg',
    lat: 27.934,
    lng: 84.421,
    elevationM: 1030,
    budgetTier: 'mid-range',
    minDailyNpr: 2500,
    maxDailyNpr: 6000,
    recommendedDays: 2,
    visitDurationLabel: '1–2 days',
    difficulty: 'Easy',
    bestMonths: ['Oct', 'Nov', 'Feb', 'Mar'],
    tags: ['heritage', 'ridge'],
    thingsToDo: ['Stroll main bazaar'],
    howToReach: '3.5 hours by highway bus from Kathmandu or Pokhara to Dumre.',
    travelRequirements: 'No permit required.',
    entryFeeNote: 'Free open bazaar.',
    nearbySlugs: ['pokhara'],
    rating: 4.7,
    popularityScore: 81,
    featured: false,
    sourceName: 'Nepal Companion Editorial',
    lastVerifiedAt: '2026-12-12',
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
    },
  };

  assert.equal(validateDestinationInput(newMinimal), null);
  const payload = serializeDestinationForFirestore(newMinimal);
  assert.equal('budgetBreakdown' in payload, false, 'Empty budgetBreakdown map should not be emitted');
  assert.equal('accessInfo' in payload, false, 'Empty accessInfo should not be emitted');
  assert.equal('practicalGuide' in payload, false, 'Empty practicalGuide should not be emitted');
  assert.equal(payload.province, 'Gandaki Province');

  assert.match(
    validateDestinationInput({ ...newMinimal, imageUrl: 'javascript:alert(1)' }) || '',
    /Image URL/
  );
  assert.match(
    validateDestinationInput({ ...newMinimal, elevationM: 12000 }) || '',
    /Elevation/
  );
  assert.equal(normalizeSlugInput(' Bandipur Ridge 2026! '), 'bandipur-ridge-2026');
});

test('buildPartialDestinationPatch updates only selected fields without erasing existing rich fields', () => {
  const existing = SEED_DESTINATIONS.find((d) => d.slug === 'pokhara-phewa-lake')!;
  assert.ok(existing && existing.practicalGuide && existing.accessInfo && existing.budgetBreakdown);

  // Simulate "Stamp verified today"
  const stampPatch = buildPartialDestinationPatch(
    existing,
    { lastVerifiedAt: '2026-12-12' },
    'TS_NOW'
  );
  assert.deepEqual(Object.keys(stampPatch).sort(), ['lastVerifiedAt', 'updatedAt']);
  assert.equal(stampPatch.lastVerifiedAt, '2026-12-12');
  assert.equal(stampPatch.practicalGuide, undefined);
  assert.equal(stampPatch.whatMakesItSpecial, undefined);

  // Partial update on nested accessInfo preserves sibling subfields
  const accessPatch = buildPartialDestinationPatch(
    existing,
    {
      accessInfo: {
        ...existing.accessInfo,
        nearestHub: 'Pokhara International Airport (PHH)',
      },
    },
    'TS_NOW'
  );
  const updatedAccess = accessPatch.accessInfo as Record<string, unknown>;
  assert.equal(updatedAccess.nearestHub, 'Pokhara International Airport (PHH)');
  assert.equal(updatedAccess.approxTravelTime, existing.accessInfo.approxTravelTime);
  assert.equal('description' in accessPatch, false);
});

test('mergeDestinationRecord reflects Firestore edits on seed data and safely hydrates legacy/minimal records', () => {
  const seedPokhara = SEED_DESTINATIONS.find((d) => d.slug === 'pokhara-phewa-lake')!;

  // Core-only edit to Pokhara updates derived detail fields so stale seed fields do not mask it
  const editedCore = mergeDestinationRecord(seedPokhara, {
    slug: 'pokhara-phewa-lake',
    description: 'Updated Pokhara lakeside editorial copy for 2026.',
    shortDescription: 'Updated Pokhara short summary.',
    thingsToDo: ['Sunrise boat ride on Phewa Lake', 'Visit World Peace Pagoda'],
    bestMonths: ['Oct', 'Nov'],
    sourceName: 'Pokhara Tourism Board Update',
    imageSource: 'Updated Cloudinary shoot',
    verificationStatus: 'verified',
  });
  assert.equal(editedCore.description, 'Updated Pokhara lakeside editorial copy for 2026.');
  assert.equal(editedCore.detailedIntroduction, 'Updated Pokhara lakeside editorial copy for 2026.');
  assert.equal(editedCore.tagline, 'Updated Pokhara short summary.');
  assert.deepEqual(editedCore.highlights, ['Sunrise boat ride on Phewa Lake', 'Visit World Peace Pagoda']);
  assert.deepEqual(editedCore.attractions, ['Sunrise boat ride on Phewa Lake', 'Visit World Peace Pagoda']);
  assert.deepEqual(editedCore.sources, ['Pokhara Tourism Board Update']);
  assert.equal(editedCore.imageSource, 'Updated Cloudinary shoot');
  assert.equal(editedCore.verificationStatus, 'verified');
  assert.ok(editedCore.accessInfo?.seasonalAvailability.includes('Oct, Nov'));
  // Unchanged seed fields remain intact
  assert.equal(editedCore.whatMakesItSpecial, seedPokhara.whatMakesItSpecial);

  // Legacy / minimal custom doc missing optional arrays & nested maps
  const legacyCustom = mergeDestinationRecord(undefined, {
    slug: 'legacy-khaptad',
    name: 'Khaptad National Park',
    region: 'Sudurpashchim',
    description: 'Rolling alpine meadows and sacred ashram in far-west Nepal.',
    shortDescription: 'Highland plateau meadows in Sudurpashchim.',
  });
  assert.equal(legacyCustom.province, 'Sudurpashchim Province');
  assert.deepEqual(legacyCustom.bestMonths, []);
  assert.deepEqual(legacyCustom.tags, []);
  assert.deepEqual(legacyCustom.thingsToDo, []);
  assert.deepEqual(legacyCustom.nearbySlugs, []);
  assert.equal(legacyCustom.tagline, 'Highland plateau meadows in Sudurpashchim.');
  assert.equal(
    legacyCustom.detailedIntroduction,
    'Rolling alpine meadows and sacred ashram in far-west Nepal.'
  );
  assert.equal(legacyCustom.sourceName, 'Nepal Companion Editorial');
  assert.deepEqual(legacyCustom.sources, ['Nepal Companion Editorial']);

  const resolved = resolveProvinceAndRegion('', 'Gandaki');
  assert.equal(resolved.province, 'Gandaki Province');
});

test('security rules, AppContext, AdminConsoleView, CloudinaryImageUploader, and DetailView enforce safe admin-only persistence', () => {
  const destMatchStart = rulesSrc.indexOf('match /destinations/{destinationId}');
  const destMatchEnd = rulesSrc.indexOf('match /businesses/{businessId}', destMatchStart);
  const destMatchSection = rulesSrc.slice(destMatchStart, destMatchEnd);
  assert.match(destMatchSection, /allow create: if isValidId\(destinationId\)\s*&& isAdmin\(\)/);
  assert.match(destMatchSection, /allow update: if isValidId\(destinationId\)\s*&& isValidDestination\(incoming\(\)\)\s*&& isAdmin\(\)\s*&& incoming\(\)\.slug == existing\(\)\.slug/);
  assert.match(destMatchSection, /allow delete: if isValidId\(destinationId\) && isAdmin\(\);/);
  assert.match(rulesSrc, /function isValidDestinationBudgetBreakdown\(/);
  assert.match(rulesSrc, /function isValidDestinationAccessInfo\(/);
  assert.match(rulesSrc, /function isValidDestinationPracticalGuide\(/);

  const appContextSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/context/AppContext.tsx'),
    'utf-8'
  );
  assert.match(appContextSrc, /mergeDestinationRecord\(base,\s*d\)/);
  assert.match(appContextSrc, /if \(!auth\.currentUser \|\| !isAdmin\)/);
  assert.match(appContextSrc, /setDoc\(doc\(db,\s*'destinations',\s*cleanSlug\),\s*payload,\s*\{\s*merge:\s*true\s*\}\)/);
  assert.match(appContextSrc, /updateDoc\(doc\(db,\s*'destinations',\s*cleanSlug\),\s*patchPayload\)/);

  const adminSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/views/AdminConsoleView.tsx'),
    'utf-8'
  );
  assert.match(adminSrc, /patchDestination\(d\.slug,\s*\{\s*lastVerifiedAt:\s*todayIso\(\)\s*\}\)/);
  assert.match(adminSrc, /readOnly=\{!isCreatingDest\}/);
  assert.match(adminSrc, /role="alert"/);
  assert.match(adminSrc, /Detailed Access Info, Practical Guide &amp; Daily Budget Breakdown/);
  assert.match(adminSrc, /imageSource/);

  const uploaderSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/CloudinaryImageUploader.tsx'),
    'utf-8'
  );
  assert.match(uploaderSrc, /useEffect\(\(\) => \{\s*setManualUrl\(imageUrl\);\s*\}, \[imageUrl\]\)/);
  assert.match(uploaderSrc, /type="text"/);

  const detailSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/views/DestinationDetailView.tsx'),
    'utf-8'
  );
  assert.match(detailSrc, /verified:\s*'Field-verified guide'/);
  assert.match(detailSrc, /dest\.imageSource/);
});
