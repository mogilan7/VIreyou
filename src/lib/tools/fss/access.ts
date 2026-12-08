import { isInternalUserId } from '@/config/internal-traffic';

export interface ToolFssEnvSnapshot {
  vercelEnv?: string;
  nodeEnv?: string;
  enableFlag?: string;
}

export interface ToolFssAccessDecision {
  allowed: boolean;
  reason:
    | 'ALLOWED_PREVIEW_INTERNAL'
    | 'ALLOWED_DEV_INTERNAL'
    | 'DENIED_PRODUCTION'
    | 'DENIED_FLAG_DISABLED'
    | 'DENIED_UNKNOWN_ENV'
    | 'DENIED_UNAUTHENTICATED'
    | 'DENIED_NON_INTERNAL_USER';
}

/**
 * FSS-R01 — Strict Fail-Closed Environment & Flag Gate for Synthetic TOOL-FSS.
 *
 * Rules:
 *   1. Production (VERCEL_ENV === 'production') is ALWAYS DENIED, regardless of ENABLE_TOOL_FSS_PREVIEW.
 *   2. Explicit flag ENABLE_TOOL_FSS_PREVIEW === 'true' is ALWAYS required (preview AND local dev).
 *   3. Preview is allowed ONLY when VERCEL_ENV === 'preview' && ENABLE_TOOL_FSS_PREVIEW === 'true'.
 *   4. Local development is allowed ONLY when (!VERCEL_ENV || VERCEL_ENV === 'development')
 *      && NODE_ENV === 'development' && ENABLE_TOOL_FSS_PREVIEW === 'true'.
 *   5. Any unknown or unrecognised environment is DENIED by default (fail-closed).
 */
export function evaluateToolFssEnvGate(env: ToolFssEnvSnapshot = {
  vercelEnv: process.env.VERCEL_ENV,
  nodeEnv: process.env.NODE_ENV,
  enableFlag: process.env.ENABLE_TOOL_FSS_PREVIEW,
}): { allowed: boolean; reason: 'ALLOWED_PREVIEW_INTERNAL' | 'ALLOWED_DEV_INTERNAL' | 'DENIED_PRODUCTION' | 'DENIED_FLAG_DISABLED' | 'DENIED_UNKNOWN_ENV' } {
  const vercelEnv = (env.vercelEnv || '').trim().toLowerCase();
  const nodeEnv = (env.nodeEnv || '').trim().toLowerCase();
  const flagEnabled = (env.enableFlag || '').trim().toLowerCase() === 'true';

  // 1. Hard deny in production — NEVER overridable by any flag
  if (vercelEnv === 'production') {
    return { allowed: false, reason: 'DENIED_PRODUCTION' };
  }

  // 2. Explicit opt-in flag required everywhere
  if (!flagEnabled) {
    return { allowed: false, reason: 'DENIED_FLAG_DISABLED' };
  }

  // 3. Vercel Preview with explicit opt-in
  if (vercelEnv === 'preview') {
    return { allowed: true, reason: 'ALLOWED_PREVIEW_INTERNAL' };
  }

  // 4. Local development only with explicit opt-in
  if ((!vercelEnv || vercelEnv === 'development') && nodeEnv === 'development') {
    return { allowed: true, reason: 'ALLOWED_DEV_INTERNAL' };
  }

  // 5. Unknown environment -> fail-closed
  return { allowed: false, reason: 'DENIED_UNKNOWN_ENV' };
}

/**
 * Full fail-closed access check combining environment/flag gate AND server-verified user privilege.
 * Never relies solely on Vercel SSO, robots.txt, or hidden navigation.
 */
export function evaluateToolFssAccess(params: {
  userId?: string | null;
  role?: string | null;
  env?: ToolFssEnvSnapshot;
}): ToolFssAccessDecision {
  const envCheck = evaluateToolFssEnvGate(params.env);
  if (!envCheck.allowed) {
    return envCheck;
  }

  const uid = (params.userId || '').trim();
  if (!uid) {
    return { allowed: false, reason: 'DENIED_UNAUTHENTICATED' };
  }

  const isPrivileged = params.role === 'admin' || isInternalUserId(uid);
  if (!isPrivileged) {
    return { allowed: false, reason: 'DENIED_NON_INTERNAL_USER' };
  }

  return envCheck;
}

export function isToolFssPreviewAllowed(env?: ToolFssEnvSnapshot): boolean {
  return evaluateToolFssEnvGate(env).allowed;
}
