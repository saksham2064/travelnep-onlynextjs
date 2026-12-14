import { NextResponse } from 'next/server';
import {
  CREDIT_COSTS,
  detectBillingRegion,
  GUEST_DAILY_LIMIT,
  PRICING_TABLE,
} from '../../../../../lib/billing.ts';
import { checkGeneralRateLimit, getHeaderCountry } from '../../../../../server/apiHelpers.ts';
import { getClientIp, guestQuotaStore } from '../../../../../server/creditService.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const limited = await checkGeneralRateLimit(req);
  if (limited) return limited;

  const { searchParams } = new URL(req.url);
  const tz = (searchParams.get('tz') || '').slice(0, 64);
  const locale = (searchParams.get('locale') || '').slice(0, 32);
  const visitorType = (searchParams.get('visitorType') || '').slice(0, 32);
  const country = (searchParams.get('country') || '').slice(0, 64);
  const headerCountry = getHeaderCountry(req);

  const detected = detectBillingRegion({
    visitorType,
    country,
    headerCountry,
    timezone: tz,
    locale,
  });

  const ip = getClientIp(req);
  return NextResponse.json({
    currency: detected.currency,
    detectedBy: detected.detectedBy,
    caption: detected.caption,
    pricing: PRICING_TABLE,
    guestRemaining: guestQuotaStore.getRemaining(ip),
    guestLimit: GUEST_DAILY_LIMIT,
    creditCosts: CREDIT_COSTS,
  });
}
