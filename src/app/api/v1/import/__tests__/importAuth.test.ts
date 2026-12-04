import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const postCreate = vi.fn();
const postDeleteMany = vi.fn();

vi.mock('@/lib/prisma', () => ({
    default: {
        projects: {
            findFirst: vi.fn(async () => ({ id: 'proj-1' })),
            create: vi.fn(async () => ({ id: 'proj-1' })),
        },
        weekly_hubs: {
            findFirst: vi.fn(async () => ({ id: 'hub-1' })),
            create: vi.fn(async () => ({ id: 'hub-1' })),
            update: vi.fn(async () => ({ id: 'hub-1' })),
        },
        posts: {
            deleteMany: (...a: any[]) => postDeleteMany(...a),
            create: (...a: any[]) => postCreate(...a),
        },
    },
}));

import { POST } from '../route';

const GOOD_KEY = 'k'.repeat(48);
const SERVICE_ROLE = 's'.repeat(64);

function req(body: any) {
    return new Request('http://localhost/api/v1/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
}

const validBody = (apiKey: any) => ({
    apiKey,
    weekNumber: 1,
    weekTitle: 'SYNTHETIC TEST WEEK',
    posts: [{ platform: 'telegram', postNumber: 1, day: 'MONDAY', time: 'МОРНИНГ', title: 'synthetic', bodyText: 'synthetic body' }],
});

describe('SEC-001 /api/v1/import dedicated CONTENT_IMPORT_API_KEY', () => {
    const OLD_ENV = { ...process.env };

    beforeEach(() => {
        vi.clearAllMocks();
        process.env.CONTENT_IMPORT_API_KEY = GOOD_KEY;
        process.env.SUPABASE_SERVICE_ROLE_KEY = SERVICE_ROLE;
        postCreate.mockImplementation(async (a: any) => ({ id: 'p1', ...a.data }));
    });
    afterEach(() => {
        process.env = { ...OLD_ENV };
    });

    it('rejects empty, missing, wrong and legacy static keys with 401 and performs no writes', async () => {
        for (const bad of ['', undefined, null, 'wrong-key', 'vireyou-secret-import-2026', 'VPNTaskbot!2026', 123]) {
            const res = await POST(req(validBody(bad)));
            expect(res.status).toBe(401);
        }
        expect(postCreate).not.toHaveBeenCalled();
        expect(postDeleteMany).not.toHaveBeenCalled();
    });

    it('no longer accepts SUPABASE_SERVICE_ROLE_KEY as an import credential', async () => {
        const res = await POST(req(validBody(SERVICE_ROLE)));
        expect(res.status).toBe(401);
        expect(postCreate).not.toHaveBeenCalled();
    });

    it('fails closed (503) when CONTENT_IMPORT_API_KEY is unset or too short', async () => {
        delete process.env.CONTENT_IMPORT_API_KEY;
        expect((await POST(req(validBody('')))).status).toBe(503);
        process.env.CONTENT_IMPORT_API_KEY = 'short';
        expect((await POST(req(validBody('short')))).status).toBe(503);
        expect(postCreate).not.toHaveBeenCalled();
    });

    it('imports a synthetic payload with the correct key, always as pending_review (no auto-publish)', async () => {
        const res = await POST(req(validBody(GOOD_KEY)));
        expect(res.status).toBe(200);
        const json = await res.json();
        expect(json.success).toBe(true);
        expect(postCreate).toHaveBeenCalledTimes(1);
        expect(postCreate.mock.calls[0][0].data.status).toBe('pending_review');
    });

    it('restricts scope: unknown platform, oversized body, bad weekNumber and oversized batches are rejected', async () => {
        const mk = (over: any) => ({ ...validBody(GOOD_KEY), ...over });
        expect((await POST(req(mk({ posts: [{ platform: 'evil', bodyText: 'x' }] })))).status).toBe(400);
        expect((await POST(req(mk({ posts: [{ platform: 'telegram', bodyText: 'x'.repeat(20001) }] })))).status).toBe(400);
        expect((await POST(req(mk({ weekNumber: 0 })))).status).toBe(400);
        expect((await POST(req(mk({ weekNumber: 'abc' })))).status).toBe(400);
        const many = Array.from({ length: 101 }, () => ({ platform: 'telegram', bodyText: 'x' }));
        expect((await POST(req(mk({ posts: many })))).status).toBe(400);
        expect(postCreate).not.toHaveBeenCalled();
    });
});
