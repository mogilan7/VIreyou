import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { calculateFssScore, validateFssAnswers } from '../engine';
import { buildToolFssAnalyticsPayload } from '../analytics';
import { isToolFssPreviewAllowed } from '../access';
import { getActiveToolFssDefinition } from '../registry';
import { TOOL_FSS_SYNTHETIC_VERSION, TOOL_FSS_TEST_TYPE_SYNTHETIC } from '../types';

const mockGetUser = vi.fn();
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

describe('TOOL-FSS.5 — Algorithm, Validation, Save/IDOR Security, Preview Gate & Analytics Privacy', () => {
  const OLD_ENV = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.VERCEL_ENV = 'preview';
    delete process.env.ENABLE_TOOL_FSS_PREVIEW;
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-owner-1' } } });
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

  // --- 3. Preview Gate ---
  it('blocks access in production unless ENABLE_TOOL_FSS_PREVIEW=true', () => {
    process.env.VERCEL_ENV = 'production';
    expect(isToolFssPreviewAllowed()).toBe(false);
    process.env.VERCEL_ENV = 'preview';
    expect(isToolFssPreviewAllowed()).toBe(true);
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
    expect(createdData.user_id).toBe('user-owner-1');
    expect(createdData.test_type).toBe(TOOL_FSS_TEST_TYPE_SYNTHETIC);
    expect(createdData.score).toBeCloseTo(31 / 9, 10);
    // Data minimization: NO individual answers persisted
    expect(createdData.raw_data).not.toHaveProperty('answers');
    expect(createdData.raw_data.questionnaireVersion).toBe(TOOL_FSS_SYNTHETIC_VERSION);
    expect(createdData.raw_data.isSynthetic).toBe(true);
  });

  it('deduplicates rapid repeat saves within 15s and blocks unauthenticated & foreign IDOR access', async () => {
    // Dedup hit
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

  // --- 5. Analytics Payload Privacy (DEV-001) ---
  it('analytics payload contains ZERO answers, scores, categories, or result IDs and scrubs sensitive utm_term', () => {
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

    const scrubbed = buildToolFssAnalyticsPayload({
      questionnaireVersion: TOOL_FSS_SYNTHETIC_VERSION,
      isSynthetic: true,
      locale: 'en',
      utmTerm: 'patient@example.com',
    });
    expect(scrubbed.utm_term).toBeUndefined();
  });
});

