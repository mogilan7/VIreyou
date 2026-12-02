import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockInsert = vi.fn();
const mockSelectRecent = vi.fn();
const mockRevalidatePath = vi.fn();
const mockRequireUser = vi.fn();
const mockAccessFindMany = vi.fn();
const mockUserUpdate = vi.fn();

vi.mock('next/cache', () => ({
    revalidatePath: (...args: any[]) => mockRevalidatePath(...args),
}));

vi.mock('@/utils/supabase/server', () => ({
    createClient: vi.fn(async () => ({
        from: () => ({
            select: () => ({
                eq: () => ({
                    eq: () => ({
                        gte: () => ({
                            order: () => ({
                                limit: () => mockSelectRecent(),
                            }),
                        }),
                    }),
                }),
            }),
            insert: (...args: any[]) => mockInsert(...args),
        }),
    })),
}));

vi.mock('@/lib/prisma', () => ({
    default: {
        accessPermission: {
            findMany: (...args: any[]) => mockAccessFindMany(...args),
        },
        user: {
            update: (...args: any[]) => mockUserUpdate(...args),
            findUnique: vi.fn(),
        },
    },
}));

vi.mock('@/lib/auth/guards', () => ({
    requireUser: () => mockRequireUser(),
}));

import { saveTestResult } from '../save-test';

describe('UX-002.1 & UX-002.2 saveTestResult Server Action Verification', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockSelectRecent.mockResolvedValue({ data: [] });
        mockInsert.mockResolvedValue({ error: null });
        mockAccessFindMany.mockResolvedValue([]);
        mockUserUpdate.mockResolvedValue({});
    });

    it('rejects unauthenticated caller before any DB write', async () => {
        mockRequireUser.mockRejectedValueOnce(new Error('Unauthorized: Authentication required'));
        await expect(
            saveTestResult({ testType: 'protein', score: 58, interpretation: '50–65 г/сут', rawData: {} })
        ).rejects.toThrow('Unauthorized');
        expect(mockInsert).not.toHaveBeenCalled();
    });

    it('blocks FREE user (trial expired) from saving premium diagnostic (systemic-bio-age) with 0 DB writes', async () => {
        mockRequireUser.mockResolvedValueOnce({
            id: 'free-user-1',
            role: 'client',
            subscription_expires_at: null,
            created_at: new Date(Date.now() - 30 * 24 * 3600 * 1000),
        });

        const res = await saveTestResult({
            testType: 'systemic-bio-age',
            score: 38,
            interpretation: 'Системный биовозраст: 38 лет',
            rawData: { cardio: 37 },
        });

        expect(res.success).toBe(false);
        expect((res as any).code).toBe('SUBSCRIPTION_REQUIRED');
        expect(mockInsert).not.toHaveBeenCalled();
    });

    it('blocks EXPIRED subscriber from saving premium diagnostic (circadian) with 0 DB writes', async () => {
        mockRequireUser.mockResolvedValueOnce({
            id: 'expired-user-1',
            role: 'client',
            subscription_expires_at: new Date(Date.now() - 24 * 3600 * 1000),
            created_at: new Date(Date.now() - 2 * 24 * 3600 * 1000),
        });

        const res = await saveTestResult({
            testType: 'circadian',
            score: 50,
            interpretation: 'Промежуточный тип',
            rawData: {},
        });

        expect(res.success).toBe(false);
        expect((res as any).code).toBe('SUBSCRIPTION_REQUIRED');
        expect(mockInsert).not.toHaveBeenCalled();
    });

    it('allows active PRO subscriber to save premium diagnostic strictly bound to own user.id', async () => {
        mockRequireUser.mockResolvedValueOnce({
            id: 'pro-user-1',
            role: 'client',
            subscription_expires_at: new Date(Date.now() + 30 * 24 * 3600 * 1000),
            created_at: new Date(Date.now() - 60 * 24 * 3600 * 1000),
        });

        const res = await saveTestResult({
            testType: 'systemic-bio-age',
            score: 36,
            interpretation: 'Системный биовозраст: 36 лет',
            rawData: { cardio: 35 },
        });

        expect(res.success).toBe(true);
        expect(mockInsert).toHaveBeenCalledWith(
            expect.objectContaining({
                user_id: 'pro-user-1',
                test_type: 'systemic-bio-age',
                score: 36,
            })
        );
    });

    it('allows admin role to save premium diagnostic without subscription', async () => {
        mockRequireUser.mockResolvedValueOnce({
            id: 'admin-user-1',
            role: 'admin',
            subscription_expires_at: null,
            created_at: new Date(Date.now() - 90 * 24 * 3600 * 1000),
        });

        const res = await saveTestResult({
            testType: 'score',
            score: 1,
            interpretation: 'Умеренный риск',
            rawData: {},
        });

        expect(res.success).toBe(true);
        expect(mockInsert).toHaveBeenCalledTimes(1);
    });

    it('allows FREE user to save Protein Shield, updates biometrics, and deduplicates repeat click within 15s', async () => {
        const freeUser = {
            id: 'free-user-2',
            role: 'client',
            subscription_expires_at: null,
            created_at: new Date(Date.now() - 45 * 24 * 3600 * 1000),
        };
        mockRequireUser.mockResolvedValue(freeUser);

        // First click: inserts 1 row and updates biometrics
        const first = await saveTestResult({
            testType: 'protein',
            score: 58,
            interpretation: '50–65 г белка/сут',
            rawData: { gender: 'female', age: 35, weight: 65, height: 170 },
        });
        expect(first.success).toBe(true);
        expect(mockInsert).toHaveBeenCalledTimes(1);
        expect(mockInsert).toHaveBeenCalledWith(
            expect.objectContaining({ user_id: 'free-user-2', test_type: 'protein', score: 58 })
        );
        expect(mockUserUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'free-user-2' },
                data: { gender: 'female', age: 35, weight: 65, height: 170 },
            })
        );

        // Second click within 15s with identical snapshot: deduplicated, 0 extra inserts!
        mockSelectRecent.mockResolvedValueOnce({
            data: [{ id: 'row-1', score: 58, interpretation: '50–65 г белка/сут' }],
        });
        const second = await saveTestResult({
            testType: 'protein',
            score: 58,
            interpretation: '50–65 г белка/сут',
            rawData: { gender: 'female', age: 35, weight: 65, height: 170 },
        });
        expect(second).toEqual({ success: true, deduplicated: true });
        expect(mockInsert).toHaveBeenCalledTimes(1);
    });
});
