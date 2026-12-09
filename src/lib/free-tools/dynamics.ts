import type { HistorySeries } from './history';
import { formatToolNumber } from './summary';
import type { FreeToolDefinition, MetricDefinition, ScoreDirection, ToolLocale } from './types';

export const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export type DynamicsTone = 'favorable' | 'unfavorable' | 'neutral';
export type DynamicsScenario = 'empty' | 'single' | 'decreased' | 'increased' | 'unchanged';

export interface SeriesComparabilityResult {
  comparable: boolean;
  code: 'COMPARABLE' | 'NOT_COMPARABLE';
  message: string | null;
}

export function checkSeriesComparability(
  a: Pick<HistorySeries, 'toolId' | 'instrumentVersion' | 'languageVersion'>,
  b: Pick<HistorySeries, 'toolId' | 'instrumentVersion' | 'languageVersion'>,
  locale: ToolLocale
): SeriesComparabilityResult {
  const comparable =
    a.toolId === b.toolId &&
    a.instrumentVersion === b.instrumentVersion &&
    a.languageVersion === b.languageVersion;
  if (comparable) {
    return { comparable: true, code: 'COMPARABLE', message: null };
  }
  return {
    comparable: false,
    code: 'NOT_COMPARABLE',
    message:
      locale === 'ru'
        ? 'Версия, язык или способ заполнения отличаются. Прямое сравнение не выполняется.'
        : 'The version, language or administration mode differs. A direct comparison is not made.',
  };
}

export interface DynamicsChartPoint {
  id: string;
  createdAt: string;
  timestamp: number;
  value: number;
  displayValue: string;
  secondaryValue: number | null;
  secondaryDisplay: string | null;
  axisLabel: string;
  fullDateTimeLabel: string;
}

export interface SeriesDynamicsAnalysis {
  seriesKey: string;
  instrumentVersion: string;
  languageVersion: string;
  scenario: DynamicsScenario;
  isMixed: boolean;
  tone: DynamicsTone;
  direction: ScoreDirection;
  pointCount: number;
  hasSameDayPoints: boolean;
  isShortInterval: boolean;
  primaryMetric: MetricDefinition;
  secondaryMetric: MetricDefinition | null;
  axisHighLabel: string;
  axisLowLabel: string;
  firstValue: number | null;
  firstDisplay: string | null;
  previousValue: number | null;
  previousDisplay: string | null;
  latestValue: number | null;
  latestDisplay: string | null;
  deltaFromPrevious: number | null;
  deltaFromPreviousDisplay: string | null;
  deltaFromFirst: number | null;
  deltaFromFirstDisplay: string | null;
  badgeLabel: string;
  headline: string;
  narrative: string;
  mixedNote: string | null;
  shortIntervalNote: string | null;
  disclaimer: string;
  points: DynamicsChartPoint[];
  xDomain: [number, number];
}

export function getScoreDirection(def: FreeToolDefinition): ScoreDirection {
  return def.scoring.scoreDirection ?? 'neutral';
}

function getDateKey(ts: number, timeZone?: string): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return 'invalid';
  return d.toLocaleDateString('en-CA', timeZone ? { timeZone } : undefined);
}

export function formatChartPointLabels(
  ts: number,
  hasSameDayPoints: boolean,
  spansMultipleYears: boolean,
  locale: ToolLocale,
  timeZone?: string
): { axisLabel: string; fullDateTimeLabel: string } {
  const d = new Date(ts);
  const loc = locale === 'ru' ? 'ru-RU' : 'en-US';
  const tzOpt = timeZone ? { timeZone } : {};

  const fullDateTimeLabel = d.toLocaleString(loc, {
    ...tzOpt,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  if (hasSameDayPoints) {
    const axisLabel = d.toLocaleString(loc, {
      ...tzOpt,
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    return { axisLabel, fullDateTimeLabel };
  }

  const axisLabel = d.toLocaleDateString(loc, {
    ...tzOpt,
    day: '2-digit',
    month: '2-digit',
    ...(spansMultipleYears ? { year: '2-digit' } : {}),
  });
  return { axisLabel, fullDateTimeLabel };
}

function resolveTone(change: number, direction: ScoreDirection): DynamicsTone {
  if (change === 0 || direction === 'neutral') return 'neutral';
  if (direction === 'lower_is_better') return change < 0 ? 'favorable' : 'unfavorable';
  return change > 0 ? 'favorable' : 'unfavorable';
}

function isFatigueTool(def: FreeToolDefinition): boolean {
  return def.category === 'energy-fatigue';
}

export function formatSignedDelta(
  value: number | null,
  decimals: number,
  locale: ToolLocale
): string | null {
  if (value === null) return null;
  if (value === 0) return '0';
  const formatted = formatToolNumber(Math.abs(value), decimals, locale);
  return value > 0 ? `+${formatted}` : `−${formatted}`;
}

export function analyzeSeriesDynamics(
  def: FreeToolDefinition,
  series: HistorySeries | undefined,
  locale: ToolLocale,
  options?: { timeZone?: string }
): SeriesDynamicsAnalysis {
  const ru = locale === 'ru';
  const primaryMetric = def.scoring.metrics.find((m) => m.primary) || def.scoring.metrics[0];
  const secondaryMetric = def.scoring.metrics.find((m) => !m.primary && m.key !== primaryMetric.key) ?? null;
  const direction = getScoreDirection(def);
  const timeZone = options?.timeZone;

  const axisHighLabel =
    def.scoring.scaleAxisLabels?.high[locale] ??
    (ru ? 'Более высокое значение' : 'Higher score');
  const axisLowLabel =
    def.scoring.scaleAxisLabels?.low[locale] ??
    (ru ? 'Более низкое значение' : 'Lower score');

  // TOOL-FSS.03-v1.0 §6 COMMON
  const disclaimer = ru
    ? 'Изменение балла само по себе не доказывает клинически значимого улучшения или ухудшения здоровья.'
    : 'A change in score does not, by itself, establish clinically meaningful improvement or deterioration in health.';

  const rawPoints = (series?.points ?? [])
    .filter((p) => typeof p.values[primaryMetric.key] === 'number')
    .map((p) => ({
      ...p,
      ts: new Date(p.createdAt).getTime(),
    }))
    .filter((p) => !Number.isNaN(p.ts))
    .sort((a, b) => a.ts - b.ts);

  const dateKeys = rawPoints.map((p) => getDateKey(p.ts, timeZone));
  const hasSameDayPoints = new Set(dateKeys).size < dateKeys.length;
  const years = new Set(
    rawPoints.map((p) =>
      new Date(p.ts).toLocaleDateString('en-CA', { ...(timeZone ? { timeZone } : {}), year: 'numeric' })
    )
  );
  const spansMultipleYears = years.size > 1;

  const points: DynamicsChartPoint[] = rawPoints.map((p) => {
    const val = Number(p.values[primaryMetric.key].toFixed(primaryMetric.decimals));
    const secRaw = secondaryMetric ? p.values[secondaryMetric.key] : undefined;
    const secVal =
      secondaryMetric && typeof secRaw === 'number'
        ? Number(secRaw.toFixed(secondaryMetric.decimals))
        : null;
    const { axisLabel, fullDateTimeLabel } = formatChartPointLabels(
      p.ts,
      hasSameDayPoints,
      spansMultipleYears,
      locale,
      timeZone
    );
    return {
      id: p.id,
      createdAt: p.createdAt,
      timestamp: p.ts,
      value: val,
      displayValue: formatToolNumber(val, primaryMetric.decimals, locale),
      secondaryValue: secVal,
      secondaryDisplay:
        secondaryMetric && secVal !== null
          ? formatToolNumber(secVal, secondaryMetric.decimals, locale)
          : null,
      axisLabel,
      fullDateTimeLabel,
    };
  });

  let xDomain: [number, number] = [0, 1];
  if (points.length === 1) {
    const ts = points[0].timestamp;
    xDomain = [ts - 12 * 3600 * 1000, ts + 12 * 3600 * 1000];
  } else if (points.length >= 2) {
    const minTs = points[0].timestamp;
    const maxTs = points[points.length - 1].timestamp;
    if (minTs === maxTs) {
      xDomain = [minTs - 3600 * 1000, maxTs + 3600 * 1000];
    } else {
      const pad = Math.max(Math.round((maxTs - minTs) * 0.06), 60 * 1000);
      xDomain = [minTs - pad, maxTs + pad];
    }
  }

  if (points.length === 0) {
    return {
      seriesKey: series?.key ?? `${def.toolId}|${def.instrumentVersion}|${def.adaptations[locale].languageVersion}`,
      instrumentVersion: series?.instrumentVersion ?? def.instrumentVersion,
      languageVersion: series?.languageVersion ?? def.adaptations[locale].languageVersion,
      scenario: 'empty',
      isMixed: false,
      tone: 'neutral',
      direction,
      pointCount: 0,
      hasSameDayPoints: false,
      isShortInterval: false,
      primaryMetric,
      secondaryMetric,
      axisHighLabel,
      axisLowLabel,
      firstValue: null,
      firstDisplay: null,
      previousValue: null,
      previousDisplay: null,
      latestValue: null,
      latestDisplay: null,
      deltaFromPrevious: null,
      deltaFromPreviousDisplay: null,
      deltaFromFirst: null,
      deltaFromFirstDisplay: null,
      badgeLabel: ru ? 'Нет данных' : 'No data',
      headline: ru ? 'Пока нет сохранённых измерений' : 'No saved measurements yet',
      narrative: ru
        ? 'Сохраните результат после прохождения опросника, чтобы видеть динамику.'
        : 'Save a result after completing the questionnaire to track changes over time.',
      mixedNote: null,
      shortIntervalNote: null,
      disclaimer,
      points: [],
      xDomain,
    };
  }

  if (points.length === 1) {
    const first = points[0];
    return {
      seriesKey: series?.key ?? `${def.toolId}|${def.instrumentVersion}|${def.adaptations[locale].languageVersion}`,
      instrumentVersion: series?.instrumentVersion ?? def.instrumentVersion,
      languageVersion: series?.languageVersion ?? def.adaptations[locale].languageVersion,
      scenario: 'single',
      isMixed: false,
      tone: 'neutral',
      direction,
      pointCount: 1,
      hasSameDayPoints: false,
      isShortInterval: false,
      primaryMetric,
      secondaryMetric,
      axisHighLabel,
      axisLowLabel,
      firstValue: first.value,
      firstDisplay: first.displayValue,
      previousValue: null,
      previousDisplay: null,
      latestValue: first.value,
      latestDisplay: first.displayValue,
      deltaFromPrevious: null,
      deltaFromPreviousDisplay: null,
      deltaFromFirst: null,
      deltaFromFirstDisplay: null,
      badgeLabel: ru ? 'Первая оценка' : 'First assessment',
      headline: ru ? 'Зафиксировано первое измерение' : 'First measurement recorded',
      // TOOL-FSS.03-v1.0 §6 FIRST
      narrative: ru
        ? 'Это ваша первая оценка. Она может стать отправной точкой для дальнейших наблюдений.'
        : 'This is your first assessment. It can serve as a starting point for future observations.',
      mixedNote: null,
      shortIntervalNote: null,
      disclaimer,
      points,
      xDomain,
    };
  }

  const first = points[0];
  const prev = points[points.length - 2];
  const latest = points[points.length - 1];
  const deltaFromPrevious = Number((latest.value - prev.value).toFixed(primaryMetric.decimals));
  const deltaFromFirst = Number((latest.value - first.value).toFixed(primaryMetric.decimals));
  const isShortInterval = latest.timestamp - prev.timestamp < SEVEN_DAYS_MS;

  // TOOL-FSS.03-v1.0 §6 SHORT_INTERVAL
  const shortIntervalNote = isShortInterval
    ? ru
      ? 'Между оценками прошло менее семи дней, поэтому периоды оценки перекрываются.'
      : 'Less than seven days have elapsed between assessments, so the recall periods overlap.'
    : null;

  // TOOL-FSS.03-v1.0 §6 MIXED: additional comment when >=3 comparable points have both positive and negative deltas (ignoring zeros)
  let hasPositiveStep = false;
  let hasNegativeStep = false;
  for (let i = 1; i < points.length; i += 1) {
    const step = points[i].value - points[i - 1].value;
    if (step > 0) hasPositiveStep = true;
    if (step < 0) hasNegativeStep = true;
  }
  const isMixed = points.length >= 3 && hasPositiveStep && hasNegativeStep;
  const mixedNote = isMixed
    ? ru
      ? 'В истории оценок есть как повышения, так и снижения балла. Однозначное направление изменений не установлено.'
      : 'Your score history includes both increases and decreases. No consistent direction of change has been established.'
    : null;

  const scenario: DynamicsScenario =
    deltaFromPrevious < 0 ? 'decreased' : deltaFromPrevious > 0 ? 'increased' : 'unchanged';

  // HISTORY-R02: Mixed trajectory is neutral color.
  const tone: DynamicsTone = isMixed ? 'neutral' : resolveTone(deltaFromPrevious, direction);

  const fatigue = isFatigueTool(def);
  let badgeLabel: string;
  let headline: string;
  let narrative: string;

  if (scenario === 'unchanged') {
    badgeLabel = isMixed ? (ru ? 'Разнонаправленно' : 'Mixed trend') : (ru ? 'Без изменений' : 'Unchanged');
    headline = ru ? 'Показатель без изменений' : 'Score unchanged';
    // TOOL-FSS.03-v1.0 §6 SAME
    narrative = ru
      ? 'Суммарный балл не изменился. Это не означает, что все симптомы остались прежними.'
      : 'Your total score is unchanged. This does not mean that all symptoms remained the same.';
  } else if (scenario === 'decreased') {
    const absDelta = Math.abs(deltaFromPrevious);
    const absStr = formatToolNumber(absDelta, primaryMetric.decimals, locale);
    badgeLabel = isMixed
      ? ru ? 'Разнонаправленно' : 'Mixed trend'
      : tone === 'favorable'
        ? ru ? 'Благоприятное направление' : 'Favorable direction'
        : tone === 'unfavorable'
          ? ru ? 'Неблагоприятное направление' : 'Unfavorable direction'
          : ru ? 'Снижение показателя' : 'Lower score';
    headline =
      fatigue && direction === 'lower_is_better'
        ? ru ? 'Меньшая выраженность усталости по самооценке' : 'Lower self-reported fatigue'
        : ru ? 'Снижение показателя по самооценке' : 'Lower self-reported score';
    // TOOL-FSS.03-v1.0 §6 DOWN
    narrative = ru
      ? `Ваш балл снизился на ${absStr} по сравнению с предыдущей оценкой. По вашим ответам усталость была менее выраженной.`
      : `Your score decreased by ${absStr} compared with your previous assessment. Your responses indicate less fatigue.`;
  } else {
    const absDelta = Math.abs(deltaFromPrevious);
    const absStr = formatToolNumber(absDelta, primaryMetric.decimals, locale);
    badgeLabel = isMixed
      ? ru ? 'Разнонаправленно' : 'Mixed trend'
      : tone === 'favorable'
        ? ru ? 'Благоприятное направление' : 'Favorable direction'
        : tone === 'unfavorable'
          ? ru ? 'Неблагоприятное направление' : 'Unfavorable direction'
          : ru ? 'Повышение показателя' : 'Higher score';
    headline =
      fatigue && direction === 'lower_is_better'
        ? ru ? 'Более выраженная усталость по самооценке' : 'Higher self-reported fatigue'
        : ru ? 'Повышение показателя по самооценке' : 'Higher self-reported score';
    // TOOL-FSS.03-v1.0 §6 UP
    narrative = ru
      ? `Ваш балл повысился на ${absStr}. По вашим ответам усталость была более выраженной.`
      : `Your score increased by ${absStr}. Your responses indicate greater fatigue.`;
  }

  return {
    seriesKey: series?.key ?? `${def.toolId}|${def.instrumentVersion}|${def.adaptations[locale].languageVersion}`,
    instrumentVersion: series?.instrumentVersion ?? def.instrumentVersion,
    languageVersion: series?.languageVersion ?? def.adaptations[locale].languageVersion,
    scenario,
    isMixed,
    tone,
    direction,
    pointCount: points.length,
    hasSameDayPoints,
    isShortInterval,
    primaryMetric,
    secondaryMetric,
    axisHighLabel,
    axisLowLabel,
    firstValue: first.value,
    firstDisplay: first.displayValue,
    previousValue: prev.value,
    previousDisplay: prev.displayValue,
    latestValue: latest.value,
    latestDisplay: latest.displayValue,
    deltaFromPrevious,
    deltaFromPreviousDisplay: formatSignedDelta(deltaFromPrevious, primaryMetric.decimals, locale),
    deltaFromFirst,
    deltaFromFirstDisplay: formatSignedDelta(deltaFromFirst, primaryMetric.decimals, locale),
    badgeLabel,
    headline,
    narrative,
    mixedNote,
    shortIntervalNote,
    disclaimer,
    points,
    xDomain,
  };
}
