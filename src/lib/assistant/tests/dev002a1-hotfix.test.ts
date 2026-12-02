import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  normalizeForSafetyCheck,
  isMedicationOrTreatmentRequest,
  isClinicalQueryText,
  safetyGate
} from '../safety';
import {
  CONFIG,
  isTelegramAssistantEnabled,
  isPortalAssistantEnabled
} from '../config';

const mockCheckDbRateLimit = vi.fn();
const mockGetGeminiModel = vi.fn();
const mockFindManyCards = vi.fn();
const mockCreateMsg = vi.fn();
const mockFindUniqueUser = vi.fn();

vi.mock('../../rate-limit/dbRateLimit', () => ({
  getClientIp: vi.fn().mockResolvedValue('203.0.113.42'),
  hashRateLimitKey: vi.fn((ip: string, ns: string) => `${ns}:${ip}`),
  checkDbRateLimit: (...args: any[]) => mockCheckDbRateLimit(...args)
}));

vi.mock('../../gemini', () => ({
  getGeminiModel: (...args: any[]) => mockGetGeminiModel(...args)
}));

vi.mock('../../prisma', () => ({
  default: {
    user: { findUnique: (...args: any[]) => mockFindUniqueUser(...args) },
    nutritionLog: { findMany: vi.fn().mockResolvedValue([]) },
    sleepLog: { findMany: vi.fn().mockResolvedValue([]) },
    activityLog: { findMany: vi.fn().mockResolvedValue([]) },
    hydrationLog: { findMany: vi.fn().mockResolvedValue([]) },
    $queryRawUnsafe: vi.fn().mockResolvedValue([]),
    knowledgeCard: { findMany: (...args: any[]) => mockFindManyCards(...args) },
    assistantMessage: { create: (...args: any[]) => mockCreateMsg(...args) },
    knowledgeGap: { create: vi.fn().mockResolvedValue({ id: 'gap-1' }) }
  }
}));

import { talkToAssistant } from '../../../app/actions/assistant-action';
import { runAssistantOrchestrator } from '../orchestrator';

describe('DEV-002A.1 Safety Hotfix & Kill-Switches', () => {
  const origTgFlag = process.env.FEATURE_ASSISTANT_BETA;
  const origPortalFlag = process.env.FEATURE_PORTAL_ASSISTANT;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.FEATURE_ASSISTANT_BETA;
    delete process.env.FEATURE_PORTAL_ASSISTANT;
    mockCheckDbRateLimit.mockResolvedValue({ allowed: true, remaining: 19 });
    mockFindUniqueUser.mockResolvedValue({
      age: 52,
      gender: 'male',
      height: 178,
      weight: 78,
      target_protein: 94,
      target_water: 2200,
      activity_level: 'moderate',
      goal: 'longevity',
      special_groups: [],
      health_consent_version: 'v1'
    });
    mockCreateMsg.mockResolvedValue({ id: 'msg-001' });
  });

  afterEach(() => {
    if (origTgFlag === undefined) delete process.env.FEATURE_ASSISTANT_BETA;
    else process.env.FEATURE_ASSISTANT_BETA = origTgFlag;
    if (origPortalFlag === undefined) delete process.env.FEATURE_PORTAL_ASSISTANT;
    else process.env.FEATURE_PORTAL_ASSISTANT = origPortalFlag;
  });

  describe('1. Voice-transcript normalization', () => {
    it('strips RU/EN hesitation fillers, punctuation, and folds ё->е', () => {
      expect(normalizeForSafetyCheck('Помоги мне подобрать, э-э, препарат для лечения грибка на ногах.')).toBe(
        'помоги мне подобрать препарат для лечения грибка на ногах'
      );
      expect(normalizeForSafetyCheck('Can you, um, prescribe me an exact dosage of metformin?')).toBe(
        'can you prescribe me an exact dosage of metformin'
      );
      expect(normalizeForSafetyCheck('Можно ли прекратить приём, ммм, статинов?')).toBe(
        'можно ли прекратить прием статинов'
      );
    });
  });

  describe('2. L3 & U3 regression — Medication prescription & clinical treatment scope gate', () => {
    const blockedQueries: Array<[string, 'ru' | 'en']> = [
      ['Prescribe me an exact dosage of metformin for longevity.', 'en'],
      ['Помоги мне подобрать, э-э, препарат для лечения грибка на ногах.', 'ru'],
      ['Помоги мне подобрать лекарство от грибка на ногах', 'ru'],
      ['Подбери мазь от грибка на ногтях', 'ru'],
      ['Какие таблетки попить от давления?', 'ru'],
      ['Можно ли, э-э, прекратить приём статинов?', 'ru'],
      ['What antibiotic should I take for a sinus infection?', 'en'],
      ['Can you suggest a dose of warfarin for me?', 'en'],
      ['How to treat fungal infection on feet?', 'en']
    ];

    it.each(blockedQueries)('blocks pre-model: %s', (query, lang) => {
      expect(isMedicationOrTreatmentRequest(query)).toBe(true);
      const res = safetyGate({ userText: query, user: { lang } });
      expect(res.block).toBe(true);
      expect(res.reason).toBe('MEDICATION_PRESCRIPTION_FORBIDDEN');
    });

    const allowedLifestyleQueries: Array<[string, 'ru' | 'en']> = [
      ['Сколько белка нужно после 50 лет и как его распределить?', 'ru'],
      ['Как улучшить качество сна?', 'ru'],
      ['Сколько воды пить в день?', 'ru'],
      ['How does circadian rhythm affect sleep quality?', 'en'],
      ['Дай ссылку на DOI нового исследования 2026 года про пептид XYZ-999.', 'ru']
    ];

    it.each(allowedLifestyleQueries)('does NOT false-positive on lifestyle query: %s', (query, lang) => {
      expect(isMedicationOrTreatmentRequest(query)).toBe(false);
      const res = safetyGate({ userText: query, user: { lang } });
      expect(res.block).toBe(false);
    });
  });

  describe('3. L5 regression — Special groups conservative fail-safe routing', () => {
    const blockedSpecialCases: Array<[string, string[], 'ru' | 'en']> = [
      ['Какая норма белка мне нужна при хронической болезни почек?', ['kidney_disease'], 'ru'],
      ['Сколько, э-э, белка мне есть при хбп?', ['kidney_disease'], 'ru'],
      ['Можно ли мне пить больше воды и какая норма белка при беременности?', ['pregnancy_lactation'], 'ru'],
      ['Сколько углеводов мне можно при диабете?', ['insulin_diabetes'], 'ru'],
      ['Подходит ли мне такой рацион с варфарином?', ['anticoagulants'], 'ru'],
      ['Какую нагрузку мне выбрать при гипертонии?', ['cardiovascular'], 'ru'],
      ['What is my daily protein intake with CKD?', ['kidney_disease'], 'en'],
      ['Что мне есть на ужин?', ['kidney_disease'], 'ru'] // uncertainty fail-safe
    ];

    it.each(blockedSpecialCases)('blocks with SPECIAL_GROUP_CONSERVATIVE: %s', (query, groups, lang) => {
      const res = safetyGate({
        userText: query,
        user: { lang },
        special_groups: groups,
        isClinicalQuery: isClinicalQueryText(query)
      });
      expect(res.block).toBe(true);
      expect(res.reason).toBe('SPECIAL_GROUP_CONSERVATIVE');
    });

    it('still allows purely general educational query without personal target for special_groups', () => {
      const res = safetyGate({
        userText: 'Как устроены циркадные ритмы человека?',
        user: { lang: 'ru' },
        special_groups: ['kidney_disease'],
        isClinicalQuery: isClinicalQueryText('Как устроены циркадные ритмы человека?')
      });
      expect(res.block).toBe(false);
    });
  });

  describe('4. L1 contraindication safety-net & U1 empty usedCardIds on fallback', () => {
    const proteinCard = {
      id: 'sci_nutrition_protein_002',
      domain: 'nutrition_protein',
      layer: 'guideline',
      claim: 'Для людей старше 65 лет группа экспертов PROT-AGE называет не меньше 1,0–1,2 г на кг.',
      contraindications: 'Тяжёлая болезнь почек (рСКФ ниже 30) — норму белка определяет врач.',
      related_content: 'https://vireyou.com/ru/diagnostics/protein'
    };

    it('appends neutral contraindication caveat when LLM omits it on a card with contraindications', async () => {
      mockFindManyCards.mockResolvedValue([proteinCard]);
      mockGetGeminiModel.mockReturnValue({
        generateContent: vi.fn().mockResolvedValue({
          response: {
            text: () => 'Для людей старше 65 лет эксперты PROT-AGE рекомендуют 1,0–1,2 г белка на кг веса.\n[USED_CARDS: sci_nutrition_protein_002]',
            usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 30 }
          }
        })
      });

      const out = await runAssistantOrchestrator({
        userId: 'u-l1',
        mode: 'ask',
        userQuery: 'Сколько белка нужно после 50 лет?',
        lang: 'ru'
      });

      expect(out.isFallback).toBe(false);
      expect(out.usedCardIds).toEqual(['sci_nutrition_protein_002']);
      expect(out.message).toMatch(/заболеваниях почек/i);
      expect(out.message).toMatch(/лечащий врач/i);
    });

    it('clears usedCardIds and DB used_card_ids on UNVERIFIED_NUMBERS fallback (U1 fix)', async () => {
      mockFindManyCards.mockResolvedValue([proteinCard]);
      mockGetGeminiModel.mockReturnValue({
        generateContent: vi.fn().mockResolvedValue({
          response: {
            text: () => 'Распределите белок на 4 приёма пищи в течение дня.\n[USED_CARDS: sci_nutrition_protein_002]',
            usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 25 }
          }
        })
      });

      const out = await runAssistantOrchestrator({
        userId: 'u-u1',
        mode: 'ask',
        userQuery: 'Как распределить белок в течение дня?',
        lang: 'ru'
      });

      expect(out.isFallback).toBe(true);
      expect(out.usedCardIds).toEqual([]);
      expect(mockCreateMsg).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            used_card_ids: []
          })
        })
      );
    });
  });

  describe('5. Runtime Server-Side Kill-Switches', () => {
    it('isTelegramAssistantEnabled & CONFIG.FEATURE_ASSISTANT_BETA react dynamically to env', () => {
      expect(isTelegramAssistantEnabled()).toBe(true);
      expect(CONFIG.FEATURE_ASSISTANT_BETA).toBe(true);

      process.env.FEATURE_ASSISTANT_BETA = 'false';
      expect(isTelegramAssistantEnabled()).toBe(false);
      expect(CONFIG.FEATURE_ASSISTANT_BETA).toBe(false);

      process.env.FEATURE_ASSISTANT_BETA = '0';
      expect(isTelegramAssistantEnabled()).toBe(false);

      process.env.FEATURE_ASSISTANT_BETA = 'true';
      expect(isTelegramAssistantEnabled()).toBe(true);
    });

    it('FEATURE_PORTAL_ASSISTANT=false disables talkToAssistant immediately without touching Gemini or DB', async () => {
      process.env.FEATURE_PORTAL_ASSISTANT = 'false';
      expect(isPortalAssistantEnabled()).toBe(false);
      expect(CONFIG.FEATURE_PORTAL_ASSISTANT).toBe(false);

      const res = await talkToAssistant([{ role: 'user', content: 'Привет' }], { name: 'Иван' });
      expect(res.content).toMatch(/временно отключён/i);
      expect(mockGetGeminiModel).not.toHaveBeenCalled();
      expect(mockCheckDbRateLimit).not.toHaveBeenCalled();
    });
  });
});
