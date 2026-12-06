import type { WeatherDay, WeatherForecast } from '../types/index.ts';

const WMO_LABELS: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  61: 'Light rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  66: 'Freezing rain',
  67: 'Heavy freezing rain',
  71: 'Light snowfall',
  73: 'Moderate snowfall',
  75: 'Heavy snowfall',
  77: 'Snow grains',
  80: 'Light rain showers',
  81: 'Moderate showers',
  82: 'Violent rain showers',
  85: 'Snow showers',
  86: 'Heavy snow showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with hail',
  99: 'Heavy thunderstorm with hail',
};

export function weatherCodeToLabel(code: number): string {
  return WMO_LABELS[code] ?? 'Variable mountain weather';
}

export function isWithinNepalBounds(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= 26 &&
    lat <= 31 &&
    lng >= 80 &&
    lng <= 89
  );
}

const weatherCache = new Map<string, { data: WeatherForecast; expiresAt: number }>();
const CACHE_TTL_MS = 10 * 60 * 1000;

export async function fetchNepalWeather(lat: number, lng: number): Promise<WeatherForecast> {
  if (!isWithinNepalBounds(lat, lng)) {
    throw new Error('Coordinates must fall within Nepal bounds (lat 26–31, lng 80–89).');
  }

  const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  const cached = weatherCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', lat.toFixed(4));
  url.searchParams.set('longitude', lng.toFixed(4));
  url.searchParams.set('current', 'temperature_2m,wind_speed_10m,weather_code,is_day');
  url.searchParams.set(
    'daily',
    'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,snowfall_sum,wind_speed_10m_max'
  );
  url.searchParams.set('timezone', 'Asia/Kathmandu');
  url.searchParams.set('forecast_days', '7');

  const res = await fetch(url.toString(), { signal: AbortSignal.timeout(8000) });
  if (!res.ok) {
    throw new Error(`Open-Meteo returned HTTP ${res.status}`);
  }

  const json = (await res.json()) as {
    timezone?: string;
    current?: {
      temperature_2m?: number;
      wind_speed_10m?: number;
      weather_code?: number;
      is_day?: number;
    };
    daily?: {
      time?: string[];
      weather_code?: number[];
      temperature_2m_max?: number[];
      temperature_2m_min?: number[];
      precipitation_probability_max?: number[];
      precipitation_sum?: number[];
      snowfall_sum?: number[];
      wind_speed_10m_max?: number[];
    };
  };

  const times = json.daily?.time ?? [];
  const daily: WeatherDay[] = times.map((date, idx) => {
    const code = Number(json.daily?.weather_code?.[idx] ?? 0);
    return {
      date,
      weatherCode: code,
      label: weatherCodeToLabel(code),
      tempMaxC: Math.round(Number(json.daily?.temperature_2m_max?.[idx] ?? 0)),
      tempMinC: Math.round(Number(json.daily?.temperature_2m_min?.[idx] ?? 0)),
      precipProbPct: Math.round(Number(json.daily?.precipitation_probability_max?.[idx] ?? 0)),
      precipSumMm: Math.round(Number(json.daily?.precipitation_sum?.[idx] ?? 0) * 10) / 10,
      snowfallCm: Math.round(Number(json.daily?.snowfall_sum?.[idx] ?? 0) * 10) / 10,
      windMaxKmh: Math.round(Number(json.daily?.wind_speed_10m_max?.[idx] ?? 0)),
    };
  });

  const alerts: string[] = [];
  const totalSnow = daily.reduce((sum, d) => sum + d.snowfallCm, 0);
  const maxRain = daily.reduce((m, d) => Math.max(m, d.precipSumMm), 0);
  const maxWind = daily.reduce((m, d) => Math.max(m, d.windMaxKmh), 0);
  const minTemp = daily.reduce((m, d) => Math.min(m, d.tempMinC), 99);

  if (totalSnow >= 2) {
    alerts.push(
      `Snowfall forecast (${totalSnow.toFixed(1)} cm over 7 days) — expect slippery high trails and potential flight delays.`
    );
  }
  if (maxRain >= 20) {
    alerts.push(
      `Heavy rain expected (up to ${maxRain.toFixed(1)} mm/day) — monitor hill highway landslide advisories.`
    );
  }
  if (maxWind >= 40) {
    alerts.push(
      `Strong mountain winds forecast (gusts up to ${maxWind} km/h) — plan exposed ridges and valley flights for early morning.`
    );
  }
  if (minTemp <= 0) {
    alerts.push(
      `Sub-zero overnight temperatures (down to ${minTemp}°C) — carry insulated sleeping & down layers.`
    );
  }

  const currentCode = Number(json.current?.weather_code ?? 0);
  const forecast: WeatherForecast = {
    lat,
    lng,
    timezone: json.timezone || 'Asia/Kathmandu',
    fetchedAt: new Date().toISOString(),
    current: {
      tempC: Math.round(Number(json.current?.temperature_2m ?? 0) * 10) / 10,
      windKmh: Math.round(Number(json.current?.wind_speed_10m ?? 0)),
      weatherCode: currentCode,
      label: weatherCodeToLabel(currentCode),
      isDay: Number(json.current?.is_day ?? 1) === 1,
    },
    daily,
    alerts,
  };

  weatherCache.set(key, { data: forecast, expiresAt: Date.now() + CACHE_TTL_MS });
  return forecast;
}
