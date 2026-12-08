import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { FSS9_VALIDATED_CONTRACT } from '../registry';
import { evaluatePublicationGate } from '../publication-gate';
import { evaluatePreventiveContext } from '../preventive';
import {
  clearPendingToolDraft,
  PENDING_DRAFT_TTL_MS,
  PENDING_TOOL_DRAFT_KEY,
  readPendingToolDraft,
  savePendingToolDraft,
} from '../pending-save';

const mockGetUser = vi.fn();
const mockUserFindUnique = vi.fn();
const mockFindMany = vi.fn();
const mockCreate = vi.fn();
const mockDeleteMany = vi.fn();

vi.mock('@/utils/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: () => mockGetUser() },
  })),
}));

vi.mock('@/lib/prisma', () => ({
  default: {
    user: { findUnique: (...a: any[]) => mockUserFindUnique(...a) },
    test_results: {
      findMany: (...a: any[]) => mockFindMany(...a),
      create: (...a: any[]) => mockCreate(...a),
      deleteMany: (...a: any[]) => mockDeleteMany(...a),
    },
  },
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { saveFreeToolResult } from '@/actions/free-tools';

describe('DEV-TOOLS-004 — FSS-9 Contract, Preventive Block, Secure Handoff & Consent Storage', () => {
  const OLD_ENV = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.VERCEL_ENV = 'preview';
    process.env.ENABLE_TOOL_FSS_PREVIEW = 'true';
    process.env.ENABLE_FREE_TOOLS_SYNTHETIC_PERSIST = 'true';
    mockGetUser.mockResolvedValue({ data: { user: { id: 'admin-1' } } });
    mockUserFindUnique.mockResolvedValue({ role: 'admin' });
    mockFindMany.mockResolvedValue([]);
    mockCreate.mockImplementation(async ({ data }: any) => ({
      id: 'saved-1',
      score: data.score,
      raw_data: data.raw_data,
      test_type: data.test_type,
      created_at: new Date('2026-12-08T05:00:00Z'),
    }));
  });

  afterEach(() => {
    process.env = { ...OLD_ENV };
  });

  it('registers FSS-9 contract as agreement scale locked behind Publication Gate', () => {
    expect(FSS9_VALIDATED_CONTRACT.toolId).toBe('fss-9');
    expect(FSS9_VALIDATED_CONTRACT.scaleMode).toBe('agreement');
    expect(FSS9_VALIDATED_CONTRACT.testType).toBe('tool-fss-9');
    expect(FSS9_VALIDATED_CONTRACT.interpretation.researchThreshold).toEqual({
      metricKey: 'sum',
      sumCutoff: 36,
      meanCutoff: 4,
      enabledForGeneralPublic: false,
    });
    expect(
      evaluatePublicationGate({
        def: FSS9_VALIDATED_CONTRACT,
        locale: 'ru',
        userId: 'admin-1',
        role: 'admin',
        env: { vercelEnv: 'production', nodeEnv: 'production', enableFlag: 'true' },
      }).allowed
    ).toBe(false);
  });

  it('evaluates preventive context deterministically and recommends doctor visit when prolonged/worsening', () => {
    const mild = evaluatePreventiveContext(
      { duration: 'under_2w', trajectory: 'improving', recovery: 'usually', limitation: 'none' },
      'ru'
    );
    expect(mild.suggestDoctorConsult).toBe(false);

    const prolonged = evaluatePreventiveContext(
      { duration: 'over_3m', trajectory: 'worsening', recovery: 'rarely', limitation: 'significant' },
      'ru'
    );
    expect(prolonged.suggestDoctorConsult).toBe(true);
    expect(prolonged.reasons).toHaveLength(4);
    expect(prolonged.summaryText).toContain('Независимо от числового балла');
  });

  it('manages ephemeral sessionStorage handoff draft with TTL and toolId isolation', () => {
    const store = new Map<string, string>();
    (globalThis as any).window = {
      sessionStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
    };

    const draft = savePendingToolDraft({
      toolId: 'fatigue-recovery-demo',
      slug: 'fatigue',
      locale: 'ru',
      answers: [5, 5, 5, 5, 5, 3, 3, 3, 3],
    })!;
    expect(store.has(PENDING_TOOL_DRAFT_KEY)).toBe(true);
    expect(readPendingToolDraft('fatigue-recovery-demo')?.answers).toEqual([5, 5, 5, 5, 5, 3, 3, 3, 3]);
    expect(readPendingToolDraft('other-tool')).toBeNull();

    // Re-save and verify expired TTL clears draft
    savePendingToolDraft({
      toolId: 'fatigue-recovery-demo',
      slug: 'fatigue',
      locale: 'ru',
      answers: [1, 1, 1, 1, 1, 1, 1, 1, 1],
    });
    expect(readPendingToolDraft('fatigue-recovery-demo', draft.createdAtMs + PENDING_DRAFT_TTL_MS + 1000)).toBeNull();
    clearPendingToolDraft();
    expect(store.size).toBe(0);
    delete (globalThis as any).window;
  });

  it('refuses persistence without explicit consent and prevents replay with same submissionNonce', async () => {
    const noConsent = await saveFreeToolResult({
      toolId: 'fatigue-recovery-demo',
      answers: [5, 5, 5, 5, 5, 3, 3, 3, 3],
      locale: 'ru',
      consentAccepted: false,
    });
    expect(noConsent.success).toBe(false);
    if (!noConsent.success) expect(noConsent.code).toBe('CONSENT_REQUIRED');
    expect(mockCreate).not.toHaveBeenCalled();

    const ok = await saveFreeToolResult({
      toolId: 'fatigue-recovery-demo',
      answers: [5, 5, 5, 5, 5, 3, 3, 3, 3],
      locale: 'ru',
      consentAccepted: true,
      submissionNonce: 'nonce_123456',
    });
    expect(ok.success).toBe(true);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    const rd = mockCreate.mock.calls[0][0].data.raw_data;
    expect(rd.scoringAlgorithmVersion).toBe('deterministic-v1');
    expect(rd.recallPeriod).toBe('Последние 7 дней');
    expect(rd.submissionNonce).toBe('nonce_123456');
    expect(rd).not.toHaveProperty('answers');

    // Replay with same nonce returns deduplicated without creating a second row
    mockFindMany.mockResolvedValueOnce([
      {
        id: 'saved-1',
        score: 37,
        raw_data: rd,
        test_type: 'tool-fss-synthetic',
        created_at: new Date(),
      },
    ]);
    const replay = await saveFreeToolResult({
      toolId: 'fatigue-recovery-demo',
      answers: [5, 5, 5, 5, 5, 3, 3, 3, 3],
      locale: 'ru',
      consentAccepted: true,
      submissionNonce: 'nonce_123456',
    });
    expect(replay.success).toBe(true);
    if (replay.success) expect(replay.deduplicated).toBe(true);
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });
});

