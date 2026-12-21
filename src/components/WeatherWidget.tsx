'use client';

import { Wind, Thermometer } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { getApproxLocation } from '@/lib/actions';
import { useTranslation } from '@/lib/i18n';
import {
  HomeWidgetVariant,
  WeatherWidgetSettings,
  WeatherWidgetVariant,
} from '@/lib/widgets/homeWidgets';
import WidgetCardShell from './HomeWidgets/WidgetCardShell';

interface DailyForecastItem {
  date: string;
  icon: string;
  condition: string;
  tempMax: number;
  tempMin: number;
}

interface WeatherWidgetProps {
  variant?: WeatherWidgetVariant;
  settings?: WeatherWidgetSettings;
  onChangeVariant?: (variant: HomeWidgetVariant) => void;
  onOpenSettings?: () => void;
  onHide?: () => void;
}

const WeatherWidget = ({
  variant = 'compact',
  settings,
  onChangeVariant,
  onOpenSettings,
  onHide,
}: WeatherWidgetProps) => {
  const { t, locale } = useTranslation();
  const [data, setData] = useState<{
    temperature: number;
    apparentTemperature: number;
    condition: string;
    location: string;
    humidity: number;
    windSpeed: number;
    icon: string;
    temperatureUnit: string;
    windSpeedUnit: string;
    daily: DailyForecastItem[];
  }>({
    temperature: 0,
    apparentTemperature: 0,
    condition: '',
    location: '',
    humidity: 0,
    windSpeed: 0,
    icon: 'clear-day',
    temperatureUnit: 'C',
    windSpeedUnit: 'm/s',
    daily: [],
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const locationMode = settings?.locationMode ?? 'auto';
  const manualLat = settings?.lat ?? null;
  const manualLng = settings?.lng ?? null;
  const manualCity = settings?.cityName ?? '';
  const unitOverride = settings?.unit ?? 'auto';

  const resolveCoords = useCallback(async (): Promise<{
    latitude: number;
    longitude: number;
    city: string;
  }> => {
    if (locationMode === 'manual' && manualLat !== null && manualLng !== null) {
      return {
        latitude: manualLat,
        longitude: manualLng,
        city: manualCity || `${manualLat.toFixed(2)}, ${manualLng.toFixed(2)}`,
      };
    }

    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      try {
        if (navigator.permissions?.query) {
          const result = await navigator.permissions.query({
            name: 'geolocation',
          });
          if (result.state === 'granted') {
            return await new Promise((resolve) => {
              navigator.geolocation.getCurrentPosition(
                async (position) => {
                  try {
                    const res = await fetch(
                      `https://api-bdc.io/data/reverse-geocode-client?latitude=${position.coords.latitude}&longitude=${position.coords.longitude}&localityLanguage=en`,
                      { method: 'GET', signal: AbortSignal.timeout(4000) },
                    );
                    const geoData = res.ok ? await res.json() : {};
                    resolve({
                      latitude: position.coords.latitude,
                      longitude: position.coords.longitude,
                      city: geoData?.locality || 'Local',
                    });
                  } catch {
                    resolve({
                      latitude: position.coords.latitude,
                      longitude: position.coords.longitude,
                      city: 'Local',
                    });
                  }
                },
                async () => resolve(await getApproxLocation()),
                { timeout: 4000 },
              );
            });
          }
        }
      } catch {
        // Fallback to approximate IP location if browser denies Permissions API
      }
    }

    return getApproxLocation();
  }, [locationMode, manualLat, manualLng, manualCity]);

  const updateWeather = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const location = await resolveCoords();
      const storedUnit =
        typeof window !== 'undefined'
          ? (localStorage.getItem('measureUnit') ?? 'Metric')
          : 'Metric';
      const effectiveUnit =
        unitOverride === 'Metric' || unitOverride === 'Imperial'
          ? unitOverride
          : storedUnit === 'Imperial'
            ? 'Imperial'
            : 'Metric';

      const res = await fetch(`/api/weather`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lat: location.latitude,
          lng: location.longitude,
          measureUnit: effectiveUnit,
        }),
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const payload = await res.json();
      setData({
        temperature: payload.temperature,
        apparentTemperature:
          typeof payload.apparentTemperature === 'number'
            ? payload.apparentTemperature
            : payload.temperature,
        condition: payload.condition,
        location: location.city,
        humidity: payload.humidity,
        windSpeed: payload.windSpeed,
        icon: payload.icon || 'clear-day',
        temperatureUnit: payload.temperatureUnit || 'C',
        windSpeedUnit: payload.windSpeedUnit || 'm/s',
        daily: Array.isArray(payload.daily) ? payload.daily : [],
      });
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [resolveCoords, unitOverride]);

  useEffect(() => {
    updateWeather();
    const intervalId = setInterval(updateWeather, 10 * 60 * 1000);
    return () => clearInterval(intervalId);
  }, [updateWeather]);

  const formatDayLabel = (dateStr: string) => {
    try {
      return new Intl.DateTimeFormat(locale || undefined, {
        weekday: 'short',
      }).format(new Date(`${dateStr}T12:00:00`));
    } catch {
      return dateStr.slice(5);
    }
  };

  return (
    <WidgetCardShell
      type="weather"
      title={t('widgets.weatherTitle') || 'Weather'}
      variant={variant}
      badge={variant === 'minimal' && data.location ? data.location : undefined}
      loading={loading}
      onRefresh={updateWeather}
      onChangeVariant={onChangeVariant}
      onOpenSettings={onOpenSettings}
      onHide={onHide}
      className={variant === 'minimal' ? 'min-h-[86px]' : 'min-h-[128px]'}
    >
      {loading ? (
        <div className="animate-pulse flex flex-col justify-between h-full">
          <div className="flex flex-row items-center space-x-3 my-1">
            <div className="h-9 w-9 rounded-full bg-light-200 dark:bg-[#25201a]" />
            <div className="h-7 w-20 rounded bg-light-200 dark:bg-[#25201a]" />
          </div>
          <div className="flex flex-row justify-between pt-2 border-t border-light-200/50 dark:border-[#28221b]/60">
            <div className="h-3 w-20 rounded bg-light-200 dark:bg-[#25201a]" />
            <div className="h-3 w-14 rounded bg-light-200 dark:bg-[#25201a]" />
          </div>
        </div>
      ) : error ? (
        <div className="my-auto text-xs text-red-400">
          {t('widgets.couldNotLoadWeather') || 'Could not load weather.'}
        </div>
      ) : variant === 'minimal' ? (
        <div className="flex items-center justify-between gap-3 py-0.5">
          <div className="flex items-center gap-2.5">
            <img
              src={`/weather-ico/${data.icon}.svg`}
              alt={data.condition}
              className="h-8 w-auto object-contain"
            />
            <span className="text-2xl font-light text-black dark:text-stone-100 tabular-nums">
              {data.temperature}°{data.temperatureUnit}
            </span>
          </div>
          <div className="text-right min-w-0">
            <div className="text-xs text-black/75 dark:text-stone-200 truncate">
              {data.condition}
            </div>
            <div className="text-[11px] text-black/50 dark:text-stone-400">
              {data.windSpeed} {data.windSpeedUnit} ·{' '}
              {t('widgets.humidity', { value: data.humidity })}
            </div>
          </div>
        </div>
      ) : variant === 'extended' ? (
        <div className="flex flex-col justify-between gap-2.5">
          <div className="flex flex-row items-center justify-between">
            <div className="flex flex-row items-center space-x-2.5">
              <img
                src={`/weather-ico/${data.icon}.svg`}
                alt={data.condition}
                className="h-10 w-auto object-contain"
              />
              <div>
                <div className="text-3xl font-light text-black dark:text-stone-100 tabular-nums leading-none">
                  {data.temperature}°{data.temperatureUnit}
                </div>
                <div className="text-[11px] text-black/55 dark:text-stone-400 mt-1 flex items-center gap-1">
                  <Thermometer size={11} />
                  <span>
                    {t('widgets.feelsLike', {
                      value: Math.round(data.apparentTemperature),
                      unit: data.temperatureUnit,
                    }) ||
                      `Feels like ${Math.round(data.apparentTemperature)}°${data.temperatureUnit}`}
                  </span>
                </div>
              </div>
            </div>
            <div className="flex flex-col items-end text-right">
              <span className="text-xs font-medium text-black/75 dark:text-stone-200">
                {data.location}
              </span>
              <span className="flex items-center text-[11px] text-black/60 dark:text-stone-400 mt-0.5">
                <Wind className="w-3 h-3 mr-1" />
                {data.windSpeed} {data.windSpeedUnit}
              </span>
              <span className="text-[10px] text-black/50 dark:text-stone-500 italic">
                {data.condition}
              </span>
            </div>
          </div>

          {data.daily.length > 0 && (
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-light-200/50 dark:border-[#28221b]/60">
              {data.daily.map((day) => (
                <div
                  key={day.date}
                  className="flex items-center justify-between px-2 py-1 rounded-lg bg-light-primary/50 dark:bg-dark-200/40"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <img
                      src={`/weather-ico/${day.icon}.svg`}
                      alt={day.condition}
                      className="h-4 w-4 object-contain shrink-0"
                    />
                    <span className="text-[10px] text-black/65 dark:text-stone-300 capitalize truncate">
                      {formatDayLabel(day.date)}
                    </span>
                  </div>
                  <span className="text-[10px] font-medium tabular-nums text-black/80 dark:text-stone-200 shrink-0">
                    {day.tempMax}°/{day.tempMin}°
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="flex flex-row items-center justify-between my-0.5">
            <div className="flex flex-row items-center space-x-2.5">
              <img
                src={`/weather-ico/${data.icon}.svg`}
                alt={data.condition}
                className="h-9 w-auto object-contain"
              />
              <span className="text-3xl font-light text-black dark:text-stone-100 tabular-nums">
                {data.temperature}°{data.temperatureUnit}
              </span>
            </div>
            <div className="flex flex-col items-end text-right">
              <span className="flex items-center text-xs font-medium text-black/70 dark:text-stone-300">
                <Wind className="w-3 h-3 mr-1 text-black/40 dark:text-stone-500" />
                {data.windSpeed} {data.windSpeedUnit}
              </span>
              <span className="text-[10px] text-black/50 dark:text-stone-500 italic">
                {data.condition}
              </span>
            </div>
          </div>
          <div className="flex flex-row justify-between w-full pt-2 border-t border-light-200/50 dark:border-[#28221b]/60 text-[11px] text-black/50 dark:text-stone-400 font-medium">
            <span className="truncate max-w-[150px]">{data.location}</span>
            <span>{t('widgets.humidity', { value: data.humidity })}</span>
          </div>
        </>
      )}
    </WidgetCardShell>
  );
};

export default WeatherWidget;
