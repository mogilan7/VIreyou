import { describe, it, expect } from 'vitest';
import { evaluatePublicationGate, unmetPublicRequirements, type GateEnv } from '../publication-gate';
import { FREE_TOOLS, FSS9_SYNTHETIC, FSS9_VALIDATED_CONTRACT } from '../registry';
import {
  getIndexableToolPaths,
  getVisibleCatalog,
  isToolsNavVisible,
  isToolsSectionVisible,
} from '../catalog';
import type { FreeToolDefinition } from '../types';

const ADMIN = { userId: 'dc39e0c0-8016-4ca6-8a80-17e1950b6b6a', role: 'admin' };
const REGULAR = { userId: 'regular-1', role: 'client' };
const GUEST = { userId: null, role: null };

const prod: GateEnv = { vercelEnv: 'production', nodeEnv: 'production', enableFlag: 'true', guestSimFlag: 'true', syntheticPersistFlag: 'true' };
const prevOff: GateEnv = { vercelEnv: 'preview', nodeEnv: 'production' };
const prevOn: GateEnv = { vercelEnv: 'preview', nodeEnv: 'production', enableFlag: 'true' };
const prevGuest: GateEnv = { ...prevOn, guestSimFlag: 'true' };
const prevPersist: GateEnv = { ...prevOn, syntheticPersistFlag: 'true' };

const g = (def: FreeToolDefinition | null, v: any, env: GateEnv, locale: 'ru' | 'en' = 'ru') =>
  evaluatePublicationGate({ def, locale, userId: v.userId, role: v.role, env });

const releasable = (over: Partial<FreeToolDefinition> = {}): FreeToolDefinition => ({
  ...FSS9_SYNTHETIC,
  toolId: 'ok-1',
  slug: 'ok-1',
  isSynthetic: false,
  release: {
    licenseStatus: 'CONFIRMED',
    methodVersionApproved: true,
    scientificReviewStatus: 'APPROVED',
    clinicalReviewStatus: 'APPROVED',
    publicationApprovalStatus: 'AUTHORIZED',
  },
  adaptations: {
    ru: { ...FSS9_SYNTHETIC.adaptations.ru, languageRightsStatus: 'CONFIRMED' },
    en: { ...FSS9_SYNTHETIC.adaptations.en, languageRightsStatus: 'CONFIRMED' },
  },
  ...over,
});

describe('DEV-TOOLS-001.6 — Publication Gate matrix', () => {
  it('production ALWAYS denies the synthetic tool, even with every flag and an admin', () => {
    for (const v of [ADMIN, REGULAR, GUEST]) {
      expect(g(FSS9_SYNTHETIC, v, prod).allowed).toBe(false);
    }
    expect(g(FSS9_SYNTHETIC, ADMIN, prod).reasons).toEqual(['DENIED_PRODUCTION']);
  });
  it('preview without explicit flag denies everyone', () => {
    for (const v of [ADMIN, REGULAR, GUEST]) expect(g(FSS9_SYNTHETIC, v, prevOff).allowed).toBe(false);
  });
  it('preview with flag: internal/admin allowed (no persistence by default); regular and guest denied', () => {
    const a = g(FSS9_SYNTHETIC, ADMIN, prevOn);
    expect(a).toMatchObject({ allowed: true, mode: 'SYNTHETIC_FULL', canPersist: false });
    expect(g(FSS9_SYNTHETIC, REGULAR, prevOn).allowed).toBe(false);
    expect(g(FSS9_SYNTHETIC, GUEST, prevOn).allowed).toBe(false);
  });
  it('persistence for synthetic needs the explicit persist flag AND an internal user', () => {
    expect(g(FSS9_SYNTHETIC, ADMIN, prevPersist).canPersist).toBe(true);
    expect(g(FSS9_SYNTHETIC, REGULAR, prevPersist).canPersist).toBe(false);
  });
  it('guest simulation: compute-only, never persists, never in production', () => {
    const d = g(FSS9_SYNTHETIC, GUEST, prevGuest);
    expect(d).toMatchObject({ allowed: true, mode: 'SYNTHETIC_GUEST_SIM', canPersist: false });
    expect(g(FSS9_SYNTHETIC, GUEST, { ...prod, guestSimFlag: 'true' }).allowed).toBe(false);
  });
  it('unknown environments and unknown tools are denied', () => {
    expect(g(FSS9_SYNTHETIC, ADMIN, { vercelEnv: 'staging-x', nodeEnv: 'production', enableFlag: 'true' }).allowed).toBe(false);
    expect(g(null, ADMIN, prevOn)).toMatchObject({ allowed: false, reasons: ['UNKNOWN_TOOL'] });
  });
  it('a synthetic tool can never be PUBLIC even if every release status is approved', () => {
    const forged = releasable({ isSynthetic: true });
    expect(unmetPublicRequirements(forged, 'ru')).toContain('SYNTHETIC_TOOL_NEVER_PUBLIC');
    expect(g(forged, GUEST, prod).allowed).toBe(false);
  });
  it('a fully approved non-synthetic tool becomes PUBLIC for guests (any env), saving needs an account', () => {
    const def = releasable();
    expect(g(def, GUEST, prod)).toMatchObject({ allowed: true, mode: 'PUBLIC', canPersist: false });
    expect(g(def, REGULAR, prod)).toMatchObject({ allowed: true, mode: 'PUBLIC', canPersist: true });
  });
  it.each([
    ['license', (d: FreeToolDefinition) => ({ ...d, release: { ...d.release, licenseStatus: 'PENDING' as const } }), 'LICENSE_NOT_CONFIRMED'],
    ['language rights', (d: FreeToolDefinition) => ({ ...d, adaptations: { ...d.adaptations, ru: { ...d.adaptations.ru, languageRightsStatus: 'PENDING' as const } } }), 'LANGUAGE_RIGHTS_NOT_CONFIRMED'],
    ['method version', (d: FreeToolDefinition) => ({ ...d, release: { ...d.release, methodVersionApproved: false } }), 'METHOD_VERSION_NOT_APPROVED'],
    ['scientific review', (d: FreeToolDefinition) => ({ ...d, release: { ...d.release, scientificReviewStatus: 'PENDING' as const } }), 'SCIENTIFIC_REVIEW_NOT_APPROVED'],
    ['interpretation', (d: FreeToolDefinition) => ({ ...d, interpretation: { policy: 'approved' as const, approvalStatus: 'PENDING' as const } }), 'INTERPRETATION_NOT_APPROVED'],
    ['clinical review', (d: FreeToolDefinition) => ({ ...d, release: { ...d.release, clinicalReviewStatus: 'PENDING' as const } }), 'CLINICAL_REVIEW_NOT_APPROVED'],
    ['publication approval', (d: FreeToolDefinition) => ({ ...d, release: { ...d.release, publicationApprovalStatus: 'NOT_AUTHORIZED' as const } }), 'PUBLICATION_NOT_AUTHORIZED'],
    ['unknown status value', (d: FreeToolDefinition) => ({ ...d, release: { ...d.release, licenseStatus: 'MAYBE' as any } }), 'LICENSE_NOT_CONFIRMED'],
  ])('missing %s → DENY', (_n, mutate, reason) => {
    const def = mutate(releasable());
    const d = g(def, GUEST, prod);
    expect(d.allowed).toBe(false);
    expect(d.reasons).toContain(reason);
  });
  it('missing release object or language adaptation → DENY (fail-closed)', () => {
    expect(g({ ...releasable(), release: undefined as any }, GUEST, prod).allowed).toBe(false);
    expect(g({ ...releasable(), adaptations: { ru: undefined, en: undefined } as any }, GUEST, prod).allowed).toBe(false);
  });
  it('en and ru rights are evaluated independently', () => {
    const def = releasable({
      adaptations: { ru: { ...FSS9_SYNTHETIC.adaptations.ru, languageRightsStatus: 'CONFIRMED' }, en: { ...FSS9_SYNTHETIC.adaptations.en, languageRightsStatus: 'PENDING' } },
    });
    expect(g(def, GUEST, prod, 'ru').allowed).toBe(true);
    expect(g(def, GUEST, prod, 'en').allowed).toBe(false);
  });

  it('DEV-TOOLS-004.2: Owner Beta in production allows ONLY allowlisted users (never guest, regular, or non-allowlisted admin) and NEVER unlocks FSS-9', () => {
    const ownerProd: GateEnv = {
      vercelEnv: 'production',
      nodeEnv: 'production',
      ownerBetaFlag: 'true',
      ownerBetaAllowlist: 'beta-tester-uuid-1',
    };
    const otherAdmin = { userId: 'other-admin-999', role: 'admin' };
    const extraBeta = { userId: 'beta-tester-uuid-1', role: 'client' };

    expect(g(FSS9_SYNTHETIC, GUEST, ownerProd).allowed).toBe(false);
    expect(g(FSS9_SYNTHETIC, REGULAR, ownerProd).allowed).toBe(false);
    expect(g(FSS9_SYNTHETIC, otherAdmin, ownerProd).allowed).toBe(false);

    expect(g(FSS9_SYNTHETIC, ADMIN, ownerProd)).toMatchObject({ allowed: true, mode: 'OWNER_BETA', canPersist: true });
    expect(g(FSS9_SYNTHETIC, extraBeta, ownerProd)).toMatchObject({ allowed: true, mode: 'OWNER_BETA', canPersist: true });

    // Validated FSS-9 remains strictly locked even in Owner Beta
    expect(g(FSS9_VALIDATED_CONTRACT, ADMIN, ownerProd).allowed).toBe(false);

    // Immediate kill-switch off -> denied
    expect(g(FSS9_SYNTHETIC, ADMIN, { ...ownerProd, ownerBetaFlag: 'false' }).allowed).toBe(false);
  });
});

describe('DEV-TOOLS-001.1 — catalog, empty categories, nav, sitemap', () => {
  it('production catalog is empty (only a synthetic tool exists) → section hidden, no nav link, nothing indexable', () => {
    expect(getVisibleCatalog('ru', ADMIN, prod)).toEqual([]);
    expect(isToolsSectionVisible('ru', ADMIN, prod)).toBe(false);
    expect(isToolsNavVisible(prod)).toBe(false);
    expect(getIndexableToolPaths(prod)).toEqual([]);
    expect(getIndexableToolPaths(prevPersist)).toEqual([]);
  });
  it('preview catalog lists only the allowed tool and hides empty categories', () => {
    const cat = getVisibleCatalog('ru', ADMIN, prevOn);
    expect(cat).toHaveLength(1);
    expect(cat[0].category.id).toBe('energy-fatigue');
    expect(cat[0].tools.map((t) => t.def.toolId)).toEqual(['fatigue-recovery-demo']);
    expect(getVisibleCatalog('ru', REGULAR, prevOn)).toEqual([]);
    expect(isToolsNavVisible(prevOn)).toBe(true);
    expect(isToolsNavVisible(prevOff)).toBe(false);
  });
  it('registry contains no tool that is releasable without explicit approvals', () => {
    for (const t of FREE_TOOLS) {
      for (const l of ['ru', 'en'] as const) {
        expect(unmetPublicRequirements(t, l).length, `${t.toolId}/${l}`).toBeGreaterThan(0);
      }
    }
  });
});
