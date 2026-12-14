import type {
  BudgetTier,
  Business,
  ConditionReport,
  CostBreakdown,
  Destination,
  DisplayCurrency,
  RankedDestination,
  Review,
  UserProfile,
} from '../types/index.ts';
import { KOSHI_DESTINATIONS } from './destinations/koshi.ts';
import { MADHESH_DESTINATIONS } from './destinations/madhesh.ts';
import { BAGMATI_DESTINATIONS } from './destinations/bagmati.ts';
import { GANDAKI_DESTINATIONS } from './destinations/gandaki.ts';
import { LUMBINI_DESTINATIONS } from './destinations/lumbini.ts';
import { KARNALI_DESTINATIONS } from './destinations/karnali.ts';
import { SUDURPASHCHIM_DESTINATIONS } from './destinations/sudurpashchim.ts';

export {
  PROVINCE_TO_REGION,
  toCloudinaryDestinationImageUrl,
  toCloudinaryDestinationSlug,
} from './destinationHelpers.ts';

export const HERO_IMAGE_URL = '/images/hero_himalayas_1796488628529.jpg';

export const INTEREST_OPTIONS: readonly string[] = [
  'Mountain Views',
  'High-Altitude Trekking',
  'Short Hikes',
  'Alpine Lakes',
  'UNESCO Heritage',
  'Monasteries & Spirituality',
  'Wildlife Safari',
  'Local Food & Cuisine',
  'Tea Gardens',
  'Photography',
  'Sunrise Viewpoints',
  'Peaceful Retreats',
  'Adventure Sports',
  'Village Homestays',
  'Snow & Winter Scenery',
  'Family Friendly',
  'Budget Backpacking',
  'Architecture & Craft',
  'Road Trips',
  'Birdwatching',
] as const;

export const QUICK_SEARCH_KEYWORDS: readonly string[] = [
  'Mountain',
  'Snow',
  'Lake',
  'Trekking',
  'Culture',
  'Wildlife',
  'Cheap',
  'Family',
] as const;

export const CURRENCY_RATES_FROM_NPR: Record<DisplayCurrency, { rate: number; symbol: string; decimals: number }> = {
  NPR: { rate: 1, symbol: 'NPR ', decimals: 0 },
  USD: { rate: 1 / 135, symbol: '$', decimals: 0 },
  EUR: { rate: 1 / 146, symbol: '€', decimals: 0 },
  GBP: { rate: 1 / 172, symbol: '£', decimals: 0 },
  INR: { rate: 1 / 1.6, symbol: '₹', decimals: 0 },
  AUD: { rate: 1 / 88, symbol: 'A$', decimals: 0 },
};

export const NEPAL_TIMEZONE = 'Asia/Kathmandu';
export const NEPAL_LOCALE = 'en-US';

export const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export type MonthShort = (typeof MONTHS_SHORT)[number];

export function getNepalCurrentMonth(now: Date | number | string = new Date()): MonthShort {
  const d = now instanceof Date ? now : new Date(now);
  if (!Number.isFinite(d.getTime())) return 'Dec';
  const monthNumStr = new Intl.DateTimeFormat(NEPAL_LOCALE, {
    month: 'numeric',
    timeZone: NEPAL_TIMEZONE,
  }).format(d);
  const idx = Number(monthNumStr) - 1;
  return MONTHS_SHORT[idx] ?? 'Dec';
}

export function compareStringsDeterministic(a: string, b: string): number {
  return a.localeCompare(b, NEPAL_LOCALE);
}

export function formatCurrency(amountNpr: number, currency: DisplayCurrency = 'NPR'): string {
  const safe = Number.isFinite(amountNpr) ? Math.max(0, amountNpr) : 0;
  const spec = CURRENCY_RATES_FROM_NPR[currency] ?? CURRENCY_RATES_FROM_NPR.NPR;
  const converted = Math.round(safe * spec.rate);
  return `${spec.symbol}${converted.toLocaleString(NEPAL_LOCALE)}`;
}

export function formatNumber(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toLocaleString(NEPAL_LOCALE);
}

export function formatNepalDate(value: number | string | Date): string {
  const d = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(d.getTime())) return '—';
  return new Intl.DateTimeFormat(NEPAL_LOCALE, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: NEPAL_TIMEZONE,
  }).format(d);
}

export function formatNepalDateTime(value: number | string | Date): string {
  const d = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(d.getTime())) return '—';
  return new Intl.DateTimeFormat(NEPAL_LOCALE, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: NEPAL_TIMEZONE,
  }).format(d);
}

export function safeExternalUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/[\x00-\x1f\x7f\\<>]/.test(trimmed)) return null;
  if (trimmed.startsWith('/')) {
    // Reject protocol-relative URLs (//evil.com), backslash prefixes (/\evil.com), and traversal (..)
    if (trimmed.startsWith('//') || trimmed.startsWith('/\\') || trimmed.includes('..')) {
      return null;
    }
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      if (parsed.username || parsed.password) return null;
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function safeExternalHttpUrl(raw?: string | null): string | null {
  const safe = safeExternalUrl(raw);
  if (!safe || safe.startsWith('/')) return null;
  return safe;
}

const ALLOWED_ROOT_IMAGE_PATHS = new Set([
  '/icon.svg',
  '/apple-touch-icon.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
]);

export function safeImageUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || /["'`\s]/.test(trimmed)) return null;
  const safe = safeExternalUrl(trimmed);
  if (!safe) return null;
  if (safe.startsWith('/')) {
    if (ALLOWED_ROOT_IMAGE_PATHS.has(safe)) return safe;
    if (/^\/images\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(safe) && !safe.endsWith('/')) {
      return safe;
    }
    return null;
  }
  return safe;
}

export const SEED_DESTINATIONS: Destination[] = [
  ...GANDAKI_DESTINATIONS,
  ...BAGMATI_DESTINATIONS,
  ...KOSHI_DESTINATIONS,
  ...LUMBINI_DESTINATIONS,
  ...KARNALI_DESTINATIONS,
  ...MADHESH_DESTINATIONS,
  ...SUDURPASHCHIM_DESTINATIONS,
].sort(
  (a, b) =>
    Number(b.featured) - Number(a.featured) ||
    b.popularityScore - a.popularityScore ||
    a.name.localeCompare(b.name, 'en-US')
);

export const SEED_BUSINESSES: Business[] = [
  {
    id: 'seed-biz-phewa-house',
    ownerId: 'seed-verified',
    name: 'Annapurna Courtyard Lodge',
    category: 'Hotel',
    region: 'Gandaki',
    destinationSlug: 'pokhara-phewa-lake',
    description:
      'Quiet stone-and-timber lakeside guesthouse set two blocks back from Baidam road with rooftop Machapuchare terrace, filtered water refill station, and early trekking breakfast.',
    priceRange: 'mid-range',
    minPriceNpr: 4200,
    maxPriceNpr: 9600,
    contactPhone: '+977-61-462110',
    whatsapp: '+9779856011220',
    bookingUrl: 'https://example.com/annapurna-courtyard',
    bookingInstructions: 'Message via WhatsApp with dates and room preference; pay on arrival in NPR or card.',
    openingHours: '24-hour front desk · Check-in 13:00',
    facilities: ['Mountain Terrace', 'Filtered Water', 'Hot Solar Shower', 'Luggage Storage', 'Wi-Fi'],
    services: ['Airport pickup', 'Trek gear locker', 'Early breakfast box'],
    lat: 28.2118,
    lng: 83.9612,
    imageUrl: '/images/dest_pokhara_1796488629586.jpg',
    availabilityNote: 'Peak Oct–Nov rooms fill 2 weeks ahead; confirm directly.',
    verificationStatus: 'verified',
    isVerified: true,
    rating: 4.8,
    reviewCount: 14,
    viewCount: 184,
    enquiryCount: 29,
    isSeed: true,
  },
  {
    id: 'seed-biz-bhaktapur-kitchen',
    ownerId: 'seed-verified',
    name: 'Nyatapola Heritage Kitchen',
    category: 'Restaurant',
    region: 'Bagmati',
    destinationSlug: 'kathmandu-bhaktapur-valley',
    description:
      'Family-run Newari courtyard kitchen near Taumadhi Square serving slow-simmered kwati, house-fermented juju dhau, bara, and vegetarian thali on brass plates.',
    priceRange: 'budget',
    minPriceNpr: 450,
    maxPriceNpr: 1400,
    contactPhone: '+977-1-6612405',
    whatsapp: '+9779841223344',
    bookingUrl: '',
    bookingInstructions: 'Walk-ins welcome; call ahead for rooftop tables during sunset.',
    openingHours: 'Daily 08:00 – 20:30',
    facilities: ['Courtyard Seating', 'Rooftop View', 'Vegetarian Menu', 'Clean Restrooms'],
    services: ['Newari thali', 'Clay-pot juju dhau', 'Small group cooking demo'],
    lat: 27.6716,
    lng: 85.4293,
    imageUrl: '/images/dest_kathmandu_1796488631857.jpg',
    availabilityNote: 'Open daily except major festival mornings.',
    verificationStatus: 'verified',
    isVerified: true,
    rating: 4.9,
    reviewCount: 21,
    viewCount: 240,
    enquiryCount: 41,
    isSeed: true,
  },
  {
    id: 'seed-biz-khumbu-trails',
    ownerId: 'seed-verified',
    name: 'Sherpa Ridge Trekking Co.',
    category: 'Trekking Agency',
    region: 'Koshi',
    destinationSlug: 'everest-khumbu-namche',
    description:
      'TAAN-registered trekking outfitter operated by Solukhumbu-born leaders specializing in small-group acclimatization itineraries with insured porters and oximeter checks.',
    priceRange: 'mid-range',
    minPriceNpr: 8500,
    maxPriceNpr: 19000,
    contactPhone: '+977-1-4429081',
    whatsapp: '+9779851099881',
    bookingUrl: 'https://example.com/sherpa-ridge',
    bookingInstructions: 'Send preferred dates and group size via WhatsApp for an itemized permit & flight quote.',
    openingHours: 'Sun–Fri 09:00 – 18:00 NPT',
    facilities: ['Pulse Oximeter Monitoring', 'TAAN Registered', 'Insured Staff', 'Satellite Beacon'],
    services: ['Custom Khumbu itineraries', 'Lukla/Manthali logistics', 'Permit filing'],
    lat: 27.8058,
    lng: 86.7128,
    imageUrl: '/images/dest_everest_1796488631231.jpg',
    availabilityNote: 'Book spring (Mar–May) & autumn (Oct–Nov) guides early.',
    verificationStatus: 'verified',
    isVerified: true,
    rating: 4.9,
    reviewCount: 18,
    viewCount: 312,
    enquiryCount: 54,
    isSeed: true,
  },
  {
    id: 'seed-biz-rapti-naturalist',
    ownerId: 'seed-verified',
    name: 'Bishnu Tharu — Certified Park Guide',
    category: 'Guide',
    region: 'Bagmati',
    destinationSlug: 'chitwan-national-park',
    description:
      'Government-licensed Chitwan wildlife naturalist with 12 years guiding low-impact walking safaris, birdwatching mornings, and quiet Rapti canoe floats.',
    priceRange: 'budget',
    minPriceNpr: 3000,
    maxPriceNpr: 6500,
    contactPhone: '+977-9845091234',
    whatsapp: '+9779845091234',
    bookingUrl: '',
    bookingInstructions: 'WhatsApp 48 hours before arrival; park entry ticket purchased separately at official counter.',
    openingHours: 'Dawn & afternoon departures (05:30 – 17:30)',
    facilities: ['Spotting Scope', 'Licensed Badge', 'First Aid Kit'],
    services: ['Half-day bird walk', 'Full-day jeep naturalist', 'Tharu village bicycle tour'],
    lat: 27.5754,
    lng: 84.4944,
    imageUrl: '/images/dest_chitwan_1796488633074.jpg',
    availabilityNote: 'No elephant-back rides offered — foot, canoe & jeep only.',
    verificationStatus: 'verified',
    isVerified: true,
    rating: 4.8,
    reviewCount: 11,
    viewCount: 145,
    enquiryCount: 22,
    isSeed: true,
  },
  {
    id: 'seed-biz-mustang-jeep',
    ownerId: 'seed-verified',
    name: 'Kali Gandaki 4WD Overland',
    category: 'Transport',
    region: 'Gandaki',
    destinationSlug: 'mustang-valley',
    description:
      'Experienced highland Scorpio 4WD drivers running private and shared charters between Pokhara, Beni, Marpha, Jomsom, Muktinath, and Lo Manthang.',
    priceRange: 'mid-range',
    minPriceNpr: 4500,
    maxPriceNpr: 22000,
    contactPhone: '+977-9856077412',
    whatsapp: '+9779856077412',
    bookingUrl: '',
    bookingInstructions: 'Confirm departure time & road conditions one evening prior via phone or WhatsApp.',
    openingHours: 'Daily 05:30 – 20:00',
    facilities: ['4x4 Scorpio Fleet', 'Roof Rack', 'Snow Chains', 'Experienced Mountain Drivers'],
    services: ['Pokhara–Jomsom private jeep', 'Muktinath day charter', 'Upper Mustang expedition support'],
    lat: 28.7815,
    lng: 83.7235,
    imageUrl: '/images/dest_mustang_1796488634698.jpg',
    availabilityNote: 'Monsoon schedules depend on Beni–Jomsom highway clearance.',
    verificationStatus: 'verified',
    isVerified: true,
    rating: 4.7,
    reviewCount: 9,
    viewCount: 162,
    enquiryCount: 31,
    isSeed: true,
  },
  {
    id: 'seed-biz-bandipur-inn',
    ownerId: 'seed-verified',
    name: 'Old Bazaar Veranda Inn',
    category: 'Hotel',
    region: 'Gandaki',
    destinationSlug: 'bandipur-hilltop',
    description:
      'Restored brick-and-sal-wood merchant house on Bandipur’s pedestrian lane with carved shutters, garden breakfast, and direct mountain terrace.',
    priceRange: 'mid-range',
    minPriceNpr: 3800,
    maxPriceNpr: 8800,
    contactPhone: '+977-65-520144',
    whatsapp: '+9779846112299',
    bookingUrl: '',
    bookingInstructions: 'Direct phone or WhatsApp reservation; porter transfer available from Dumre drop point.',
    openingHours: '06:30 – 22:00',
    facilities: ['Car-Free Lane', 'Garden Cafe', 'Hot Shower', 'Wi-Fi'],
    services: ['Breakfast included', 'Siddha Gufa local guide referral'],
    lat: 27.9378,
    lng: 84.4067,
    imageUrl: '/images/dest_bandipur_town_1796737818605.jpg',
    availabilityNote: 'Weekends busy with domestic travelers; midweek quiet.',
    verificationStatus: 'verified',
    isVerified: true,
    rating: 4.8,
    reviewCount: 7,
    viewCount: 98,
    enquiryCount: 14,
    isSeed: true,
  },
];

export const SEED_REVIEWS: Review[] = [
  {
    id: 'seed-rev-1',
    authorId: 'seed-traveler-1',
    authorName: 'Aarav S.',
    targetType: 'destination',
    targetId: 'pokhara-phewa-lake',
    rating: 5,
    title: 'Clear dawn reflections before the tour boats launch',
    body: 'Start at the lakefront around 06:15 for completely still mirror reflections of Machapuchare. Hiking up to the Peace Pagoda via the south shore forest trail took about 55 minutes at an easy pace.',
    visitMonth: 'October 2026',
    moderationStatus: 'approved',
    businessResponse: '',
    isSeed: true,
  },
  {
    id: 'seed-rev-2',
    authorId: 'seed-traveler-2',
    authorName: 'Hannah M.',
    targetType: 'destination',
    targetId: 'everest-khumbu-namche',
    rating: 5,
    title: 'Extra acclimatization day made all the difference',
    body: 'Taking two nights in Namche Bazaar and walking slowly up to Khumjung kept headaches away. Bring a warm down layer even when midday sun feels mild—temperatures drop quickly after 15:30.',
    visitMonth: 'November 2026',
    moderationStatus: 'approved',
    businessResponse: '',
    isSeed: true,
  },
  {
    id: 'seed-rev-3',
    authorId: 'seed-traveler-3',
    authorName: 'Sita K.',
    targetType: 'destination',
    targetId: 'kathmandu-bhaktapur-valley',
    rating: 5,
    title: 'Walk Bhaktapur before 08:30',
    body: 'Pottery Square and Taumadhi feel peaceful in early morning mist. Try fresh clay-pot juju dhau from a local dairy shop near Durbar Square.',
    visitMonth: 'September 2026',
    moderationStatus: 'approved',
    businessResponse: '',
    isSeed: true,
  },
  {
    id: 'seed-rev-4',
    authorId: 'seed-traveler-4',
    authorName: 'Liam T.',
    targetType: 'business',
    targetId: 'seed-biz-phewa-house',
    businessOwnerId: 'seed-verified',
    rating: 5,
    title: 'Quiet location and spotless gear storage',
    body: 'Left our extra duffel safely while doing the 4-day Poon Hill loop. Warm rooftop breakfast overlooking the ridges.',
    visitMonth: 'October 2026',
    moderationStatus: 'approved',
    businessResponse: 'Thank you Liam — safe travels on your next Himalayan trek!',
    isSeed: true,
  },
];

export const SEED_REPORTS: ConditionReport[] = [
  {
    id: 'seed-rep-1',
    reporterId: 'seed-verified',
    reporterType: 'admin',
    category: 'road_blockage',
    targetSlug: 'pokhara-phewa-lake',
    locationName: 'Prithvi Highway (Mugling–Pokhara widening)',
    description:
      'Ongoing road expansion sections cause intermittent 30–60 minute delays. Allow 7–9 hours for overland Kathmandu–Pokhara drives or consider the 25-minute flight.',
    status: 'verified',
    confidence: 'verified_official',
    adminNotes: 'Verified against highway expansion notices; daytime travel advised.',
    expiresAt: '2026-12-31',
    isSeed: true,
  },
  {
    id: 'seed-rep-2',
    reporterId: 'seed-verified',
    reporterType: 'admin',
    category: 'outdated_info',
    targetSlug: 'everest-khumbu-namche',
    locationName: 'Lukla Flight Staging (Manthali / Ramechhap)',
    description:
      'During peak autumn and spring weeks, most Lukla flights operate from Manthali Airport (4–5h drive east of Kathmandu). Reconfirm airline departure terminal 48 hours prior.',
    status: 'verified',
    confidence: 'verified_official',
    adminNotes: 'Standard seasonal Civil Aviation notice.',
    expiresAt: '2026-12-31',
    isSeed: true,
  },
  {
    id: 'seed-rep-3',
    reporterId: 'seed-traveler-2',
    reporterType: 'tourist',
    category: 'unsafe_conditions',
    targetSlug: 'mustang-valley',
    locationName: 'Lower Mustang Afternoon Wind (Jomsom–Kagbeni)',
    description:
      'Strong dust winds routinely pick up along the Kali Gandaki riverbed after 11:30. Plan ridge walks and flights for early morning and carry sunglasses/buff.',
    status: 'open',
    confidence: 'community',
    adminNotes: '',
    isSeed: true,
  },
];

/**
 * One-word synonym and mood dictionary powering instant exploratory search.
 */
export const SEARCH_SYNONYMS: Record<string, string[]> = {
  mountain: ['mountain', 'alpine', 'himalaya', 'peak', 'everest', 'annapurna', 'langtang', 'ridge', 'sunrise', 'mustang', 'manaslu', 'dhaulagiri', 'kanchenjunga'],
  cold: ['cold', 'alpine', 'snow', 'glacier', 'cool', 'winter', 'high-altitude', 'semi-arid cold'],
  snow: ['snow', 'glacier', 'alpine', 'cold', 'everest', 'khumbu', 'langtang', 'mustang', 'poon hill', 'rara', 'dolpo', 'manaslu'],
  lake: ['lake', 'phewa', 'rara', 'gosaikunda', 'tilicho', 'phoksundo', 'begnas', 'boating', 'wetland', 'water', 'pond', 'reflection', 'ramsar'],
  nature: ['nature', 'forest', 'wildlife', 'lake', 'waterfall', 'tea', 'rhododendron', 'national park', 'conservation area', 'green', 'hills'],
  waterfall: ['waterfall', 'falls', 'jharanā', 'jharana', 'hyatung', 'tindhare', 'namaste', 'pachal', 'pokhara', 'devi', 'river'],
  trekking: ['trekking', 'trek', 'hike', 'short hike', 'trail', 'base camp', 'basecamp', 'circuit', 'everest', 'langtang', 'poon hill', 'mustang', 'rara', 'manaslu', 'dolpo'],
  basecamp: ['base camp', 'basecamp', 'everest', 'annapurna', 'mardi', 'makalu', 'kanchenjunga', 'api', 'dhaulagiri', 'manaslu'],
  peaceful: ['peaceful', 'quiet', 'serene', 'monastery', 'spiritual', 'retreat', 'rara', 'bandipur', 'ilam', 'lumbini', 'nagarkot', 'khaptad', 'hidden'],
  adventure: ['adventure', 'trekking', 'paragliding', 'safari', 'rafting', 'bungee', 'bungy', 'canyoning', 'road trip', 'challenging', '4wd', 'everest', 'mustang'],
  culture: ['culture', 'heritage', 'temple', 'newari', 'tharu', 'sherpa', 'monastery', 'spiritual', 'unesco', 'architecture', 'kathmandu', 'bhaktapur', 'bandipur', 'lumbini', 'janakpur'],
  cheap: ['cheap', 'budget', 'affordable', 'backpack', 'low-cost', 'homestay'],
  family: ['family', 'easy', 'kids', 'gentle', 'relaxed', 'accessible', 'boating', 'safari'],
  wildlife: ['wildlife', 'safari', 'rhino', 'tiger', 'bird', 'birdwatching', 'chitwan', 'bardiya', 'shuklaphanta', 'koshi tappu', 'jungle', 'river'],
  sunrise: ['sunrise', 'dawn', 'viewpoint', 'nagarkot', 'poon hill', 'pokhara', 'ilam', 'bandipur', 'pathibhara', 'kalinchowk', 'sailung'],
  tea: ['tea', 'ilam', 'kanyam', 'shree antu', 'green', 'hills', 'orthodox'],
  spiritual: ['spiritual', 'pilgrimage', 'monastery', 'temple', 'buddha', 'lumbini', 'janakpur', 'pashupati', 'muktinath', 'meditation', 'stupa'],
  unesco: ['unesco', 'heritage', 'kathmandu', 'bhaktapur', 'patan', 'lumbini', 'chitwan', 'sagarmatha', 'changunarayan', 'swayambhunath', 'boudhanath'],
  park: ['national park', 'conservation area', 'wildlife reserve', 'chitwan', 'bardiya', 'langtang', 'sagarmatha', 'rara', 'khaptad', 'shuklaphanta', 'makalu', 'shey phoksundo'],
  bridge: ['suspension bridge', 'baglung', 'dodhara chandani', 'karnali', 'kushma'],
  cave: ['cave', 'gufa', 'gupteshwor', 'maratika', 'halesi', 'siddha gufa', 'sky caves', 'mahendra'],
  rhododendron: ['rhododendron', 'tinjure', 'milke', 'jaljale', 'ghorepani', 'poon hill', 'khaptad', 'spring'],
  wetland: ['wetland', 'ramsar', 'ghodaghodi', 'koshi tappu', 'mai pokhari', 'gosaikunda', 'bis hazari', 'jagdíshpur', 'jagdishpur'],
  fort: ['fort', 'gadhi', 'makwanpur', 'sindhuligadhi', 'gorkha', 'palpa', 'tansen', 'nuwakot', 'amargadhi', 'kirtipur'],
};

export interface DestinationSearchFilters {
  query?: string;
  region?: string;
  category?: string;
  budgetTier?: BudgetTier | '';
  climate?: string;
  seasonMonth?: string;
  maxDays?: number;
  interests?: string[];
  sortBy?: 'relevance' | 'rating' | 'popularity' | 'cost_asc' | 'cost_desc';
  profile?: Partial<UserProfile> | null;
}

export function searchAndRankDestinations(
  destinations: Destination[],
  filters: DestinationSearchFilters = {}
): RankedDestination[] {
  const q = (filters.query ?? '').trim().toLowerCase();
  const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
  const expandedTokens = new Set<string>(tokens);
  for (const t of tokens) {
    const syns = SEARCH_SYNONYMS[t];
    if (syns) syns.forEach((s) => expandedTokens.add(s));
  }

  const results: RankedDestination[] = [];

  for (const dest of destinations) {
    if (filters.region && filters.region !== 'all' && dest.region.toLowerCase() !== filters.region.toLowerCase()) {
      continue;
    }
    if (filters.category && filters.category !== 'all' && dest.category.toLowerCase() !== filters.category.toLowerCase()) {
      continue;
    }
    if (filters.budgetTier && dest.budgetTier !== filters.budgetTier) {
      continue;
    }
    if (filters.climate && filters.climate !== 'all' && !dest.climate.toLowerCase().includes(filters.climate.toLowerCase())) {
      continue;
    }
    if (
      filters.seasonMonth &&
      filters.seasonMonth !== 'all' &&
      !dest.bestMonths.some((m) => m.toLowerCase() === filters.seasonMonth!.toLowerCase())
    ) {
      continue;
    }
    if (typeof filters.maxDays === 'number' && filters.maxDays > 0 && dest.recommendedDays > filters.maxDays) {
      continue;
    }

    const haystack = [
      dest.name,
      dest.slug,
      dest.province ?? '',
      dest.district ?? '',
      dest.municipality ?? '',
      ...(dest.alternateNames ?? []),
      dest.region,
      dest.category,
      dest.climate,
      dest.budgetTier,
      dest.difficulty,
      dest.shortDescription,
      dest.description,
      ...dest.tags,
      ...dest.thingsToDo,
      ...(dest.attractions ?? []),
      ...(dest.activities ?? []),
    ]
      .join(' ')
      .toLowerCase();

    let score = dest.popularityScore * 0.25 + dest.rating * 6;
    const matchReasons: string[] = [];

    if (tokens.length > 0) {
      let queryScore = 0;
      let matchedDirect = false;
      let matchedSynonym = false;

      for (const tok of tokens) {
        if (dest.name.toLowerCase().includes(tok)) {
          queryScore += 42;
          matchedDirect = true;
        } else if (dest.tags.some((tag) => tag.toLowerCase() === tok || tag.toLowerCase().includes(tok))) {
          queryScore += 28;
          matchedDirect = true;
        } else if (haystack.includes(tok)) {
          queryScore += 18;
          matchedDirect = true;
        }
        if (tok === 'cheap' && dest.budgetTier === 'budget') {
          queryScore += 32;
          matchedSynonym = true;
        }
        if (tok === 'family' && dest.difficulty === 'Easy') {
          queryScore += 24;
          matchedSynonym = true;
        }
      }

      for (const syn of expandedTokens) {
        if (!tokens.includes(syn) && haystack.includes(syn)) {
          queryScore += 9;
          matchedSynonym = true;
        }
      }

      if (queryScore === 0) continue;
      score += queryScore;

      if (matchedDirect) {
        matchReasons.push(`Matches "${filters.query!.trim()}"`);
      } else if (matchedSynonym) {
        matchReasons.push(`Related mood match for "${filters.query!.trim()}"`);
      }
    }

    if (filters.interests && filters.interests.length > 0) {
      const matchedInterests: string[] = [];
      for (const interest of filters.interests) {
        const words = interest.toLowerCase().split(/[\s&/-]+/).filter((w) => w.length >= 3);
        if (words.some((w) => haystack.includes(w))) {
          matchedInterests.push(interest);
          score += 14;
        }
      }
      if (matchedInterests.length === 0) continue;
      matchReasons.push(`Fits ${matchedInterests.slice(0, 2).join(' & ')}`);
    }

    if (filters.profile) {
      if (filters.profile.budgetTier && dest.budgetTier === filters.profile.budgetTier) {
        score += 10;
        matchReasons.push(`Matches your ${filters.profile.budgetTier} budget`);
      }
      if (filters.profile.travelPace === 'relaxed' && dest.difficulty === 'Easy') {
        score += 7;
        matchReasons.push('Relaxed-pace friendly');
      }
      if (filters.profile.interests && filters.profile.interests.length > 0 && !(filters.interests && filters.interests.length > 0)) {
        const hits = filters.profile.interests.filter((interest) =>
          interest
            .toLowerCase()
            .split(/[\s&/-]+/)
            .filter((w) => w.length >= 3)
            .some((w) => haystack.includes(w))
        );
        if (hits.length > 0) {
          score += Math.min(24, hits.length * 8);
          matchReasons.push(`Matches your interest in ${hits[0]}`);
        }
      }
    }

    if (matchReasons.length === 0) {
      if (dest.featured) matchReasons.push(`Popular ${dest.region} highlight`);
      else matchReasons.push(`Best in ${dest.bestMonths.slice(0, 3).join(', ')}`);
    }

    results.push({
      destination: dest,
      score: Math.round(score * 100) / 100,
      matchReasons: matchReasons.slice(0, 3),
    });
  }

  const sortBy = filters.sortBy ?? 'relevance';
  results.sort((a, b) => {
    if (sortBy === 'rating') {
      return b.destination.rating - a.destination.rating || b.destination.popularityScore - a.destination.popularityScore;
    }
    if (sortBy === 'popularity') {
      return b.destination.popularityScore - a.destination.popularityScore || b.destination.rating - a.destination.rating;
    }
    if (sortBy === 'cost_asc') {
      return a.destination.minDailyNpr - b.destination.minDailyNpr || a.destination.slug.localeCompare(b.destination.slug, 'en-US');
    }
    if (sortBy === 'cost_desc') {
      return b.destination.maxDailyNpr - a.destination.maxDailyNpr || a.destination.slug.localeCompare(b.destination.slug, 'en-US');
    }
    return b.score - a.score || b.destination.popularityScore - a.destination.popularityScore || a.destination.slug.localeCompare(b.destination.slug, 'en-US');
  });

  return results;
}

export interface CostEstimateInput {
  destinationSlugs: string[];
  days: number;
  travelers: number;
  includeGuide?: boolean;
  includeDomesticFlight?: boolean;
  catalog?: Destination[];
}

/**
 * Computes strictly monotonic Budget < Mid-range < Luxury breakdowns in NPR
 * for single or multi-stop Nepal itineraries.
 */
export function calculateTransparentCostEstimate(input: CostEstimateInput): {
  budget: CostBreakdown;
  midRange: CostBreakdown;
  luxury: CostBreakdown;
  tiers: CostBreakdown[];
} {
  const catalog = input.catalog && input.catalog.length > 0 ? input.catalog : SEED_DESTINATIONS;
  const days = Math.max(1, Math.min(30, Math.floor(input.days || 1)));
  const travelers = Math.max(1, Math.min(30, Math.floor(input.travelers || 1)));
  const stops = input.destinationSlugs
    .map((slug) => catalog.find((d) => d.slug === slug))
    .filter((d): d is Destination => Boolean(d));

  const avgMinDaily =
    stops.length > 0
      ? stops.reduce((s, d) => s + d.minDailyNpr, 0) / stops.length
      : 3800;
  const avgMaxDaily =
    stops.length > 0
      ? stops.reduce((s, d) => s + Math.max(d.maxDailyNpr, d.minDailyNpr * 2.2), 0) / stops.length
      : 12500;

  const hasHighTrek = stops.some((d) => d.elevationM >= 2900);
  const hasSafari = stops.some((d) =>
    [
      'chitwan-national-park',
      'bardiya-national-park',
      'shuklaphanta-national-park',
      'parsa-national-park',
      'koshi-tappu-wildlife-reserve',
    ].includes(d.slug)
  );
  const permitBasePerPerson = (hasHighTrek ? 4500 : 1200) + (hasSafari ? 2000 : 0);
  const extraStops = Math.max(0, stops.length - 1);

  const buildTier = (
    tier: BudgetTier,
    label: string,
    accomPerNightRoom: number,
    foodPerPersonDay: number,
    transportPerPersonLeg: number,
    activityMultiplier: number,
    guidePerDay: number,
    flightPerPerson: number
  ): CostBreakdown => {
    const rooms = Math.ceil(travelers / 2);
    const accommodationNpr = Math.round(rooms * days * accomPerNightRoom);
    const foodNpr = Math.round(travelers * days * foodPerPersonDay);
    const legs = Math.max(1, extraStops + 1);
    const transportNpr = Math.round(
      travelers * legs * transportPerPersonLeg + (input.includeDomesticFlight ? travelers * flightPerPerson : 0)
    );
    const activitiesPermitsNpr = Math.round(
      travelers * (permitBasePerPerson + days * 650 * activityMultiplier)
    );
    const guideNpr = input.includeGuide ? Math.round(days * guidePerDay) : 0;
    const subtotal = accommodationNpr + foodNpr + transportNpr + activitiesPermitsNpr + guideNpr;
    const contingencyNpr = Math.round(subtotal * 0.08);
    const totalNpr = subtotal + contingencyNpr;

    return {
      tier,
      label,
      accommodationNpr,
      foodNpr,
      transportNpr,
      activitiesPermitsNpr,
      guideNpr,
      contingencyNpr,
      totalNpr,
      perDayNpr: Math.round(totalNpr / days),
      perPersonNpr: Math.round(totalNpr / travelers),
    };
  };

  const budget = buildTier(
    'budget',
    'Budget',
    Math.round(Math.max(1600, avgMinDaily * 0.48)),
    Math.round(Math.max(1200, avgMinDaily * 0.36)),
    1800,
    0.8,
    3800,
    13500
  );

  const midBase = Math.max(avgMinDaily * 1.45, (avgMinDaily + avgMaxDaily) * 0.45);
  const midRange = buildTier(
    'mid-range',
    'Mid-range',
    Math.round(Math.max(budget.accommodationNpr / (Math.ceil(travelers / 2) * days) + 1800, midBase * 0.65)),
    Math.round(Math.max(2200, midBase * 0.34)),
    4200,
    1.5,
    5200,
    18500
  );

  const luxBase = Math.max(avgMaxDaily * 1.15, midBase * 1.85);
  const luxury = buildTier(
    'luxury',
    'Premium',
    Math.round(Math.max(midRange.accommodationNpr / (Math.ceil(travelers / 2) * days) + 6500, luxBase * 0.85)),
    Math.round(Math.max(4200, luxBase * 0.35)),
    9500,
    2.6,
    7800,
    26000
  );

  return {
    budget,
    midRange,
    luxury,
    tiers: [budget, midRange, luxury],
  };
}

const KNOWN_HUB_COORDS: Record<string, { lat: number; lng: number; name: string }> = {
  kathmandu: { lat: 27.7172, lng: 85.324, name: 'Kathmandu' },
  pokhara: { lat: 28.2096, lng: 83.9856, name: 'Pokhara' },
  chitwan: { lat: 27.5291, lng: 84.3542, name: 'Chitwan' },
  lumbini: { lat: 27.4698, lng: 83.2757, name: 'Lumbini' },
  nepalgunj: { lat: 28.05, lng: 81.6167, name: 'Nepalgunj' },
  bhadrapur: { lat: 26.5708, lng: 88.0794, name: 'Bhadrapur' },
  lukla: { lat: 27.6869, lng: 86.7297, name: 'Lukla' },
};

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export interface TravelDurationEstimate {
  from: string;
  to: string;
  approxDistanceKm: number;
  overlandHoursMin: number;
  overlandHoursMax: number;
  flightMinutes: number | null;
  note: string;
}

/**
 * Estimates realistic Nepal overland driving and domestic mountain flight times.
 */
export function estimateIntercityTravelHours(
  fromKey: string,
  toKey: string,
  catalog: Destination[] = SEED_DESTINATIONS
): TravelDurationEstimate {
  const resolvePoint = (key: string) => {
    const clean = key.trim().toLowerCase();
    const dest = catalog.find(
      (d) => d.slug === clean || d.name.toLowerCase().includes(clean)
    );
    if (dest) return { lat: dest.lat, lng: dest.lng, name: dest.name, slug: dest.slug };
    const hub = Object.entries(KNOWN_HUB_COORDS).find(([k]) => clean.includes(k));
    if (hub) return { ...hub[1], slug: hub[0] };
    return { ...KNOWN_HUB_COORDS.kathmandu, slug: 'kathmandu' };
  };

  const a = resolvePoint(fromKey);
  const b = resolvePoint(toKey);
  const pair = [a.slug, b.slug].sort().join('::');

  const curated: Record<string, Omit<TravelDurationEstimate, 'from' | 'to'>> = {
    'kathmandu::pokhara-phewa-lake': {
      approxDistanceKm: 204,
      overlandHoursMin: 6.5,
      overlandHoursMax: 9,
      flightMinutes: 25,
      note: 'Prithvi Highway widening can add 30–60 min; flights run frequently in clear weather.',
    },
    'kathmandu-bhaktapur-valley::pokhara-phewa-lake': {
      approxDistanceKm: 215,
      overlandHoursMin: 7,
      overlandHoursMax: 9.5,
      flightMinutes: 25,
      note: 'Tourist bus or private car via Mugling, or fly from KTM.',
    },
    'chitwan-national-park::kathmandu': {
      approxDistanceKm: 158,
      overlandHoursMin: 5,
      overlandHoursMax: 7,
      flightMinutes: 20,
      note: 'Fly KTM–Bharatpur (BHR) plus 40-min drive to Sauraha.',
    },
    'chitwan-national-park::pokhara-phewa-lake': {
      approxDistanceKm: 148,
      overlandHoursMin: 4.5,
      overlandHoursMax: 6.5,
      flightMinutes: 18,
      note: 'Direct tourist bus departs morning; seasonal Pokhara–Bharatpur flights available.',
    },
    'everest-khumbu-namche::kathmandu': {
      approxDistanceKm: 145,
      overlandHoursMin: 24,
      overlandHoursMax: 30,
      flightMinutes: 35,
      note: 'No road to Namche: 35-min flight to Lukla (often via Manthali in peak season) + 2 days trekking.',
    },
    'mustang-valley::pokhara-phewa-lake': {
      approxDistanceKm: 156,
      overlandHoursMin: 7,
      overlandHoursMax: 10,
      flightMinutes: 20,
      note: '4WD jeep via Beni & Tatopani; early-morning Pokhara–Jomsom flights are wind-sensitive.',
    },
    'kathmandu::langtang-valley': {
      approxDistanceKm: 122,
      overlandHoursMin: 6.5,
      overlandHoursMax: 8.5,
      flightMinutes: null,
      note: 'Overland jeep/bus to Syabrubesi trailhead, then 2–3 days trekking to Kyanjin Gompa.',
    },
    'kathmandu::nagarkot-dhulikhel': {
      approxDistanceKm: 32,
      overlandHoursMin: 1.5,
      overlandHoursMax: 2.2,
      flightMinutes: null,
      note: 'Paved hill drive via Bhaktapur.',
    },
    'bandipur-hilltop::kathmandu': {
      approxDistanceKm: 143,
      overlandHoursMin: 4.5,
      overlandHoursMax: 6,
      flightMinutes: null,
      note: 'Highway to Dumre, then 20-min climb up to Bandipur bazaar.',
    },
    'bandipur-hilltop::pokhara-phewa-lake': {
      approxDistanceKm: 75,
      overlandHoursMin: 2.5,
      overlandHoursMax: 3.5,
      flightMinutes: null,
      note: 'Easy half-day break along Prithvi Highway.',
    },
    'ilam-tea-gardens::kathmandu': {
      approxDistanceKm: 520,
      overlandHoursMin: 13,
      overlandHoursMax: 16,
      flightMinutes: 45,
      note: 'Fly KTM–Bhadrapur (45 min) then ~2.5–3h uphill jeep to Kanyam/Ilam.',
    },
    'kathmandu::rara-lake-mugu': {
      approxDistanceKm: 660,
      overlandHoursMin: 22,
      overlandHoursMax: 30,
      flightMinutes: 90,
      note: 'Two-leg flight KTM–Nepalgunj–Talcha (approx. 90 min flying time) + 2.5h walk.',
    },
    'kathmandu::lumbini-sacred-garden': {
      approxDistanceKm: 280,
      overlandHoursMin: 7.5,
      overlandHoursMax: 10,
      flightMinutes: 30,
      note: 'Fly KTM–Bhairahawa (BWA) plus 30-min drive to Sacred Garden.',
    },
  };

  if (curated[pair]) {
    return { from: a.name, to: b.name, ...curated[pair] };
  }

  const straightKm = haversineKm(a.lat, a.lng, b.lat, b.lng);
  if (straightKm < 5) {
    return {
      from: a.name,
      to: b.name,
      approxDistanceKm: Math.round(straightKm),
      overlandHoursMin: 0.5,
      overlandHoursMax: 1,
      flightMinutes: null,
      note: 'Local transfer within the same region.',
    };
  }

  // Nepal hill road tortuosity factor (~1.65x straight line) at ~28-36 km/h average
  const roadKm = Math.round(straightKm * 1.65);
  const minH = Math.max(1, Math.round((roadKm / 36) * 2) / 2);
  const maxH = Math.max(minH + 0.5, Math.round((roadKm / 26) * 2) / 2);
  const flightMinutes = straightKm > 110 ? Math.max(18, Math.round(straightKm / 6.5)) : null;

  return {
    from: a.name,
    to: b.name,
    approxDistanceKm: roadKm,
    overlandHoursMin: minH,
    overlandHoursMax: maxH,
    flightMinutes,
    note: 'Planning estimate accounting for winding hill highways; verify live conditions before departure.',
  };
}
