'use server';

import { revalidatePath } from 'next/cache';
import prisma from '@/lib/prisma';
import { createClient } from '@/utils/supabase/server';
import { isToolFssPreviewAllowed } from '@/lib/tools/fss/access';
import { calculateFssScore } from '@/lib/tools/fss/engine';
import {
  TOOL_FSS_SYNTHETIC_VERSION,
  TOOL_FSS_TEST_TYPE_SYNTHETIC,
  type ToolFssLocale,
  type ToolFssSavedSummary,
} from '@/lib/tools/fss/types';

async function getAuthenticatedUserId(): Promise<string | null> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    return user?.id || null;
  } catch {
    return null;
  }
}

function mapRowToSummary(row: {
  id: string;
  score: any;
  raw_data: any;
  test_type: string;
  created_at: Date;
}): ToolFssSavedSummary {
  const numScore = row.score !== null && row.score !== undefined ? Number(row.score) : 0;
  const rd = row.raw_data && typeof row.raw_data === 'object' ? row.raw_data : {};
  return {
    id: row.id,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    score: numScore,
    formattedMean: typeof rd.formattedMean === 'string' ? rd.formattedMean : numScore.toFixed(2),
    sum: typeof rd.sum === 'number' ? rd.sum : null,
    questionnaireVersion: typeof rd.questionnaireVersion === 'string' ? rd.questionnaireVersion : TOOL_FSS_SYNTHETIC_VERSION,
    isSynthetic: rd.isSynthetic !== false,
    testType: row.test_type,
  };
}

/**
 * Voluntary save of a synthetic TOOL-FSS result (TOOL-FSS.2).
 * - Recomputes score strictly on server from the 9 integer answers (ignores any client-supplied score).
 * - Minimizes stored data: stores ONLY score + version metadata, NEVER individual item answers.
 * - Uses isolated test_type='tool-fss-synthetic' so synthetic and future validated results never mix.
 * - Enforces 15-second deduplication window against rapid double submits.
 */
export async function saveToolFssResult(input: {
  answers: unknown;
  locale?: ToolFssLocale;
  version?: string;
}): Promise<
  | { success: true; result: ToolFssSavedSummary; deduplicated?: boolean }
  | { success: false; code: string; error: string }
> {
  const isEn = input.locale === 'en';

  if (!isToolFssPreviewAllowed()) {
    return {
      success: false,
      code: 'PREVIEW_ONLY',
      error: isEn ? 'This test tool is only available in closed preview.' : 'Тестовый инструмент доступен только в закрытом Preview.',
    };
  }

  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return {
      success: false,
      code: 'UNAUTHORIZED',
      error: isEn ? 'Please sign in to save your result.' : 'Войдите в аккаунт, чтобы сохранить результат.',
    };
  }

  const version = input.version === TOOL_FSS_SYNTHETIC_VERSION ? input.version : TOOL_FSS_SYNTHETIC_VERSION;
  const calc = calculateFssScore(input.answers, version);
  if (!calc.ok) {
    return {
      success: false,
      code: calc.errorCode,
      error: isEn
        ? 'Please answer all 9 statements using integer values from 1 to 7.'
        : 'Пожалуйста, ответьте на все 9 утверждений целыми числами от 1 до 7.',
    };
  }

  const { result } = calc;

  // 15-second server-side deduplication window
  try {
    const cutoff = new Date(Date.now() - 15_000);
    const recent = await prisma.test_results.findMany({
      where: {
        user_id: userId,
        test_type: TOOL_FSS_TEST_TYPE_SYNTHETIC,
        created_at: { gte: cutoff },
      },
      orderBy: { created_at: 'desc' },
      take: 3,
      select: { id: true, score: true, raw_data: true, test_type: true, created_at: true },
    });
    const dup = recent.find((r) => {
      const rd = r.raw_data && typeof r.raw_data === 'object' ? (r.raw_data as any) : {};
      return rd.sum === result.sum && rd.questionnaireVersion === result.version;
    });
    if (dup) {
      return { success: true, deduplicated: true, result: mapRowToSummary(dup) };
    }
  } catch {
    // non-fatal dedup pre-check
  }

  const interpretation = isEn
    ? 'Synthetic test result (not a medical assessment)'
    : 'Синтетический тестовый результат (не является медицинской оценкой)';

  // Minimal stored payload: NO individual answers persisted (Section 7)
  const minimalRawData = {
    questionnaireVersion: result.version,
    isSynthetic: true,
    sum: result.sum,
    mean: result.mean,
    formattedMean: result.formattedMean,
    itemCount: result.itemCount,
    locale: isEn ? 'en' : 'ru',
  };

  try {
    const created = await prisma.test_results.create({
      data: {
        user_id: userId,
        test_type: TOOL_FSS_TEST_TYPE_SYNTHETIC,
        score: result.mean,
        interpretation,
        raw_data: minimalRawData,
      },
      select: { id: true, score: true, raw_data: true, test_type: true, created_at: true },
    });

    revalidatePath('/[locale]/cabinet', 'page');
    revalidatePath('/[locale]/cabinet/results', 'page');

    return { success: true, result: mapRowToSummary(created) };
  } catch {
    return {
      success: false,
      code: 'SAVE_FAILED',
      error: isEn ? 'Failed to save result. Please try again.' : 'Не удалось сохранить результат. Попробуйте ещё раз.',
    };
  }
}

export async function getToolFssHistory(locale: ToolFssLocale = 'ru'): Promise<
  | { success: true; items: ToolFssSavedSummary[] }
  | { success: false; code: string; error: string }
> {
  const isEn = locale === 'en';
  if (!isToolFssPreviewAllowed()) {
    return { success: false, code: 'PREVIEW_ONLY', error: isEn ? 'Preview only.' : 'Только в Preview.' };
  }
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return { success: false, code: 'UNAUTHORIZED', error: isEn ? 'Unauthorized.' : 'Требуется авторизация.' };
  }

  const rows = await prisma.test_results.findMany({
    where: {
      user_id: userId,
      test_type: TOOL_FSS_TEST_TYPE_SYNTHETIC,
    },
    orderBy: { created_at: 'desc' },
    take: 50,
    select: { id: true, score: true, raw_data: true, test_type: true, created_at: true },
  });

  return { success: true, items: rows.map(mapRowToSummary) };
}

export async function getToolFssResultById(
  resultId: string,
  locale: ToolFssLocale = 'ru'
): Promise<
  | { success: true; item: ToolFssSavedSummary }
  | { success: false; code: string; error: string }
> {
  const isEn = locale === 'en';
  if (!isToolFssPreviewAllowed()) {
    return { success: false, code: 'PREVIEW_ONLY', error: isEn ? 'Preview only.' : 'Только в Preview.' };
  }
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return { success: false, code: 'UNAUTHORIZED', error: isEn ? 'Unauthorized.' : 'Требуется авторизация.' };
  }
  if (!resultId || typeof resultId !== 'string') {
    return { success: false, code: 'INVALID_ID', error: isEn ? 'Invalid result ID.' : 'Некорректный ID результата.' };
  }

  const row = await prisma.test_results.findFirst({
    where: {
      id: resultId,
      user_id: userId,
      test_type: TOOL_FSS_TEST_TYPE_SYNTHETIC,
    },
    select: { id: true, score: true, raw_data: true, test_type: true, created_at: true },
  });

  if (!row) {
    return {
      success: false,
      code: 'FORBIDDEN_OR_NOT_FOUND',
      error: isEn ? 'Result not found or access denied.' : 'Результат не найден или доступ запрещён.',
    };
  }

  return { success: true, item: mapRowToSummary(row) };
}

export async function deleteToolFssResult(
  resultId: string,
  locale: ToolFssLocale = 'ru'
): Promise<{ success: true } | { success: false; code: string; error: string }> {
  const isEn = locale === 'en';
  if (!isToolFssPreviewAllowed()) {
    return { success: false, code: 'PREVIEW_ONLY', error: isEn ? 'Preview only.' : 'Только в Preview.' };
  }
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return { success: false, code: 'UNAUTHORIZED', error: isEn ? 'Unauthorized.' : 'Требуется авторизация.' };
  }
  if (!resultId || typeof resultId !== 'string') {
    return { success: false, code: 'INVALID_ID', error: isEn ? 'Invalid result ID.' : 'Некорректный ID результата.' };
  }

  const deleted = await prisma.test_results.deleteMany({
    where: {
      id: resultId,
      user_id: userId,
      test_type: TOOL_FSS_TEST_TYPE_SYNTHETIC,
    },
  });

  if (deleted.count === 0) {
    return {
      success: false,
      code: 'FORBIDDEN_OR_NOT_FOUND',
      error: isEn ? 'Result not found or access denied.' : 'Результат не найден или доступ запрещён.',
    };
  }

  revalidatePath('/[locale]/cabinet', 'page');
  revalidatePath('/[locale]/cabinet/results', 'page');

  return { success: true };
}

