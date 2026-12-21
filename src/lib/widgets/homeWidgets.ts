import { DISCOVER_COUNTRIES, DISCOVER_TOPICS } from '@/lib/discover/catalog';
import { DiscoverCountryCode, DiscoverTopic } from '@/lib/discover/types';

export type HomeWidgetType =
  | 'weather'
  | 'news'
  | 'clock'
  | 'quick-prompts'
  | 'markets'
  | 'recent-chats';

export type WeatherWidgetVariant = 'compact' | 'extended' | 'minimal';
export type NewsWidgetVariant = 'featured' | 'headlines' | 'compact';
export type ClockWidgetVariant = 'digital' | 'world' | 'minimal';
export type QuickPromptsWidgetVariant = 'cards' | 'pills';
export type MarketsWidgetVariant = 'list' | 'highlight';
export type RecentChatsWidgetVariant = 'list' | 'compact';

export type HomeWidgetVariant =
  | WeatherWidgetVariant
  | NewsWidgetVariant
  | ClockWidgetVariant
  | QuickPromptsWidgetVariant
  | MarketsWidgetVariant
  | RecentChatsWidgetVariant;

export interface WeatherWidgetSettings {
  locationMode: 'auto' | 'manual';
  cityName: string;
  lat: number | null;
  lng: number | null;
  unit: 'auto' | 'Metric' | 'Imperial';
}

export interface NewsWidgetSettings {
  country: 'auto' | DiscoverCountryCode;
  topic: DiscoverTopic;
}

export interface ClockWidgetSettings {
  hour12: boolean;
  showSeconds: boolean;
  timezones: string[];
}

export interface QuickPromptItem {
  id: string;
  label: string;
  prompt: string;
}

export interface QuickPromptsWidgetSettings {
  items: QuickPromptItem[];
}

export interface MarketsWidgetSettings {
  symbols: string[];
}

export interface RecentChatsWidgetSettings {
  limit: number;
}

export type HomeWidgetSettingsMap = {
  weather: WeatherWidgetSettings;
  news: NewsWidgetSettings;
  clock: ClockWidgetSettings;
  'quick-prompts': QuickPromptsWidgetSettings;
  markets: MarketsWidgetSettings;
  'recent-chats': RecentChatsWidgetSettings;
};

export interface HomeWidgetConfigItem<
  T extends HomeWidgetType = HomeWidgetType,
> {
  id: T;
  type: T;
  enabled: boolean;
  variant: HomeWidgetVariant;
  span: 1 | 2;
  settings: HomeWidgetSettingsMap[T];
}

export interface HomeWidgetsLayoutConfig {
  version: 1;
  columns: 1 | 2 | 3;
  items: HomeWidgetConfigItem[];
}

export const HOME_WIDGETS_STORAGE_KEY = 'homeWidgetsConfig';

export const WIDGET_VARIANTS: Record<
  HomeWidgetType,
  readonly HomeWidgetVariant[]
> = {
  weather: ['compact', 'extended', 'minimal'],
  news: ['featured', 'headlines', 'compact'],
  clock: ['digital', 'world', 'minimal'],
  'quick-prompts': ['cards', 'pills'],
  markets: ['list', 'highlight'],
  'recent-chats': ['list', 'compact'],
};

const VALID_COUNTRY_CODES = new Set<string>(
  DISCOVER_COUNTRIES.map((c) => c.code),
);
const VALID_TOPICS = new Set<string>(DISCOVER_TOPICS);
const MARKET_SYMBOL_REGEX = /^[A-Z0-9.=^/-]{1,15}$/;

export function isValidTimezone(tz: string): boolean {
  if (!tz || typeof tz !== 'string' || tz.length > 64) return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const DEFAULT_QUICK_PROMPTS: QuickPromptItem[] = [
  {
    id: 'deep-brief',
    label: 'Executive Brief',
    prompt:
      'Prepare a concise executive summary with key facts, risks, and verified sources on: ',
  },
  {
    id: 'tech-compare',
    label: 'Compare Options',
    prompt:
      'Compare pros, cons, pricing, and technical trade-offs in a structured table for: ',
  },
  {
    id: 'fact-check',
    label: 'Verify Claim',
    prompt:
      'Fact-check the following statement using primary and recent sources: ',
  },
  {
    id: 'explain-simple',
    label: 'Clear Breakdown',
    prompt:
      'Explain clearly step by step with practical examples and key takeaways: ',
  },
];

export const DEFAULT_MARKET_SYMBOLS = ['BTC-USD', 'EURPLN=X', '^GSPC', 'NVDA'];

export function createDefaultWidgetItem<T extends HomeWidgetType>(
  type: T,
): HomeWidgetConfigItem<T> {
  switch (type) {
    case 'weather':
      return {
        id: 'weather',
        type: 'weather',
        enabled: true,
        variant: 'compact',
        span: 1,
        settings: {
          locationMode: 'auto',
          cityName: '',
          lat: null,
          lng: null,
          unit: 'auto',
        },
      } as HomeWidgetConfigItem<T>;
    case 'news':
      return {
        id: 'news',
        type: 'news',
        enabled: true,
        variant: 'featured',
        span: 1,
        settings: {
          country: 'auto',
          topic: 'all',
        },
      } as HomeWidgetConfigItem<T>;
    case 'clock':
      return {
        id: 'clock',
        type: 'clock',
        enabled: false,
        variant: 'digital',
        span: 1,
        settings: {
          hour12: false,
          showSeconds: false,
          timezones: ['UTC', 'America/New_York', 'Asia/Tokyo'],
        },
      } as HomeWidgetConfigItem<T>;
    case 'quick-prompts':
      return {
        id: 'quick-prompts',
        type: 'quick-prompts',
        enabled: false,
        variant: 'cards',
        span: 2,
        settings: {
          items: DEFAULT_QUICK_PROMPTS.map((item) => ({ ...item })),
        },
      } as HomeWidgetConfigItem<T>;
    case 'markets':
      return {
        id: 'markets',
        type: 'markets',
        enabled: false,
        variant: 'list',
        span: 1,
        settings: {
          symbols: [...DEFAULT_MARKET_SYMBOLS],
        },
      } as HomeWidgetConfigItem<T>;
    case 'recent-chats':
      return {
        id: 'recent-chats',
        type: 'recent-chats',
        enabled: false,
        variant: 'list',
        span: 1,
        settings: {
          limit: 3,
        },
      } as HomeWidgetConfigItem<T>;
  }
}

export function getDefaultHomeWidgetsConfig(
  legacyWeatherEnabled = true,
  legacyNewsEnabled = true,
): HomeWidgetsLayoutConfig {
  const weather = createDefaultWidgetItem('weather');
  weather.enabled = legacyWeatherEnabled;

  const news = createDefaultWidgetItem('news');
  news.enabled = legacyNewsEnabled;

  return {
    version: 1,
    columns: 2,
    items: [
      weather,
      news,
      createDefaultWidgetItem('clock'),
      createDefaultWidgetItem('quick-prompts'),
      createDefaultWidgetItem('markets'),
      createDefaultWidgetItem('recent-chats'),
    ],
  };
}

function sanitizeWidgetSettings<T extends HomeWidgetType>(
  type: T,
  raw: any,
): HomeWidgetSettingsMap[T] {
  const defaults = createDefaultWidgetItem(type).settings as any;
  const obj = raw && typeof raw === 'object' ? raw : {};

  switch (type) {
    case 'weather': {
      const locationMode = obj.locationMode === 'manual' ? 'manual' : 'auto';
      const cityName =
        typeof obj.cityName === 'string'
          ? obj.cityName.trim().slice(0, 120)
          : '';
      const lat =
        typeof obj.lat === 'number' &&
        Number.isFinite(obj.lat) &&
        obj.lat >= -90 &&
        obj.lat <= 90
          ? obj.lat
          : null;
      const lng =
        typeof obj.lng === 'number' &&
        Number.isFinite(obj.lng) &&
        obj.lng >= -180 &&
        obj.lng <= 180
          ? obj.lng
          : null;
      const unit =
        obj.unit === 'Metric' || obj.unit === 'Imperial' ? obj.unit : 'auto';

      return {
        locationMode:
          locationMode === 'manual' && lat !== null && lng !== null
            ? 'manual'
            : 'auto',
        cityName,
        lat,
        lng,
        unit,
      } as HomeWidgetSettingsMap[T];
    }
    case 'news': {
      const country =
        typeof obj.country === 'string' && VALID_COUNTRY_CODES.has(obj.country)
          ? (obj.country as DiscoverCountryCode)
          : 'auto';
      const topic =
        typeof obj.topic === 'string' && VALID_TOPICS.has(obj.topic)
          ? (obj.topic as DiscoverTopic)
          : 'all';
      return { country, topic } as HomeWidgetSettingsMap[T];
    }
    case 'clock': {
      const hour12 = Boolean(obj.hour12);
      const showSeconds = Boolean(obj.showSeconds);
      const rawZones = Array.isArray(obj.timezones)
        ? obj.timezones
        : defaults.timezones;
      const timezones = rawZones
        .filter((tz: unknown): tz is string => typeof tz === 'string')
        .map((tz: string) => tz.trim())
        .filter((tz: string) => isValidTimezone(tz))
        .slice(0, 4);
      return {
        hour12,
        showSeconds,
        timezones: timezones.length > 0 ? timezones : [...defaults.timezones],
      } as HomeWidgetSettingsMap[T];
    }
    case 'quick-prompts': {
      const rawItems = Array.isArray(obj.items) ? obj.items : defaults.items;
      const items: QuickPromptItem[] = rawItems
        .filter((item: any) => item && typeof item === 'object')
        .map((item: any, index: number) => ({
          id:
            typeof item.id === 'string' && item.id.trim()
              ? item.id.trim().slice(0, 40)
              : `prompt-${index + 1}`,
          label:
            typeof item.label === 'string'
              ? item.label.trim().slice(0, 40)
              : '',
          prompt:
            typeof item.prompt === 'string'
              ? item.prompt.trim().slice(0, 300)
              : '',
        }))
        .filter((item: QuickPromptItem) => item.label && item.prompt)
        .slice(0, 6);

      return {
        items:
          items.length > 0
            ? items
            : DEFAULT_QUICK_PROMPTS.map((item) => ({ ...item })),
      } as HomeWidgetSettingsMap[T];
    }
    case 'markets': {
      const rawSymbols = Array.isArray(obj.symbols)
        ? obj.symbols
        : defaults.symbols;
      const unique = new Set<string>();
      for (const sym of rawSymbols) {
        if (typeof sym !== 'string') continue;
        const clean = sym.trim().toUpperCase();
        if (MARKET_SYMBOL_REGEX.test(clean)) {
          unique.add(clean);
        }
        if (unique.size >= 6) break;
      }
      const symbols = Array.from(unique);
      return {
        symbols: symbols.length > 0 ? symbols : [...DEFAULT_MARKET_SYMBOLS],
      } as HomeWidgetSettingsMap[T];
    }
    case 'recent-chats': {
      const rawLimit = Number(obj.limit);
      const limit =
        Number.isFinite(rawLimit) && rawLimit >= 2 && rawLimit <= 4
          ? Math.round(rawLimit)
          : 3;
      return { limit } as HomeWidgetSettingsMap[T];
    }
  }
}

export function sanitizeHomeWidgetsConfig(
  raw: unknown,
  legacyWeatherEnabled = true,
  legacyNewsEnabled = true,
): HomeWidgetsLayoutConfig {
  const defaults = getDefaultHomeWidgetsConfig(
    legacyWeatherEnabled,
    legacyNewsEnabled,
  );
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }

  const obj = raw as Record<string, any>;
  const columns: 1 | 2 | 3 =
    obj.columns === 1 || obj.columns === 2 || obj.columns === 3
      ? obj.columns
      : 2;

  const rawItems = Array.isArray(obj.items) ? obj.items : [];
  const seenTypes = new Set<HomeWidgetType>();
  const validItems: HomeWidgetConfigItem[] = [];

  const allowedTypes = new Set<HomeWidgetType>(
    Object.keys(WIDGET_VARIANTS) as HomeWidgetType[],
  );

  for (const item of rawItems) {
    if (!item || typeof item !== 'object') continue;
    const type = item.type as HomeWidgetType;
    if (!allowedTypes.has(type) || seenTypes.has(type)) continue;
    seenTypes.add(type);

    const allowedVariants = WIDGET_VARIANTS[type];
    const variant = allowedVariants.includes(item.variant)
      ? (item.variant as HomeWidgetVariant)
      : allowedVariants[0];

    const span: 1 | 2 = item.span === 2 ? 2 : 1;
    const enabled =
      typeof item.enabled === 'boolean'
        ? item.enabled
        : createDefaultWidgetItem(type).enabled;

    validItems.push({
      id: type,
      type,
      enabled,
      variant,
      span,
      settings: sanitizeWidgetSettings(type, item.settings),
    });
  }

  // Append any newly introduced widget types missing from saved layouts
  for (const defaultItem of defaults.items) {
    if (!seenTypes.has(defaultItem.type)) {
      validItems.push(defaultItem);
    }
  }

  return {
    version: 1,
    columns,
    items: validItems,
  };
}

export function loadHomeWidgetsConfig(): HomeWidgetsLayoutConfig {
  if (typeof window === 'undefined') {
    return getDefaultHomeWidgetsConfig();
  }

  const legacyWeather =
    (localStorage.getItem('showWeatherWidget') ?? 'true') === 'true';
  const legacyNews =
    (localStorage.getItem('showNewsWidget') ?? 'true') === 'true';

  const rawStr = localStorage.getItem(HOME_WIDGETS_STORAGE_KEY);
  if (!rawStr) {
    return getDefaultHomeWidgetsConfig(legacyWeather, legacyNews);
  }

  try {
    const parsed = JSON.parse(rawStr);
    return sanitizeHomeWidgetsConfig(parsed, legacyWeather, legacyNews);
  } catch {
    return getDefaultHomeWidgetsConfig(legacyWeather, legacyNews);
  }
}

export function saveHomeWidgetsConfig(config: HomeWidgetsLayoutConfig): void {
  if (typeof window === 'undefined') return;
  const sanitized = sanitizeHomeWidgetsConfig(config);
  try {
    localStorage.setItem(HOME_WIDGETS_STORAGE_KEY, JSON.stringify(sanitized));
    const weatherItem = sanitized.items.find((i) => i.type === 'weather');
    const newsItem = sanitized.items.find((i) => i.type === 'news');
    if (weatherItem) {
      localStorage.setItem('showWeatherWidget', String(weatherItem.enabled));
    }
    if (newsItem) {
      localStorage.setItem('showNewsWidget', String(newsItem.enabled));
    }
    window.dispatchEvent(new Event('client-config-changed'));
  } catch (err) {
    console.warn('Failed to persist home widgets config:', err);
  }
}

export function setLegacyWidgetVisibility(
  type: 'weather' | 'news',
  enabled: boolean,
): void {
  if (typeof window === 'undefined') return;
  const current = loadHomeWidgetsConfig();
  const nextItems = current.items.map((item) =>
    item.type === type ? { ...item, enabled } : item,
  );
  saveHomeWidgetsConfig({ ...current, items: nextItems });
}
