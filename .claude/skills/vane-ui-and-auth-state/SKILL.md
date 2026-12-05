---
name: vane-ui-and-auth-state
description: >-
  Enforce Vane-Community frontend patterns for auth-aware admin checks,
  401/403 dialog handling, clientRegistry config state, Next.js App Router
  navigation, multi-theme styling, and SSR hydration safety. Use when editing
  React components, Sidebar, Settings, Setup Wizard, or Auth dialogs.
---

# Vane UI & Auth State Resilience

Frontend components must handle single-user, multi-user, unauthenticated, and guest modes safely without crashing on `401`/`403` responses or SSR boundaries.

## Mandatory Rules

1. **Auth & Admin Flag Calculation**:
   - Never compute `isAdmin` as `currentUser?.role === 'admin' || !currentUser`. In `multi` mode, an unauthenticated or logged-out user (`currentUser === null`) is **not** an admin.
   - Account for `instanceMode`: `currentUser?.role === 'admin' || (instanceMode === 'single' && !currentUser)`.
   - Hide admin-only sidebar controls (like Access Control) for guests and non-admin members.
2. **Graceful `401` / `403` Handling in Dialogs & Pages**:
   - Always verify `res.ok` before reading nested properties from API payloads (`config?.fields`, `config?.values`, `data?.chats`) and guard against empty states on fresh databases.
   - In Settings or Access Control dialogs, handle `401`/`403` responses by displaying a clean permission/login prompt rather than throwing `TypeError` into `global-error`.
3. **Client Configuration & SSR Safety**:
   - Read and write client preferences through `clientRegistry` helpers with `typeof window !== 'undefined'` checks before accessing `localStorage` or `window`.
   - After updating client config in `localStorage`, dispatch `window.dispatchEvent(new Event('client-config-changed'))` so `I18nProvider` and theme/feature consumers react immediately.
4. **Navigation & Multi-Theme Compatibility**:
   - Use standard Next.js App Router navigation (`useRouter` / `Link`); never manipulate `window.history.pushState` manually in ways that break route state or cause navigation stutter.
   - Support both light/dark modes and theme variants (`modern` and `retro`) using existing theme tokens and Tailwind utility patterns.
   - Render LLM Markdown safely with `escapeRawHtmlOutsideCode` and existing code/Mermaid/citation block renderers.

## Verification Steps

- Check edge cases: fresh DB (zero chats), logged-out state in `multi` mode, and `guest` role restrictions.
- Run `npx tsc --noEmit`, `yarn lint`, and `yarn build`.
