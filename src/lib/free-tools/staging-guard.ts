/**
 * DEV-INFRA-001 — Fail-closed Staging DB Isolation Guard.
 *
 * Prevents synthetic test persistence from EVER writing into the shared production Supabase DB,
 * even if ENABLE_FREE_TOOLS_SYNTHETIC_PERSIST=true is accidentally set on a Preview branch.
 *
 * Rules:
 *   1. Production (VERCEL_ENV === 'production') is ALWAYS denied.
 *   2. Requires ISOLATED_STAGING_DB === 'true'.
 *   3. Requires EXPECTED_STAGING_SUPABASE_REF to be set and to appear in NEXT_PUBLIC_SUPABASE_URL
 *      (or DATABASE_URL), proving this runtime is pointed at `vireyou-staging-test` and NOT prod.
 */

export interface StagingGuardEnv {
  vercelEnv?: string;
  isolatedFlag?: string;
  expectedRef?: string;
  supabaseUrl?: string;
  databaseUrl?: string;
}

export type StagingGuardResult =
  | { safe: true; stagingRef: string }
  | { safe: false; reason: 'DENIED_PRODUCTION' | 'MISSING_ISOLATED_STAGING_FLAG' | 'MISSING_STAGING_REF' | 'STAGING_REF_MISMATCH' };

export function evaluateStagingDbIsolation(
  env: StagingGuardEnv = {
    vercelEnv: process.env.VERCEL_ENV,
    isolatedFlag: process.env.ISOLATED_STAGING_DB,
    expectedRef: process.env.EXPECTED_STAGING_SUPABASE_REF,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    databaseUrl: process.env.DATABASE_URL,
  }
): StagingGuardResult {
  const vercelEnv = (env.vercelEnv || '').trim().toLowerCase();
  if (vercelEnv === 'production') {
    return { safe: false, reason: 'DENIED_PRODUCTION' };
  }

  if ((env.isolatedFlag || '').trim().toLowerCase() !== 'true') {
    return { safe: false, reason: 'MISSING_ISOLATED_STAGING_FLAG' };
  }

  const ref = (env.expectedRef || '').trim();
  if (!ref || !/^[a-z0-9]{10,40}$/i.test(ref)) {
    return { safe: false, reason: 'MISSING_STAGING_REF' };
  }

  const supaOk = (env.supabaseUrl || '').includes(ref);
  const dbOk = (env.databaseUrl || '').includes(ref);
  if (!supaOk && !dbOk) {
    return { safe: false, reason: 'STAGING_REF_MISMATCH' };
  }

  return { safe: true, stagingRef: ref };
}

