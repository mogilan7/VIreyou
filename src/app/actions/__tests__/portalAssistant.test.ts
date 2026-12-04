import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockGetUser = vi.fn();
const mockUserFindUnique = vi.fn();
const mockTestResultFindFirst = vi.fn();
const mockSendMessage = vi.fn();
const mockStartChat = vi.fn();

vi.mock('@/utils/supabase/server', () => ({
    createClient: vi.fn(async () => ({
        auth: { getUser: () => mockGetUser() },
    })),
}));

vi.mock('@/lib/prisma', () => ({
    default: {
        user: { findUnique: (...a: any[]) => mockUserFindUnique(...a) },
        test_results: { findFirst: (...a: any[]) => mockTestResultFindFirst(...a) },
    },
}));

vi.mock('@/lib/gemini', () => ({
    getGeminiModel: vi.fn(() => ({
        startChat: (opts: any) => {
            mockStartChat(opts);
            return { sendMessage: (m: any) => mockSendMessage(m) };
        },
    })),
}));

vi.mock('@/lib/rate-limit/dbRateLimit', () => ({
    getClientIp: vi.fn(async () => '127.0.0.1'),
    hashRateLimitKey: vi.fn(() => 'h'),
    checkDbRateLimit: vi.fn(async () => ({ allowed: true, remaining: 19 })),
}));

vi.mock('@/lib/rateLimit', () => ({
    checkRateLimit: vi.fn(() => ({ success: true, remaining: 19 })),
}));

import { talkToAssistant, getPortalAssistantAccess } from '../assistant-action';

describe('UX-003.2 Portal Assistant server-side ownership, beta gate, anti-tampering, PII strip, and kill-switch', () => {
    const OLD_ENV = { ...process.env };

    beforeEach(() => {
        vi.clearAllMocks();
        process.env.FEATURE_PORTAL_ASSISTANT = 'true';
        mockGetUser.mockResolvedValue({ data: { user: { id: 'beta-user-1' } } });
        mockUserFindUnique.mockResolvedValue({ assistant_beta: true });
        mockSendMessage.mockResolvedValue({ response: { text: () => 'Ответ ассистента' } });
    });

    afterEach(() => {
        process.env = { ...OLD_ENV };
    });

    it('P13: blocks immediately when FEATURE_PORTAL_ASSISTANT kill-switch is false', async () => {
        process.env.FEATURE_PORTAL_ASSISTANT = 'false';
        const access = await getPortalAssistantAccess();
        expect(access.enabled).toBe(false);

        const res = await talkToAssistant([{ role: 'user', content: 'Привет' }], {}, { consentGiven: false, enforceBetaCheck: true });
        expect((res as any).error).toBe('KILL_SWITCH_DISABLED');
        expect(mockStartChat).not.toHaveBeenCalled();
    });

    it('P08: rejects non-beta user on server without calling Gemini or expanding beta', async () => {
        mockUserFindUnique.mockResolvedValueOnce({ assistant_beta: false });
        const access = await getPortalAssistantAccess();
        expect(access.authenticated).toBe(true);
        expect(access.hasBetaAccess).toBe(false);

        mockUserFindUnique.mockResolvedValueOnce({ assistant_beta: false });
        const res = await talkToAssistant([{ role: 'user', content: 'Привет' }], {}, { consentGiven: false, enforceBetaCheck: true });
        expect((res as any).error).toBe('CLOSED_BETA_ONLY');
        expect(mockStartChat).not.toHaveBeenCalled();
    });

    it('P05: blocks attempt to reference another user resultId with FORBIDDEN_RESULT_ACCESS', async () => {
        mockTestResultFindFirst.mockResolvedValueOnce(null);
        const res = await talkToAssistant(
            [{ role: 'user', content: 'Обсуди мой тест' }],
            {},
            { consentGiven: true, resultId: 'foreign-result-999', enforceBetaCheck: true }
        );
        expect((res as any).error).toBe('FORBIDDEN_RESULT_ACCESS');
        expect(mockTestResultFindFirst).toHaveBeenCalledWith(
            expect.objectContaining({ where: { id: 'foreign-result-999', user_id: 'beta-user-1' } })
        );
        expect(mockStartChat).not.toHaveBeenCalled();
    });

    it('P06 & Privacy: uses server DB result over tampered client score and NEVER sends formData.name to Gemini', async () => {
        mockTestResultFindFirst.mockResolvedValueOnce({
            id: 'own-result-1',
            user_id: 'beta-user-1',
            test_type: 'protein',
            score: 58,
            interpretation: '50–65 г белка в день',
        });

        await talkToAssistant(
            [{ role: 'user', content: 'Как распределить белок?' }],
            { name: 'СекретноеИмяИван', age: '35', sex: 'male' },
            {
                consentGiven: true,
                resultId: 'own-result-1',
                calculatorSummary: { testType: 'protein', score: 9999, interpretation: 'TAMPERED' },
                enforceBetaCheck: true,
            }
        );

        expect(mockStartChat).toHaveBeenCalledTimes(1);
        const chatArg = JSON.stringify(mockStartChat.mock.calls[0][0]);
        expect(chatArg).toContain('58');
        expect(chatArg).toContain('server_verified');
        expect(chatArg).not.toContain('9999');
        expect(chatArg).not.toContain('TAMPERED');
        expect(chatArg).not.toContain('СекретноеИмяИван');
    });

    it('P04: sends NO calculator context when consentGiven is false', async () => {
        await talkToAssistant(
            [{ role: 'user', content: 'Общий вопрос о сне' }],
            {},
            {
                consentGiven: false,
                calculatorSummary: { testType: 'protein', score: 75, interpretation: '65–85 г/сут' },
                enforceBetaCheck: true,
            }
        );

        expect(mockStartChat).toHaveBeenCalledTimes(1);
        const historyStr = JSON.stringify(mockStartChat.mock.calls[0][0].history);
        expect(historyStr).not.toContain('CALCULATOR_CONTEXT');
        expect(historyStr).not.toContain('65–85');
    });

    it('P07: enforces strict Gemini user/model role alternation on Turn 2+ (after assistant opening)', async () => {
        await talkToAssistant(
            [
                { role: 'assistant', content: 'Здравствуйте! Расскажите о вашей цели.' },
                { role: 'user', content: 'Хочу улучшить сон и энергию' },
            ],
            { age: '42', sex: 'male' },
            { consentGiven: false, enforceBetaCheck: true, lang: 'ru' }
        );

        expect(mockStartChat).toHaveBeenCalledTimes(1);
        const history: Array<{ role: string }> = mockStartChat.mock.calls[0][0].history;
        expect(history.length).toBeGreaterThan(0);
        expect(history[0].role).toBe('user');
        expect(history[history.length - 1].role).toBe('model');
        for (let i = 1; i < history.length; i++) {
            expect(history[i].role).not.toBe(history[i - 1].role);
        }

        // Also when formData is empty and messages start with assistant greeting
        mockStartChat.mockClear();
        await talkToAssistant(
            [
                { role: 'assistant', content: 'Здравствуйте!' },
                { role: 'user', content: 'Вопрос по белку' },
            ],
            {},
            { consentGiven: false, enforceBetaCheck: true, lang: 'ru' }
        );
        const history2: Array<{ role: string }> = mockStartChat.mock.calls[0][0].history;
        expect(history2[0].role).toBe('user');
        expect(history2[history2.length - 1].role).toBe('model');
        for (let i = 1; i < history2.length; i++) {
            expect(history2[i].role).not.toBe(history2[i - 1].role);
        }
    });
});
