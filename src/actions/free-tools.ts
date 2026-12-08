'use server';

import { revalidatePath } from 'next/cache';
import prisma from '@/lib/prisma';
import { getToolById } from '@/lib/free-tools/registry';
import { evaluatePublicationGate } from '@/lib/free-tools/publication-gate';
import { resolveToolViewer } from '@/lib/free-tools/viewer';
import { scoreTool } from '@/lib/free-tools/scoring';
import type { FreeToolDefinition, SavedToolResultSummary, ToolLocale } from '@/lib/free-tools/types';

/**
 * DEV-TOOLS-001 — Generic voluntary save / history / delete for free scientific tools.
 * - Every action re-evaluates the Publication Gate on the server (hiding UI is not protection).
 * - Score is ALWAYS recomputed on the server; client-supplied scores are not accepted at all.
 * - Only aggregate metrics are stored, never individual answers (data minimization).
 * - Rows are scoped by user_id AND the tool's own test_type (IDOR + version isolation).
 */

type Fail = { success: false; code: string; error: string };

const SELECT = { id: true, score: true, raw_data: true, test_type: true, created_at: true } as const;

function msg(locale: ToolLocale, ru: string, en: string): string {
  return locale === 'en' ? en : ru;
}

async function authorize(
  toolId: unknown,
  locale: ToolLocale
): Promise<{ ok: true; def: FreeToolDefinition; userId: string } | ({ ok: false } & Fail)> {
  const def = typeof toolId === 'string' ? getToolById(toolId) : null;
  const viewer = await resolveToolViewer();
  const gate = evaluatePublicationGate({ def, locale, userId: viewer.userId, role: viewer.role });

  if (!def || !gate.allowed) {
    return {
      ok: false,
      success: false,
      code: gate.reasons[0] || 'DENIED',
      error: msg(locale, 'Инструмент недоступен.', 'This tool is not available.'),
    };
  }
  if (!viewer.userId) {
    return {
      ok: false,
      success: false,
      code: 'UNAUTHORIZED',
      error: msg(locale, 'Войдите, чтобы сохранять результаты (бесплатно).', 'Sign in to save results (free).'),
    };
  }
  if (!gate.canPersist) {
    return {
      ok: false,
      success: false,
      code: 'PERSISTENCE_DISABLED',
      error: msg(locale, 'Сохранение для этого режима отключено.', 'Saving is disabled for this mode.'),
    };
  }
  return { ok: true, def, userId: viewer.userId };
}

function mapRow(
  def: FreeToolDefinition,
  row: { id: string; score: any; raw_data: any; test_type: string; created_at: Date }
): SavedToolResultSummary {
  const rd = row.raw_data && typeof row.raw_data === 'object' ? row.raw_data : {};
  let metrics: SavedToolResultSummary['metrics'] = [];
  if (rd.metrics && typeof rd.metrics === 'object') {
    metrics = def.scoring.metrics
      .filter((m) => typeof rd.metrics[m.key] === 'number')
      .map((m) => ({ key: m.key, value: rd.metrics[m.key], display: rd.metrics[m.key].toFixed(m.decimals) }));
  } else {
    // legacy TOOL-FSS rows (sum + mean)
    if (typeof rd.sum === 'number') metrics.push({ key: 'sum', value: rd.sum, display: String(rd.sum) });
    if (typeof rd.mean === 'number') metrics.push({ key: 'mean', value: rd.mean, display: rd.mean.toFixed(2) });
  }
  const locale: ToolLocale = rd.locale === 'en' ? 'en' : 'ru';
  return {
    id: row.id,
    toolId: def.toolId,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    instrumentVersion: typeof rd.questionnaireVersion === 'string' ? rd.questionnaireVersion : def.instrumentVersion,
    languageVersion:
      typeof rd.languageVersion === 'string' ? rd.languageVersion : def.adaptations[locale].languageVersion,
    locale,
    isSynthetic: def.isSynthetic,
    metrics,
  };
}

export async function saveFreeToolResult(input: {
  toolId: unknown;
  answers: unknown;
  locale?: ToolLocale;
}): Promise<{ success: true; result: SavedToolResultSummary; deduplicated?: boolean } | Fail> {
  const locale: ToolLocale = input.locale === 'en' ? 'en' : 'ru';
  const auth = await authorize(input.toolId, locale);
  if (!auth.ok) return { success: false, code: auth.code, error: auth.error };
  const { def, userId } = auth;

  const calc = scoreTool(def, input.answers);
  if (!calc.ok) {
    return {
      success: false,
      code: calc.errorCode,
      error: msg(
        locale,
        `Ответьте на все ${def.itemCount} утверждений допустимыми значениями.`,
        `Please answer all ${def.itemCount} statements with valid values.`
      ),
    };
  }
  const { result } = calc;
  const primary = result.metrics.find((m) => m.primary) || result.metrics[0];
  const metricMap: Record<string, number> = {};
  for (const m of result.metrics) metricMap[m.key] = m.value;

  try {
    const recent = await prisma.test_results.findMany({
      where: { user_id: userId, test_type: def.testType, created_at: { gte: new Date(Date.now() - 15_000) } },
      orderBy: { created_at: 'desc' },
      take: 3,
      select: SELECT,
    });
    const dup = recent.find((r: any) => {
      const rd = r.raw_data && typeof r.raw_data === 'object' ? r.raw_data : {};
      return (
        rd.questionnaireVersion === def.instrumentVersion &&
        rd.metrics &&
        JSON.stringify(rd.metrics) === JSON.stringify(metricMap)
      );
    });
    if (dup) return { success: true, deduplicated: true, result: mapRow(def, dup as any) };
  } catch {
    // non-fatal dedup pre-check
  }

  const rawData = {
    toolId: def.toolId,
    questionnaireVersion: def.instrumentVersion,
    languageVersion: def.adaptations[locale].languageVersion,
    locale,
    isSynthetic: def.isSynthetic,
    itemCount: result.itemCount,
    metrics: metricMap,
  };

  try {
    const created = await prisma.test_results.create({
      data: {
        user_id: userId,
        test_type: def.testType,
        score: primary.value,
        interpretation: def.isSynthetic
          ? msg(locale, 'Синтетический тестовый результат (не медицинская оценка)', 'Synthetic test result (not a medical assessment)')
          : msg(locale, 'Результат самооценки', 'Self-report result'),
        raw_data: rawData,
      },
      select: SELECT,
    });
    revalidatePath('/[locale]/cabinet/results', 'page');
    return { success: true, result: mapRow(def, created as any) };
  } catch {
    return { success: false, code: 'SAVE_FAILED', error: msg(locale, 'Не удалось сохранить результат.', 'Could not save the result.') };
  }
}

export async function getFreeToolHistory(
  toolId: unknown,
  locale: ToolLocale = 'ru'
): Promise<{ success: true; items: SavedToolResultSummary[] } | Fail> {
  const auth = await authorize(toolId, locale);
  if (!auth.ok) return { success: false, code: auth.code, error: auth.error };
  const rows = await prisma.test_results.findMany({
    where: { user_id: auth.userId, test_type: auth.def.testType },
    orderBy: { created_at: 'desc' },
    take: 50,
    select: SELECT,
  });
  return { success: true, items: rows.map((r: any) => mapRow(auth.def, r)) };
}

export async function deleteFreeToolResult(
  toolId: unknown,
  resultId: unknown,
  locale: ToolLocale = 'ru'
): Promise<{ success: true } | Fail> {
  const auth = await authorize(toolId, locale);
  if (!auth.ok) return { success: false, code: auth.code, error: auth.error };
  if (!resultId || typeof resultId !== 'string') {
    return { success: false, code: 'INVALID_ID', error: msg(locale, 'Некорректный ID.', 'Invalid ID.') };
  }
  const deleted = await prisma.test_results.deleteMany({
    where: { id: resultId, user_id: auth.userId, test_type: auth.def.testType },
  });
  if (deleted.count === 0) {
    return {
      success: false,
      code: 'FORBIDDEN_OR_NOT_FOUND',
      error: msg(locale, 'Результат не найден или доступ запрещён.', 'Result not found or access denied.'),
    };
  }
  revalidatePath('/[locale]/cabinet/results', 'page');
  return { success: true };
}

