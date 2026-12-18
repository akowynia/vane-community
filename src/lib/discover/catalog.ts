import {
  DiscoverCategoryTopic,
  DiscoverCountryCode,
  DiscoverCountryMeta,
  DiscoverSource,
  DiscoverTopic,
} from './types';

export const DISCOVER_COUNTRIES: DiscoverCountryMeta[] = [
  {
    code: 'GLOBAL',
    flag: '🌍',
    language: 'en',
    googleNewsHl: 'en-US',
    googleNewsGl: 'US',
    googleNewsCeid: 'US:en',
    searxngLang: 'en',
    nameKey: 'discover.countries.GLOBAL',
  },
  {
    code: 'PL',
    flag: '🇵🇱',
    language: 'pl',
    googleNewsHl: 'pl',
    googleNewsGl: 'PL',
    googleNewsCeid: 'PL:pl',
    searxngLang: 'pl-PL',
    nameKey: 'discover.countries.PL',
  },
  {
    code: 'US',
    flag: '🇺🇸',
    language: 'en',
    googleNewsHl: 'en-US',
    googleNewsGl: 'US',
    googleNewsCeid: 'US:en',
    searxngLang: 'en-US',
    nameKey: 'discover.countries.US',
  },
  {
    code: 'GB',
    flag: '🇬🇧',
    language: 'en',
    googleNewsHl: 'en-GB',
    googleNewsGl: 'GB',
    googleNewsCeid: 'GB:en',
    searxngLang: 'en-GB',
    nameKey: 'discover.countries.GB',
  },
  {
    code: 'DE',
    flag: '🇩🇪',
    language: 'de',
    googleNewsHl: 'de',
    googleNewsGl: 'DE',
    googleNewsCeid: 'DE:de',
    searxngLang: 'de-DE',
    nameKey: 'discover.countries.DE',
  },
  {
    code: 'FR',
    flag: '🇫🇷',
    language: 'fr',
    googleNewsHl: 'fr',
    googleNewsGl: 'FR',
    googleNewsCeid: 'FR:fr',
    searxngLang: 'fr-FR',
    nameKey: 'discover.countries.FR',
  },
  {
    code: 'ES',
    flag: '🇪🇸',
    language: 'es',
    googleNewsHl: 'es',
    googleNewsGl: 'ES',
    googleNewsCeid: 'ES:es',
    searxngLang: 'es-ES',
    nameKey: 'discover.countries.ES',
  },
  {
    code: 'IT',
    flag: '🇮🇹',
    language: 'it',
    googleNewsHl: 'it',
    googleNewsGl: 'IT',
    googleNewsCeid: 'IT:it',
    searxngLang: 'it-IT',
    nameKey: 'discover.countries.IT',
  },
  {
    code: 'UA',
    flag: '🇺🇦',
    language: 'uk',
    googleNewsHl: 'uk',
    googleNewsGl: 'UA',
    googleNewsCeid: 'UA:uk',
    searxngLang: 'uk-UA',
    nameKey: 'discover.countries.UA',
  },
  {
    code: 'JP',
    flag: '🇯🇵',
    language: 'ja',
    googleNewsHl: 'ja',
    googleNewsGl: 'JP',
    googleNewsCeid: 'JP:ja',
    searxngLang: 'ja-JP',
    nameKey: 'discover.countries.JP',
  },
  {
    code: 'KR',
    flag: '🇰🇷',
    language: 'ko',
    googleNewsHl: 'ko',
    googleNewsGl: 'KR',
    googleNewsCeid: 'KR:ko',
    searxngLang: 'ko-KR',
    nameKey: 'discover.countries.KR',
  },
  {
    code: 'BR',
    flag: '🇧🇷',
    language: 'pt',
    googleNewsHl: 'pt-BR',
    googleNewsGl: 'BR',
    googleNewsCeid: 'BR:pt-419',
    searxngLang: 'pt-BR',
    nameKey: 'discover.countries.BR',
  },
];

export const DISCOVER_TOPICS: DiscoverTopic[] = [
  'all',
  'world',
  'tech',
  'finance',
  'science',
  'culture',
  'sports',
  'entertainment',
];

const COUNTRY_CODE_SET = new Set<string>(DISCOVER_COUNTRIES.map((c) => c.code));
const TOPIC_SET = new Set<string>(DISCOVER_TOPICS);

export const isValidCountryCode = (code: string): code is DiscoverCountryCode =>
  COUNTRY_CODE_SET.has(code);

export const isValidTopic = (topic: string): topic is DiscoverTopic =>
  TOPIC_SET.has(topic);

export const getCountryMeta = (
  code: DiscoverCountryCode,
): DiscoverCountryMeta =>
  DISCOVER_COUNTRIES.find((c) => c.code === code) || DISCOVER_COUNTRIES[0];

export const getDefaultCountryForLocale = (
  locale: string,
): DiscoverCountryCode => {
  switch (locale.toLowerCase()) {
    case 'pl':
      return 'PL';
    case 'de':
      return 'DE';
    case 'fr':
      return 'FR';
    case 'es':
      return 'ES';
    case 'it':
      return 'IT';
    case 'uk':
      return 'UA';
    case 'ja':
      return 'JP';
    case 'ko':
      return 'KR';
    case 'pt':
      return 'BR';
    case 'en':
      return 'US';
    default:
      return 'GLOBAL';
  }
};

export const extractDomainFromUrl = (rawUrl: string): string => {
  try {
    const u = new URL(rawUrl);
    return u.hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return rawUrl
      .replace(/^https?:\/\//i, '')
      .replace(/^www\./i, '')
      .split('/')[0]
      .toLowerCase();
  }
};

interface BuiltinSourceSeed {
  id: string;
  name: string;
  url: string;
  country: DiscoverCountryCode;
  topic: DiscoverCategoryTopic;
}

const BUILTIN_SOURCE_SEEDS: BuiltinSourceSeed[] = [
  // Poland (PL)
  {
    id: 'pl-rmf24',
    name: 'RMF24',
    url: 'https://www.rmf24.pl/fakty/feed',
    country: 'PL',
    topic: 'world',
  },
  {
    id: 'pl-tvn24',
    name: 'TVN24',
    url: 'https://tvn24.pl/najnowsze.xml',
    country: 'PL',
    topic: 'world',
  },
  {
    id: 'pl-polsatnews',
    name: 'Polsat News',
    url: 'https://www.polsatnews.pl/rss/wszystkie.xml',
    country: 'PL',
    topic: 'world',
  },
  {
    id: 'pl-spidersweb',
    name: "Spider's Web",
    url: 'https://spidersweb.pl/feed',
    country: 'PL',
    topic: 'tech',
  },
  {
    id: 'pl-niebezpiecznik',
    name: 'Niebezpiecznik',
    url: 'https://niebezpiecznik.pl/feed/',
    country: 'PL',
    topic: 'tech',
  },
  {
    id: 'pl-sekurak',
    name: 'Sekurak',
    url: 'https://sekurak.pl/feed/',
    country: 'PL',
    topic: 'tech',
  },
  {
    id: 'pl-purepc',
    name: 'PurePC',
    url: 'https://www.purepc.pl/rss.xml',
    country: 'PL',
    topic: 'tech',
  },
  {
    id: 'pl-antyweb',
    name: 'Antyweb',
    url: 'https://antyweb.pl/feed',
    country: 'PL',
    topic: 'tech',
  },
  {
    id: 'pl-bankier',
    name: 'Bankier.pl',
    url: 'https://www.bankier.pl/rss/wiadomosci.xml',
    country: 'PL',
    topic: 'finance',
  },
  {
    id: 'pl-money',
    name: 'Money.pl',
    url: 'https://www.money.pl/rss/rss.xml',
    country: 'PL',
    topic: 'finance',
  },
  {
    id: 'pl-businessinsider',
    name: 'Business Insider PL',
    url: 'https://businessinsider.com.pl/.feed',
    country: 'PL',
    topic: 'finance',
  },
  {
    id: 'pl-naukawpolsce',
    name: 'Nauka w Polsce',
    url: 'https://naukawpolsce.pl/rss.xml',
    country: 'PL',
    topic: 'science',
  },
  {
    id: 'pl-kopalniawiedzy',
    name: 'KopalniaWiedzy',
    url: 'https://kopalniawiedzy.pl/rss.xml',
    country: 'PL',
    topic: 'science',
  },
  {
    id: 'pl-culture',
    name: 'Culture.pl',
    url: 'https://culture.pl/pl/rss.xml',
    country: 'PL',
    topic: 'culture',
  },
  {
    id: 'pl-filmweb',
    name: 'Filmweb',
    url: 'https://www.filmweb.pl/feed/news/latest',
    country: 'PL',
    topic: 'culture',
  },
  {
    id: 'pl-sportpl',
    name: 'Sport.pl',
    url: 'https://www.sport.pl/pub/rss/sport.xml',
    country: 'PL',
    topic: 'sports',
  },
  {
    id: 'pl-meczyki',
    name: 'Meczyki.pl',
    url: 'https://www.meczyki.pl/rss',
    country: 'PL',
    topic: 'sports',
  },
  {
    id: 'pl-naekranie',
    name: 'NaEkranie',
    url: 'https://naekranie.pl/feed',
    country: 'PL',
    topic: 'entertainment',
  },

  // United States (US)
  {
    id: 'us-npr',
    name: 'NPR News',
    url: 'https://feeds.npr.org/1001/rss.xml',
    country: 'US',
    topic: 'world',
  },
  {
    id: 'us-nyt-world',
    name: 'NYT World',
    url: 'https://rss.nytimes.com/services/xml/rss/nyt/World.xml',
    country: 'US',
    topic: 'world',
  },
  {
    id: 'us-techcrunch',
    name: 'TechCrunch',
    url: 'https://techcrunch.com/feed/',
    country: 'US',
    topic: 'tech',
  },
  {
    id: 'us-verge',
    name: 'The Verge',
    url: 'https://www.theverge.com/rss/index.xml',
    country: 'US',
    topic: 'tech',
  },
  {
    id: 'us-arstechnica',
    name: 'Ars Technica',
    url: 'https://feeds.arstechnica.com/arstechnica/index',
    country: 'US',
    topic: 'tech',
  },
  {
    id: 'us-hackernews',
    name: 'Hacker News',
    url: 'https://hnrss.org/frontpage',
    country: 'US',
    topic: 'tech',
  },
  {
    id: 'us-wired',
    name: 'Wired',
    url: 'https://www.wired.com/feed/rss',
    country: 'US',
    topic: 'tech',
  },
  {
    id: 'us-cnbc',
    name: 'CNBC Top News',
    url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100003114',
    country: 'US',
    topic: 'finance',
  },
  {
    id: 'us-sciencedaily',
    name: 'ScienceDaily',
    url: 'https://www.sciencedaily.com/rss/top/science.xml',
    country: 'US',
    topic: 'science',
  },
  {
    id: 'us-hyperallergic',
    name: 'Hyperallergic',
    url: 'https://hyperallergic.com/feed/',
    country: 'US',
    topic: 'culture',
  },
  {
    id: 'us-espn',
    name: 'ESPN',
    url: 'https://www.espn.com/espn/rss/news',
    country: 'US',
    topic: 'sports',
  },
  {
    id: 'us-variety',
    name: 'Variety',
    url: 'https://variety.com/feed/',
    country: 'US',
    topic: 'entertainment',
  },

  // United Kingdom (GB)
  {
    id: 'gb-bbc-news',
    name: 'BBC News',
    url: 'https://feeds.bbci.co.uk/news/rss.xml',
    country: 'GB',
    topic: 'world',
  },
  {
    id: 'gb-guardian',
    name: 'The Guardian UK',
    url: 'https://www.theguardian.com/uk/rss',
    country: 'GB',
    topic: 'world',
  },
  {
    id: 'gb-sky',
    name: 'Sky News',
    url: 'https://feeds.skynews.com/feeds/rss/uk.xml',
    country: 'GB',
    topic: 'world',
  },
  {
    id: 'gb-register',
    name: 'The Register',
    url: 'https://www.theregister.com/headlines.atom',
    country: 'GB',
    topic: 'tech',
  },
  {
    id: 'gb-bbc-tech',
    name: 'BBC Technology',
    url: 'https://feeds.bbci.co.uk/news/technology/rss.xml',
    country: 'GB',
    topic: 'tech',
  },
  {
    id: 'gb-bbc-biz',
    name: 'BBC Business',
    url: 'https://feeds.bbci.co.uk/news/business/rss.xml',
    country: 'GB',
    topic: 'finance',
  },
  {
    id: 'gb-bbc-sci',
    name: 'BBC Science',
    url: 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml',
    country: 'GB',
    topic: 'science',
  },
  {
    id: 'gb-guardian-culture',
    name: 'Guardian Culture',
    url: 'https://www.theguardian.com/uk/culture/rss',
    country: 'GB',
    topic: 'culture',
  },
  {
    id: 'gb-bbc-sport',
    name: 'BBC Sport',
    url: 'https://feeds.bbci.co.uk/sport/rss.xml',
    country: 'GB',
    topic: 'sports',
  },
  {
    id: 'gb-nme',
    name: 'NME',
    url: 'https://www.nme.com/feed',
    country: 'GB',
    topic: 'entertainment',
  },

  // Germany (DE)
  {
    id: 'de-tagesschau',
    name: 'Tagesschau',
    url: 'https://www.tagesschau.de/infoservices/alle-meldungen-100~rss2.xml',
    country: 'DE',
    topic: 'world',
  },
  {
    id: 'de-spiegel',
    name: 'Der Spiegel',
    url: 'https://www.spiegel.de/schlagzeilen/index.rss',
    country: 'DE',
    topic: 'world',
  },
  {
    id: 'de-heise',
    name: 'Heise Online',
    url: 'https://www.heise.de/rss/heise-atom.xml',
    country: 'DE',
    topic: 'tech',
  },
  {
    id: 'de-t3n',
    name: 't3n',
    url: 'https://t3n.de/rss.xml',
    country: 'DE',
    topic: 'tech',
  },
  {
    id: 'de-handelsblatt',
    name: 'Handelsblatt',
    url: 'https://www.handelsblatt.com/contentexport/feed/top-themen',
    country: 'DE',
    topic: 'finance',
  },
  {
    id: 'de-spektrum',
    name: 'Spektrum.de',
    url: 'https://www.spektrum.de/alias/rss/spektrum-de-rss-feed/996406',
    country: 'DE',
    topic: 'science',
  },
  {
    id: 'de-kicker',
    name: 'Kicker',
    url: 'https://newsfeed.kicker.de/news/aktuell',
    country: 'DE',
    topic: 'sports',
  },

  // France (FR)
  {
    id: 'fr-france24',
    name: 'France 24',
    url: 'https://www.france24.com/fr/rss',
    country: 'FR',
    topic: 'world',
  },
  {
    id: 'fr-lemonde',
    name: 'Le Monde',
    url: 'https://www.lemonde.fr/rss/une.xml',
    country: 'FR',
    topic: 'world',
  },
  {
    id: 'fr-numerama',
    name: 'Numerama',
    url: 'https://www.numerama.com/feed/',
    country: 'FR',
    topic: 'tech',
  },
  {
    id: 'fr-01net',
    name: '01net',
    url: 'https://www.01net.com/feed/',
    country: 'FR',
    topic: 'tech',
  },
  {
    id: 'fr-lesechos',
    name: 'Les Echos',
    url: 'https://services.lesechos.fr/rss/les-echos-economie.xml',
    country: 'FR',
    topic: 'finance',
  },
  {
    id: 'fr-futura',
    name: 'Futura Sciences',
    url: 'https://www.futura-sciences.com/rss/actualites.xml',
    country: 'FR',
    topic: 'science',
  },
  {
    id: 'fr-lequipe',
    name: "L'Equipe",
    url: 'https://dwh.lequipe.fr/api/editions/rss/news',
    country: 'FR',
    topic: 'sports',
  },

  // Spain (ES)
  {
    id: 'es-elpais',
    name: 'El Pais',
    url: 'https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/portada',
    country: 'ES',
    topic: 'world',
  },
  {
    id: 'es-xataka',
    name: 'Xataka',
    url: 'https://www.xataka.com/feedburner.xml',
    country: 'ES',
    topic: 'tech',
  },
  {
    id: 'es-genbeta',
    name: 'Genbeta',
    url: 'https://www.genbeta.com/feedburner.xml',
    country: 'ES',
    topic: 'tech',
  },
  {
    id: 'es-cincodias',
    name: 'Cinco Dias',
    url: 'https://feeds.elpais.com/mrss-s/pages/ep/site/cincodias.elpais.com/portada',
    country: 'ES',
    topic: 'finance',
  },
  {
    id: 'es-marca',
    name: 'Marca',
    url: 'https://e00-marca.uecdn.es/rss/portada.xml',
    country: 'ES',
    topic: 'sports',
  },

  // Italy (IT)
  {
    id: 'it-ansa',
    name: 'ANSA',
    url: 'https://www.ansa.it/sito/ansait_rss.xml',
    country: 'IT',
    topic: 'world',
  },
  {
    id: 'it-wired',
    name: 'Wired Italia',
    url: 'https://www.wired.it/feed/rss',
    country: 'IT',
    topic: 'tech',
  },
  {
    id: 'it-hdblog',
    name: 'HDblog',
    url: 'https://www.hdblog.it/rss/',
    country: 'IT',
    topic: 'tech',
  },
  {
    id: 'it-sole24',
    name: 'Il Sole 24 Ore',
    url: 'https://www.ilsole24ore.com/rss/italia--attualita.xml',
    country: 'IT',
    topic: 'finance',
  },
  {
    id: 'it-gazzetta',
    name: 'Gazzetta dello Sport',
    url: 'https://www.gazzetta.it/rss/home.xml',
    country: 'IT',
    topic: 'sports',
  },

  // Ukraine (UA)
  {
    id: 'ua-pravda',
    name: 'Ukrainska Pravda',
    url: 'https://www.pravda.com.ua/rss/',
    country: 'UA',
    topic: 'world',
  },
  {
    id: 'ua-ukrinform',
    name: 'Ukrinform',
    url: 'https://www.ukrinform.ua/rss/block-lastnews',
    country: 'UA',
    topic: 'world',
  },
  {
    id: 'ua-itc',
    name: 'ITC.ua',
    url: 'https://itc.ua/ua/feed/',
    country: 'UA',
    topic: 'tech',
  },
  {
    id: 'ua-ain',
    name: 'AIN.UA',
    url: 'https://ain.ua/feed/',
    country: 'UA',
    topic: 'tech',
  },
  {
    id: 'ua-epravda',
    name: 'Ekonomichna Pravda',
    url: 'https://www.epravda.com.ua/rss/',
    country: 'UA',
    topic: 'finance',
  },

  // Japan (JP)
  {
    id: 'jp-nhk',
    name: 'NHK News',
    url: 'https://www3.nhk.or.jp/rss/news/cat0.xml',
    country: 'JP',
    topic: 'world',
  },
  {
    id: 'jp-japantimes',
    name: 'Japan Times',
    url: 'https://www.japantimes.co.jp/feed/',
    country: 'JP',
    topic: 'world',
  },
  {
    id: 'jp-gigazine',
    name: 'GIGAZINE',
    url: 'https://gigazine.net/news/rss_2.0/',
    country: 'JP',
    topic: 'tech',
  },
  {
    id: 'jp-itmedia',
    name: 'ITmedia',
    url: 'https://rss.itmedia.co.jp/rss/2.0/news_bursts.xml',
    country: 'JP',
    topic: 'tech',
  },

  // South Korea (KR)
  {
    id: 'kr-yonhap',
    name: 'Yonhap News',
    url: 'https://www.yna.co.kr/rss/news.xml',
    country: 'KR',
    topic: 'world',
  },
  {
    id: 'kr-koreaherald',
    name: 'Korea Herald',
    url: 'https://www.koreaherald.com/rss/020000000000.xml',
    country: 'KR',
    topic: 'world',
  },
  {
    id: 'kr-zdnet',
    name: 'ZDNet Korea',
    url: 'https://feeds.feedburner.com/zdkorea',
    country: 'KR',
    topic: 'tech',
  },

  // Brazil (BR)
  {
    id: 'br-g1',
    name: 'G1 Globo',
    url: 'https://g1.globo.com/rss/g1/',
    country: 'BR',
    topic: 'world',
  },
  {
    id: 'br-tecnoblog',
    name: 'Tecnoblog',
    url: 'https://tecnoblog.net/feed/',
    country: 'BR',
    topic: 'tech',
  },
  {
    id: 'br-olhardigital',
    name: 'Olhar Digital',
    url: 'https://olhardigital.com.br/feed/',
    country: 'BR',
    topic: 'tech',
  },
  {
    id: 'br-infomoney',
    name: 'InfoMoney',
    url: 'https://www.infomoney.com.br/feed/',
    country: 'BR',
    topic: 'finance',
  },
  {
    id: 'br-ge',
    name: 'ge Globo',
    url: 'https://ge.globo.com/rss/ge/',
    country: 'BR',
    topic: 'sports',
  },

  // Global (GLOBAL)
  {
    id: 'global-bbc-world',
    name: 'BBC World',
    url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
    country: 'GLOBAL',
    topic: 'world',
  },
  {
    id: 'global-guardian-world',
    name: 'The Guardian World',
    url: 'https://www.theguardian.com/world/rss',
    country: 'GLOBAL',
    topic: 'world',
  },
  {
    id: 'global-aljazeera',
    name: 'Al Jazeera',
    url: 'https://www.aljazeera.com/xml/rss/all.xml',
    country: 'GLOBAL',
    topic: 'world',
  },
  {
    id: 'global-hackernews',
    name: 'Hacker News',
    url: 'https://hnrss.org/frontpage',
    country: 'GLOBAL',
    topic: 'tech',
  },
  {
    id: 'global-arstechnica',
    name: 'Ars Technica',
    url: 'https://feeds.arstechnica.com/arstechnica/index',
    country: 'GLOBAL',
    topic: 'tech',
  },
  {
    id: 'global-mittech',
    name: 'MIT Tech Review',
    url: 'https://www.technologyreview.com/feed/',
    country: 'GLOBAL',
    topic: 'tech',
  },
  {
    id: 'global-nature',
    name: 'Nature News',
    url: 'https://www.nature.com/nature.rss',
    country: 'GLOBAL',
    topic: 'science',
  },
  {
    id: 'global-cnbc-world',
    name: 'CNBC World',
    url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100727362',
    country: 'GLOBAL',
    topic: 'finance',
  },
  {
    id: 'global-hyperallergic',
    name: 'Hyperallergic',
    url: 'https://hyperallergic.com/feed/',
    country: 'GLOBAL',
    topic: 'culture',
  },
  {
    id: 'global-bbc-sport',
    name: 'BBC Sport',
    url: 'https://feeds.bbci.co.uk/sport/rss.xml',
    country: 'GLOBAL',
    topic: 'sports',
  },
  {
    id: 'global-variety',
    name: 'Variety',
    url: 'https://variety.com/feed/',
    country: 'GLOBAL',
    topic: 'entertainment',
  },
];

export const BUILTIN_DISCOVER_SOURCES: DiscoverSource[] =
  BUILTIN_SOURCE_SEEDS.map((s) => ({
    id: s.id,
    name: s.name,
    url: s.url,
    domain: extractDomainFromUrl(s.url),
    sourceType: 'rss',
    country: s.country,
    topic: s.topic,
    isCustom: false,
    enabled: true,
  }));

export const getBuiltinSourcesForCountry = (
  country: DiscoverCountryCode,
): DiscoverSource[] =>
  BUILTIN_DISCOVER_SOURCES.filter((s) => s.country === country);

export const buildGoogleNewsSearchRssUrl = (
  query: string,
  country: DiscoverCountryCode,
): string => {
  const meta = getCountryMeta(country);
  return `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=${encodeURIComponent(meta.googleNewsHl)}&gl=${encodeURIComponent(meta.googleNewsGl)}&ceid=${encodeURIComponent(meta.googleNewsCeid)}`;
};

const GOOGLE_NEWS_TOPIC_CODES: Record<DiscoverTopic, string | null> = {
  all: null,
  world: 'WORLD',
  tech: 'TECHNOLOGY',
  finance: 'BUSINESS',
  science: 'SCIENCE',
  culture: 'ENTERTAINMENT',
  sports: 'SPORTS',
  entertainment: 'ENTERTAINMENT',
};

export const buildGoogleNewsTopicRssUrl = (
  topic: DiscoverTopic,
  country: DiscoverCountryCode,
): string => {
  const meta = getCountryMeta(country);
  const topicCode = GOOGLE_NEWS_TOPIC_CODES[topic];
  if (!topicCode) {
    return `https://news.google.com/rss?hl=${encodeURIComponent(meta.googleNewsHl)}&gl=${encodeURIComponent(meta.googleNewsGl)}&ceid=${encodeURIComponent(meta.googleNewsCeid)}`;
  }
  return `https://news.google.com/rss/headlines/section/topic/${topicCode}?hl=${encodeURIComponent(meta.googleNewsHl)}&gl=${encodeURIComponent(meta.googleNewsGl)}&ceid=${encodeURIComponent(meta.googleNewsCeid)}`;
};
