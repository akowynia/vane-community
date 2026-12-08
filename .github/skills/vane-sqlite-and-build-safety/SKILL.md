---
name: vane-sqlite-and-build-safety
description: >-
  Enforce Vane-Community SQLite and Drizzle ORM conventions, three-way schema
  synchronization, Next.js production build-phase race protection, SQLite IN
  clause chunking, and safe bulk-deletion limits. Use when editing database
  tables, queries, migrations, or startup instrumentation.
---

# Vane SQLite & Build Safety

Vane-Community uses `better-sqlite3` and Drizzle ORM with automatic startup migrations. Breaking build-phase guards or SQLite limits causes `next build` failures or runtime crashes on existing user databases.

## Mandatory Rules

1. **Three-Way Schema Synchronization**:
   - Whenever adding or altering tables or columns, update all three layers consistently:
     1. Drizzle schema definitions (`sqliteTable` definitions).
     2. The startup migration module (`CREATE TABLE IF NOT EXISTS` and column definitions).
     3. Idempotent auto-migration statements (`ALTER TABLE ... ADD COLUMN` wrapped defensively) in the database connection module so existing user databases upgrade cleanly on startup without manual steps.
2. **Next.js Production Build-Phase Guard (`isBuildPhase`)**:
   - `next build` spawns multiple parallel workers that import route modules concurrently.
   - Never run SQLite `CREATE TABLE`, `ALTER TABLE`, filesystem writes, or background cron schedulers at module import time when `process.env.NEXT_PHASE === PHASE_PRODUCTION_BUILD`.
   - Gate startup database initialization and background schedulers behind `!isBuildPhase` and `NEXT_RUNTIME === 'nodejs'` in the instrumentation hook.
3. **SQLite Parameter Limits (`IN` Clauses)**:
   - SQLite has a bind-parameter limit. Never pass unbounded arrays directly into Drizzle `inArray(...)`.
   - Always split ID arrays with `chunkIds(ids, SQLITE_IN_CHUNK_SIZE)` (`SQLITE_IN_CHUNK_SIZE = 150`).
4. **Bulk Delete & Payload Bounds**:
   - Use `parseBulkDeleteIds(req)` to enforce deduplication and `MAX_BULK_DELETE_IDS` (`500`).
   - Reconcile stale `'answering'` message states safely if an in-memory session is no longer active.

## Verification Steps

- Test `yarn build` (which triggers multi-worker page-data collection) to verify zero `SQLITE_BUSY` or schema race errors.
- Verify idempotency when migrating an existing SQLite file that lacks newly added columns.
- Run `npx tsc --noEmit`.
