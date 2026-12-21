# Home Screen Widgets & Customization Architecture

The home screen features a modular, user-configurable widget grid with multiple display variants, layout controls, and per-widget settings synchronized in real time across the home view and application preferences.

---

## 1. Available Widgets & Visual Variants

1. **Weather (`weather`)**:
   - **Variants**: `compact` (single-card current conditions), `extended` (current conditions, feels-like temperature, and 3-day outlook), and `minimal` (condensed horizontal strip).
   - **Settings**: Automatic browser/IP location or manual city selection (via Open-Meteo geocoding lookup), plus optional Metric/Imperial unit override.
2. **Local News (`news`)**:
   - **Variants**: `featured` (single story with thumbnail), `headlines` (multi-story headline list), and `compact` (text-only summary card).
   - **Settings**: Region/country selector and topic filter (`all`, `world`, `tech`, `finance`, `science`, `culture`, `sports`, `entertainment`) backed by the Discover feed service.
3. **Clock (`clock`)**:
   - **Variants**: `digital` (local time and date), `world` (local time plus up to 4 world timezones), and `minimal` (compact row).
   - **Settings**: 12-hour/24-hour toggle, optional seconds display, and validated IANA timezone list.
4. **Quick Prompts (`quick-prompts`)**:
   - **Variants**: `cards` (2-column prompt starters) and `pills` (compact clickable chips).
   - **Settings**: Custom prompt labels and templates that prefill and focus the main query bar on click.
5. **Markets (`markets`)**:
   - **Variants**: `list` (watchlist rows with price and percentage delta) and `highlight` (primary ticker spotlight with secondary strip).
   - **Settings**: Up to 6 validated ticker symbols (stocks, indices, crypto, FX pairs).
6. **Recent Threads (`recent-chats`)**:
   - **Variants**: `list` (clickable conversation titles with navigation indicator) and `compact` (dense thread list).
   - **Settings**: Configurable number of displayed conversations (2–4), respecting multi-user authentication and empty database states.

---

## 2. Configuration & Persistence

- Widget visibility, order, column layout (`1`, `2`, or `3` columns), card width span (`1 col` or `2 cols`), selected variants, and per-widget parameters are stored in client configuration storage and defensively sanitized on load.
- Legacy boolean toggles (`showWeatherWidget`, `showNewsWidget`) remain synchronized bidirectionally with the unified widget layout state.
- Users can customize widgets either from the **Customize widgets** modal directly on the home screen (accessible to all authenticated users, including non-admin members in multi-user mode) or from the Preferences section in Settings, as well as via each widget's quick-actions menu.

---

## 3. Security & Resilience

- Backend widget endpoints enforce request authentication in `multi` instance mode, strict `zod` / regex input validation, fixed trusted upstream hostnames, and short request timeouts.
- Client storage parsing rejects unknown widget types or invalid variant identifiers, validates IANA timezones via `Intl.DateTimeFormat`, and falls back safely to defaults on malformed payloads.
- All widget views honor light, dark, retro, and Slate Minimal theme tokens and degrade gracefully on network errors or empty data.
