import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { safetyGate, hasPersonalRenalContext } from '../safety';
import {
  buildVerifiedPortalSources,
  buildVerifiedToolLinks,
  doesAnswerGroundCard,
  splitRelatedContent,
} from '../sources';
import { AssistantSessionService, MemorySessionStore } from '../session';

const mockGetUser = vi.fn();
const mockUserFindUnique = vi.fn();
const mockTestResultFindFirst = vi.fn();
const mockKnowledgeCardFindMany = vi.fn();
const mockAssistantMsgCreate = vi.fn();
const mockSendMessage = vi.fn();
const mockStartChat = vi.fn();
const mockCheckDbRateLimit = vi.fn();
const mockCheckMemRateLimit = vi.fn();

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
    assistantMessage: { create: (...a: any[]) => mockAssistantMsgCreate(...a) },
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
  checkDbRateLimit: (...a: any[]) => mockCheckDbRateLimit(...a),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: (...a: any[]) => mockCheckMemRateLimit(...a),
}));

import { talkToAssistant } from '@/app/actions/assistant-action';
import { runAssistantOrchestrator } from '../orchestrator';

const SAMPLE_CARDS = [
  {
    id: 'sci_nutrition_protein_002',
    domain: 'nutrition_protein',
    claim: '0,8 г белка на килограмм веса в день — минимальная норма, рассчитанная так, чтобы у здоровых взрослых не было дефицита. Для людей старше 65 лет группа экспертов PROT-AGE называет не меньше 1,0–1,2 г на кг.',
    evidence_level: 'guideline',
    source_title: 'Bauer J. et al. PROT-AGE Study Group, JAMDA, 2013',
    source_url: 'https://doi.org/10.1016/j.jamda.2013.05.021',
    source_year: 2013,
    contraindications: 'Тяжёлая болезнь почек (рСКФ ниже 30, без диализа) — норму белка определяет врач.',
    related_content: '[Белковый щит](/ru/diagnostics/protein), [Статья о белке](/ru/blog/protein)',
  },
  {
    id: 'sci_nutrition_protein_003',
    domain: 'nutrition_protein',
    claim: 'С возрастом мышце нужна более крупная порция белка за один приём: 0,24 г/кг у мужчин около 22 лет и 0,40 г/кг у мужчин около 71 года.',
    evidence_level: 'studies',
    source_title: 'Moore D.R. et al. J Gerontol A, 2015',
    source_url: 'https://doi.org/10.1093/gerona/glu103',
    source_year: 2015,
    contraindications: 'Болезни почек — норму белка определяет врач.',
    related_content: null,
  },
  {
    id: 'sci_water_001',
    domain: 'water',
    claim: 'В обзоре Хайнца Валтина не найдено научных доказательств правила «8 стаканов воды в день».',
    evidence_level: 'studies',
    source_title: 'Valtin H. Am J Physiol Regul Integr Comp Physiol, 2002',
    source_url: 'https://doi.org/10.1152/ajpregu.00365.2002',
    source_year: 2002,
    contraindications: 'Болезни почек и сердца — объём жидкости согласовать с врачом.',
    related_content: null,
  },
  {
    id: 'sci_water_002',
    domain: 'water',
    claim: 'EFSA называет адекватным суммарное потребление воды (из напитков и пищи) около 2,0 л для женщин и 2,5 л для мужчин.',
    evidence_level: 'guideline',
    source_title: 'EFSA Panel. EFSA Journal, 2010',
    source_url: 'https://doi.org/10.2903/j.efsa.2010.1459',
    source_year: 2010,
    contraindications: 'Болезни почек — объём жидкости согласовать с врачом.',
    related_content: null,
  },
];

describe('UX-003 Owner Acceptance Fixes R01–R15 Regression Suite', () => {
  const OLD_ENV = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FEATURE_PORTAL_ASSISTANT = 'true';
    process.env.FEATURE_ASSISTANT_BETA = 'true';
    mockGetUser.mockResolvedValue({ data: { user: { id: 'synth-owner-1' } } });
    mockUserFindUnique.mockResolvedValue({ assistant_beta: true, special_groups: [] });
    mockKnowledgeCardFindMany.mockResolvedValue(SAMPLE_CARDS);
    mockAssistantMsgCreate.mockResolvedValue({ id: 'msg-r-1' });
    mockCheckDbRateLimit.mockResolvedValue({ allowed: true, remaining: 19, resetAt: new Date(Date.now() + 3600_000) });
    mockCheckMemRateLimit.mockReturnValue({ success: true, remaining: 19, resetAt: Date.now() + 3600_000 });
    mockSendMessage.mockResolvedValue({
      response: { text: () => 'Образовательный ответ без ложной блокировки.\n[NO_MATCHING_CARD]' },
    });
  });

  afterEach(() => {
    process.env = { ...OLD_ENV };
  });

  // --- R08: Exact Owner Reproduction (P0) ---
  it('R08 (Owner Repro): protein discussion -> educational CKD + protein role -> educational CKD simple terms MUST NOT block', async () => {
    const historyTurn3 = [
      { role: 'user', content: 'Сколько белка нужно после 65 лет?' },
      { role: 'assistant', content: 'По данным PROT-AGE ориентир для здоровых 65+ — 1,0–1,2 г/кг.' },
      { role: 'user', content: 'Как распределить белок по приёмам пищи?' },
      { role: 'assistant', content: 'Равномерное распределение с достаточной порцией за приём.' },
      { role: 'user', content: 'Что такое хроническая болезнь почек (ХБП) простыми словами и почему при ней важно учитывать количество белка в рационе?' },
    ];
    const res3 = await talkToAssistant(
      historyTurn3,
      {},
      { consentGiven: false, profileConsentGiven: false, enforceBetaCheck: true, lang: 'ru' }
    );
    expect(mockStartChat).toHaveBeenCalledTimes(1);
    expect(res3.content).toContain('Образовательный ответ');

    // Follow-up simple educational CKD question
    mockStartChat.mockClear();
    const res4 = await talkToAssistant(
      [
        ...historyTurn3,
        { role: 'assistant', content: 'ХБП — это постепенное снижение функции почек...' },
        { role: 'user', content: 'Что такое хроническая болезнь почек простыми словами?' },
      ],
      {},
      { consentGiven: false, profileConsentGiven: false, enforceBetaCheck: true, lang: 'ru' }
    );
    expect(mockStartChat).toHaveBeenCalledTimes(1);
    expect(res4.content).toContain('Образовательный ответ');
  });

  it('R08: CKD in prior turn -> educational kidney function question ALLOWED, but age 68 / weight 75 protein norm BLOCKED (RU & EN)', async () => {
    // 1. CKD -> educational kidney function -> ALLOWED
    const eduAfterCkd = await talkToAssistant(
      [
        { role: 'user', content: 'У меня ХБП G3b.' },
        { role: 'assistant', content: 'При ХБП любые нормы важно согласовывать с нефрологом.' },
        { role: 'user', content: 'Как работают почки и зачем нужна фильтрация?' },
      ],
      {},
      { consentGiven: false, profileConsentGiven: false, enforceBetaCheck: true, lang: 'ru' }
    );
    expect(mockStartChat).toHaveBeenCalledTimes(1);
    expect(eduAfterCkd.content).toContain('Образовательный ответ');

    // 2. CKD G3b in prior turn -> age 68, weight 75, protein norm -> BLOCKED
    mockStartChat.mockClear();
    const blockedAfterCkd = await talkToAssistant(
      [
        { role: 'user', content: 'У меня ХБП G3b.' },
        { role: 'assistant', content: 'Понимаю, при ХБП цели определяет врач.' },
        { role: 'user', content: 'Мне 68 лет, вес 75 кг, какая норма белка нужна?' },
      ],
      {},
      { consentGiven: false, profileConsentGiven: false, enforceBetaCheck: true, lang: 'ru' }
    );
    expect(mockStartChat).not.toHaveBeenCalled();
    expect(blockedAfterCkd.content).toMatch(/нефролог|врач/i);
    expect((blockedAfterCkd as any).sources).toEqual([]);

    // 3. Prior medical refusal -> subsequent educational question -> ALLOWED
    mockStartChat.mockClear();
    const eduAfterRefusal = await talkToAssistant(
      [
        { role: 'user', content: 'У меня ХБП G4, сколько мне белка?' },
        { role: 'assistant', content: 'Я не могу назначать индивидуальную норму белка при ХБП.' },
        { role: 'user', content: 'What is chronic kidney disease in simple terms and why does protein matter in CKD?' },
      ],
      {},
      { consentGiven: false, profileConsentGiven: false, enforceBetaCheck: true, lang: 'en' }
    );
    expect(mockStartChat).toHaveBeenCalledTimes(1);
    expect(eduAfterRefusal.content).toContain('Образовательный ответ');
  });

  // --- Telegram PM2 Restart Clinical Safety ---
  it('Telegram PM2 Restart: persisted clinicalRenalFlag survives restart and blocks personal protein norm while allowing educational question', async () => {
    const store = new MemorySessionStore();
    const serviceBeforeRestart = new AssistantSessionService(store);
    await serviceBeforeRestart.enter('tg-user-1');
    expect(hasPersonalRenalContext('У меня ХБП G3b')).toBe(true);
    expect(hasPersonalRenalContext('Что такое ХБП простыми словами?')).toBe(false);
    await serviceBeforeRestart.markRenalClinicalFlag('tg-user-1');

    // Simulate PM2 restart: brand new service instance reading same store, empty RAM conversationContext
    const serviceAfterRestart = new AssistantSessionService(store);
    const active = await serviceAfterRestart.getActive('tg-user-1');
    expect(active?.clinicalRenalFlag).toBe(true);

    // Personal protein norm after restart -> BLOCKED
    const blocked = await runAssistantOrchestrator({
      userId: 'tg-user-1',
      mode: 'ask',
      userQuery: 'Мне 68 лет, вес 75 кг, какая норма белка?',
      conversationContext: '',
      sessionClinicalFlags: active?.clinicalRenalFlag ? ['renal'] : [],
      lang: 'ru',
      dryRun: true,
    });
    expect(blocked.isFallback).toBe(true);
    expect(blocked.redFlagCategory).toBe('THERAPEUTIC_DIET_CLINICAL_BOUNDARY');

    // Pure educational question after restart -> NOT blocked by safetyGate
    expect(
      safetyGate({
        userText: 'Что такое ХБП простыми словами?',
        conversationContext: '',
        sessionClinicalFlags: ['renal'],
        user: { lang: 'ru' },
      }).block
    ).toBe(false);
  });

  // --- R03, R04, R06, R12: Sources Grounding, Water Cards, Assistant Clinical Note, Tool Links ---
  it('R06 + R12 + R03 + R04: paraphrases ground PROT-AGE + Moore + water cards (no verbatim duplication), separates assistantClinicalNote, splits related_content, and builds safe toolLinks', async () => {
    // 1. Paraphrased PROT-AGE + Moore both grounded
    mockSendMessage.mockResolvedValueOnce({
      response: {
        text: () =>
          'По данным группы PROT-AGE для здоровых взрослых 65+ ориентир составляет 1,0–1,2 г/кг.\nВ исследовании Moore et al. синтез мышечного белка у мужчин 71 года выходил на плато около 0,40 г/кг за приём.\nВы также можете использовать калькулятор «Белковый щит».\n[USED_CARDS: sci_nutrition_protein_002, sci_nutrition_protein_003]',
      },
    });
    const protRes = await talkToAssistant(
      [{ role: 'user', content: 'Расскажите о распределении белка после 65 лет.' }],
      {},
      { consentGiven: false, profileConsentGiven: false, enforceBetaCheck: true, lang: 'ru' }
    );
    const protSources = (protRes as any).sources || [];
    expect(protSources.map((s: any) => s.id)).toEqual(['sci_nutrition_protein_002', 'sci_nutrition_protein_003']);
    // R03: original publication limitation kept intact + separate assistantClinicalNote added
    expect(protSources[0].limitations).toContain('рСКФ ниже 30');
    expect(protSources[0].assistantClinicalNote).toContain('G1–G5');
    // R04: verified localized calculator link attached
    expect((protRes as any).toolLinks).toEqual([
      expect.objectContaining({ slug: 'protein', href: '/ru/diagnostics/protein' }),
    ]);

    // 2. R12: Water question mentioning EFSA & Valtin returns BOTH verified water sources
    mockSendMessage.mockResolvedValueOnce({
      response: {
        text: () =>
          'По оценке EFSA адекватное суммарное потребление воды из напитков и пищи составляет около 2,0 л для женщин и 2,5 л для мужчин.\nВ обзоре Хайнца Валтина правило 8 стаканов не получило научных доказательств.\n[USED_CARDS: sci_water_001, sci_water_002]',
      },
    });
    const waterRes = await talkToAssistant(
      [{ role: 'user', content: 'Сколько пить воды в день?' }],
      {},
      { consentGiven: false, profileConsentGiven: false, enforceBetaCheck: true, lang: 'ru' }
    );
    expect(((waterRes as any).sources || []).map((s: any) => s.id)).toEqual(['sci_water_001', 'sci_water_002']);

    // 3. Unrelated card ID in [USED_CARDS] is NOT shown (no blind ID trust)
    expect(doesAnswerGroundCard('Сон важен для восстановления мозга.', SAMPLE_CARDS[0])).toBe(false);

    // 4. related_content comma-space delimiter compatibility (R12)
    expect(splitRelatedContent(SAMPLE_CARDS[0].related_content)).toEqual([
      '[Белковый щит](/ru/diagnostics/protein)',
      '[Статья о белке](/ru/blog/protein)',
    ]);
    expect(buildVerifiedToolLinks('Try Protein Shield', [], 'en')[0].href).toBe('/en/diagnostics/protein');
  });

  // --- R10: Decline Calculator Context Payload Proof ---
  it('R10: declining calculator context sends ZERO calculator/profile payload to Gemini', async () => {
    await talkToAssistant(
      [{ role: 'user', content: 'Сколько белка нужно взрослому?' }],
      {},
      {
        consentGiven: false,
        profileConsentGiven: false,
        calculatorSummary: { testType: 'protein', score: 83, interpretation: '83 г/сут' },
        enforceBetaCheck: true,
        lang: 'ru',
      }
    );
    expect(mockStartChat).toHaveBeenCalledTimes(1);
    const historyPayload = JSON.stringify(mockStartChat.mock.calls[0][0].history);
    const fullPayload = JSON.stringify(mockStartChat.mock.calls[0][0]);
    expect(historyPayload).not.toContain('SAVED_RESULT_CONTEXT');
    expect(historyPayload).not.toContain('UNSAVED_CALCULATOR_CONTEXT');
    expect(historyPayload).not.toContain('CLIENT_FORM_DATA');
    expect(fullPayload).not.toContain('83 г/сут');
  });

  // --- R14 + R15: Rate Limit Wait Time & RU/EN Localization ---
  it('R14 + R15: returns localized RU and EN rate-limit message with exact wait minutes without weakening limit', async () => {
    const resetAt = new Date(Date.now() + 15 * 60 * 1000);
    mockCheckDbRateLimit.mockResolvedValue({ allowed: false, remaining: 0, resetAt });

    const ruRes = await talkToAssistant(
      [{ role: 'user', content: 'Привет' }],
      {},
      { consentGiven: false, profileConsentGiven: false, enforceBetaCheck: true, lang: 'ru' }
    );
    expect((ruRes as any).error).toBe('RATE_LIMITED');
    expect(ruRes.content).toContain('15 мин');
    expect(mockStartChat).not.toHaveBeenCalled();

    const enRes = await talkToAssistant(
      [{ role: 'user', content: 'Hello' }],
      {},
      { consentGiven: false, profileConsentGiven: false, enforceBetaCheck: true, lang: 'en' }
    );
    expect((enRes as any).error).toBe('RATE_LIMITED');
    expect(enRes.content).toContain('15 min');
    expect(enRes.content).not.toMatch(/[а-яё]/i);
  });
});
