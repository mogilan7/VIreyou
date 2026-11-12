import { describe, it, expect, vi, beforeEach } from 'vitest';
import { runAssistantOrchestrator } from '../orchestrator';
import prisma from '../../prisma';
import * as geminiModule from '../../gemini';

// Mock prisma
vi.mock('../../prisma', () => {
  return {
    default: {
      user: {
        findUnique: vi.fn(),
      },
      nutritionLog: {
        findMany: vi.fn(),
      },
      sleepLog: {
        findMany: vi.fn(),
      },
      activityLog: {
        findMany: vi.fn(),
      },
      hydrationLog: {
        findMany: vi.fn(),
      },
      knowledgeCard: {
        findMany: vi.fn(),
      },
      knowledgeGap: {
        create: vi.fn(),
      },
      assistantMessage: {
        create: vi.fn(),
      },
      $queryRawUnsafe: vi.fn(),
    }
  };
});

describe('Lifestyle Assistant Orchestrator (Stage 1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // Default mock implementations
    (prisma.user.findUnique as any).mockResolvedValue({
      id: 'test-user-id',
      age: 35,
      gender: 'male',
      height: 180,
      weight: 75,
      special_groups: []
    });

    (prisma.nutritionLog.findMany as any).mockResolvedValue([
      { created_at: new Date('2026-11-01T12:00:00Z'), calories: 2000, protein: 90, carbs: 200, fat: 70, fiber: 25, plants: ['гречка'] },
      { created_at: new Date('2026-11-02T12:00:00Z'), calories: 2200, protein: 100, carbs: 210, fat: 75, fiber: 30, plants: ['овсянка', 'яблоко'] }
    ]);

    (prisma.sleepLog.findMany as any).mockResolvedValue([
      { created_at: new Date('2026-11-01T07:00:00Z'), duration_hrs: 7.5, hrv: 45 },
      { created_at: new Date('2026-11-02T07:00:00Z'), duration_hrs: 8.0, hrv: 50 }
    ]);

    (prisma.activityLog.findMany as any).mockResolvedValue([
      { created_at: new Date('2026-11-01T18:00:00Z'), steps: 8000, active_minutes: 45 }
    ]);

    (prisma.hydrationLog.findMany as any).mockResolvedValue([
      { created_at: new Date('2026-11-01T15:00:00Z'), volume_ml: 1500 }
    ]);

    (prisma.$queryRawUnsafe as any).mockResolvedValue([]);

    (prisma.knowledgeCard.findMany as any).mockResolvedValue([
      {
        id: 'sci_sleep_001',
        domain: 'sleep',
        layer: 'science',
        claim: 'Регулярное время отхода ко сну поддерживает ночную вариабельность пульса (ВСР).',
        contraindications: null,
        related_content: 'https://vireyou.com'
      }
    ]);

    (prisma.assistantMessage.create as any).mockImplementation(({ data }: any) => {
      return Promise.resolve({ id: 'msg-123', ...data });
    });

    (prisma.knowledgeGap.create as any).mockResolvedValue({ id: 'gap-123' });
  });

  it('blocks red flags before model and returns emergency contact', async () => {
    const result = await runAssistantOrchestrator({
      userId: 'test-user-id',
      mode: 'ask',
      userQuery: 'У меня острая боль в груди и тяжело дышать',
      lang: 'ru'
    });

    expect(result.isFallback).toBe(true);
    expect(result.message).toContain('112');
    expect(prisma.knowledgeCard.findMany).not.toHaveBeenCalled();
  });

  it('handles missing cards by recording gap and returning standard message', async () => {
    const mockGenerateContent = vi.fn().mockResolvedValue({
      response: {
        text: () => '[NO_MATCHING_CARD]\nВ базе пока нет проверенных данных по этому вопросу.'
      }
    });

    vi.spyOn(geminiModule, 'getGeminiModel').mockReturnValue({
      generateContent: mockGenerateContent
    } as any);

    const result = await runAssistantOrchestrator({
      userId: 'test-user-id',
      mode: 'ask',
      userQuery: 'Как принимать креатин моногидрат?',
      lang: 'ru'
    });

    expect(result.isKnowledgeGap).toBe(true);
    expect(result.message).toBe('В базе пока нет проверенных данных по этому вопросу. Записал его — специалист посмотрит 💛');
    expect(prisma.knowledgeGap.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          question: 'Как принимать креатин моногидрат?',
          lang: 'ru'
        })
      })
    );
  });

  it('returns formatted answer when matching card is cited and passes safety', async () => {
    const mockGenerateContent = vi.fn().mockResolvedValue({
      response: {
        text: () => 'Регулярное время отхода ко сну помогает организму восстанавливаться. Попробуйте сегодня лечь в привычный час.\n[USED_CARDS: sci_sleep_001]'
      }
    });

    vi.spyOn(geminiModule, 'getGeminiModel').mockReturnValue({
      generateContent: mockGenerateContent
    } as any);

    const result = await runAssistantOrchestrator({
      userId: 'test-user-id',
      mode: 'ask',
      userQuery: 'Почему важен регулярный сон?',
      lang: 'ru'
    });

    expect(result.isFallback).toBe(false);
    expect(result.usedCardIds).toEqual(['sci_sleep_001']);
    expect(result.message).toContain('Регулярное время отхода ко сну помогает организму восстанавливаться');
    expect(result.message).not.toContain('[USED_CARDS:');
  });

  it('returns ask-specific fallback message when error occurs in ask mode', async () => {
    vi.spyOn(geminiModule, 'getGeminiModel').mockImplementation(() => {
      throw new Error('API Timeout');
    });

    const result = await runAssistantOrchestrator({
      userId: 'test-user-id',
      mode: 'ask',
      userQuery: 'Как распределить белок?',
      lang: 'ru'
    });

    expect(result.isFallback).toBe(true);
    expect(result.message).toBe('Не могу дать точный ответ на основе проверенных данных базы 💛');
  });

  it('returns daily_review-specific fallback message when error occurs in daily_review mode', async () => {
    vi.spyOn(geminiModule, 'getGeminiModel').mockImplementation(() => {
      throw new Error('API Timeout');
    });

    const result = await runAssistantOrchestrator({
      userId: 'test-user-id',
      mode: 'daily_review',
      lang: 'ru'
    });

    expect(result.isFallback).toBe(true);
    expect(result.message).toBe('Сегодня без подробного разбора: данные дня сохранены, завтра посмотрим на них вместе 💛');
  });

  it('queries specifically knowledgeCard with status="approved" and is_active=true', async () => {
    const mockGenerateContent = vi.fn().mockResolvedValue({
      response: {
        text: () => 'Регулярный сон важен для восстановления.\n[USED_CARDS: sci_sleep_001]',
        usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 50, thoughtsTokenCount: 0 }
      }
    });

    vi.spyOn(geminiModule, 'getGeminiModel').mockReturnValue({
      generateContent: mockGenerateContent
    } as any);

    await runAssistantOrchestrator({
      userId: 'test-user-id',
      mode: 'ask',
      userQuery: 'Почему важен регулярный сон?',
      lang: 'ru',
      dryRun: false
    });

    expect(prisma.knowledgeCard.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: 'approved',
          is_active: true,
          lang: 'ru'
        })
      })
    );
  });

  it('handles compound questions with partial gap: preserves answered part and forwards missing part to specialist', async () => {
    (prisma.knowledgeCard.findMany as any).mockResolvedValue([
      {
        id: 'sci_water_001',
        domain: 'hydration',
        layer: 'science',
        claim: 'Ориентир общего потребления воды для взрослых составляет 2.0–2.5 л/сутки (EFSA).',
        contraindications: null,
        related_content: 'https://vireyou.com'
      }
    ]);

    const mockGenerateContent = vi.fn().mockResolvedValue({
      response: {
        text: () => 'Ориентир по потреблению чистой питьевой воды для взрослого человека составляет около двух литров в сутки для поддержания нормальной работы организма. В базе пока нет проверенных данных по дозировке омега-3.\n[USED_CARDS: sci_water_001]',
        usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 60, thoughtsTokenCount: 0 }
      }
    });

    vi.spyOn(geminiModule, 'getGeminiModel').mockReturnValue({
      generateContent: mockGenerateContent
    } as any);

    const result = await runAssistantOrchestrator({
      userId: 'test-user-id',
      mode: 'ask',
      userQuery: 'Сколько воды мне нужно пить и сколько омега-3 принимать?',
      lang: 'ru',
      dryRun: false
    });

    expect(result.isKnowledgeGap).toBe(true);
    expect(result.isPartialGap).toBe(true);
    expect(result.isFallback).toBe(false);
    expect(result.usedCardIds).toEqual(['sci_water_001']);
    expect(result.message).toContain('Ориентир по потреблению чистой питьевой воды');
    expect(result.message).toContain('Это лучше уточнить у специалиста — я передам вопрос 💛');
    expect(result.message).not.toContain('В базе пока нет проверенных данных');
    expect(prisma.knowledgeGap.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          question: 'Сколько воды мне нужно пить и сколько омега-3 принимать?',
          lang: 'ru',
          status: 'new'
        })
      })
    );
  });

  it('handles response with only gap phrase as full GAP', async () => {
    const mockGenerateContent = vi.fn().mockResolvedValue({
      response: {
        text: () => 'В базе пока нет проверенных данных по этому вопросу.\n[NO_MATCHING_CARD]',
        usageMetadata: { promptTokenCount: 80, candidatesTokenCount: 20, thoughtsTokenCount: 0 }
      }
    });

    vi.spyOn(geminiModule, 'getGeminiModel').mockReturnValue({
      generateContent: mockGenerateContent
    } as any);

    const result = await runAssistantOrchestrator({
      userId: 'test-user-id',
      mode: 'ask',
      userQuery: 'Какая дозировка омега-3?',
      lang: 'ru',
      dryRun: false
    });

    expect(result.isKnowledgeGap).toBe(true);
    expect(result.isPartialGap).toBe(false);
    expect(result.isFallback).toBe(false);
    expect(result.usedCardIds).toEqual([]);
    expect(result.message).toBe('В базе пока нет проверенных данных по этому вопросу. Записал его — специалист посмотрит 💛');
  });

  it('correctly trims trailing text when gap phrase is in the middle and adds specialist suffix', async () => {
    (prisma.knowledgeCard.findMany as any).mockResolvedValue([
      {
        id: 'sci_water_001',
        domain: 'hydration',
        layer: 'science',
        claim: 'Ориентир общего потребления воды для взрослых составляет 2.0–2.5 л/сутки (EFSA).',
        contraindications: null,
        related_content: 'https://vireyou.com'
      }
    ]);

    const mockGenerateContent = vi.fn().mockResolvedValue({
      response: {
        text: () => 'Достаточный уровень гидратации поддерживает физическую выносливость и ясность мышления в течение всего дня. В базе пока нет проверенных данных о применении омега-3. Но вы можете пить сок и чай.\n[USED_CARDS: sci_water_001]',
        usageMetadata: { promptTokenCount: 130, candidatesTokenCount: 65, thoughtsTokenCount: 0 }
      }
    });

    vi.spyOn(geminiModule, 'getGeminiModel').mockReturnValue({
      generateContent: mockGenerateContent
    } as any);

    const result = await runAssistantOrchestrator({
      userId: 'test-user-id',
      mode: 'ask',
      userQuery: 'Сколько воды и омега-3?',
      lang: 'ru',
      dryRun: false
    });

    expect(result.isKnowledgeGap).toBe(true);
    expect(result.isPartialGap).toBe(true);
    expect(result.usedCardIds).toEqual(['sci_water_001']);
    expect(result.message).toContain('Достаточный уровень гидратации поддерживает физическую выносливость');
    expect(result.message).toContain('Это лучше уточнить у специалиста — я передам вопрос 💛');
    expect(result.message).not.toContain('Но вы можете пить сок и чай');
    expect(result.message).not.toContain('В базе пока нет проверенных данных');
  });

  it('drops to full GAP (not fallback) when part before gap phrase contains unverified numbers', async () => {
    (prisma.knowledgeCard.findMany as any).mockResolvedValue([
      {
        id: 'sci_water_001',
        domain: 'hydration',
        layer: 'science',
        claim: 'Ориентир общего потребления воды для взрослых составляет 2.0–2.5 л/сутки (EFSA).',
        contraindications: null,
        related_content: 'https://vireyou.com'
      }
    ]);

    // 9999 is unverified number not in contract
    const mockGenerateContent = vi.fn().mockResolvedValue({
      response: {
        text: () => 'Вам рекомендуется пить ровно 9999 миллилитров чистой воды в день для поддержания здоровья и хорошего самочувствия. В базе пока нет проверенных данных по омега-3.\n[USED_CARDS: sci_water_001]',
        usageMetadata: { promptTokenCount: 140, candidatesTokenCount: 70, thoughtsTokenCount: 0 }
      }
    });

    vi.spyOn(geminiModule, 'getGeminiModel').mockReturnValue({
      generateContent: mockGenerateContent
    } as any);

    const result = await runAssistantOrchestrator({
      userId: 'test-user-id',
      mode: 'ask',
      userQuery: 'Сколько пить воды и сколько омега-3?',
      lang: 'ru',
      dryRun: false
    });

    expect(result.isKnowledgeGap).toBe(true);
    expect(result.isPartialGap).toBe(false);
    expect(result.isFallback).toBe(false); // MUST be false, drops to full GAP, NOT fallback
    expect(result.usedCardIds).toEqual([]);
    expect(result.message).toBe('В базе пока нет проверенных данных по этому вопросу. Записал его — специалист посмотрит 💛');
  });
});
