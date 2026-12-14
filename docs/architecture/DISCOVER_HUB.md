# Discover Hub: Country-Aware Sources & Personalized Link Discovery

## 1. Overview

The **Discover Hub** replaces the legacy single-query SearXNG news feed with a modern, resilient, and customizable discovery workspace. It provides two complementary ways to stay up to date:

1. **Country-Aware Regional Feed & Watched Sources**: Aggregates curated RSS/Atom feeds and regional Google News RSS channels tailored to the user's selected country or global scope, with per-source toggle controls and support for adding custom RSS/Atom feeds or website domains.
2. **Natural-Language Interest Discovery ("From Your Searches")**: Allows users to describe in plain language what topics or news they want to follow (for example, requesting news about artificial intelligence). The system transforms that description into focused search queries, collects matching article links from Google News RSS and SearXNG, and displays them in a dedicated **From Your Searches** section.

---

## 2. Core Components

### 2.1 Country & Source Catalog

- Supports 12 regional scopes (`GLOBAL`, `PL`, `US`, `GB`, `DE`, `FR`, `ES`, `IT`, `UA`, `JP`, `KR`, `BR`), each configured with localized Google News RSS parameters (`hl`, `gl`, `ceid`) and SearXNG language codes.
- Organizes sources into 8 category filters (`all`, `world`, `tech`, `finance`, `science`, `culture`, `sports`, `entertainment`).
- Automatically selects an initial country matching the active interface language on the user's first visit unless a preference is already stored.

### 2.2 Hybrid Aggregation & Deduplication Engine

- **Primary RSS/Atom Ingestion**: Fetches enabled regional and custom RSS/Atom feeds concurrently with a bounded concurrency pool (up to 8 parallel requests) and per-feed health reporting (`ok`, `empty`, `error`).
- **Domain Source Resolution**: Custom domain sources resolve recent articles via `site:` queries against Google News RSS and SearXNG.
- **Resilient Fallbacks**: When enabled regional feeds yield fewer items than expected (for instance due to upstream timeouts), the aggregator supplements results with regional Google News topic feeds and SearXNG search queries.
- **Deduplication & Source Diversification**: Normalizes URLs (stripping tracking query parameters such as `utm_*`, `fbclid`, `gclid`), removes near-duplicate titles using Unicode-aware Jaccard similarity, sorts by publication date, and applies round-robin source diversification so no single publisher dominates the top of the feed.
- **Bounded Memory Cache**: Caches feed responses per user, country, topic, and mode with a 10-minute TTL and a 200-entry cap, supporting explicit bypass on manual refresh.

### 2.3 Natural-Language Query Planner ("From Your Searches")

- **Hybrid Planning Pipeline**:
  - **LLM-Assisted Planning (Optional)**: When a chat model is selected and authorized under RBAC and token quotas, a structured Zod-validated prompt extracts a concise topic label and up to 3 focused search queries within an 8-second timeout.
  - **Deterministic Multilingual Fallback**: A rule-based normalizer strips conversational filler prefixes across supported languages (Polish, English, German, French, Spanish, Italian) using Unicode NFD normalization and generates clean topic labels and queries even when no LLM is configured or available.
- **Execution & Persistence**: Runs queries concurrently against Google News Search RSS and SearXNG, prefers direct article URLs over bare root homepages, tags matched items with the search label, and stores a snapshot of results for instant loading on subsequent visits.

---

## 3. Data Model (SQLite / Drizzle ORM)

Three tables store Discover state per user:

- **`discover_preferences`**: Stores `user_id` (unique), selected `country`, `default_topic`, `disabled_source_ids` (JSON array), and `updated_at`.
- **`discover_custom_sources`**: Stores user-defined RSS/Atom feeds and domain sources (`id`, `user_id`, `name`, `url`, `source_type`, `country`, `topic`, `enabled`, `created_at`, `updated_at`).
- **`discover_custom_searches`**: Stores saved interest descriptions (`id`, `user_id`, `prompt`, `label`, `queries`, `country`, `results`, `last_searched_at`, `created_at`, `updated_at`).

---

## 4. API Surface & Access Control

- **Feed Retrieval (`GET` on the discover endpoint)**: Supports `country`, `topic`, `mode` (`normal` or `preview`), and `refresh=true` parameters. Preserves the `{ blogs }` response shape for backward compatibility with the home screen preview widget while adding `sourcesHealth`, `fetchedAt`, `country`, and `topic`.
- **Preferences (`GET` / `PUT` on the discover preferences endpoint)**: Reads and updates country, default topic, and disabled built-in source IDs.
- **Custom Sources (`GET` / `POST` on the discover sources endpoint; `PATCH` / `DELETE` by ID)**: Manages user-defined feeds and domains (capped at 20 custom sources per user).
- **Custom Searches (`GET` / `POST` on the discover searches endpoint; `POST` / `PATCH` / `DELETE` by ID)**: Plans, executes, persists, refreshes, and removes custom interest searches (capped at 15 saved searches per user).

### Multi-User & RBAC Behavior

- In **single-user mode**, operations persist under the local administrator profile.
- In **multi-user mode**, authenticated non-guest users manage their own isolated preferences, custom sources, and saved searches. Unauthenticated guests can browse regional feeds and execute ephemeral custom searches without mutating database state, and are prompted to log in when attempting persistent changes.

---

## 5. Security Controls

- **SSRF & Redirect Protection**: All custom source URLs and domains are validated via `validateUrlForSSRF` at creation time and prior to every server-side fetch. Feeds are fetched with `redirect: 'manual'` (maximum 3 hops), re-validating every redirect target before following.
- **XXE & Memory Exhaustion Defense**: XML payloads containing `<!ENTITY` declarations are rejected immediately. Streamed response bodies enforce a strict 1.5 MB byte limit and a 6-second network timeout.
- **XSS Prevention**: Feed titles and descriptions undergo multi-pass HTML tag stripping and entity decoding on the server. All article and thumbnail URLs are restricted to `http:` and `https:` without embedded credentials, and external links use `rel="noopener noreferrer"`.
- **Prompt Injection Isolation**: User topic descriptions passed to the optional LLM query planner are wrapped inside `<user_interest>` data delimiters with strict system instructions and validated against a bounded Zod schema.
- **IDOR & Rate Limiting**: Mutating endpoints enforce strict record ownership (`existing.userId === persistentUserId`) and sliding-window rate limits per actor (`discover_refresh`, `discover_search`, `discover_source_mutate`).
