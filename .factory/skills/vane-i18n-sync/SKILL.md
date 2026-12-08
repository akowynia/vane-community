---
name: vane-i18n-sync
description: >-
  Enforce Vane-Community 12-language internationalization across React UI
  components, Setup Wizard, error messages, Translations TypeScript interface,
  and locale dictionaries. Use whenever adding or changing any user-facing UI
  text or adding a supported language.
---

# Vane 12-Language i18n Synchronization

Vane-Community supports live, reload-free switching across 12 languages (`en`, `pl`, `es`, `de`, `fr`, `it`, `pt`, `ru`, `uk`, `zh`, `ja`, `ko`). TypeScript enforces full structural parity across every locale dictionary.

## Mandatory Rules

1. **Zero Hardcoded UI Strings**:
   - Never hardcode user-visible labels, headings, placeholders, button text, tooltips, or toast messages in React components.
   - Always import `useTranslation` from the i18n module and render strings via `t('section.key')` or `t('section.key', { param })`.
   - Keep the Setup Wizard and Access Control panels 100% localized from initial render.
2. **Update `Translations` and All 12 Locales Together**:
   - When adding or renaming keys in the `Translations` interface, update **every** locale dictionary (`en`, `pl`, `es`, `de`, `fr`, `it`, `pt`, `ru`, `uk`, `zh`, `ja`, `ko`) in the same change.
   - Ensure `{variableName}` interpolation placeholders match identically across all 12 translations.
   - Do not leave English copy-paste stubs in non-English locales when adding user-facing features; provide proper translations for all 12 languages.
3. **Adding a New Language**:
   - Update `Locale` and `SUPPORTED_LOCALES` in the i18n types module.
   - Create the new dictionary implementing `Translations` and register it in the `dictionaries` map.
   - Add the language code to `ALLOWED_LANGUAGES` in `ConfigManager` and the Preferences selector.
4. **Live Reactivity**:
   - Language changes update `localStorage` and dispatch the `client-config-changed` event so `I18nProvider` updates immediately without a page reload.

## Verification Steps

- Run `npx tsc --noEmit` to prove all 12 locale objects satisfy `Translations` without missing or mistyped keys.
- Run `yarn build` and `npm run format:write`.
