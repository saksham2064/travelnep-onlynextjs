export type BudgetTier = 'budget' | 'mid-range' | 'luxury';
export type BusinessPriceRange = 'budget' | 'mid-range' | 'premium';
export type DisplayCurrency = 'NPR' | 'USD' | 'EUR' | 'GBP' | 'INR' | 'AUD';
export type BillingCurrency = 'NPR' | 'USD';
export type AccountType = 'tourist' | 'business';
export type VisitorType = 'international' | 'domestic' | '';
export type TravelPace = 'relaxed' | 'balanced' | 'fast' | '';
export type BusinessCategory =
  | 'Hotel'
  | 'Restaurant'
  | 'Trekking Agency'
  | 'Guide'
  | 'Transport';
export type VerificationStatus = 'pending' | 'verified' | 'rejected';
export type ModerationStatus = 'approved' | 'flagged' | 'removed';
export type ReportCategory =
  | 'closed_destination'
  | 'incorrect_price'
  | 'road_blockage'
  | 'unsafe_conditions'
  | 'wrong_location'
  | 'incorrect_business'
  | 'outdated_info'
  | 'other';
export type ReportStatus = 'open' | 'verified' | 'resolved' | 'dismissed';
export type ReportConfidence = 'unverified' | 'community' | 'verified_official';
export type TripStatus = 'draft' | 'planned' | 'completed';
export type PlanTier = 'free' | 'pro';
export type PaymentProvider = 'none' | 'qr_manual';
export type UpgradeRequestStatus = 'pending' | 'approved' | 'rejected';
export type AiProviderMode = 'auto' | 'gemini' | 'ollama';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  accountType: AccountType;
  country: string;
  visitorType: VisitorType;
  preferredDates: string;
  travelersCount: number;
  budgetTier: BudgetTier | '';
  tripDurationDays: number;
  accommodationType: string;
  travelPace: TravelPace;
  transportPref: string;
  interests: string[];
  accessibilityNotes: string;
  language: string;
  onboardingCompleted: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Destination {
  slug: string;
  name: string;
  region: string;
  category: string;
  climate: string;
  shortDescription: string;
  description: string;
  imageUrl: string;
  imagePublicId?: string;
  lat: number;
  lng: number;
  elevationM: number;
  budgetTier: BudgetTier;
  minDailyNpr: number;
  maxDailyNpr: number;
  recommendedDays: number;
  visitDurationLabel: string;
  difficulty: string;
  bestMonths: string[];
  tags: string[];
  thingsToDo: string[];
  howToReach: string;
  travelRequirements: string;
  entryFeeNote: string;
  nearbySlugs: string[];
  rating: number;
  popularityScore: number;
  featured: boolean;
  sourceName: string;
  lastVerifiedAt: string;
  updatedAt?: unknown;
}

export interface RankedDestination {
  destination: Destination;
  score: number;
  matchReasons: string[];
}

export interface Business {
  id: string;
  ownerId: string;
  name: string;
  category: BusinessCategory;
  region: string;
  destinationSlug: string;
  description: string;
  priceRange: BusinessPriceRange;
  minPriceNpr: number;
  maxPriceNpr: number;
  contactPhone: string;
  whatsapp: string;
  bookingUrl: string;
  bookingInstructions: string;
  openingHours: string;
  facilities: string[];
  services: string[];
  lat: number;
  lng: number;
  imageUrl: string;
  imagePublicId?: string;
  availabilityNote: string;
  verificationStatus: VerificationStatus;
  isVerified: boolean;
  rating?: number;
  reviewCount?: number;
  viewCount: number;
  enquiryCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
  isSeed?: boolean;
}

export interface TripActivity {
  timeOfDay: 'Morning' | 'Afternoon' | 'Evening';
  title: string;
  description: string;
  estimatedCostNpr: number;
  durationLabel?: string;
}

export interface TripDay {
  dayNumber: number;
  date: string;
  title: string;
  destinationSlug: string;
  accommodationArea: string;
  transportSuggestion: string;
  estimatedTravelTime: string;
  estimatedDayCostNpr: number;
  practicalNotes: string;
  uncertaintyNote: string;
  activities: TripActivity[];
}

export interface Trip {
  id: string;
  ownerId: string;
  title: string;
  startLocation: string;
  region: string;
  destinationSlugs: string[];
  startDate: string;
  endDate: string;
  travelers: number;
  budgetTier: BudgetTier;
  currency: DisplayCurrency;
  estimatedTotalNpr: number;
  interests: string[];
  travelStyle: string;
  transportPref: string;
  accommodationPref: string;
  specialRequirements: string;
  days: TripDay[];
  status: TripStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SavedDestination {
  id: string;
  userId: string;
  destinationSlug: string;
  destinationName: string;
  createdAt?: unknown;
}

export interface Review {
  id: string;
  authorId: string;
  authorName: string;
  targetType: 'destination' | 'business';
  targetId: string;
  businessOwnerId?: string;
  rating: number;
  title: string;
  body: string;
  visitMonth?: string;
  moderationStatus: ModerationStatus;
  businessResponse: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  isSeed?: boolean;
}

export interface ConditionReport {
  id: string;
  reporterId: string;
  reporterType: 'tourist' | 'business' | 'admin';
  category: ReportCategory;
  targetSlug: string;
  locationName: string;
  description: string;
  status: ReportStatus;
  confidence: ReportConfidence;
  adminNotes: string;
  expiresAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  isSeed?: boolean;
}

export interface AuditLog {
  id: string;
  actorId: string;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
  createdAt?: unknown;
}

export interface UserWallet {
  user_id: string;
  plan_tier: PlanTier;
  region_currency: BillingCurrency;
  free_credits_balance: number;
  paid_credits_balance: number;
  credits_balance: number;
  last_daily_claim: number; // ms epoch normalized on client
  subscription_expires_at: number | null; // ms epoch or null
  payment_provider: PaymentProvider;
  createdAt?: number;
  updatedAt?: number;
}

export interface ProUpgradeRequest {
  id: string;
  user_id: string;
  user_email: string;
  display_name: string;
  region_currency: BillingCurrency;
  amount_minor: 449 | 1999;
  payment_method: 'qr_manual';
  reference_code: string;
  status: UpgradeRequestStatus;
  admin_note: string;
  createdAt?: number;
  updatedAt?: number;
}

export interface CustomPrompt {
  id: string;
  owner_id: string;
  title: string;
  system_note: string;
  starter_text: string;
  createdAt?: number;
  updatedAt?: number;
}

export interface WeatherDay {
  date: string;
  weatherCode: number;
  label: string;
  tempMaxC: number;
  tempMinC: number;
  precipProbPct: number;
  precipSumMm: number;
  snowfallCm: number;
  windMaxKmh: number;
}

export interface WeatherForecast {
  lat: number;
  lng: number;
  timezone: string;
  fetchedAt: string;
  current: {
    tempC: number;
    windKmh: number;
    weatherCode: number;
    label: string;
    isDay: boolean;
  };
  daily: WeatherDay[];
  alerts: string[];
}

export interface CostBreakdown {
  tier: BudgetTier;
  label: string;
  accommodationNpr: number;
  foodNpr: number;
  transportNpr: number;
  activitiesPermitsNpr: number;
  guideNpr: number;
  contingencyNpr: number;
  totalNpr: number;
  perDayNpr: number;
  perPersonNpr: number;
}

export interface BillingErrorPayload {
  error: string;
  code: 'INSUFFICIENT_CREDITS' | 'GUEST_LIMIT_REACHED' | 'PRO_REQUIRED' | 'AUTH_INVALID';
  required?: number;
  available?: number;
  guestRemaining?: number;
  feature?: string;
}

export interface UpgradeModalTrigger {
  reason: 'manual' | 'GUEST_LIMIT_REACHED' | 'INSUFFICIENT_CREDITS' | 'PRO_REQUIRED';
  required?: number;
  available?: number;
  feature?: string;
  message?: string;
}

export interface CreditSyncMeta {
  deducted?: number;
  creditsRemaining?: number;
  freeRemaining?: number;
  paidRemaining?: number;
  guestRemaining?: number;
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  providerUsed?: 'gemini' | 'ollama';
  modelUsed?: string;
  referencedSlugs?: string[];
  reasoningSummary?: {
    hasReasoning: boolean;
    durationMs: number;
    note: string;
  };
  creditsDeducted?: number;
  error?: string;
  canFallbackToCloud?: boolean;
  fileName?: string;
}

export interface AssistantConversation {
  id: string;
  title: string;
  updatedAt: string;
  messages: AssistantMessage[];
}

export interface OfflineDestinationRecord {
  slug: string;
  destination: Destination;
  weather?: WeatherForecast | null;
  savedAt: string;
  bytes: number;
}

export interface OfflineTripRecord {
  id: string;
  trip: Trip;
  savedAt: string;
  bytes: number;
}

export interface OfflineQueuedAction {
  id: string;
  type: 'save_trip' | 'bookmark' | 'report';
  label: string;
  payload: unknown;
  createdAt: string;
}

export type AppRoute =
  | { page: 'home' }
  | {
      page: 'explore';
      query?: string;
      region?: string;
      budget?: BudgetTier;
      category?: string;
      month?: string;
      maxDays?: number;
    }
  | { page: 'destination'; slug: string }
  | { page: 'planner'; addSlug?: string }
  | { page: 'directory'; destinationSlug?: string }
  | { page: 'businessDetail'; id: string }
  | { page: 'assistant'; prompt?: string }
  | { page: 'offline' }
  | { page: 'business' }
  | { page: 'admin' }
  | { page: 'account' };
