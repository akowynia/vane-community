export type DiscoverTopic =
  | 'all'
  | 'world'
  | 'tech'
  | 'finance'
  | 'science'
  | 'culture'
  | 'sports'
  | 'entertainment';

export type DiscoverCategoryTopic = Exclude<DiscoverTopic, 'all'>;

export type DiscoverCountryCode =
  | 'GLOBAL'
  | 'PL'
  | 'US'
  | 'GB'
  | 'DE'
  | 'FR'
  | 'ES'
  | 'IT'
  | 'UA'
  | 'JP'
  | 'KR'
  | 'BR';

export interface DiscoverCountryMeta {
  code: DiscoverCountryCode;
  flag: string;
  language: string;
  googleNewsHl: string;
  googleNewsGl: string;
  googleNewsCeid: string;
  searxngLang: string;
  nameKey: string;
}

export interface DiscoverSource {
  id: string;
  name: string;
  url: string;
  domain: string;
  sourceType: 'rss' | 'domain';
  country: DiscoverCountryCode;
  topic: DiscoverCategoryTopic;
  isCustom: boolean;
  enabled: boolean;
}

export interface DiscoverSourceHealth {
  sourceId: string;
  sourceName: string;
  status: 'ok' | 'empty' | 'error';
  itemCount: number;
}

export interface DiscoverArticle {
  id: string;
  title: string;
  content: string;
  url: string;
  thumbnail: string;
  sourceId: string;
  sourceName: string;
  sourceDomain: string;
  sourceFavicon: string;
  publishedAt: string | null;
  topic: string;
  country: string;
  matchedSearchId?: string;
  matchedSearchLabel?: string;
}

export interface DiscoverCustomSearchItem {
  id: string;
  prompt: string;
  label: string;
  queries: string[];
  country: DiscoverCountryCode;
  results: DiscoverArticle[];
  lastSearchedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DiscoverPreferencesDTO {
  country: DiscoverCountryCode;
  defaultTopic: DiscoverTopic;
  disabledSourceIds: string[];
}
