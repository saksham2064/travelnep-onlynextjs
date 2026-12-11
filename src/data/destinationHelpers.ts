import type {
  BudgetTier,
  Destination,
  DestinationAccessInfo,
  DestinationBudgetBreakdown,
  DestinationPracticalGuide,
  DestinationVerificationStatus,
  NepalProvince,
} from '../types/index.ts';

export const CLOUDINARY_DESTINATION_BASE =
  'https://res.cloudinary.com/lzwfpvjr/image/upload/f_auto/q_auto';

/**
 * Generates deterministic Cloudinary URL matching Nepal Companion convention:
 * - Lowercase title, "&" converted to "and", all spaces/punctuation stripped.
 * - Example: "Pokhara & Phewa Lake" -> .../pokharaandphewalake.png
 * - Example: "Gosaikunda Lake" -> .../gosaikundalake.png
 */
export function toCloudinaryDestinationSlug(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '');
}

export function toCloudinaryDestinationImageUrl(
  title: string,
  ext: 'png' | 'jpg' = 'png'
): string {
  const slug = toCloudinaryDestinationSlug(title) || 'nepaldestination';
  return `${CLOUDINARY_DESTINATION_BASE}/${slug}.${ext}`;
}

export const PROVINCE_TO_REGION: Record<NepalProvince, string> = {
  'Koshi Province': 'Koshi',
  'Madhesh Province': 'Madhesh',
  'Bagmati Province': 'Bagmati',
  'Gandaki Province': 'Gandaki',
  'Lumbini Province': 'Lumbini',
  'Karnali Province': 'Karnali',
  'Sudurpashchim Province': 'Sudurpashchim',
};

export interface DestinationSeedInput {
  slug: string;
  name: string;
  province: NepalProvince;
  district: string;
  municipality: string;
  alternateNames?: string[];
  category: string;
  climate: string;
  tagline?: string;
  shortDescription: string;
  description: string;
  whatMakesItSpecial?: string;
  whyTravelersVisit?: string;
  landscapeGeography?: string;
  culturalSignificance?: string;
  lat: number;
  lng: number;
  elevationM: number;
  budgetTier: BudgetTier;
  minDailyNpr: number;
  maxDailyNpr: number;
  recommendedDays: number;
  visitDurationLabel: string;
  difficulty: 'Easy' | 'Moderate' | 'Challenging' | 'Strenuous';
  bestMonths: string[];
  tags: string[];
  thingsToDo: string[];
  attractions?: string[];
  nearbyAttractions?: string[];
  photographySpots?: string[];
  viewpoints?: string[];
  adventureActivities?: string[];
  culturalExperiences?: string[];
  localFood?: string[];
  wildlifeNature?: string[];
  familyActivities?: string[];
  howToReach: string;
  nearestHub: string;
  accessModes: string[];
  approxTravelTime: string;
  transportLimitations?: string;
  seasonalDisruptions?: string;
  travelRequirements: string;
  entryFeeNote: string;
  nearbySlugs: string[];
  suggestedRoute?: string;
  rating?: number;
  popularityScore: number;
  featured?: boolean;
  sourceName: string;
  sources?: string[];
  verificationStatus?: DestinationVerificationStatus;
  lastVerifiedAt?: string;
  practicalOverrides?: Partial<DestinationPracticalGuide>;
  budgetOverrides?: Partial<DestinationBudgetBreakdown>;
}

function buildBudgetBreakdown(d: DestinationSeedInput): DestinationBudgetBreakdown {
  const bMin = Math.round((d.minDailyNpr * 0.85) / 100) * 100;
  const bMax = Math.round((d.minDailyNpr * 1.25) / 100) * 100;
  const mMin = Math.round(((d.minDailyNpr + d.maxDailyNpr) * 0.42) / 100) * 100;
  const mMax = Math.round(((d.minDailyNpr + d.maxDailyNpr) * 0.65) / 100) * 100;
  const pMin = Math.round((d.maxDailyNpr * 0.8) / 100) * 100;
  const pMax = Math.round((d.maxDailyNpr * 1.25) / 100) * 100;

  const isRemoteAlpine = d.elevationM >= 3200;
  const isTeraiOrCity = d.elevationM <= 1500 && !/trek|alpine|remote/i.test(d.category);

  const defaults: DestinationBudgetBreakdown = {
    budgetNprRange: `Est. NPR ${bMin.toLocaleString('en-US')}–${bMax.toLocaleString('en-US')} / person / day`,
    midRangeNprRange: `Est. NPR ${mMin.toLocaleString('en-US')}–${mMax.toLocaleString('en-US')} / person / day`,
    premiumNprRange: `Est. NPR ${pMin.toLocaleString('en-US')}–${pMax.toLocaleString('en-US')} / person / day`,
    accommodationEstimate: isRemoteAlpine
      ? 'Est. NPR 800–2,500/night for simple teahouse rooms (higher in peak season or private bath lodges; confirm heating surcharges locally).'
      : isTeraiOrCity
        ? 'Est. NPR 1,500–4,500/night for clean guesthouses or homestays; NPR 5,500–16,000+ for boutique or resort properties.'
        : 'Est. NPR 1,200–3,500/night for local lodges and community homestays; NPR 4,500–11,000+ for scenic hillside resorts.',
    foodEstimate: isRemoteAlpine
      ? 'Est. NPR 1,800–3,600/day for three hot teahouse meals (dal bhat, noodle soups, tea; prices climb with altitude due to porter transport).'
      : 'Est. NPR 900–2,600/day across local bhatti eateries, thali kitchens, and traveler cafes.',
    transportEstimate: d.accessModes.some((m) => /flight/i.test(m))
      ? 'Shared jeeps/local buses are typically budget-friendly (NPR 1,200–4,500 per leg); domestic flights or private 4WD charters vary widely by season and nationality.'
      : 'Local or tourist buses usually run NPR 600–2,500 per intercity leg; private 4WD/car hires depend on road grade and round-trip distance.',
    guidePermitEstimate: `${d.entryFeeNote} Optional licensed local guides generally charge est. NPR 3,500–6,000/day depending on terrain and language.`,
    activityEstimate: /safari|wildlife|adventure|paragliding|bungy/i.test(`${d.category} ${d.tags.join(' ')}`)
      ? 'Specialist activities (jeep safaris, boating, bungy, or guided park walks) add extra per-session costs; verify operator rates directly.'
      : 'Self-guided walking, temple visits, and viewpoints require little beyond small local donations or site tickets.',
    estimationBasis:
      'Planning estimates synthesized from typical Nepal lodge, meal, and highway/trail transport brackets. Exact official permit fees, airfares, and room rates fluctuate seasonally—always verify on site.',
  };

  return { ...defaults, ...d.budgetOverrides };
}

function buildAccessInfo(d: DestinationSeedInput): DestinationAccessInfo {
  const highAltitude = d.elevationM >= 3000;
  const winterSnow = d.elevationM >= 2700;

  return {
    fromKathmandu: d.howToReach,
    nearestHub: d.nearestHub,
    accessModes: d.accessModes,
    approxTravelTime: d.approxTravelTime,
    transportLimitations:
      d.transportLimitations ||
      (highAltitude
        ? 'No direct motorable road to high trail sections; last stretch requires acclimatized foot travel or weather-dependent STOL flights.'
        : 'Hill highways feature narrow bends and occasional road-widening queues; allow generous daylight buffer between legs.'),
    seasonalDisruptions:
      d.seasonalDisruptions ||
      (winterSnow
        ? 'Monsoon (Jun–Aug) brings landslides and flight cancellations; deep winter (Jan–Feb) can ice over high passes and upper trails.'
        : 'Monsoon rains (Jun–Aug) may cause highway delays or fog; pre-monsoon haze (Apr–May) can reduce distant mountain clarity.'),
    seasonalAvailability:
      d.bestMonths.length >= 9
        ? `Accessible year-round; peak clarity in ${d.bestMonths.slice(0, 4).join(', ')}`
        : `Prime season: ${d.bestMonths.join(', ')}`,
    weatherNotes: highAltitude
      ? 'Clear mornings frequently give way to afternoon valley wind or cloud; sub-zero night temperatures are common outside summer.'
      : `Typical ${d.climate.toLowerCase()} mountain/terai microclimate—check the 7-day Open-Meteo forecast below before departure.`,
  };
}

function buildPracticalGuide(d: DestinationSeedInput): DestinationPracticalGuide {
  const highAlt = d.elevationM >= 2800;
  const veryHigh = d.elevationM >= 3800;
  const remote = /makalu|kanchenjunga|dolpo|humla|limi|manaslu|tsum|api|saipal|khaptad|badimalika|rara/i.test(
    `${d.slug} ${d.name}`
  );
  const pilgrimage = /pilgrimage|spiritual|temple|monastery|sacred|stupa/i.test(
    `${d.category} ${d.tags.join(' ')}`
  );

  const defaults: DestinationPracticalGuide = {
    accommodation: highAlt
      ? 'Teahouses and stone-built mountain lodges with shared or basic attached rooms; carry a warm sleeping bag outside peak months.'
      : 'Local guesthouses, family-run homestays, and town hotels ranging from simple rooms to comfort stays.',
    food: highAlt
      ? 'Freshly cooked dal bhat (lentils, rice, seasonal greens), Tibetan bread, thukpa, and garlic/ginger soup; meat is less advisable far above roadheads.'
      : 'Nepali dal bhat, momos, Newari or local regional specialties depending on district; vegetarian meals are widely available.',
    drinkingWater:
      'Carry a reusable bottle with filtration/purification tablets or buy boiled/filtered refills at lodges to cut single-use mountain plastic.',
    internetMobile: remote
      ? 'NTC (Nepal Telecom) generally holds the widest valley coverage; expect dead zones in deep gorges and high passes—cache offline maps beforehand.'
      : 'NTC and Ncell 4G work reliably in town centers and along main highways, thinning on forested ridges.',
    electricity: highAlt
      ? 'Hydro micro-grids or solar charging in lodges; charging fees (approx. NPR 200–500) may apply at higher camps. Bring a power bank.'
      : 'Grid power is standard in municipal towns; pack a universal adapter and power bank for occasional rural outages.',
    medicalFacilities: veryHigh
      ? 'Basic health posts only in upper villages; emergency evacuation relies on helicopter rescue (verify high-altitude insurance coverage).'
      : remote
        ? 'District hospital or rural health post at the nearest roadhead town; bring personal prescriptions and a compact blister/stomach kit.'
        : 'Local clinics and pharmacies operate in the district headquarters; serious care routes to Kathmandu, Pokhara, Biratnagar, or Nepalgunj.',
    atmCash: remote || highAlt
      ? 'Carry sufficient small Nepali Rupee (NPR) notes from Kathmandu or the nearest hub city—ATMs are absent or unreliable on trails.'
      : 'ATMs exist in major district centers, though rural homestays and trailhead shops strongly prefer physical NPR cash.',
    accessibility:
      d.difficulty === 'Easy'
        ? 'Generally vehicle-accessible to core viewpoints or flat heritage courtyards, though stone steps and uneven paving are common.'
        : 'Involves sustained mountain gradients, stone staircases, or unpaved forest tracks; not wheelchair-accessible beyond roadheads.',
    localTransport:
      d.accessModes.includes('On foot') || d.accessModes.includes('Trek')
        ? 'Roadhead towns offer shared jeeps and local buses; upper trails are strictly pedestrian or mule-track.'
        : 'Local buses, shared Bolero/Scorpio jeeps, tuk-tuks (in Terai), and private taxis cover local hops.',
    safety:
      'Travel in daylight along hill roads, confirm weather before crossings, and keep emergency contacts (Police 100 · Tourist Police 1144) saved offline.',
    altitudeConsiderations: veryHigh
      ? `Maximum elevation reaches ${d.elevationM.toLocaleString('en-US')}m—ascend gradually (≤500m sleeping gain/day above 3,000m), hydrate well, and descend immediately if AMS symptoms appear.`
      : highAlt
        ? `Elevation sits around ${d.elevationM.toLocaleString('en-US')}m—pace your first day gently, stay hydrated, and layer against sharp evening chill.`
        : `At ${d.elevationM.toLocaleString('en-US')}m, altitude sickness is generally not a factor, though steep sun or sudden hill chills still require pacing.`,
    requiredPermits: d.travelRequirements,
    guideRequirements:
      /restricted|manaslu|upper mustang|upper dolpo|kanchenjunga|humla|tsum/i.test(
        `${d.slug} ${d.travelRequirements}`
      )
        ? 'Special Restricted Area Permits require booking through a government-registered Nepal trekking agency with a licensed guide (minimum 2 trekkers for most RAP zones).'
        : highAlt
          ? 'Licensed guide strongly recommended (and mandatory for TIMS-regulated protected trekking corridors under Nepal Tourism Board rules—verify latest enforcement).'
          : 'Independent visits are straightforward; local heritage or nature guides greatly enrich context and wildlife spotting.',
    culturalEtiquette: pilgrimage
      ? 'Dress modestly (cover shoulders and knees), remove shoes where posted, walk clockwise around Buddhist stupas/chortens, and ask before photographing rituals.'
      : 'Greet locals with "Namaste", dress respectfully in villages, ask permission before close portraits, and avoid public displays of impatience.',
    environmentalResponsibility:
      'Pack out all non-biodegradable wrappers and batteries, stay on established trails, and refill filtered water rather than discarding plastic bottles.',
  };

  return { ...defaults, ...d.practicalOverrides };
}

export function buildDestinationProfile(d: DestinationSeedInput): Destination {
  const region = PROVINCE_TO_REGION[d.province];
  const imageUrl = toCloudinaryDestinationImageUrl(d.name, 'png');

  const attractions =
    d.attractions && d.attractions.length > 0 ? d.attractions : d.thingsToDo.slice(0, 4);

  return {
    slug: d.slug,
    name: d.name,
    region,
    province: d.province,
    district: d.district,
    municipality: d.municipality,
    alternateNames: d.alternateNames ?? [],
    category: d.category,
    climate: d.climate,
    tagline: d.tagline || d.shortDescription,
    shortDescription: d.shortDescription,
    description: d.description,
    detailedIntroduction: d.description,
    whatMakesItSpecial:
      d.whatMakesItSpecial ||
      `${d.name} stands out in ${d.district} (${d.province}) for its distinctive blend of ${d.category.toLowerCase()} scenery at ${d.elevationM.toLocaleString('en-US')}m elevation.`,
    whyTravelersVisit:
      d.whyTravelersVisit ||
      `Travelers visit ${d.name} for ${d.thingsToDo.slice(0, 2).join(' and ').toLowerCase()}, typically spending ${d.visitDurationLabel}.`,
    landscapeGeography:
      d.landscapeGeography ||
      `Situated at approximately ${d.elevationM.toLocaleString('en-US')}m in ${d.district} District (${d.province}), experiencing a ${d.climate.toLowerCase()} climate.`,
    culturalSignificance:
      d.culturalSignificance ||
      `Rooted in the local heritage and community life of ${d.municipality}, ${d.district}, welcoming respectful visitors across ${d.bestMonths.slice(0, 4).join(', ')}.`,
    imageUrl,
    lat: d.lat,
    lng: d.lng,
    elevationM: d.elevationM,
    budgetTier: d.budgetTier,
    minDailyNpr: d.minDailyNpr,
    maxDailyNpr: d.maxDailyNpr,
    recommendedDays: d.recommendedDays,
    visitDurationLabel: d.visitDurationLabel,
    difficulty: d.difficulty,
    bestMonths: d.bestMonths,
    tags: d.tags,
    thingsToDo: d.thingsToDo,
    highlights: d.thingsToDo,
    attractions,
    nearbyAttractions: d.nearbyAttractions ?? [],
    activities: d.thingsToDo,
    photographySpots: d.photographySpots ?? [attractions[0] || d.name, 'Golden-hour ridges and local heritage lanes'],
    viewpoints: d.viewpoints ?? [attractions[0] || `${d.name} primary overlook`],
    adventureActivities:
      d.adventureActivities ??
      (d.difficulty === 'Easy'
        ? ['Gentle scenic walks', 'Countryside cycling or river viewpoints']
        : ['Day hikes and ridge scrambles', 'Multi-day trail exploration']),
    culturalExperiences:
      d.culturalExperiences ?? [
        `Village walks and local tea stops around ${d.municipality}`,
        'Respectful temple or monastery visits',
      ],
    localFood:
      d.localFood ?? [
        'Traditional Nepali dal bhat (lentils, rice, seasonal greens)',
        'Steamed momos and regional tea/spiced snacks',
      ],
    wildlifeNature:
      d.wildlifeNature ?? [
        `${d.climate} hillside flora and seasonal birdlife`,
        'Natural valley watersheds and forest trails',
      ],
    familyActivities:
      d.familyActivities ??
      (d.difficulty === 'Easy'
        ? ['Accessible lakeside/courtyard strolls', 'Short cultural museum or shrine visits', 'Local artisan stops']
        : ['Short roadhead nature walks (keep young children below high-altitude passes)']),
    howToReach: d.howToReach,
    travelRequirements: d.travelRequirements,
    entryFeeNote: d.entryFeeNote,
    nearbySlugs: d.nearbySlugs,
    recommendedCombinations: d.nearbySlugs,
    suggestedRoute:
      d.suggestedRoute ||
      `Stage from ${d.nearestHub} -> explore ${d.name} (${d.visitDurationLabel}) -> continue to nearby ${d.province} stops.`,
    budgetBreakdown: buildBudgetBreakdown(d),
    accessInfo: buildAccessInfo(d),
    practicalGuide: buildPracticalGuide(d),
    rating: d.rating ?? 0,
    popularityScore: d.popularityScore,
    featured: Boolean(d.featured),
    verificationStatus: d.verificationStatus ?? 'baseline_survey',
    sourceName: d.sourceName,
    sources: d.sources ?? [d.sourceName, 'OpenStreetMap & Survey of Nepal Geographic Baselines'],
    lastVerifiedAt: d.lastVerifiedAt ?? '2026-10-15',
  };
}
