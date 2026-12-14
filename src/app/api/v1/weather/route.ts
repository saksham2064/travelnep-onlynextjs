import { NextResponse } from 'next/server';
import { checkWeatherRateLimit } from '../../../../server/apiHelpers.ts';
import { fetchNepalWeather, isWithinNepalBounds } from '../../../../server/weatherService.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const limited = await checkWeatherRateLimit(req);
  if (limited) return limited;

  const { searchParams } = new URL(req.url);
  const lat = Number(searchParams.get('lat'));
  const lng = Number(searchParams.get('lng'));
  if (!isWithinNepalBounds(lat, lng)) {
    return NextResponse.json(
      {
        error: 'Invalid Nepal coordinates. Expected lat between 26 and 31, lng between 80 and 89.',
      },
      { status: 400 }
    );
  }
  try {
    const forecast = await fetchNepalWeather(lat, lng);
    return NextResponse.json(forecast);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Weather lookup failed.';
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
