import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analyzeSeriesDynamics } from '../dynamics';
import { groupHistorySeries } from '../history';
import {
  clearPendingToolDraft,
  PENDING_DRAFT_TTL_MS,
  readPendingToolDraft,
  savePendingToolDraft,
} from '../pending-save';
import { evaluatePublicationGate } from '../publication-gate';
import { createApprovedFss9Definition, FATIGUE_RECOVERY_DEMO, FSS9_VALIDATED_CONTRACT } from '../registry';
import { resolveNextSteps, resolveScientificInterpretation } from '../report';
import { scoreTool } from '../scoring';
import { buildAnswerProfile } from '../summary';
import type { SavedToolResultSummary } from '../types';

describe('DEV-TOOLS-004.6 — FSS-9 End-to-End Integration Readiness & Pending-Save Isolation', () => {
  const approvedFss9 = createApprovedFss9Definition({
    ruItems: Array.from({ length: 9 }, (_, i) => `Утверждение FSS-9 №${i + 1}`),
    enItems: Array.from({ length: 9 }, (_, i) => `FSS-9 Statement #${i + 1}`),
    licenseReference: 'MAPI-CONFIRMED-TEST-REF',
    ruLanguageVersion: 'ru-fss9-v1',
    enLanguageVersion: 'en-fss9-v1',
    ruRecallPeriod: 'Последние 7 дней',
    enRecallPeriod: 'Past 7 days',
  });

  it('keeps FSS9_VALIDATED_CONTRACT locked behind Publication Gate while approved contract passes gate', () => {
    expect(evaluatePublicationGate({ def: FSS9_VALIDATED_CONTRACT, locale: 'ru', userId: 'u1' }).allowed).toBe(false);
    expect(evaluatePublicationGate({ def: FSS9_VALIDATED_CONTRACT, locale: 'en', userId: 'u1' }).allowed).toBe(false);

    const ruPublic = evaluatePublicationGate({ def: approvedFss9, locale: 'ru', userId: null });
    const enAuth = evaluatePublicationGate({ def: approvedFss9, locale: 'en', userId: 'u1' });
    expect(ruPublic).toEqual({ allowed: true, mode: 'PUBLIC', canPersist: false, reasons: [] });
    expect(enAuth).toEqual({ allowed: true, mode: 'PUBLIC', canPersist: true, reasons: [] });
  });

  it('computes FSS-9 sum/mean, descriptive baseSummary interpretation (no severity cutoffs), and default next steps in RU/EN', () => {
    const scored = scoreTool(approvedFss9, [4, 5, 4, 6, 3, 5, 4, 5, 6]);
    expect(scored.ok).toBe(true);
    if (!scored.ok) return;

    expect(scored.result.metrics.find((m) => m.key === 'sum')?.value).toBe(42);
    expect(scored.result.metrics.find((m) => m.key === 'mean')?.display).toBe('4.67');

    const interpRu = resolveScientificInterpretation(approvedFss9, scored.result, 'ru');
    const interpEn = resolveScientificInterpretation(approvedFss9, scored.result, 'en');
    expect(interpRu.approved).toBe(true);
    expect(interpEn.approved).toBe(true);
    if (interpRu.approved) {
      expect(interpRu.bandId).toBe('descriptive');
      expect(interpRu.summary).toContain('субъективную выраженность усталости');
    }

    const stepsRu = resolveNextSteps(approvedFss9, 'ru');
    const stepsEn = resolveNextSteps(approvedFss9, 'en');
    expect(stepsRu.approved).toBe(true);
    expect(stepsEn.approved).toBe(true);
    expect(stepsRu.items).toHaveLength(3);
    expect(stepsEn.items).toHaveLength(3);

    const profileRu = buildAnswerProfile(approvedFss9, [4, 5, 4, 6, 3, 5, 4, 5, 6], 'ru');
    const profileEn = buildAnswerProfile(approvedFss9, [4, 5, 4, 6, 3, 5, 4, 5, 6], 'en');
    expect(profileRu.narrative).toContain('наибольшее согласие');
    expect(profileEn.narrative).toContain('highest agreement');
  });

  it('never mixes synthetic demo history with FSS-9 history and tracks FSS-9 dynamics cleanly', () => {
    const mixedItems: SavedToolResultSummary[] = [
      {
        id: 'demo-1',
        toolId: FATIGUE_RECOVERY_DEMO.toolId,
        createdAt: '2026-12-01T10:00:00Z',
        instrumentVersion: FATIGUE_RECOVERY_DEMO.instrumentVersion,
        languageVersion: 'ru-author-demo-1',
        locale: 'ru',
        isSynthetic: true,
        metrics: [
          { key: 'sum', value: 38, display: '38' },
          { key: 'mean', value: 38 / 9, display: '4.22' },
        ],
      },
      {
        id: 'fss-1',
        toolId: approvedFss9.toolId,
        createdAt: '2026-12-01T10:00:00Z',
        instrumentVersion: approvedFss9.instrumentVersion,
        languageVersion: 'ru-fss9-v1',
        locale: 'ru',
        isSynthetic: false,
        metrics: [
          { key: 'sum', value: 42, display: '42' },
          { key: 'mean', value: 42 / 9, display: '4.67' },
        ],
      },
      {
        id: 'fss-2',
        toolId: approvedFss9.toolId,
        createdAt: '2026-12-15T10:00:00Z',
        instrumentVersion: approvedFss9.instrumentVersion,
        languageVersion: 'ru-fss9-v1',
        locale: 'ru',
        isSynthetic: false,
        metrics: [
          { key: 'sum', value: 33, display: '33' },
          { key: 'mean', value: 33 / 9, display: '3.67' },
        ],
      },
    ];

    const series = groupHistorySeries(mixedItems);
    expect(series).toHaveLength(2);
    const fssSeries = series.find((s) => s.toolId === 'fss-9');
    expect(fssSeries?.points).toHaveLength(2);

    const dyn = analyzeSeriesDynamics(approvedFss9, fssSeries, 'ru', { timeZone: 'UTC' });
    expect(dyn.scenario).toBe('decreased');
    expect(dyn.tone).toBe('favorable');
    expect(dyn.deltaFromPreviousDisplay).toBe('−9');
  });

  describe('pending-save TTL and ownerKey account-switch protection', () => {
    const store = new Map<string, string>();

    beforeEach(() => {
      store.clear();
      vi.stubGlobal('window', {
        sessionStorage: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => store.set(k, v),
          removeItem: (k: string) => store.delete(k),
        },
      });
    });

    afterEach(() => {
      clearPendingToolDraft();
      vi.unstubAllGlobals();
    });

    it('restores guest draft for signed-in user within TTL, blocks expired drafts, and blocks cross-account drafts', () => {
      const saved = savePendingToolDraft({
        toolId: 'fss-9',
        slug: 'fss-9',
        locale: 'ru',
        answers: [4, 5, 4, 6, 3, 5, 4, 5, 6],
        ownerKey: 'anon',
      });
      expect(saved).not.toBeNull();
      if (!saved) return;

      const restored = readPendingToolDraft('fss-9', saved.createdAtMs + 60_000, 'user-a');
      expect(restored?.answers).toEqual([4, 5, 4, 6, 3, 5, 4, 5, 6]);

      const expired = readPendingToolDraft('fss-9', saved.createdAtMs + PENDING_DRAFT_TTL_MS + 1000, 'user-a');
      expect(expired).toBeNull();

      const savedUserA = savePendingToolDraft({
        toolId: 'fss-9',
        slug: 'fss-9',
        locale: 'ru',
        answers: [2, 2, 2, 2, 2, 2, 2, 2, 2],
        ownerKey: 'user-a',
      });
      expect(savedUserA).not.toBeNull();
      if (!savedUserA) return;

      const crossAccount = readPendingToolDraft('fss-9', savedUserA.createdAtMs + 1000, 'user-b');
      expect(crossAccount).toBeNull();
    });
  });
});
