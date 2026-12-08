import type { HistorySeries } from './history';
import type { FreeToolDefinition, ToolLocale, ToolScoreResult } from './types';

/**
 * DEV-TOOLS-002 — Scientific control, absolute delta calculation, and Doctor Report model.
 * - NEVER uses LLM.
 * - NEVER applies clinical thresholds or categories to synthetic or unapproved tools.
 * - NEVER compares incompatible instrument versions or language adaptations.
 */

export type ResolvedInterpretation =
  | {
      approved: true;
      contractVersion: string;
      bandId: string;
      label: string;
      summary: string;
    }
  | {
      approved: false;
      reason: 'SYNTHETIC_TOOL' | 'UNAPPROVED_INTERPRETATION';
      headline: string;
      explanation: string;
    };

export function resolveScientificInterpretation(
  def: FreeToolDefinition,
  result: ToolScoreResult,
  locale: ToolLocale
): ResolvedInterpretation {
  const ru = locale === 'ru';
  if (def.isSynthetic) {
    return {
      approved: false,
      reason: 'SYNTHETIC_TOOL',
      headline: ru
        ? 'Клиническая интерпретация отключена (синтетический тест)'
        : 'Clinical interpretation disabled (synthetic test)',
      explanation: ru
        ? 'Утверждения являются синтетическими. Пороговые значения и клинические категории FSS-9 намеренно не применяются до завершения научного и лицензионного согласования (TOOL-FSS.02).'
        : 'Statements are synthetic. FSS-9 thresholds and clinical categories are intentionally not applied until scientific and licensing approval is completed (TOOL-FSS.02).',
    };
  }

  if (def.interpretation.policy !== 'approved' || def.interpretation.approvalStatus !== 'APPROVED') {
    return {
      approved: false,
      reason: 'UNAPPROVED_INTERPRETATION',
      headline: ru ? 'Интерпретация ожидает научного утверждения' : 'Interpretation pending scientific approval',
      explanation: ru
        ? 'Количественный результат рассчитан детерминированно, однако клиническая интерпретация для данной версии методики ещё не утверждена.'
        : 'The quantitative score is computed deterministically, while clinical interpretation for this version is not yet approved.',
    };
  }

  const bands = def.interpretation.bands || [];
  for (const b of bands) {
    const m = result.metrics.find((x) => x.key === b.metricKey);
    if (m && m.value >= b.min && m.value <= b.max) {
      return {
        approved: true,
        contractVersion: def.interpretation.contractVersion || def.instrumentVersion,
        bandId: b.id,
        label: b.label[locale],
        summary: b.summary[locale],
      };
    }
  }

  return {
    approved: false,
    reason: 'UNAPPROVED_INTERPRETATION',
    headline: ru ? 'Диапазон интерпретации не определён' : 'Interpretation range not matched',
    explanation: ru
      ? 'Для полученного значения не найдено утверждённого диапазона в научном контракте.'
      : 'No approved band matched this value in the scientific contract.',
  };
}

export interface ResolvedNextSteps {
  approved: boolean;
  retestIntervalDays: number | null;
  items: Array<{ id: string; audience: 'user' | 'doctor'; text: string }>;
  note: string;
}

export function resolveNextSteps(def: FreeToolDefinition, locale: ToolLocale): ResolvedNextSteps {
  const ru = locale === 'ru';
  if (def.isSynthetic || !def.nextSteps || def.nextSteps.approvalStatus !== 'APPROVED') {
    return {
      approved: false,
      retestIntervalDays: null,
      items: [],
      note: ru
        ? 'Клинические рекомендации и интервалы повторного прохождения не выводятся для синтетических или неутверждённых методик. Обсудите реальное самочувствие с врачом.'
        : 'Clinical recommendations and retest intervals are not shown for synthetic or unapproved instruments. Discuss your actual wellbeing with a doctor.',
    };
  }
  return {
    approved: true,
    retestIntervalDays: def.nextSteps.retestIntervalDays ?? null,
    items: def.nextSteps.items.map((it) => ({ id: it.id, audience: it.audience, text: it.text[locale] })),
    note:
      def.nextSteps.retestIntervalDays != null
        ? ru
          ? `Рекомендуемый интервал повторного измерения по научному контракту: через ${def.nextSteps.retestIntervalDays} дн.`
          : `Recommended retest interval per scientific contract: every ${def.nextSteps.retestIntervalDays} days.`
        : ru
          ? 'Интервал повторного измерения определяется врачом.'
          : 'Retest interval is determined by your doctor.',
  };
}

export interface SeriesDeltaSummary {
  seriesKey: string;
  instrumentVersion: string;
  languageVersion: string;
  pointCount: number;
  latestValue: number;
  previousValue: number | null;
  firstValue: number;
  deltaFromPrevious: number | null;
  deltaFromFirst: number | null;
  disclaimer: string;
}

/**
 * Computes strictly intra-series absolute changes (never across different versions or languages).
 */
export function computeAbsoluteDelta(
  series: HistorySeries | undefined,
  metricKey: string,
  decimals: number,
  locale: ToolLocale
): SeriesDeltaSummary | null {
  if (!series || series.points.length === 0) return null;
  const pts = series.points.filter((p) => typeof p.values[metricKey] === 'number');
  if (pts.length === 0) return null;

  const latest = pts[pts.length - 1].values[metricKey];
  const prev = pts.length >= 2 ? pts[pts.length - 2].values[metricKey] : null;
  const first = pts[0].values[metricKey];
  const round = (v: number) => Number(v.toFixed(decimals));

  return {
    seriesKey: series.key,
    instrumentVersion: series.instrumentVersion,
    languageVersion: series.languageVersion,
    pointCount: pts.length,
    latestValue: round(latest),
    previousValue: prev !== null ? round(prev) : null,
    firstValue: round(first),
    deltaFromPrevious: prev !== null ? round(latest - prev) : null,
    deltaFromFirst: pts.length >= 2 ? round(latest - first) : null,
    disclaimer:
      locale === 'ru'
        ? 'Показано абсолютное изменение строго внутри одной версии методики и языковой адаптации. Изменение балла само по себе не является клинической оценкой улучшения или ухудшения.'
        : 'Absolute change is shown strictly within the same instrument and language version. Score change alone is not a clinical assessment of improvement or deterioration.',
  };
}

export interface DoctorReportModel {
  generatedAtIso: string;
  locale: ToolLocale;
  toolTitle: string;
  toolId: string;
  isSynthetic: boolean;
  syntheticWarning: string | null;
  instrumentVersion: string;
  languageVersion: string;
  authors: string;
  licenseReference: string;
  metrics: Array<{ label: string; display: string; range: string }>;
  interpretation: ResolvedInterpretation;
  nextSteps: ResolvedNextSteps;
  limitations: string[];
  delta: SeriesDeltaSummary | null;
  historyPoints: Array<{ dateLabel: string; valueDisplay: string }>;
  isDemoHistory: boolean;
  participantLabel: string | null;
  userObservations: string | null;
  generalDisclaimer: string;
}

export function buildDoctorReportModel(params: {
  def: FreeToolDefinition;
  result: ToolScoreResult;
  locale: ToolLocale;
  series: HistorySeries | undefined;
  isDemoHistory: boolean;
  includePersonalConsent: boolean;
  participantLabel?: string;
  userObservations?: string;
  generatedAtIso?: string;
}): DoctorReportModel {
  const { def, result, locale, series, isDemoHistory, includePersonalConsent } = params;
  const ru = locale === 'ru';
  const ad = def.adaptations[locale];
  const primaryDef = def.scoring.metrics.find((m) => m.primary) || def.scoring.metrics[0];
  const delta = computeAbsoluteDelta(series, primaryDef.key, primaryDef.decimals, locale);

  const cleanLabel = includePersonalConsent ? (params.participantLabel || '').trim().slice(0, 120) || null : null;
  const cleanObs = includePersonalConsent ? (params.userObservations || '').trim().slice(0, 1500) || null : null;

  return {
    generatedAtIso: params.generatedAtIso || new Date().toISOString(),
    locale,
    toolTitle: ad.title,
    toolId: def.toolId,
    isSynthetic: def.isSynthetic,
    syntheticWarning: def.isSynthetic
      ? ru
        ? 'ДЕМОНСТРАЦИОННЫЙ ОТЧЁТ (СИНТЕТИЧЕСКИЙ ТЕСТ). Не является официальной шкалой FSS-9 и не используется для постановки диагноза или лечения.'
        : 'DEMONSTRATION REPORT (SYNTHETIC TEST). Not the official FSS-9 scale; must not be used for diagnosis or treatment.'
      : null,
    instrumentVersion: def.instrumentVersion,
    languageVersion: ad.languageVersion,
    authors: ad.authors,
    licenseReference: ad.licenseReference,
    metrics: result.metrics.map((m) => {
      const mDef = def.scoring.metrics.find((x) => x.key === m.key);
      return {
        label: mDef ? mDef.label[locale] : m.key,
        display: m.display,
        range: `${m.min}–${m.max}`,
      };
    }),
    interpretation: resolveScientificInterpretation(def, result, locale),
    nextSteps: resolveNextSteps(def, locale),
    limitations: ad.limitations,
    delta,
    historyPoints: (series?.points || []).map((p) => ({
      dateLabel: new Date(p.createdAt).toLocaleDateString(ru ? 'ru-RU' : 'en-US'),
      valueDisplay:
        typeof p.values[primaryDef.key] === 'number'
          ? p.values[primaryDef.key].toFixed(primaryDef.decimals)
          : '—',
    })),
    isDemoHistory,
    participantLabel: cleanLabel,
    userObservations: cleanObs,
    generalDisclaimer: ru
      ? 'Отчёт сформирован локально в браузере бесплатно и без регистрации. Результаты не являются медицинским диагнозом и не заменяют консультацию врача.'
      : 'Generated locally in your browser free of charge without registration. Results are not a medical diagnosis and do not replace a doctor consultation.',
  };
}

