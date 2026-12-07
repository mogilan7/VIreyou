import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { calculateFssScore, validateFssAnswers } from '../engine';
import { buildToolFssAnalyticsPayload, sanitizeToolFssUtmTerm, type ToolFssAnalyticsEvent } from '../analytics';
import { evaluateToolFssAccess, evaluateToolFssEnvGate, isToolFssPreviewAllowed } from '../access';
import { getActiveToolFssDefinition } from '../registry';
import { TOOL_FSS_SYNTHETIC_VERSION, TOOL_FSS_TEST_TYPE_SYNTHETIC } from '../types';

const mockGetUser = vi.fn();
const mockUserFindUnique = vi.fn();
const mockFindMany = vi.fn();
const mockFindFirst = vi.fn();
const mockCreate = vi.fn();
const mockDeleteMany = vi.fn();

vi.mock('@/utils/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: () => mockGetUser() },
  })),
}));

vi.mock('@/lib/prisma', () => ({
  default: {
    user: {
      findUnique: (...a: any[]) => mockUserFindUnique(...a),
    },
    test_results: {
      findMany: (...a: any[]) => mockFindMany(...a),
      findFirst: (...a: any[]) => mockFindFirst(...a),
      create: (...a: any[]) => mockCreate(...a),
      deleteMany: (...a: any[]) => mockDeleteMany(...a),
    },
  },
}));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

import {
  saveToolFssResult,
  getToolFssHistory,
  getToolFssResultById,
  deleteToolFssResult,
} from '@/actions/tool-fss';

describe('TOOL-FSS.5A — Algorithm, Fail-Closed Access Matrix, Data Isolation, Server Actions & Analytics Privacy', () => {
  const OLD_ENV = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.VERCEL_ENV = 'preview';
    process.env.ENABLE_TOOL_FSS_PREVIEW = 'true';
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-admin-1' } } });
    mockUserFindUnique.mockResolvedValue({ role: 'admin' });
    mockFindMany.mockResolvedValue([]);
    mockCreate.mockImplementation(async ({ data }: any) => ({
      id: 'res-synth-1',
      score: data.score,
      raw_data: data.raw_data,
      test_type: data.test_type,
      created_at: new Date('2026-12-07T16:00:00.000Z'),
    }));
  });

  afterEach(() => {
    process.env = { ...OLD_ENV };
  });

  // --- 1. Algorithm & Validation ---
  it('calculates exact averages for all-1, all-7, all-4, and [1,2,3,4,5,6,7,1,2] -> 31/9', () => {
    const r1 = calculateFssScore([1, 1, 1, 1, 1, 1, 1, 1, 1]);
    expect(r1.ok).toBe(true);
    if (r1.ok) {
      expect(r1.result.sum).toBe(9);
      expect(r1.result.mean).toBe(1);
      expect(r1.result.formattedMean).toBe('1.00');
    }

    const r7 = calculateFssScore([7, 7, 7, 7, 7, 7, 7, 7, 7]);
    expect(r7.ok).toBe(true);
    if (r7.ok) {
      expect(r7.result.sum).toBe(63);
      expect(r7.result.mean).toBe(7);
      expect(r7.result.formattedMean).toBe('7.00');
    }

    const r4 = calculateFssScore([4, 4, 4, 4, 4, 4, 4, 4, 4]);
    expect(r4.ok).toBe(true);
    if (r4.ok) {
      expect(r4.result.sum).toBe(36);
      expect(r4.result.mean).toBe(4);
      expect(r4.result.formattedMean).toBe('4.00');
    }

    const rMix = calculateFssScore([1, 2, 3, 4, 5, 6, 7, 1, 2]);
    expect(rMix.ok).toBe(true);
    if (rMix.ok) {
      expect(rMix.result.sum).toBe(31);
      expect(rMix.result.mean).toBeCloseTo(31 / 9, 10);
      expect(rMix.result.formattedMean).toBe('3.44');
    }
  });

  it('rejects incomplete answers (never auto-fills) and invalid values (0, 8, floats, strings, NaN)', () => {
    const missing = calculateFssScore([1, 2, 3, 4, null, 6, 7, 1, 2]);
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.errorCode).toBe('INCOMPLETE_ANSWERS');
      expect(missing.missingIndices).toEqual([4]);
    }

    expect(validateFssAnswers([0, 1, 1, 1, 1, 1, 1, 1, 1]).valid).toBe(false);
    expect(validateFssAnswers([8, 1, 1, 1, 1, 1, 1, 1, 1]).valid).toBe(false);
    expect(validateFssAnswers([3.5, 1, 1, 1, 1, 1, 1, 1, 1]).valid).toBe(false);
    expect(validateFssAnswers(['4', 1, 1, 1, 1, 1, 1, 1, 1]).valid).toBe(false);
    expect(validateFssAnswers([NaN, 1, 1, 1, 1, 1, 1, 1, 1]).valid).toBe(false);
    expect(validateFssAnswers([1, 2, 3]).valid).toBe(false);
  });

  // --- 2. Synthetic Licensing & Version Separation ---
  it('uses strictly synthetic items and test_type separated from future validated FSS', () => {
    const def = getActiveToolFssDefinition();
    expect(def.isSynthetic).toBe(true);
    expect(def.version).toBe(TOOL_FSS_SYNTHETIC_VERSION);
    expect(def.testType).toBe(TOOL_FSS_TEST_TYPE_SYNTHETIC);
    expect(def.items.ru).toHaveLength(9);
    expect(def.items.en).toHaveLength(9);
    expect(def.banner.ru).toContain('Тестовая версия инструмента');
  });

  // --- 3. FSS-R01 Full Fail-Closed Access Matrix ---
  describe('FSS-R01 — Fail-Closed Environment, Flag & User Role Access Matrix', () => {
    it('ALWAYS denies production even when ENABLE_TOOL_FSS_PREVIEW=true and user is admin', () => {
      const prodFlagTrue = evaluateToolFssAccess({
        userId: 'admin-1',
        role: 'admin',
        env: { vercelEnv: 'production', nodeEnv: 'production', enableFlag: 'true' },
      });
      expect(prodFlagTrue).toEqual({ allowed: false, reason: 'DENIED_PRODUCTION' });

      const prodFlagFalse = evaluateToolFssEnvGate({
        vercelEnv: 'production',
        nodeEnv: 'production',
        enableFlag: 'false',
      });
      expect(prodFlagFalse).toEqual({ allowed: false, reason: 'DENIED_PRODUCTION' });
      expect(isToolFssPreviewAllowed({ vercelEnv: 'production', enableFlag: 'true' })).toBe(false);
    });

    it('denies preview when ENABLE_TOOL_FSS_PREVIEW is unset or false, and allows ONLY admin/internal when true', () => {
      expect(
        evaluateToolFssAccess({
          userId: 'admin-1',
          role: 'admin',
          env: { vercelEnv: 'preview', nodeEnv: 'production', enableFlag: undefined },
        })
      ).toEqual({ allowed: false, reason: 'DENIED_FLAG_DISABLED' });

      expect(
        evaluateToolFssAccess({
          userId: 'admin-1',
          role: 'admin',
          env: { vercelEnv: 'preview', nodeEnv: 'production', enableFlag: 'false' },
        })
      ).toEqual({ allowed: false, reason: 'DENIED_FLAG_DISABLED' });

      expect(
        evaluateToolFssAccess({
          userId: null,
          role: null,
          env: { vercelEnv: 'preview', nodeEnv: 'production', enableFlag: 'true' },
        })
      ).toEqual({ allowed: false, reason: 'DENIED_UNAUTHENTICATED' });

      expect(
        evaluateToolFssAccess({
          userId: 'regular-user-1',
          role: 'client',
          env: { vercelEnv: 'preview', nodeEnv: 'production', enableFlag: 'true' },
        })
      ).toEqual({ allowed: false, reason: 'DENIED_NON_INTERNAL_USER' });

      expect(
        evaluateToolFssAccess({
          userId: 'admin-1',
          role: 'admin',
          env: { vercelEnv: 'preview', nodeEnv: 'production', enableFlag: 'true' },
        })
      ).toEqual({ allowed: true, reason: 'ALLOWED_PREVIEW_INTERNAL' });
    });

    it('allows local development ONLY when NODE_ENV=development AND ENABLE_TOOL_FSS_PREVIEW=true AND internal/admin user', () => {
      expect(
        evaluateToolFssEnvGate({ vercelEnv: undefined, nodeEnv: 'development', enableFlag: undefined })
      ).toEqual({ allowed: false, reason: 'DENIED_FLAG_DISABLED' });

      expect(
        evaluateToolFssAccess({
          userId: 'admin-1',
          role: 'admin',
          env: { vercelEnv: undefined, nodeEnv: 'development', enableFlag: 'true' },
        })
      ).toEqual({ allowed: true, reason: 'ALLOWED_DEV_INTERNAL' });

      // Unknown env -> fail-closed
      expect(
        evaluateToolFssEnvGate({ vercelEnv: 'staging-custom', nodeEnv: 'production', enableFlag: 'true' })
      ).toEqual({ allowed: false, reason: 'DENIED_UNKNOWN_ENV' });

      // NODE_ENV=production without VERCEL_ENV -> fail-closed
      expect(
        evaluateToolFssEnvGate({ vercelEnv: undefined, nodeEnv: 'production', enableFlag: 'true' })
      ).toEqual({ allowed: false, reason: 'DENIED_UNKNOWN_ENV' });
    });

    it('blocks direct calls to ALL 4 Server Actions in production even with ENABLE_TOOL_FSS_PREVIEW=true', async () => {
      process.env.VERCEL_ENV = 'production';
      process.env.ENABLE_TOOL_FSS_PREVIEW = 'true';

      const s = await saveToolFssResult({ answers: [4, 4, 4, 4, 4, 4, 4, 4, 4], locale: 'ru' });
      const h = await getToolFssHistory('ru');
      const g = await getToolFssResultById('res-1', 'ru');
      const d = await deleteToolFssResult('res-1', 'ru');

      expect(s.success).toBe(false);
      expect(h.success).toBe(false);
      expect(g.success).toBe(false);
      expect(d.success).toBe(false);
      if (!s.success) expect(s.code).toBe('DENIED_PRODUCTION');
      expect(mockCreate).not.toHaveBeenCalled();
      expect(mockFindMany).not.toHaveBeenCalled();
      expect(mockFindFirst).not.toHaveBeenCalled();
      expect(mockDeleteMany).not.toHaveBeenCalled();
    });

    it('blocks direct calls to ALL 4 Server Actions for regular (non-internal) users in preview', async () => {
      process.env.VERCEL_ENV = 'preview';
      process.env.ENABLE_TOOL_FSS_PREVIEW = 'true';
      mockGetUser.mockResolvedValue({ data: { user: { id: 'regular-real-user-99' } } });
      mockUserFindUnique.mockResolvedValue({ role: 'client' });

      const s = await saveToolFssResult({ answers: [4, 4, 4, 4, 4, 4, 4, 4, 4], locale: 'en' });
      const h = await getToolFssHistory('en');
      const g = await getToolFssResultById('res-1', 'en');
      const d = await deleteToolFssResult('res-1', 'en');

      expect(s.success).toBe(false);
      expect(h.success).toBe(false);
      expect(g.success).toBe(false);
      expect(d.success).toBe(false);
      if (!s.success) expect(s.code).toBe('DENIED_NON_INTERNAL_USER');
      expect(mockCreate).not.toHaveBeenCalled();
    });
  });

  // --- 4. Server Save, Anti-Tampering, Minimization, Dedup, Auth & IDOR ---
  it('recomputes score strictly on server, stores ZERO individual answers, and isolates synthetic test_type', async () => {
    const res = await saveToolFssResult({
      answers: [1, 2, 3, 4, 5, 6, 7, 1, 2],
      locale: 'ru',
      version: TOOL_FSS_SYNTHETIC_VERSION,
    });
    expect(res.success).toBe(true);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    const createdData = mockCreate.mock.calls[0][0].data;
    expect(createdData.user_id).toBe('user-admin-1');
    expect(createdData.test_type).toBe(TOOL_FSS_TEST_TYPE_SYNTHETIC);
    expect(createdData.score).toBeCloseTo(31 / 9, 10);
    // Data minimization: NO individual answers persisted
    expect(createdData.raw_data).not.toHaveProperty('answers');
    expect(createdData.raw_data.questionnaireVersion).toBe(TOOL_FSS_SYNTHETIC_VERSION);
    expect(createdData.raw_data.isSynthetic).toBe(true);
  });

  it('deduplicates rapid repeat saves within 15s and blocks unauthenticated & foreign IDOR access', async () => {
    mockFindMany.mockResolvedValueOnce([
      {
        id: 'existing-1',
        score: 31 / 9,
        raw_data: { sum: 31, questionnaireVersion: TOOL_FSS_SYNTHETIC_VERSION, isSynthetic: true, formattedMean: '3.44' },
        test_type: TOOL_FSS_TEST_TYPE_SYNTHETIC,
        created_at: new Date(),
      },
    ]);
    const dupRes = await saveToolFssResult({ answers: [1, 2, 3, 4, 5, 6, 7, 1, 2], locale: 'ru' });
    expect(dupRes.success).toBe(true);
    if (dupRes.success) expect(dupRes.deduplicated).toBe(true);
    expect(mockCreate).not.toHaveBeenCalled();

    // Unauthenticated rejected
    mockGetUser.mockResolvedValueOnce({ data: { user: null } });
    const unauthSave = await saveToolFssResult({ answers: [4, 4, 4, 4, 4, 4, 4, 4, 4], locale: 'en' });
    expect(unauthSave.success).toBe(false);
    if (!unauthSave.success) expect(unauthSave.code).toBe('UNAUTHORIZED');

    mockGetUser.mockResolvedValueOnce({ data: { user: null } });
    const unauthHist = await getToolFssHistory('en');
    expect(unauthHist.success).toBe(false);

    // Foreign IDOR read & delete rejected
    mockFindFirst.mockResolvedValueOnce(null);
    const foreignRead = await getToolFssResultById('foreign-res-999', 'ru');
    expect(foreignRead.success).toBe(false);
    if (!foreignRead.success) expect(foreignRead.code).toBe('FORBIDDEN_OR_NOT_FOUND');

    mockDeleteMany.mockResolvedValueOnce({ count: 0 });
    const foreignDel = await deleteToolFssResult('foreign-res-999', 'ru');
    expect(foreignDel.success).toBe(false);
    if (!foreignDel.success) expect(foreignDel.code).toBe('FORBIDDEN_OR_NOT_FOUND');
  });

  // --- 5. FSS-R02 General test_results Isolation Guard ---
  it('excludes tool-fss-synthetic from all 6 general test_results read surfaces', () => {
    const root = process.cwd();
    const readSites = [
      'src/app/[locale]/cabinet/page.tsx',
      'src/app/[locale]/cabinet/results/page.tsx',
      'src/app/[locale]/specialist/page.tsx',
      'src/app/actions/analysis-action.ts',
      'src/app/api/v1/diagnostics/suggest-labs/route.ts',
      'src/lib/assistant/orchestrator.ts',
    ];
    for (const relPath of readSites) {
      const content = fs.readFileSync(path.join(root, relPath), 'utf8');
      expect(content, `${relPath} must exclude tool-fss-synthetic`).toContain('tool-fss-synthetic');
    }
  });

  // --- 6. FSS-R04 Full Analytics Payload Privacy & UTM Scrubbing ---
  it('scrubs sensitive, numeric, UUID, and health-related utm_term values across all 6 events', () => {
    const allEvents: ToolFssAnalyticsEvent[] = [
      'tool_fss_view',
      'tool_fss_start',
      'tool_fss_complete',
      'tool_fss_save',
      'tool_fss_assistant_click',
      'tool_fss_telegram_click',
    ];
    expect(allEvents).toHaveLength(6);

    const clean = buildToolFssAnalyticsPayload({
      questionnaireVersion: TOOL_FSS_SYNTHETIC_VERSION,
      isSynthetic: true,
      locale: 'ru',
      utmTerm: 'energy_campaign',
    });
    expect(clean).toEqual({
      tool: 'tool_fss',
      questionnaire_version: TOOL_FSS_SYNTHETIC_VERSION,
      is_synthetic: true,
      locale: 'ru',
      utm_term: 'energy_campaign',
    });
    expect(JSON.stringify(clean)).not.toMatch(/score|answers|sum|mean|fatigue_level|resultId/i);

    // Must drop emails, UUIDs, scores, answer lists, health/result keywords
    const unsafeTerms = [
      'patient@example.com',
      '550e8400-e29b-41d4-a716-446655440000',
      '3.44',
      '31',
      '1_2_3_4_5_6_7_1_2',
      'score_31',
      'resultId_abc',
      'fatigue_level_high',
      'link_12345',
      'spaces not allowed',
    ];
    for (const term of unsafeTerms) {
      expect(sanitizeToolFssUtmTerm(term), `must drop unsafe utm_term: ${term}`).toBeUndefined();
      const payload = buildToolFssAnalyticsPayload({
        questionnaireVersion: TOOL_FSS_SYNTHETIC_VERSION,
        isSynthetic: true,
        locale: 'en',
        utmTerm: term,
      });
      expect(payload.utm_term).toBeUndefined();
    }
  });
});
