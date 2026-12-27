# Meavox

Sources of truth: [PROJECT_BIBLE.md](PROJECT_BIBLE.md) (product rules and current status) and [AGENTS.md](AGENTS.md) (this Next.js version differs from what you may know). Read both before changing code.

@AGENTS.md

## Conventions

- **One-off Supabase fixes:** give the owner a plain SQL snippet to run in the Supabase SQL Editor. Don't write local scripts that use the service-role key (`scripts/backfill-coords.mjs` predates this rule).
- **Schema changes:** plain, re-runnable SQL in `supabase/`. Keep `supabase/migration.sql` and `src/lib/setupSql.ts` in sync with it. Functions redefined in a later step must also be updated in the earlier files, so re-running an old step doesn't revert them. Say which SQL to run before deploying.
- **Locks and permissions:** enforce them in the database (RLS and triggers), not only in the UI.
- **Before committing:** `npx tsc --noEmit`, `npm run lint`, `npm run build`.
- **Deploys:** pushing to `main` updates the live site.
