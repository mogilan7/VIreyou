import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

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

import { saveFreeToolResult, getFreeToolHistory, deleteFreeToolResult } from '@/actions/free-tools';

describe('DEV-TOOLS-001 — Server Actions (Gate, Anti-Tampering, Minimization, IDOR)', () => {
  const OLD_ENV = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.VERCEL_ENV = 'preview';
    process.env.ENABLE_TOOL_FSS_PREVIEW = 'true';
    process.env.ENABLE_FREE_TOOLS_SYNTHETIC_PERSIST = 'true';
    process.env.ISOLATED_STAGING_DB = 'true';
    process.env.EXPECTED_STAGING_SUPABASE_REF = 'stagingref12345';
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://stagingref12345.supabase.co';
    mockGetUser.mockResolvedValue({ data: { user: { id: 'admin-user-1' } } });
    mockUserFindUnique.mockResolvedValue({ role: 'admin' });
    mockFindMany.mockResolvedValue([]);
    mockCreate.mockImplementation(async ({ data }: any) => ({
      id: 'res-1',
      score: data.score,
      raw_data: data.raw_data,
      test_type: data.test_type,
      created_at: new Date('2026-12-08T01:00:00.000Z'),
    }));
  });

  afterEach(() => {
    process.env = { ...OLD_ENV };
  });

  it('blocks direct Server Action calls in production even with all flags and admin', async () => {
    process.env.VERCEL_ENV = 'production';
    const s = await saveFreeToolResult({ toolId: 'fatigue-recovery-demo', answers: Array(9).fill(4), locale: 'ru' });
    const h = await getFreeToolHistory('fatigue-recovery-demo', 'ru');
    const d = await deleteFreeToolResult('fatigue-recovery-demo', 'res-1', 'ru');
    expect(s.success).toBe(false);
    expect(h.success).toBe(false);
    expect(d.success).toBe(false);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('blocks persistence in guest-sim mode (canPersist=false) and for non-internal users', async () => {
    process.env.ENABLE_FREE_TOOLS_GUEST_SIM = 'true';
    mockGetUser.mockResolvedValue({ data: { user: null } });
    const guestSave = await saveFreeToolResult({ toolId: 'fatigue-recovery-demo', answers: Array(9).fill(4), locale: 'en' });
    expect(guestSave.success).toBe(false);

    mockGetUser.mockResolvedValue({ data: { user: { id: 'regular-user-1' } } });
    mockUserFindUnique.mockResolvedValue({ role: 'client' });
    const regSave = await saveFreeToolResult({ toolId: 'fatigue-recovery-demo', answers: Array(9).fill(4), locale: 'ru' });
    expect(regSave.success).toBe(false);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('recomputes score on server, stores zero individual answers, and enforces IDOR on delete', async () => {
    const res = await saveFreeToolResult({
      toolId: 'fatigue-recovery-demo',
      answers: [1, 2, 3, 4, 5, 6, 7, 1, 2],
      locale: 'ru',
      consentAccepted: true,
    });
    expect(res.success).toBe(true);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    const data = mockCreate.mock.calls[0][0].data;
    expect(data.test_type).toBe('tool-fss-synthetic');
    expect(data.score).toBe(31);
    expect(data.raw_data).not.toHaveProperty('answers');
    expect(data.raw_data.metrics.sum).toBe(31);
    expect(data.raw_data.metrics.mean).toBeCloseTo(31 / 9, 10);

    mockDeleteMany.mockResolvedValueOnce({ count: 0 });
    const idorDel = await deleteFreeToolResult('fatigue-recovery-demo', 'foreign-id', 'ru');
    expect(idorDel.success).toBe(false);
    if (!idorDel.success) expect(idorDel.code).toBe('FORBIDDEN_OR_NOT_FOUND');
  });
});

