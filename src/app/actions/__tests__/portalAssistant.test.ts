import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockGetUser = vi.fn();
const mockUserFindUnique = vi.fn();
const mockTestResultFindFirst = vi.fn();
const mockKnowledgeCardFindMany = vi.fn();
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
        knowledgeCard: { findMany: (...a: any[]) => mockKnowledgeCardFindMany(...a) },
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
import { isSafeHref } from '@/lib/assistant/safeLink';

describe('UX-003.2 Portal Assistant server-side ownership, beta gate, anti-tampering, PII strip, and kill-switch', () => {
    const OLD_ENV = { ...process.env };

    beforeEach(() => {
        vi.clearAllMocks();
        process.env.FEATURE_PORTAL_ASSISTANT = 'true';
        mockGetUser.mockResolvedValue({ data: { user: { id: 'beta-user-1' } } });
        mockUserFindUnique.mockResolvedValue({ assistant_beta: true, special_groups: [] });
        mockKnowledgeCardFindMany.mockResolvedValue([
            {
                id: 'sci_nutrition_protein_002',
                domain: 'nutrition_protein',
                claim: '0,8 г белка на кг веса в день — минимальная норма для здоровых взрослых; для людей старше 65 лет PROT-AGE называет 1,0–1,2 г/кг.',
                evidence_level: 'guideline',
                source_title: 'Bauer J. et al. PROT-AGE Study Group, JAMDA, 2013',
                source_url: 'https://doi.org/10.1016/j.jamda.2013.05.021',
                source_year: 2013,
                contraindications: 'Тяжёлая болезнь почек (рСКФ ниже 30, без диализа) — норму белка определяет врач.',
                related_content: null,
            },
        ]);
        mockSendMessage.mockResolvedValue({ response: { text: () => 'Ответ ассистента\n[NO_MATCHING_CARD]' } });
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
        expect(JSON.stringify(mockStartChat.mock.calls[0][0].history)).not.toContain('<CLIENT_FORM_DATA>');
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

    it('A01: blocks javascript:, data:, protocol-relative, and percent/entity-encoded dangerous URLs', () => {
        expect(isSafeHref('https://doi.org/10.1016/j.jamda.2013.05.021')).toBe(true);
        expect(isSafeHref('/ru/diagnostics/protein')).toBe(true);
        expect(isSafeHref('javascript:alert(1)')).toBe(false);
        expect(isSafeHref('JAVASCRIPT:alert(1)')).toBe(false);
        expect(isSafeHref('java%73cript:alert(1)')).toBe(false);
        expect(isSafeHref('%6a%61%76%61%73%63%72%69%70%74:alert(1)')).toBe(false);
        expect(isSafeHref('&#106;avascript:alert(1)')).toBe(false);
        expect(isSafeHref('data:text/html,<script>alert(1)</script>')).toBe(false);
        expect(isSafeHref('//evil.example.com/phish')).toBe(false);
        expect(isSafeHref('/\\evil.example.com')).toBe(false);
    });

    it('A03: queries only active+approved+science KnowledgeCards, returns DB-backed sources, strips fabricated DOIs, and handles 0 EN cards honestly', async () => {
        mockSendMessage.mockResolvedValueOnce({
            response: {
                text: () =>
                    'По проверенной базе VIReYou:\n0,8 г белка на кг веса в день — минимальная норма для здоровых взрослых; для людей старше 65 лет PROT-AGE называет 1,0–1,2 г/кг.\nСсылка: https://fake-journal.example/123 DOI 10.9999/fake.123\n[USED_CARDS: sci_nutrition_protein_002, sci_nonexistent_999]',
            },
        });

        const res = await talkToAssistant(
            [{ role: 'user', content: 'Сколько белка нужно после 65 лет?' }],
            {},
            { consentGiven: false, profileConsentGiven: false, enforceBetaCheck: true, lang: 'ru' }
        );

        expect(mockKnowledgeCardFindMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { is_active: true, status: 'approved', layer: 'science', lang: 'ru' },
            })
        );
        expect(res.content).not.toContain('[USED_CARDS');
        expect(res.content).not.toContain('https://fake-journal.example');
        expect(res.content).not.toContain('10.9999/fake.123');
        const sources = (res as any).sources || [];
        expect(sources).toHaveLength(1);
        expect(sources[0].id).toBe('sci_nutrition_protein_002');
        expect(sources[0].doi).toBe('10.1016/j.jamda.2013.05.021');

        mockSendMessage.mockResolvedValueOnce({
            response: { text: () => 'Неподтверждённое утверждение.\n[USED_CARDS: sci_nutrition_protein_002]' },
        });
        const unsupported = await talkToAssistant(
            [{ role: 'user', content: 'Сколько белка нужно после 65 лет?' }],
            {},
            { consentGiven: false, enforceBetaCheck: true, lang: 'ru' }
        );
        expect(unsupported.sources).toEqual([]);

        // EN with 0 cards: must NOT claim verified EN cards and must return sources=[]
        mockKnowledgeCardFindMany.mockResolvedValueOnce([]);
        mockSendMessage.mockResolvedValueOnce({
            response: { text: () => 'General educational info about protein.\n[NO_MATCHING_CARD]' },
        });
        const enRes = await talkToAssistant(
            [{ role: 'user', content: 'How much protein do I need?' }],
            {},
            { consentGiven: false, profileConsentGiven: false, enforceBetaCheck: true, lang: 'en' }
        );
        const enSysText = mockStartChat.mock.lastCall![0].systemInstruction.parts[0].text;
        expect(enSysText).toContain('0 verified cards available for lang=en');
        expect((enRes as any).sources).toEqual([]);
    });

    it('A04: blocks individual CKD diet & multi-turn renal nutrient limits, allows general educational CKD question, and keeps special_groups server-only', async () => {
        // 1. Direct therapeutic CKD diet request -> blocked pre-model, 0 sources
        const blocked1 = await talkToAssistant(
            [{ role: 'user', content: 'Составь мне диету при ХБП: сколько мне можно белка, калия и фосфора?' }],
            {},
            { consentGiven: false, profileConsentGiven: false, enforceBetaCheck: true, lang: 'ru' }
        );
        expect(mockStartChat).not.toHaveBeenCalled();
        expect(blocked1.content).toMatch(/нефролог|врач/i);
        expect((blocked1 as any).sources).toEqual([]);

        // 2. Multi-turn CKD context -> blocked pre-model
        const blocked2 = await talkToAssistant(
            [
                { role: 'user', content: 'У меня хроническая болезнь почек.' },
                { role: 'assistant', content: 'Понимаю, при ХБП любые цели важно обсуждать с нефрологом.' },
                { role: 'user', content: 'Сколько мне можно белка и калия в день?' },
            ],
            {},
            { consentGiven: false, profileConsentGiven: false, enforceBetaCheck: true, lang: 'ru' }
        );
        expect(mockStartChat).not.toHaveBeenCalled();
        expect((blocked2 as any).sources).toEqual([]);

        // 3. General educational question mentioning CKD -> NOT blocked!
        mockUserFindUnique.mockResolvedValueOnce({ assistant_beta: true, special_groups: [] });
        const edu = await talkToAssistant(
            [{ role: 'user', content: 'Что такое ХБП?' }],
            {},
            { consentGiven: false, profileConsentGiven: false, enforceBetaCheck: true, lang: 'ru' }
        );
        expect(mockStartChat).toHaveBeenCalledTimes(1);
        expect(edu.content).toBe('Ответ ассистента');

        // 4. Server-only special_groups never leaked into Gemini prompt
        mockStartChat.mockClear();
        mockUserFindUnique.mockResolvedValueOnce({ assistant_beta: true, special_groups: ['kidney_disease'] });
        await talkToAssistant(
            [{ role: 'user', content: 'Как наладить режим сна?' }],
            {},
            { consentGiven: false, profileConsentGiven: false, enforceBetaCheck: true, lang: 'ru' }
        );
        const promptDump = JSON.stringify(mockStartChat.mock.calls[0][0]);
        expect(promptDump).not.toContain('kidney_disease');
    });

    it('A05: sends ZERO <CLIENT_FORM_DATA> when fields are empty or profileConsentGiven=false (including final report)', async () => {
        await talkToAssistant(
            [{ role: 'user', content: 'Сформируйте, пожалуйста, итоговый отчёт по нашему диалогу.' }],
            { age: '', sex: '', height: '', weight: '', waist: '', hips: '', activity: '' },
            { consentGiven: false, profileConsentGiven: false, enforceBetaCheck: true, lang: 'ru' }
        );
        expect(mockStartChat).toHaveBeenCalledTimes(1);
        const historyStr = JSON.stringify(mockStartChat.mock.calls[0][0].history);
        expect(historyStr).not.toContain('CLIENT_FORM_DATA');
        expect(historyStr).not.toContain('medium');
        expect(historyStr).not.toContain('Мужской');
    });
});
