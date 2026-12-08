---
name: vane-pr-verification
description: >-
  Run mandatory formatting, TypeScript typechecking, linting, Next.js production
  build, MkDocs strict verification, and agent-skill synchronization checks
  before completing any task in Vane-Community.
---

# Vane PR Verification Gate

Use this skill before finishing any implementation, refactor, or documentation update so local changes satisfy the exact checks enforced by the repository CI pipeline and contribution guidelines.

## Mandatory Rules

1. **Always verify compilation and types**:
   - Run `npx tsc --noEmit` to confirm zero TypeScript errors across API routes, libraries, UI components, and all 12 i18n dictionaries.
   - Run `yarn build` (`next build --webpack`) to confirm server/client boundaries, route exports, and Next.js `standalone` bundling succeed without build-phase SQLite race conditions.
2. **Enforce linting and formatting**:
   - Run `yarn lint` (`next lint`) and resolve warnings/errors introduced by your changes.
   - Run `npm run format:write` (Prettier: `singleQuote: true`, `printWidth: 80`, `trailingComma: 'all'`, `tabWidth: 2`).
3. **Validate documentation builds when docs change**:
   - If you added or modified architecture docs or MkDocs navigation (`mkdocs.yml`), run `mkdocs build --strict` (if `mkdocs` is installed locally; note if unavailable).
   - Ensure new features have matching entries in the architecture overview and MkDocs nav.
4. **Keep multi-client agent skills synchronized**:
   - Whenever `AGENTS.md` or any canonical skill under `.agents` is modified, run `yarn skills:sync` followed by `yarn skills:check`.
   - Never manually edit generated copies in client-specific directories without running `yarn skills:sync`.

## Verification Checklist

1. Run `yarn skills:check` (after `yarn skills:sync` if skills/instructions changed).
2. Run `npm run format:write`.
3. Run `npx tsc --noEmit`.
4. Run `yarn lint`.
5. Run `yarn build`.
6. Report exact command outcomes honestly; never claim a check passed if it was skipped or failed.
