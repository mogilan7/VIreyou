'use server';

import { revalidatePath } from 'next/cache';
import prisma from '@/lib/prisma';
import { FREE_TOOLS, getToolById } from '@/lib/free-tools/registry';
import { evaluatePublicationGate } from '@/lib/free-tools/publication-gate';
import { evaluateStagingDbIsolation } from '@/lib/free-tools/staging-guard';
import { resolveToolViewer } from '@/lib/free-tools/viewer';
import { scoreTool } from '@/lib/free-tools/scoring';
import type { FreeToolDefinition, SavedToolResultSummary, ToolLocale } from '@/lib/free-tools/types';

/**
 * DEV-TOOLS-004 (004.3 / 004.4) — Real voluntary save / history / delete for free scientific tools.
 * - Re-evaluates Publication Gate strictly on the server.
 * - Requires explicit consent (`consentAccepted === true`) before any DB write.
 * - Recomputes score strictly on the server (never trusts client-supplied scores).
 * - Stores full 004.4 version & provenance metadata without storing individual item answers.
 * - Prevents replay/duplicates via `submissionNonce` + 15s dedup window.
 * - Scopes all reads/deletes strictly by authenticated `user_id` + `test_type` (IDOR protection).
 */

type Fail = { success: false; code: string; error: string };

const SELECT = { id: true, score: true, raw_data: true, test_type: true, created_at: true } as const;

function msg(locale: ToolLocale, ru: string, en: string): string {
  return locale === 'en' ? en : ru;
}

async function authorize(
  toolId: unknown,
  locale: ToolLocale
): Promise<{ ok: true; def: FreeToolDefinition; userId: string; mode: string } | ({ ok: false } & Fail)> {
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
  return { ok: true, def, userId: viewer.userId, mode: gate.mode };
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
  consentAccepted?: boolean;
  submissionNonce?: string;
}): Promise<{ success: true; result: SavedToolResultSummary; deduplicated?: boolean } | Fail> {
  const locale: ToolLocale = input.locale === 'en' ? 'en' : 'ru';

  // Explicit consent is mandatory before any persistence (004.3)
  if (input.consentAccepted !== true) {
    return {
      success: false,
      code: 'CONSENT_REQUIRED',
      error: msg(
        locale,
        'Для сохранения необходимо ваше явное согласие.',
        'Your explicit consent is required before saving.'
      ),
    };
  }

  const auth = await authorize(input.toolId, locale);
  if (!auth.ok) return { success: false, code: auth.code, error: auth.error };
  const { def, userId, mode } = auth;

  // Fail-closed: synthetic persistence outside Owner Beta requires verified isolated staging DB (DEV-INFRA-001)
  if (def.isSynthetic && mode !== 'OWNER_BETA') {
    const stagingCheck = evaluateStagingDbIsolation();
    if (!stagingCheck.safe) {
      return {
        success: false,
        code: stagingCheck.reason,
        error: msg(
          locale,
          'Сохранение тестовых данных заблокировано: не подтверждена изолированная staging-БД.',
          'Test persistence blocked: isolated staging DB is not verified.'
        ),
      };
    }
  }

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

  const cleanNonce =
    typeof input.submissionNonce === 'string' && /^[a-zA-Z0-9_-]{6,64}$/.test(input.submissionNonce)
      ? input.submissionNonce
      : null;

  // Replay & rapid double-submit protection
  try {
    const recent = await prisma.test_results.findMany({
      where: { user_id: userId, test_type: def.testType, created_at: { gte: new Date(Date.now() - 15 * 60_000) } },
      orderBy: { created_at: 'desc' },
      take: 10,
      select: SELECT,
    });
    const nonceDup = cleanNonce
      ? recent.find((r: any) => r.raw_data && typeof r.raw_data === 'object' && r.raw_data.submissionNonce === cleanNonce)
      : undefined;
    if (nonceDup) return { success: true, deduplicated: true, result: mapRow(def, nonceDup as any) };

    const cutoff15s = Date.now() - 15_000;
    const rapidDup = recent.find((r: any) => {
      const ts = r.created_at instanceof Date ? r.created_at.getTime() : new Date(r.created_at).getTime();
      const rd = r.raw_data && typeof r.raw_data === 'object' ? r.raw_data : {};
      return (
        ts >= cutoff15s &&
        rd.questionnaireVersion === def.instrumentVersion &&
        rd.metrics &&
        JSON.stringify(rd.metrics) === JSON.stringify(metricMap)
      );
    });
    if (rapidDup) return { success: true, deduplicated: true, result: mapRow(def, rapidDup as any) };
  } catch {
    // non-fatal dedup pre-check
  }

  const rawData = {
    toolId: def.toolId,
    questionnaireVersion: def.instrumentVersion,
    languageVersion: def.adaptations[locale].languageVersion,
    recallPeriod: def.adaptations[locale].recallPeriod,
    scoringAlgorithmVersion: 'deterministic-v1',
    interpretationVersion: def.interpretation.contractVersion || 'none',
    locale,
    isSynthetic: def.isSynthetic,
    isOwnerBeta: mode === 'OWNER_BETA',
    itemCount: result.itemCount,
    metrics: metricMap,
    consentAcceptedAt: new Date().toISOString(),
    ...(cleanNonce ? { submissionNonce: cleanNonce } : {}),
  };

  try {
    const created = await prisma.test_results.create({
      data: {
        user_id: userId,
        test_type: def.testType,
        score: primary.value,
        interpretation: def.isSynthetic
          ? msg(locale, 'Демонстрационный тестовый результат (не медицинская оценка)', 'Demonstration test result (not a medical assessment)')
          : msg(locale, 'Результат самооценки', 'Self-report result'),
        raw_data: rawData,
      },
      select: SELECT,
    });
    revalidatePath('/[locale]/cabinet/results', 'page');
    revalidatePath('/[locale]/cabinet/dynamics', 'page');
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
  revalidatePath('/[locale]/cabinet/dynamics', 'page');
  return { success: true };
}

/** Loads all saved tool measurements for the authenticated user's Cabinet Dynamics view (004.5). */
export async function getCabinetDynamicsData(locale: ToolLocale): Promise<{
  userId: string | null;
  groups: Array<{ def: FreeToolDefinition; items: SavedToolResultSummary[] }>;
}> {
  const viewer = await resolveToolViewer();
  if (!viewer.userId) return { userId: null, groups: [] };

  const visibleDefs = FREE_TOOLS.filter(
    (def) => evaluatePublicationGate({ def, locale, userId: viewer.userId, role: viewer.role }).allowed
  );
  if (visibleDefs.length === 0) return { userId: viewer.userId, groups: [] };

  const testTypes = Array.from(new Set(visibleDefs.map((d) => d.testType)));
  const rows = await prisma.test_results.findMany({
    where: { user_id: viewer.userId, test_type: { in: testTypes } },
    orderBy: { created_at: 'desc' },
    take: 100,
    select: SELECT,
  });

  const groups: Array<{ def: FreeToolDefinition; items: SavedToolResultSummary[] }> = [];
  for (const def of visibleDefs) {
    const matching = rows.filter((r: any) => {
      if (r.test_type !== def.testType) return false;
      const rd = r.raw_data && typeof r.raw_data === 'object' ? r.raw_data : {};
      // Keep distinct tools sharing synthetic bucket separate by toolId when recorded
      return !rd.toolId || rd.toolId === def.toolId;
    });
    if (matching.length > 0) {
      groups.push({ def, items: matching.map((r: any) => mapRow(def, r)) });
    }
  }
  return { userId: viewer.userId, groups };
}
