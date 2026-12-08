import { evaluateToolFssEnvGate, type ToolFssEnvSnapshot } from '@/lib/tools/fss/access';
import { isInternalUserId } from '@/config/internal-traffic';
import type { FreeToolDefinition, ToolLocale } from './types';

/**
 * DEV-TOOLS-001.6 — Centralized, server-side Publication Gate. Fail-closed:
 * unknown / missing status => DENY. Used by catalog, route, Server Actions, metadata and sitemap helpers.
 *
 * Modes:
 *   PUBLIC               — fully released tool; anyone can use; saving needs a (free) account.
 *   OWNER_BETA           — controlled production beta (DEV-TOOLS-004.2): requires ENABLE_FREE_TOOLS_OWNER_BETA=true
 *                          AND explicit server-side userId allowlist (never role === 'admin').
 *   SYNTHETIC_FULL       — closed Preview, internal/admin user: full flow (saving only with explicit persist flag).
 *   SYNTHETIC_GUEST_SIM  — closed Preview with ENABLE_FREE_TOOLS_GUEST_SIM=true: guest flow simulation,
 *                          compute-only, NEVER persists. Production is always denied.
 *   DENY
 */
export type GateMode = 'PUBLIC' | 'OWNER_BETA' | 'SYNTHETIC_FULL' | 'SYNTHETIC_GUEST_SIM' | 'DENY';

export interface GateEnv extends ToolFssEnvSnapshot {
  guestSimFlag?: string;
  syntheticPersistFlag?: string;
  ownerBetaFlag?: string;
  ownerBetaAllowlist?: string;
}

export interface GateDecision {
  allowed: boolean;
  mode: GateMode;
  /** Whether the server may persist a result for this viewer. */
  canPersist: boolean;
  reasons: string[];
}

export function currentGateEnv(): GateEnv {
  return {
    vercelEnv: process.env.VERCEL_ENV,
    nodeEnv: process.env.NODE_ENV,
    enableFlag: process.env.ENABLE_TOOL_FSS_PREVIEW,
    guestSimFlag: process.env.ENABLE_FREE_TOOLS_GUEST_SIM,
    syntheticPersistFlag: process.env.ENABLE_FREE_TOOLS_SYNTHETIC_PERSIST,
    ownerBetaFlag: process.env.ENABLE_FREE_TOOLS_OWNER_BETA,
    ownerBetaAllowlist: process.env.FREE_TOOLS_OWNER_BETA_USER_IDS,
  };
}

export function isOwnerBetaAllowedUser(userId: string, env: GateEnv): boolean {
  if (!userId) return false;
  if (isInternalUserId(userId)) return true;
  const extra = (env.ownerBetaAllowlist || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return extra.includes(userId);
}

const deny = (...reasons: string[]): GateDecision => ({ allowed: false, mode: 'DENY', canPersist: false, reasons });

/** All mandatory conditions for PUBLIC release. Returns the list of unmet ones (empty => releasable). */
export function unmetPublicRequirements(def: FreeToolDefinition, locale: ToolLocale): string[] {
  const unmet: string[] = [];
  const ad = def.adaptations?.[locale];
  const r = def.release;
  if (!ad) return ['LANGUAGE_ADAPTATION_MISSING'];
  if (!r) return ['RELEASE_STATUS_MISSING'];
  if (def.isSynthetic) unmet.push('SYNTHETIC_TOOL_NEVER_PUBLIC');
  if (r.licenseStatus !== 'CONFIRMED') unmet.push('LICENSE_NOT_CONFIRMED');
  if (ad.languageRightsStatus !== 'CONFIRMED') unmet.push('LANGUAGE_RIGHTS_NOT_CONFIRMED');
  if (r.methodVersionApproved !== true) unmet.push('METHOD_VERSION_NOT_APPROVED');
  if (r.scientificReviewStatus !== 'APPROVED') unmet.push('SCIENTIFIC_REVIEW_NOT_APPROVED');
  if (def.interpretation?.policy === 'approved' && def.interpretation.approvalStatus !== 'APPROVED') {
    unmet.push('INTERPRETATION_NOT_APPROVED');
  }
  if (r.clinicalReviewStatus !== 'APPROVED' && r.clinicalReviewStatus !== 'NOT_REQUIRED') {
    unmet.push('CLINICAL_REVIEW_NOT_APPROVED');
  }
  if (r.publicationApprovalStatus !== 'AUTHORIZED') unmet.push('PUBLICATION_NOT_AUTHORIZED');
  return unmet;
}

export function evaluatePublicationGate(params: {
  def: FreeToolDefinition | null | undefined;
  locale: ToolLocale;
  userId?: string | null;
  role?: string | null;
  env?: GateEnv;
}): GateDecision {
  const { def, locale } = params;
  if (!def) return deny('UNKNOWN_TOOL');
  const env = params.env ?? currentGateEnv();
  const userId = (params.userId || '').trim();

  // Synthetic tools: closed Preview OR explicitly allowlisted Owner Beta (never public, never role-based).
  if (def.isSynthetic) {
    const ownerBetaOn = (env.ownerBetaFlag || '').trim().toLowerCase() === 'true';
    if (ownerBetaOn && userId && isOwnerBetaAllowedUser(userId, env)) {
      return { allowed: true, mode: 'OWNER_BETA', canPersist: true, reasons: [] };
    }

    const envGate = evaluateToolFssEnvGate(env);
    if (!envGate.allowed) return deny(envGate.reason);

    const isInternal = Boolean(userId) && (params.role === 'admin' || isInternalUserId(userId));
    if (isInternal) {
      const persist = (env.syntheticPersistFlag || '').trim().toLowerCase() === 'true';
      return { allowed: true, mode: 'SYNTHETIC_FULL', canPersist: persist, reasons: [] };
    }
    if ((env.guestSimFlag || '').trim().toLowerCase() === 'true') {
      return { allowed: true, mode: 'SYNTHETIC_GUEST_SIM', canPersist: false, reasons: [] };
    }
    return deny(userId ? 'DENIED_NON_INTERNAL_USER' : 'DENIED_UNAUTHENTICATED');
  }

  const unmet = unmetPublicRequirements(def, locale);
  if (unmet.length > 0) return deny(...unmet);
  return { allowed: true, mode: 'PUBLIC', canPersist: Boolean(userId), reasons: [] };
}

