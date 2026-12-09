import type { HistorySeries } from './history';
import { formatToolNumber, type AnswerProfile } from './summary';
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
        ? 'Клиническая интерпретация отключена (демонстрационный опросник)'
        : 'Clinical interpretation disabled (demonstration questionnaire)',
      explanation: ru
        ? 'Это авторский невалидированный демонстрационный опросник. Клинические пороги, диагнозы и категории риска не применяются.'
        : 'This is an unvalidated author demonstration questionnaire. Clinical thresholds, diagnoses, and risk categories are not applied.',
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

  if (bands.length === 0 && def.interpretation.baseSummary) {
    const sumMetric = result.metrics.find((x) => x.key === 'sum') || result.metrics[0];
    const meanMetric = result.metrics.find((x) => x.key === 'mean');
    const sDisplay = sumMetric ? formatToolNumber(sumMetric.value, 0, locale) : '';
    const mDisplay = meanMetric ? formatToolNumber(meanMetric.value, 2, locale) : '';
    const summary = def.interpretation.baseSummary[locale]
      .replace(/\[S\]/g, sDisplay)
      .replace(/\[M\]/g, mDisplay);

    return {
      approved: true,
      contractVersion: def.interpretation.contractVersion || def.instrumentVersion,
      bandId: 'descriptive',
      label: ru ? 'Научно обоснованная интерпретация' : 'Science-based interpretation',
      summary,
    };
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
  recallPeriod: string;
  completenessLabel: string;
  authors: string;
  licenseReference: string;
  metrics: Array<{ label: string; display: string; range: string }>;
  answerProfile: AnswerProfile | null;
  interpretation: ResolvedInterpretation;
  nextSteps: ResolvedNextSteps;
  doctorQuestions: string[];
  limitations: string[];
  delta: SeriesDeltaSummary | null;
  historyPoints: Array<{ dateLabel: string; valueDisplay: string }>;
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
  answerProfile?: AnswerProfile | null;
  includePersonalConsent: boolean;
  participantLabel?: string;
  userObservations?: string;
  generatedAtIso?: string;
}): DoctorReportModel {
  const { def, result, locale, series, isDemoHistory, includePersonalConsent } = params;
  const ru = locale === 'ru';
  const ad = def.adaptations[locale];
  const primaryDef = def.scoring.metrics.find((m) => m.primary) || def.scoring.metrics[0];

  // Never include fictional/demo historical measurements in a personal Doctor Report.
  const realSeries = isDemoHistory ? undefined : series;
  const delta = computeAbsoluteDelta(realSeries, primaryDef.key, primaryDef.decimals, locale);

  const cleanLabel = includePersonalConsent ? (params.participantLabel || '').trim().slice(0, 120) || null : null;
  const cleanObs = includePersonalConsent ? (params.userObservations || '').trim().slice(0, 1500) || null : null;

  const answeredCount = params.answerProfile?.answeredCount ?? result.itemCount;
  const completenessLabel = ru
    ? `${answeredCount} из ${def.itemCount} вопросов (100%)`
    : `${answeredCount} of ${def.itemCount} questions (100%)`;

  const doctorQuestions = ru
    ? [
        'Как давно появились эти ощущения и меняются ли они в течение недели?',
        'Какие проявления (утренняя усталость, спад днём, снижение концентрации) мешают больше всего?',
        'Помогает ли отдых или сон чувствовать себя более бодро?',
        'Какие факторы образа жизни или нагрузки совпадают с периодами упадка сил?',
      ]
    : [
        'How long have these feelings been present and do they vary across the week?',
        'Which aspects (morning tiredness, midday slump, reduced focus) affect you most?',
        'Does rest or sleep help you feel more refreshed?',
        'Which lifestyle or workload factors coincide with low-energy periods?',
      ];

  return {
    generatedAtIso: params.generatedAtIso || new Date().toISOString(),
    locale,
    toolTitle: ad.title,
    toolId: def.toolId,
    isSynthetic: def.isSynthetic,
    syntheticWarning: def.isSynthetic
      ? ru
        ? 'НЕВАЛИДИРОВАННЫЙ ДЕМОНСТРАЦИОННЫЙ ОПРОСНИК. Не является медицинским тестом и не используется для постановки диагноза или назначения лечения.'
        : 'UNVALIDATED DEMONSTRATION QUESTIONNAIRE. Not a medical test; must not be used for diagnosis or treatment.'
      : null,
    instrumentVersion: def.instrumentVersion,
    languageVersion: ad.languageVersion,
    recallPeriod: ad.recallPeriod,
    completenessLabel,
    authors: ad.authors,
    licenseReference: ad.licenseReference,
    metrics: result.metrics.map((m) => {
      const mDef = def.scoring.metrics.find((x) => x.key === m.key);
      const dec = mDef?.decimals ?? 0;
      return {
        label: mDef ? mDef.label[locale] : m.key,
        display: formatToolNumber(m.value, dec, locale),
        range: `${m.min}–${m.max}`,
      };
    }),
    answerProfile: params.answerProfile ?? null,
    interpretation: resolveScientificInterpretation(def, result, locale),
    nextSteps: resolveNextSteps(def, locale),
    doctorQuestions,
    limitations: ad.limitations,
    delta,
    historyPoints: (realSeries?.points || []).map((p) => ({
      dateLabel: new Date(p.createdAt).toLocaleDateString(ru ? 'ru-RU' : 'en-US'),
      valueDisplay:
        typeof p.values[primaryDef.key] === 'number'
          ? p.values[primaryDef.key].toFixed(primaryDef.decimals)
          : '—',
    })),
    participantLabel: cleanLabel,
    userObservations: cleanObs,
    generalDisclaimer: ru
      ? 'Отчёт сформирован локально в браузере бесплатно и без регистрации. Результаты не являются медицинским диагнозом и не заменяют консультацию врача.'
      : 'Generated locally in your browser free of charge without registration. Results are not a medical diagnosis and do not replace a doctor consultation.',
  };
}

