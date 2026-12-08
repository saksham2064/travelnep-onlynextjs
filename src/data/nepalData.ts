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

export function formatCurrency(amountNpr: number, currency: DisplayCurrency = 'NPR'): string {
  const safe = Number.isFinite(amountNpr) ? Math.max(0, amountNpr) : 0;
  const spec = CURRENCY_RATES_FROM_NPR[currency] ?? CURRENCY_RATES_FROM_NPR.NPR;
  const converted = Math.round(safe * spec.rate);
  return `${spec.symbol}${converted.toLocaleString('en-US')}`;
}

export function safeExternalUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export const SEED_DESTINATIONS: Destination[] = [
  {
    slug: 'pokhara-phewa-lake',
    name: 'Pokhara & Phewa Lake',
    region: 'Gandaki',
    category: 'Lakes & Mountains',
    climate: 'Temperate',
    shortDescription:
      'Glacial valley gateway to the Annapurnas with calm lake boating, Sarangkot sunrises, and easy waterfall trails.',
    description:
      'Set beneath the dramatic fishtail silhouette of Machapuchare, Pokhara balances serene lakeside mornings with world-class Himalayan staging. Row across Phewa Lake to Tal Barahi temple, climb to the World Peace Pagoda for panoramic ridge views, explore Devi’s Fall and Gupteshwor Cave, or base yourself here before entering the Annapurna Conservation Area.',
    imageUrl: '/images/dest_pokhara_1796488629586.jpg',
    lat: 28.2096,
    lng: 83.9856,
    elevationM: 822,
    budgetTier: 'mid-range',
    minDailyNpr: 3800,
    maxDailyNpr: 14500,
    recommendedDays: 3,
    visitDurationLabel: '2–4 days',
    difficulty: 'Easy',
    bestMonths: ['Feb', 'Mar', 'Apr', 'Oct', 'Nov', 'Dec'],
    tags: ['lake', 'mountain', 'nature', 'waterfall', 'peaceful', 'adventure', 'family', 'sunrise', 'boating', 'paragliding'],
    thingsToDo: [
      'Paddle a wooden doonga across Phewa Lake at sunrise',
      'Watch first light hit Annapurna South from Sarangkot',
      'Hike up to the World Peace Pagoda through Raniban forest',
      'Visit International Mountain Museum and Devi’s Fall',
      'Stroll lakeside cafes along Baidam road',
    ],
    howToReach:
      '25-minute domestic flight from Kathmandu to Pokhara International Airport, or 6–8 hour tourist bus / private car along Prithvi Highway (verify roadworks).',
    travelRequirements: 'No trekking permit needed for Pokhara city or Sarangkot day walks.',
    entryFeeNote: 'Free lakeside access; minor entry tickets for museums, caves, and World Peace Pagoda shuttle.',
    nearbySlugs: ['ghorepani-poon-hill', 'bandipur-hilltop', 'mustang-valley'],
    rating: 4.8,
    popularityScore: 98,
    featured: true,
    sourceName: 'Nepal Tourism Board & Curated Field Survey',
    lastVerifiedAt: '2026-10-15',
  },
  {
    slug: 'kathmandu-bhaktapur-valley',
    name: 'Kathmandu & Bhaktapur Valley',
    region: 'Bagmati',
    category: 'Culture & Heritage',
    climate: 'Temperate',
    shortDescription:
      'Living Newari architecture across medieval Durbar Squares, Boudhanath stupa, Swayambhunath, and pottery courtyards.',
    description:
      'The Kathmandu Valley concentrates seven UNESCO World Heritage monument zones within a single Himalayan bowl. Spend dawn circling Boudhanath Stupa with butter lamps, admire brick-and-timber artistry in Bhaktapur’s pedestrianized squares, visit Patan Museum’s bronze galleries, and taste Newari samay baji and juju dhau.',
    imageUrl: '/images/dest_kathmandu_1796488631857.jpg',
    lat: 27.671,
    lng: 85.4298,
    elevationM: 1400,
    budgetTier: 'budget',
    minDailyNpr: 3200,
    maxDailyNpr: 13500,
    recommendedDays: 3,
    visitDurationLabel: '2–4 days',
    difficulty: 'Easy',
    bestMonths: ['Feb', 'Mar', 'Apr', 'Sep', 'Oct', 'Nov', 'Dec'],
    tags: ['culture', 'heritage', 'temples', 'food', 'architecture', 'family', 'cheap', 'photography', 'history'],
    thingsToDo: [
      'Walk Bhaktapur Durbar Square, Taumadhi, and Pottery Square at dawn',
      'Join the kora around Boudhanath Stupa at dusk',
      'Climb Swayambhunath steps for valley panoramas',
      'Explore Patan Durbar Square and the metalwork museum',
      'Sample traditional Newari cuisine in Kirtipur or Patan',
    ],
    howToReach:
      'Primary international gateway via Tribhuvan International Airport (KTM). Bhaktapur is 45–75 minutes east of central Kathmandu by taxi depending on traffic.',
    travelRequirements: 'Standard Nepal tourist visa (on-arrival available for most nationalities; verify current embassy rules).',
    entryFeeNote: 'Municipal heritage fees vary by nationality (approx. NPR 1,000–1,800 per foreign visitor at Durbar Squares; verify counters on arrival).',
    nearbySlugs: ['nagarkot-dhulikhel', 'langtang-valley', 'bandipur-hilltop'],
    rating: 4.7,
    popularityScore: 96,
    featured: true,
    sourceName: 'UNESCO & Department of Archaeology Baseline',
    lastVerifiedAt: '2026-10-12',
  },
  {
    slug: 'everest-khumbu-namche',
    name: 'Everest Khumbu & Namche Bazaar',
    region: 'Koshi',
    category: 'High-Altitude Trek',
    climate: 'Alpine Cold',
    shortDescription:
      'Iconic Sherpa trading amphitheater at 3,440m with suspension bridges, crisp snow air, and first views of Everest and Ama Dablam.',
    description:
      'Following the glacial Dudh Koshi river north of Lukla, the trail crosses soaring prayer-flag suspension bridges to Namche Bazaar. Acclimatization day hikes to Hotel Everest View, Khumjung monastery, and Tengboche reveal monumental vistas of Everest, Lhotse, Nuptse, and Ama Dablam without requiring full Base Camp duration.',
    imageUrl: '/images/dest_everest_1796488631231.jpg',
    lat: 27.8069,
    lng: 86.714,
    elevationM: 3440,
    budgetTier: 'mid-range',
    minDailyNpr: 6800,
    maxDailyNpr: 22000,
    recommendedDays: 7,
    visitDurationLabel: '5–12 days',
    difficulty: 'Challenging',
    bestMonths: ['Mar', 'Apr', 'May', 'Oct', 'Nov'],
    tags: ['mountain', 'snow', 'cold', 'trekking', 'adventure', 'glacier', 'sherpa', 'monastery', 'photography'],
    thingsToDo: [
      'Cross Hillary Suspension Bridge above the Dudh Koshi confluence',
      'Acclimatization ridge walk to Everest View vantage above Namche',
      'Visit Khumjung and Tengboche monasteries',
      'Browse Saturday market and Sherpa Culture Museum in Namche',
      'Continue toward Dingboche or Everest Base Camp on longer itineraries',
    ],
    howToReach:
      'Mountain flight from Kathmandu or Ramechhap (Manthali, peak seasons) to Lukla (2,860m), followed by 2 days on foot via Phakding. Always hold 1–2 weather buffer days.',
    travelRequirements: 'Sagarmatha National Park Entry Permit + Khumbu Pasang Lhamu Rural Municipality Permit. Licensed guide strongly recommended.',
    entryFeeNote: 'Combined local & national park permits approx. NPR 5,000–6,000 for foreign nationals (verify current rate at Lukla/Monjo checkpoints).',
    nearbySlugs: ['kathmandu-bhaktapur-valley', 'nagarkot-dhulikhel', 'ilam-tea-gardens'],
    rating: 4.9,
    popularityScore: 95,
    featured: true,
    sourceName: 'Sagarmatha National Park & Khumbu Field Log',
    lastVerifiedAt: '2026-10-18',
  },
  {
    slug: 'chitwan-national-park',
    name: 'Chitwan National Park',
    region: 'Bagmati',
    category: 'Wildlife & Safari',
    climate: 'Subtropical',
    shortDescription:
      'Lowland Terai UNESCO sanctuary protecting greater one-horned rhinos, gharials, Bengal tigers, and 500+ bird species.',
    description:
      'Descending from the cool hills to the warm Rapti floodplain transforms Nepal into sal forest, oxbow lakes, and towering elephant grass. Drift quietly by dugout canoe past basking gharials, join regulated naturalist-led jeep or walking safaris, and learn Tharu village traditions in Sauraha or quieter western Kasara and Meghauli.',
    imageUrl: '/images/dest_chitwan_1796488633074.jpg',
    lat: 27.5291,
    lng: 84.3542,
    elevationM: 150,
    budgetTier: 'mid-range',
    minDailyNpr: 4500,
    maxDailyNpr: 19500,
    recommendedDays: 3,
    visitDurationLabel: '2–3 days',
    difficulty: 'Easy',
    bestMonths: ['Jan', 'Feb', 'Mar', 'Oct', 'Nov', 'Dec'],
    tags: ['wildlife', 'nature', 'safari', 'family', 'river', 'birds', 'warm', 'culture', 'peaceful'],
    thingsToDo: [
      'Morning dugout canoe float along the Rapti River',
      'Shared or private regulated jeep safari with licensed naturalist',
      'Visit Bishhazari (Twenty Thousand) Lakes wetland',
      'Watch sunset over the Rapti riverbank in Sauraha or Meghauli',
      'Explore Tharu Cultural Museum and community village walk',
    ],
    howToReach:
      '20-minute flight from Kathmandu to Bharatpur (BHR) plus 40-minute drive to Sauraha, or 5–7 hours overland from Kathmandu/Pokhara.',
    travelRequirements: 'Chitwan National Park entry ticket mandatory for all buffer-zone & core-park safaris.',
    entryFeeNote: 'Park entry approx. NPR 2,000 for foreign visitors, NPR 1,000 SAARC, NPR 150 Nepali nationals (verify at park gate).',
    nearbySlugs: ['lumbini-sacred-garden', 'bandipur-hilltop', 'pokhara-phewa-lake'],
    rating: 4.7,
    popularityScore: 91,
    featured: true,
    sourceName: 'DNPWC Baseline & Conservation Guidelines',
    lastVerifiedAt: '2026-10-10',
  },
  {
    slug: 'mustang-valley',
    name: 'Mustang & Kali Gandaki Valley',
    region: 'Gandaki',
    category: 'Trans-Himalayan',
    climate: 'Semi-Arid Cold',
    shortDescription:
      'Rain-shadow canyon kingdom of ochre cliffs, wind-carved caves, apple orchards in Marpha, Muktinath, and ancient Tibetan monasteries.',
    description:
      'Lying north of the Annapurna and Dhaulagiri massifs, Mustang sits in a dramatic Himalayan rain shadow—making Lower Mustang (Marpha, Jomsom, Kagbeni, Muktinath) and Upper Mustang (Lo Manthang) rewarding even during monsoon months. Expect stark desert light, sky caves, fluttering prayer flags, and crisp afternoon winds.',
    imageUrl: '/images/dest_mustang_1796488634698.jpg',
    lat: 28.7842,
    lng: 83.7294,
    elevationM: 2800,
    budgetTier: 'mid-range',
    minDailyNpr: 5200,
    maxDailyNpr: 24000,
    recommendedDays: 5,
    visitDurationLabel: '4–8 days',
    difficulty: 'Moderate',
    bestMonths: ['Mar', 'Apr', 'May', 'Jun', 'Sep', 'Oct', 'Nov'],
    tags: ['mountain', 'cold', 'snow', 'adventure', 'monastery', 'road trip', 'culture', 'photography', 'monsoon-friendly'],
    thingsToDo: [
      'Wander whitewashed stone alleys and apple orchards of Marpha',
      'Visit Kagbeni medieval gateway and Muktinath sacred complex (3,800m)',
      'Drive or trek across Kali Gandaki valley towards Lo Manthang (Upper Mustang)',
      'Explore Dhumba Lake below Nilgiri peaks',
      'Taste local buckwheat pancakes and marpha apple cider',
    ],
    howToReach:
      '20-minute weather-sensitive flight from Pokhara to Jomsom, or 7–10 hour 4WD jeep drive via Beni and Tatopani hot springs.',
    travelRequirements: 'ACAP permit required for Lower Mustang. Upper Mustang (beyond Kagbeni) requires a Restricted Area Permit + licensed guide for foreign visitors.',
    entryFeeNote: 'ACAP approx. NPR 3,000; Upper Mustang Restricted Permit set by Dept. of Immigration (verify official USD tariff before booking).',
    nearbySlugs: ['pokhara-phewa-lake', 'ghorepani-poon-hill'],
    rating: 4.9,
    popularityScore: 90,
    featured: true,
    sourceName: 'ACAP & Department of Immigration Reference',
    lastVerifiedAt: '2026-10-14',
  },
  {
    slug: 'ghorepani-poon-hill',
    name: 'Ghorepani & Poon Hill',
    region: 'Gandaki',
    category: 'Short Trek',
    climate: 'Cool Alpine',
    shortDescription:
      'Classic 3–4 day rhododendron-forest ridge walk culminating in golden sunrise over Dhaulagiri and Annapurna I.',
    description:
      'Ideal for first-time Himalayan trekkers and families with sturdy legs, the Ghorepani–Poon Hill circuit winds through stone-paved Magar and Gurung villages (Ulleri, Ghorepani, Tadapani, Ghandruk). In spring the hillsides ignite with scarlet and pink rhododendrons; in autumn the razor-sharp 3,210m summit ridge overlooks two 8,000-meter giants.',
    imageUrl: '/images/dest_poon_hill_1796737813909.jpg',
    lat: 28.4017,
    lng: 83.6928,
    elevationM: 3210,
    budgetTier: 'budget',
    minDailyNpr: 3400,
    maxDailyNpr: 8200,
    recommendedDays: 4,
    visitDurationLabel: '3–4 days',
    difficulty: 'Moderate',
    bestMonths: ['Feb', 'Mar', 'Apr', 'Oct', 'Nov', 'Dec'],
    tags: ['mountain', 'trekking', 'sunrise', 'snow', 'cold', 'nature', 'waterfall', 'cheap', 'forest', 'rhododendron'],
    thingsToDo: [
      'Dawn ascent to Poon Hill tower (3,210m) for Annapurna & Dhaulagiri panorama',
      'Walk ancient stone staircases through Ulleri and Banthanti',
      'Stay in a warm wooden teahouse inside Ghorepani rhododendron woods',
      'Loop out through scenic Ghandruk Gurung heritage village',
    ],
    howToReach:
      '2–3 hour jeep drive from Pokhara to Nayapul / Hile / Ulleri trailhead; loop returns from Ghandruk to Pokhara in ~3 hours.',
    travelRequirements: 'ACAP permit required (verify latest Nepal Tourism Board guide rules for foreign trekkers).',
    entryFeeNote: 'ACAP permit approx. NPR 3,000 + small local Poon Hill sunrise viewpoint fee.',
    nearbySlugs: ['pokhara-phewa-lake', 'mustang-valley', 'bandipur-hilltop'],
    rating: 4.8,
    popularityScore: 89,
    featured: true,
    sourceName: 'ACAP Trail Baseline',
    lastVerifiedAt: '2026-10-16',
  },
  {
    slug: 'rara-lake-mugu',
    name: 'Rara Lake (Mugu)',
    region: 'Karnali',
    category: 'Lakes & Wilderness',
    climate: 'Alpine Cold',
    shortDescription:
      'Nepal’s largest alpine lake at 2,990m—mirror-still cobalt water rimmed by spruce, pine, and snow ridges far from crowds.',
    description:
      'Tucked deep inside remote Karnali province, Rara Lake shifts between deep indigo, emerald, and silver across a single afternoon. Quiet pine trails circle the 10.8 km shoreline, and the climb to Murma Top (3,726m) frames the entire basin against far-western Himalayan peaks. Facilities are modest—pack layers, cash, and patience for weather.',
    imageUrl: '/images/dest_rara_lake_1796737815073.jpg',
    lat: 29.5289,
    lng: 82.0886,
    elevationM: 2990,
    budgetTier: 'mid-range',
    minDailyNpr: 4200,
    maxDailyNpr: 11500,
    recommendedDays: 5,
    visitDurationLabel: '4–6 days',
    difficulty: 'Moderate',
    bestMonths: ['Apr', 'May', 'Sep', 'Oct', 'Nov'],
    tags: ['lake', 'peaceful', 'nature', 'cold', 'snow', 'mountain', 'remote', 'photography', 'adventure'],
    thingsToDo: [
      'Walk or cycle the quiet pine-lined lakeshore loop',
      'Hike to Murma Top viewpoint for full basin panoramas',
      'Boat across calm morning water with snow reflections',
      'Birdwatch migrating waterfowl and explore Rara National Park meadows',
    ],
    howToReach:
      'Fly Kathmandu → Nepalgunj → Talcha Airport (weather-sensitive) plus 2.5-hour walk to the lake, or multi-day scenic 4WD road trip via Surkhet & Jumla.',
    travelRequirements: 'Rara National Park entry permit issued at park checkpoint.',
    entryFeeNote: 'Approx. NPR 3,000 foreign visitors, NPR 1,500 SAARC, NPR 100 Nepali nationals (carry NPR cash).',
    nearbySlugs: ['pokhara-phewa-lake', 'mustang-valley'],
    rating: 4.9,
    popularityScore: 84,
    featured: false,
    sourceName: 'Rara National Park Field Notes',
    lastVerifiedAt: '2026-10-08',
  },
  {
    slug: 'langtang-valley',
    name: 'Langtang Valley & Kyanjin Gompa',
    region: 'Bagmati',
    category: 'High-Altitude Trek',
    climate: 'Alpine Cold',
    shortDescription:
      'Closest high-glacial valley trek to Kathmandu with Tamang hospitality, yak cheese dairies, and towering Langtang Lirung.',
    description:
      'Accessible directly by overland road north of Kathmandu—skipping domestic mountain flights—Langtang climbs through bamboo forest and waterfalls to wide U-shaped glacial pastures at Kyanjin Gompa (3,870m). Resilient Tamang villages welcome trekkers along trails beneath Langtang Lirung (7,227m), with rewarding day climbs up Kyanjin Ri or Tserko Ri.',
    imageUrl: '/images/dest_langtang_valley_1796737816544.jpg',
    lat: 28.2139,
    lng: 85.5665,
    elevationM: 3870,
    budgetTier: 'budget',
    minDailyNpr: 3800,
    maxDailyNpr: 9800,
    recommendedDays: 7,
    visitDurationLabel: '6–8 days',
    difficulty: 'Moderate',
    bestMonths: ['Mar', 'Apr', 'May', 'Oct', 'Nov'],
    tags: ['trekking', 'mountain', 'snow', 'cold', 'glacier', 'waterfall', 'culture', 'nature', 'cheap'],
    thingsToDo: [
      'Trek beside the Langtang Khola from Syabrubesi through Lama Hotel',
      'Visit historic Kyanjin Gompa and local yak cheese factory',
      'Climb Kyanjin Ri (4,773m) for sweeping glacier views',
      'Experience Tamang stone architecture and hospitality',
    ],
    howToReach:
      '6–8 hour jeep or local bus north from Kathmandu to Syabrubesi (check Pasang Lhamu Highway landslide conditions after rain).',
    travelRequirements: 'Langtang National Park entry permit; licensed guide check recommended per current NTB policy.',
    entryFeeNote: 'Park entry approx. NPR 3,000 foreign visitors at Dhunche checkpoint.',
    nearbySlugs: ['kathmandu-bhaktapur-valley', 'nagarkot-dhulikhel'],
    rating: 4.8,
    popularityScore: 86,
    featured: false,
    sourceName: 'Langtang National Park Reference',
    lastVerifiedAt: '2026-10-11',
  },
  {
    slug: 'lumbini-sacred-garden',
    name: 'Lumbini Sacred Garden',
    region: 'Lumbini',
    category: 'Spiritual & Heritage',
    climate: 'Subtropical',
    shortDescription:
      'UNESCO-listed birthplace of Siddhartha Gautama with Maya Devi Temple, Ashoka Pillar, tranquil ponds, and international monasteries.',
    description:
      'Designed around a peaceful master plan by architect Kenzo Tange, Lumbini invites slow contemplation across leafy canals and wetlands. Visit the Maya Devi Temple and 3rd-century BCE Ashoka Pillar, cycle past distinct monastic complexes built by Buddhist communities from over 25 countries, and watch Sarus cranes in surrounding fields.',
    imageUrl: '/images/dest_lumbini_garden_1796737817222.jpg',
    lat: 27.4698,
    lng: 83.2757,
    elevationM: 150,
    budgetTier: 'budget',
    minDailyNpr: 2800,
    maxDailyNpr: 11000,
    recommendedDays: 2,
    visitDurationLabel: '1–2 days',
    difficulty: 'Easy',
    bestMonths: ['Jan', 'Feb', 'Mar', 'Oct', 'Nov', 'Dec'],
    tags: ['culture', 'peaceful', 'spiritual', 'heritage', 'family', 'cheap', 'monastery', 'cycling', 'warm'],
    thingsToDo: [
      'Meditate beside the Puskarini Sacred Pond and Maya Devi Temple',
      'Read the Brahmi inscription on the Ashoka Pillar',
      'Cycle or take an electric rickshaw through the East and West Monastic Zones',
      'Walk to the World Peace Pagoda and Lumbini Crane Sanctuary',
    ],
    howToReach:
      '30-minute flight from Kathmandu to Gautam Buddha Airport (BWA, Bhairahawa) plus 30-minute taxi, or 4.5 hours overland from Chitwan.',
    travelRequirements: 'Standard Nepal visa; modest clothing and shoes removed inside sacred garden sanctuaries.',
    entryFeeNote: 'Modest Maya Devi Temple ticket for international visitors (verify camera fee at gate).',
    nearbySlugs: ['chitwan-national-park', 'pokhara-phewa-lake'],
    rating: 4.6,
    popularityScore: 82,
    featured: false,
    sourceName: 'Lumbini Development Trust Baseline',
    lastVerifiedAt: '2026-10-05',
  },
  {
    slug: 'nagarkot-dhulikhel',
    name: 'Nagarkot & Dhulikhel Ridge',
    region: 'Bagmati',
    category: 'Hill Station',
    climate: 'Cool Temperate',
    shortDescription:
      'Easy rim-of-the-valley mountain retreat with clear-morning Langtang-to-Everest ridge views and gentle village walks.',
    description:
      'Perched above the eastern edge of Kathmandu Valley at 2,175m, Nagarkot and neighboring Newari town Dhulikhel offer crisp air, pine-scented footpaths, and sweeping Himalayan dawns without multi-day trekking. Connect Nagarkot to UNESCO-listed Changu Narayan temple along a scenic 3–4 hour downhill ridge walk.',
    imageUrl: '',
    lat: 27.7174,
    lng: 85.5206,
    elevationM: 2175,
    budgetTier: 'mid-range',
    minDailyNpr: 3600,
    maxDailyNpr: 15000,
    recommendedDays: 2,
    visitDurationLabel: '1–2 days',
    difficulty: 'Easy',
    bestMonths: ['Jan', 'Feb', 'Mar', 'Apr', 'Oct', 'Nov', 'Dec'],
    tags: ['mountain', 'sunrise', 'peaceful', 'family', 'short hike', 'nature', 'cold', 'weekend'],
    thingsToDo: [
      'Watch sunrise light sweep across the Langtang & Jugal ranges',
      'Walk the 12 km ridge trail from Nagarkot to Changu Narayan Temple',
      'Climb the 1,000 steps to Kali Temple viewpoint in Dhulikhel',
      'Day excursion to Namo Buddha hilltop monastery',
    ],
    howToReach: '1.5–2 hour private car or taxi east from Kathmandu via Bhaktapur.',
    travelRequirements: 'No trekking permits required.',
    entryFeeNote: 'Small municipal entry fee at Nagarkot gate (verify locally).',
    nearbySlugs: ['kathmandu-bhaktapur-valley', 'langtang-valley'],
    rating: 4.5,
    popularityScore: 80,
    featured: false,
    sourceName: 'Bagmati Tourism Reference',
    lastVerifiedAt: '2026-10-09',
  },
  {
    slug: 'bandipur-hilltop',
    name: 'Bandipur Heritage Hilltop',
    region: 'Gandaki',
    category: 'Culture & Hilltown',
    climate: 'Temperate',
    shortDescription:
      'Car-free preserved Newari bazaar ridge halfway between Kathmandu and Pokhara with terracotta balconies and Marsyangdi views.',
    description:
      'Breaking the highway journey between Kathmandu and Pokhara, Bandipur rises 400m above the Marsyangdi valley to a flagstone promenade lined with 18th-century Newari townhouses, bougainvillea courtyards, and boutique guesthouses. Mornings reveal Dhaulagiri, Annapurna, Manaslu, and Ganesh Himal floating above valley fog.',
    imageUrl: '/images/dest_bandipur_town_1796737818605.jpg',
    lat: 27.9375,
    lng: 84.4061,
    elevationM: 1030,
    budgetTier: 'budget',
    minDailyNpr: 2900,
    maxDailyNpr: 10500,
    recommendedDays: 2,
    visitDurationLabel: '1–2 days',
    difficulty: 'Easy',
    bestMonths: ['Feb', 'Mar', 'Apr', 'Oct', 'Nov', 'Dec'],
    tags: ['culture', 'peaceful', 'cheap', 'family', 'architecture', 'sunrise', 'food', 'photography'],
    thingsToDo: [
      'Stroll the pedestrianized main bazaar at golden hour',
      'Watch valley fog lift from Tundikhel meadow or Thani Mai ridge',
      'Hike down to Siddha Gufa limestone cave with a local guide',
      'Visit Khadga Devi temple and nearby Magar village of Ramkot',
    ],
    howToReach: 'Turn south off Prithvi Highway at Dumre (~4.5h from Kathmandu or ~2.5h from Pokhara), then 20-minute uphill drive or cable car.',
    travelRequirements: 'No permits required.',
    entryFeeNote: 'Free village access; small cave guide fee for Siddha Gufa.',
    nearbySlugs: ['pokhara-phewa-lake', 'chitwan-national-park', 'kathmandu-bhaktapur-valley'],
    rating: 4.7,
    popularityScore: 83,
    featured: false,
    sourceName: 'Gandaki Heritage Survey',
    lastVerifiedAt: '2026-10-06',
  },
  {
    slug: 'ilam-tea-gardens',
    name: 'Ilam & Kanyam Tea Gardens',
    region: 'Koshi',
    category: 'Tea & Highlands',
    climate: 'Cool Temperate',
    shortDescription:
      'Rolling emerald orthodox-tea hills of far-eastern Nepal with misty Antu Danda sunrises overlooking Kanchenjunga.',
    description:
      'Far from the standard Kathmandu–Pokhara loop, Ilam drapes steep Mahabharat ridges in terraced green tea estates dating to the 19th century. Sip first-flush Himalayan orthodox tea beside Kanyam slopes, rise early at Shree Antu for blazing sunrises over Kanchenjunga, and stroll quiet Mai Pokhari wetland shrines.',
    imageUrl: '/images/dest_ilam_tea_1796737819051.jpg',
    lat: 26.9094,
    lng: 87.9282,
    elevationM: 1600,
    budgetTier: 'budget',
    minDailyNpr: 2600,
    maxDailyNpr: 7800,
    recommendedDays: 3,
    visitDurationLabel: '2–4 days',
    difficulty: 'Easy',
    bestMonths: ['Feb', 'Mar', 'Apr', 'Sep', 'Oct', 'Nov', 'Dec'],
    tags: ['nature', 'peaceful', 'cheap', 'tea', 'sunrise', 'family', 'waterfall', 'photography', 'hills', 'green'],
    thingsToDo: [
      'Walk terraced orthodox tea estates in Kanyam and Ilam Bazaar',
      'Watch sunrise over Kanchenjunga from Shree Antu Danda',
      'Explore Mai Pokhari Ramsar wetland and cedar forest',
      'Taste fresh chhurpi, lolipop sweets, and local orthodox teas',
    ],
    howToReach:
      '45-minute flight from Kathmandu to Bhadrapur (BDP), followed by a scenic 2.5–3 hour uphill jeep ride through Fikkal and Kanyam.',
    travelRequirements: 'No trekking permit required.',
    entryFeeNote: 'Free tea garden walks along public paths; minor entry fee at Mai Pokhari.',
    nearbySlugs: ['everest-khumbu-namche', 'kathmandu-bhaktapur-valley'],
    rating: 4.7,
    popularityScore: 79,
    featured: false,
    sourceName: 'Koshi Tourism & Tea Board Baseline',
    lastVerifiedAt: '2026-10-04',
  },
];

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
  mountain: ['mountain', 'alpine', 'himalaya', 'peak', 'everest', 'annapurna', 'langtang', 'ridge', 'sunrise', 'mustang'],
  cold: ['cold', 'alpine', 'snow', 'glacier', 'cool', 'winter', 'high-altitude', 'semi-arid cold'],
  snow: ['snow', 'glacier', 'alpine', 'cold', 'everest', 'khumbu', 'langtang', 'mustang', 'poon hill', 'rara'],
  lake: ['lake', 'phewa', 'rara', 'boating', 'wetland', 'water', 'pond', 'reflection'],
  nature: ['nature', 'forest', 'wildlife', 'lake', 'waterfall', 'tea', 'rhododendron', 'national park', 'green', 'hills'],
  waterfall: ['waterfall', 'pokhara', 'devi', 'langtang', 'poon hill', 'ilam', 'river', 'nature'],
  trekking: ['trekking', 'trek', 'hike', 'short hike', 'trail', 'everest', 'langtang', 'poon hill', 'mustang', 'rara'],
  peaceful: ['peaceful', 'quiet', 'serene', 'monastery', 'spiritual', 'retreat', 'rara', 'bandipur', 'ilam', 'lumbini', 'nagarkot'],
  adventure: ['adventure', 'trekking', 'paragliding', 'safari', 'road trip', 'challenging', '4wd', 'everest', 'mustang'],
  culture: ['culture', 'heritage', 'temple', 'newari', 'monastery', 'spiritual', 'unesco', 'architecture', 'kathmandu', 'bhaktapur', 'bandipur', 'lumbini'],
  cheap: ['cheap', 'budget', 'affordable', 'backpack', 'low-cost'],
  family: ['family', 'easy', 'kids', 'gentle', 'relaxed', 'accessible', 'boating', 'safari'],
  wildlife: ['wildlife', 'safari', 'rhino', 'tiger', 'bird', 'chitwan', 'jungle', 'river'],
  sunrise: ['sunrise', 'dawn', 'viewpoint', 'nagarkot', 'poon hill', 'pokhara', 'ilam', 'bandipur'],
  tea: ['tea', 'ilam', 'kanyam', 'green', 'hills', 'orthodox'],
  spiritual: ['spiritual', 'monastery', 'temple', 'buddha', 'lumbini', 'meditation', 'stupa'],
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
      dest.region,
      dest.category,
      dest.climate,
      dest.budgetTier,
      dest.difficulty,
      dest.shortDescription,
      dest.description,
      ...dest.tags,
      ...dest.thingsToDo,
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
      return a.destination.minDailyNpr - b.destination.minDailyNpr || a.destination.slug.localeCompare(b.destination.slug);
    }
    if (sortBy === 'cost_desc') {
      return b.destination.maxDailyNpr - a.destination.maxDailyNpr || a.destination.slug.localeCompare(b.destination.slug);
    }
    return b.score - a.score || b.destination.popularityScore - a.destination.popularityScore || a.destination.slug.localeCompare(b.destination.slug);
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
  const hasSafari = stops.some((d) => d.slug === 'chitwan-national-park');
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
