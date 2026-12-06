import type { BillingCurrency, PlanTier, VisitorType } from '../types/index.ts';

export const WELCOME_CREDITS = 50;
export const DAILY_BONUS_CREDITS = 10;
export const FREE_BUCKET_CAP = 100;
export const PRO_MONTHLY_CREDITS = 2500;
export const PRO_DURATION_DAYS = 30;
export const GUEST_DAILY_LIMIT = 3;
export const DAILY_CLAIM_COOLDOWN_MS = 24 * 60 * 60 * 1000;

export const CREDIT_COSTS = {
  ollama: 0,
  standard: 1,
  recommendation: 1,
  itinerary_day: 1,
  itinerary_full: 3,
  analyze_file: 5,
} as const;

export interface RegionPricing {
  currency: BillingCurrency;
  amountMinor: 449 | 1999;
  displayPrice: string;
  cadence: string;
  regionLabel: string;
  monthlyCredits: number;
}

export const PRICING_TABLE: Record<BillingCurrency, RegionPricing> = {
  NPR: {
    currency: 'NPR',
    amountMinor: 449,
    displayPrice: 'NPR 449',
    cadence: '/ month',
    regionLabel: 'Nepal (NPR)',
    monthlyCredits: PRO_MONTHLY_CREDITS,
  },
  USD: {
    currency: 'USD',
    amountMinor: 1999,
    displayPrice: '$19.99 USD',
    cadence: '/ month',
    regionLabel: 'International (USD)',
    monthlyCredits: PRO_MONTHLY_CREDITS,
  },
};

export interface DeductionSplit {
  ok: boolean;
  cost: number;
  fromFree: number;
  fromPaid: number;
  nextFree: number;
  nextPaid: number;
  nextTotal: number;
  available: number;
}

/**
 * Pure free-first bucket split deduction.
 * Always spends from `free_credits_balance` before touching `paid_credits_balance`.
 */
export function computeFreeFirstDeduction(
  freeBalance: number,
  paidBalance: number,
  cost: number
): DeductionSplit {
  const safeFree = Math.max(0, Math.floor(freeBalance));
  const safePaid = Math.max(0, Math.floor(paidBalance));
  const safeCost = Math.max(0, Math.floor(cost));
  const available = safeFree + safePaid;

  if (safeCost === 0) {
    return {
      ok: true,
      cost: 0,
      fromFree: 0,
      fromPaid: 0,
      nextFree: safeFree,
      nextPaid: safePaid,
      nextTotal: available,
      available,
    };
  }

  if (available < safeCost) {
    return {
      ok: false,
      cost: safeCost,
      fromFree: 0,
      fromPaid: 0,
      nextFree: safeFree,
      nextPaid: safePaid,
      nextTotal: available,
      available,
    };
  }

  const fromFree = Math.min(safeFree, safeCost);
  const fromPaid = safeCost - fromFree;
  const nextFree = safeFree - fromFree;
  const nextPaid = safePaid - fromPaid;

  return {
    ok: true,
    cost: safeCost,
    fromFree,
    fromPaid,
    nextFree,
    nextPaid,
    nextTotal: nextFree + nextPaid,
    available,
  };
}

export interface DailyClaimResult {
  eligible: boolean;
  reason: 'eligible' | 'cooldown' | 'bucket_full';
  added: number;
  nextFree: number;
  msUntilEligible: number;
}

/**
 * Pure 24h daily login credit bonus (+10 into free bucket capped at 100).
 */
export function computeDailyClaim(
  freeBalance: number,
  lastClaimMs: number,
  nowMs: number = Date.now()
): DailyClaimResult {
  const safeFree = Math.max(0, Math.min(FREE_BUCKET_CAP, Math.floor(freeBalance)));
  const elapsed = nowMs - lastClaimMs;
  if (elapsed < DAILY_CLAIM_COOLDOWN_MS) {
    return {
      eligible: false,
      reason: 'cooldown',
      added: 0,
      nextFree: safeFree,
      msUntilEligible: Math.max(0, DAILY_CLAIM_COOLDOWN_MS - elapsed),
    };
  }

  if (safeFree >= FREE_BUCKET_CAP) {
    return {
      eligible: false,
      reason: 'bucket_full',
      added: 0,
      nextFree: FREE_BUCKET_CAP,
      msUntilEligible: 0,
    };
  }

  const nextFree = Math.min(FREE_BUCKET_CAP, safeFree + DAILY_BONUS_CREDITS);
  return {
    eligible: true,
    reason: 'eligible',
    added: nextFree - safeFree,
    nextFree,
    msUntilEligible: 0,
  };
}

export function isSubscriptionActive(
  planTier: PlanTier,
  expiresAtMs: number | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (planTier !== 'pro') return false;
  if (typeof expiresAtMs !== 'number' || !Number.isFinite(expiresAtMs)) return false;
  return expiresAtMs > nowMs;
}

export interface RegionDetectionInput {
  visitorType?: VisitorType | string;
  country?: string;
  headerCountry?: string;
  timezone?: string;
  locale?: string;
}

export interface RegionDetectionResult {
  currency: BillingCurrency;
  detectedBy: 'profile' | 'ip_header' | 'timezone' | 'locale' | 'default';
  caption: string;
}

/**
 * Deterministic 4-signal geo-region detection for Nepal (NPR) vs International (USD).
 */
export function detectBillingRegion(input: RegionDetectionInput): RegionDetectionResult {
  const countryNorm = (input.country ?? '').trim().toLowerCase();
  if (input.visitorType === 'domestic' || countryNorm === 'nepal' || countryNorm === 'np') {
    return {
      currency: 'NPR',
      detectedBy: 'profile',
      caption: 'Detected Nepal via your traveler profile',
    };
  }
  if (input.visitorType === 'international' && countryNorm && countryNorm !== 'nepal' && countryNorm !== 'np') {
    return {
      currency: 'USD',
      detectedBy: 'profile',
      caption: 'Detected International via your traveler profile',
    };
  }

  const headerNorm = (input.headerCountry ?? '').trim().toUpperCase();
  if (headerNorm === 'NP') {
    return {
      currency: 'NPR',
      detectedBy: 'ip_header',
      caption: 'Detected Nepal via network region',
    };
  }
  if (headerNorm && headerNorm !== 'XX' && headerNorm !== 'UNKNOWN') {
    return {
      currency: 'USD',
      detectedBy: 'ip_header',
      caption: 'Detected International via network region',
    };
  }

  const tzNorm = (input.timezone ?? '').trim().toLowerCase();
  if (tzNorm === 'asia/kathmandu' || tzNorm === 'asia/katmandu') {
    return {
      currency: 'NPR',
      detectedBy: 'timezone',
      caption: 'Detected Nepal via Asia/Kathmandu timezone',
    };
  }

  const locNorm = (input.locale ?? '').trim().toLowerCase();
  if (locNorm === 'ne' || locNorm.startsWith('ne-') || locNorm.endsWith('-np')) {
    return {
      currency: 'NPR',
      detectedBy: 'locale',
      caption: 'Detected Nepal via browser language',
    };
  }

  return {
    currency: 'USD',
    detectedBy: 'default',
    caption: 'Standard international pricing (switch to Nepal NPR anytime)',
  };
}

export function formatCooldown(msRemaining: number): string {
  if (msRemaining <= 0) return 'Ready now';
  const totalMinutes = Math.ceil(msRemaining / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours <= 0) return `${minutes}m`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}
