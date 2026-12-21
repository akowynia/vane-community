import { NextRequest } from 'next/server';
import { z } from 'zod';
import configManager from '@/lib/config';
import { resolveRequestUser } from '@/lib/security/rbac';

const weatherPostSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  measureUnit: z.enum(['Imperial', 'Metric']).default('Metric'),
});

const geocodeQuerySchema = z.string().trim().min(2).max(100);

function mapWeatherCode(code: number, isDay: boolean) {
  const dayOrNight = isDay ? 'day' : 'night';
  switch (code) {
    case 0:
      return { icon: `clear-${dayOrNight}`, condition: 'Clear' };
    case 1:
      return { icon: `cloudy-1-${dayOrNight}`, condition: 'Mainly Clear' };
    case 2:
      return { icon: `cloudy-1-${dayOrNight}`, condition: 'Partly Cloudy' };
    case 3:
      return { icon: `cloudy-1-${dayOrNight}`, condition: 'Cloudy' };
    case 45:
    case 48:
      return { icon: `fog-${dayOrNight}`, condition: 'Fog' };
    case 51:
      return { icon: `rainy-1-${dayOrNight}`, condition: 'Light Drizzle' };
    case 53:
      return { icon: `rainy-1-${dayOrNight}`, condition: 'Moderate Drizzle' };
    case 55:
      return { icon: `rainy-1-${dayOrNight}`, condition: 'Dense Drizzle' };
    case 56:
      return {
        icon: `frost-${dayOrNight}`,
        condition: 'Light Freezing Drizzle',
      };
    case 57:
      return {
        icon: `frost-${dayOrNight}`,
        condition: 'Dense Freezing Drizzle',
      };
    case 61:
      return { icon: `rainy-2-${dayOrNight}`, condition: 'Slight Rain' };
    case 63:
      return { icon: `rainy-2-${dayOrNight}`, condition: 'Moderate Rain' };
    case 65:
      return { icon: `rainy-2-${dayOrNight}`, condition: 'Heavy Rain' };
    case 66:
      return { icon: 'rain-and-sleet-mix', condition: 'Light Freezing Rain' };
    case 67:
      return { icon: 'rain-and-sleet-mix', condition: 'Heavy Freezing Rain' };
    case 71:
      return { icon: `snowy-2-${dayOrNight}`, condition: 'Slight Snow Fall' };
    case 73:
      return { icon: `snowy-2-${dayOrNight}`, condition: 'Moderate Snow Fall' };
    case 75:
      return { icon: `snowy-2-${dayOrNight}`, condition: 'Heavy Snow Fall' };
    case 77:
      return { icon: `snowy-1-${dayOrNight}`, condition: 'Snow' };
    case 80:
      return {
        icon: `rainy-3-${dayOrNight}`,
        condition: 'Slight Rain Showers',
      };
    case 81:
      return {
        icon: `rainy-3-${dayOrNight}`,
        condition: 'Moderate Rain Showers',
      };
    case 82:
      return { icon: `rainy-3-${dayOrNight}`, condition: 'Heavy Rain Showers' };
    case 85:
      return {
        icon: `snowy-3-${dayOrNight}`,
        condition: 'Slight Snow Showers',
      };
    case 86:
      return {
        icon: `snowy-3-${dayOrNight}`,
        condition: 'Moderate Snow Showers',
      };
    case 87:
      return { icon: `snowy-3-${dayOrNight}`, condition: 'Heavy Snow Showers' };
    case 95:
      return {
        icon: `scattered-thunderstorms-${dayOrNight}`,
        condition: 'Thunderstorm',
      };
    case 96:
      return {
        icon: 'severe-thunderstorm',
        condition: 'Thunderstorm with Slight Hail',
      };
    case 99:
      return {
        icon: 'severe-thunderstorm',
        condition: 'Thunderstorm with Heavy Hail',
      };
    default:
      return { icon: `clear-${dayOrNight}`, condition: 'Clear' };
  }
}

export const GET = async (req: Request) => {
  try {
    const user = await resolveRequestUser(req as NextRequest);
    const instanceMode = configManager.getConfig('instanceMode', 'single');
    if (instanceMode === 'multi' && !user) {
      return Response.json(
        { results: [], message: 'Authentication required.' },
        { status: 401 },
      );
    }

    const url = new URL(req.url);
    const parsedQuery = geocodeQuerySchema.safeParse(
      url.searchParams.get('q') || '',
    );
    if (!parsedQuery.success) {
      return Response.json(
        { results: [], message: 'Query must be between 2 and 100 characters.' },
        { status: 400 },
      );
    }

    const geocodeUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(parsedQuery.data)}&count=5&format=json`;
    const res = await fetch(geocodeUrl, {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      return Response.json(
        { results: [], message: 'Failed to search locations.' },
        { status: 502 },
      );
    }

    let data: any;
    try {
      data = await res.json();
    } catch {
      return Response.json(
        { results: [], message: 'Invalid location service response.' },
        { status: 502 },
      );
    }

    const results = Array.isArray(data?.results)
      ? data.results
          .filter(
            (r: any) =>
              typeof r?.name === 'string' &&
              typeof r?.latitude === 'number' &&
              typeof r?.longitude === 'number',
          )
          .slice(0, 5)
          .map((r: any) => ({
            name: String(r.name),
            admin1: typeof r.admin1 === 'string' ? r.admin1 : '',
            country: typeof r.country === 'string' ? r.country : '',
            latitude: r.latitude,
            longitude: r.longitude,
          }))
      : [];

    return Response.json({ results }, { status: 200 });
  } catch (err) {
    console.error('Error searching weather locations:', err);
    return Response.json(
      { results: [], message: 'Failed to search locations.' },
      { status: 500 },
    );
  }
};

export const POST = async (req: Request) => {
  try {
    const user = await resolveRequestUser(req as NextRequest);
    const instanceMode = configManager.getConfig('instanceMode', 'single');
    if (instanceMode === 'multi' && !user) {
      return Response.json(
        { message: 'Authentication required.' },
        { status: 401 },
      );
    }

    const rawBody = await req.json().catch(() => null);
    const parsedBody = weatherPostSchema.safeParse(rawBody);
    if (!parsedBody.success) {
      return Response.json({ message: 'Invalid request.' }, { status: 400 });
    }

    const { lat, lng, measureUnit } = parsedBody.data;
    const isMetric = measureUnit === 'Metric';

    const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(String(lat))}&longitude=${encodeURIComponent(String(lng))}&current=weather_code,temperature_2m,apparent_temperature,is_day,relative_humidity_2m,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min&forecast_days=3&timezone=auto${
      isMetric ? '' : '&temperature_unit=fahrenheit'
    }${isMetric ? '' : '&wind_speed_unit=mph'}`;

    const res = await fetch(forecastUrl, {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      return Response.json(
        { message: 'Weather provider unavailable.' },
        { status: 502 },
      );
    }

    let data: any;
    try {
      data = await res.json();
    } catch {
      return Response.json(
        { message: 'Invalid weather service response.' },
        { status: 502 },
      );
    }

    if (!data || data.error || !data.current) {
      console.error(
        `Error fetching weather data: ${data?.reason || 'unknown'}`,
      );
      return Response.json(
        {
          message: 'An error has occurred.',
        },
        { status: 500 },
      );
    }

    const mappedCurrent = mapWeatherCode(
      Number(data.current.weather_code),
      data.current.is_day === 1,
    );

    const dailyForecast = Array.isArray(data.daily?.time)
      ? data.daily.time.slice(0, 3).map((date: string, index: number) => {
          const code = Number(data.daily.weather_code?.[index] ?? 0);
          const mapped = mapWeatherCode(code, true);
          return {
            date,
            icon: mapped.icon,
            condition: mapped.condition,
            tempMax: Math.round(
              Number(data.daily.temperature_2m_max?.[index] ?? 0),
            ),
            tempMin: Math.round(
              Number(data.daily.temperature_2m_min?.[index] ?? 0),
            ),
          };
        })
      : [];

    const weather = {
      temperature: data.current.temperature_2m,
      apparentTemperature:
        typeof data.current.apparent_temperature === 'number'
          ? data.current.apparent_temperature
          : data.current.temperature_2m,
      condition: mappedCurrent.condition,
      humidity: data.current.relative_humidity_2m,
      windSpeed: data.current.wind_speed_10m,
      icon: mappedCurrent.icon,
      temperatureUnit: isMetric ? ('C' as const) : ('F' as const),
      windSpeedUnit: isMetric ? ('m/s' as const) : ('mph' as const),
      daily: dailyForecast,
    };

    return Response.json(weather);
  } catch (err) {
    console.error('An error occurred while getting home widgets', err);
    return Response.json(
      {
        message: 'An error has occurred.',
      },
      {
        status: 500,
      },
    );
  }
};
