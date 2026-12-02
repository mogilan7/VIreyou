-- SEC-001: Minimal reversible database least-privilege hardening (2026-12-02)
--
-- Pre-change snapshot (captured 2026-12-02 UTC):
--   1. public.weekly_funnel (VIEW): granted DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE to anon & authenticated.
--   2. public."SystemSetting" (TABLE): granted SELECT to authenticated with policy "Authenticated users can read SystemSetting" (qual = true).
--   3. public.test_results (TABLE): RLS=true; anon has 0 grants; authenticated has INSERT,SELECT with own-row policies ((user_id)::text = (auth.uid())::text).
--
-- Why this change is safe:
--   - weekly_funnel is queried exclusively server-side by scripts/export-weekly-metrics.ts (postgres/prisma role).
--   - SystemSetting is queried exclusively server-side by Prisma (stores hashed DEV-001 one-time Telegram link tokens and internal bot settings); zero browser Supabase queries reference SystemSetting.
--
-- Rollback SQL (ONLY if ever required; note restoring exposes weekly_funnel / SystemSetting to authenticated/anon):
--   GRANT SELECT ON public.weekly_funnel TO authenticated;
--   GRANT SELECT ON TABLE public."SystemSetting" TO authenticated;
--   CREATE POLICY "Authenticated users can read SystemSetting" ON public."SystemSetting" FOR SELECT TO authenticated USING (true);

REVOKE ALL ON public.weekly_funnel FROM anon, authenticated, PUBLIC;

DROP POLICY IF EXISTS "Authenticated users can read SystemSetting" ON public."SystemSetting";
REVOKE ALL ON TABLE public."SystemSetting" FROM anon, authenticated;
