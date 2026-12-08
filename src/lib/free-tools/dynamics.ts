import type { HistorySeries } from './history';
import { formatToolNumber } from './summary';
import type { FreeToolDefinition, MetricDefinition, ScoreDirection, ToolLocale } from './types';

export const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export type DynamicsTone = 'favorable' | 'unfavorable' | 'neutral';
export type DynamicsScenario = 'empty' | 'single' | 'decreased' | 'increased' | 'unchanged' | 'mixed';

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
  shortIntervalNote: string | null;
  disclaimer: string;
  points: DynamicsChartPoint[];
  xDomain: [number, number];
}

export function getScoreDirection(def: FreeToolDefinition): ScoreDirection {
  return def.scoring.scoreDirection ?? 'neutral';
}

export function pluralizePointsRu(n: number): string {
  const abs = Math.abs(Math.round(n));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 19) return 'баллов';
  if (mod10 === 1) return 'балл';
  if (mod10 >= 2 && mod10 <= 4) return 'балла';
  return 'баллов';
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

function resolveTone(
  change: number,
  direction: ScoreDirection
): DynamicsTone {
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

  const disclaimer = ru
    ? 'Изменение балла отражает динамику вашей самооценки внутри одной версии методики и само по себе не доказывает клинического улучшения или ухудшения здоровья.'
    : 'Score changes reflect self-reported dynamics within the same instrument version and do not by themselves prove clinical improvement or deterioration.';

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
      badgeLabel: ru ? 'Начальная точка' : 'Baseline',
      headline: ru ? 'Зафиксировано первое измерение' : 'First measurement recorded',
      narrative: ru
        ? `Начальный суммарный показатель: ${first.displayValue}${first.secondaryDisplay ? ` (средний — ${first.secondaryDisplay})` : ''}. После второго прохождения здесь появится сравнение и линия динамики.`
        : `Initial total score: ${first.displayValue}${first.secondaryDisplay ? ` (mean — ${first.secondaryDisplay})` : ''}. Comparison and trend line will appear after your second check.`,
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
  const recallPeriod = def.adaptations[locale].recallPeriod;
  const sameDayLatest = getDateKey(latest.timestamp, timeZone) === getDateKey(prev.timestamp, timeZone);
  const isShortInterval = sameDayLatest || latest.timestamp - prev.timestamp < SEVEN_DAYS_MS;

  const shortIntervalNote = isShortInterval
    ? ru
      ? `Повторное прохождение выполнено в короткий срок относительно периода оценки методики («${recallPeriod}»). Краткосрочное изменение ответов не следует трактовать как улучшение или ухудшение состояния здоровья.`
      : `This repeat check was completed within a short interval relative to the instrument's recall period ("${recallPeriod}"). Short-term changes in answers should not be interpreted as health improvement or deterioration.`
    : null;

  // Detect mixed multi-point trajectory (both upward and downward consecutive steps).
  let hasPositiveStep = false;
  let hasNegativeStep = false;
  for (let i = 1; i < points.length; i += 1) {
    const step = points[i].value - points[i - 1].value;
    if (step > 0) hasPositiveStep = true;
    if (step < 0) hasNegativeStep = true;
  }
  const isMixed = points.length >= 3 && hasPositiveStep && hasNegativeStep;

  let scenario: DynamicsScenario;
  if (isMixed) {
    scenario = 'mixed';
  } else if (deltaFromPrevious < 0) {
    scenario = 'decreased';
  } else if (deltaFromPrevious > 0) {
    scenario = 'increased';
  } else {
    scenario = 'unchanged';
  }

  // HISTORY-R02: Mixed trajectory is always neutral color.
  const tone: DynamicsTone =
    scenario === 'mixed' ? 'neutral' : resolveTone(deltaFromPrevious, direction);

  const fatigue = isFatigueTool(def);
  let badgeLabel: string;
  let headline: string;
  let narrative: string;

  const secClause = (a: DynamicsChartPoint, b: DynamicsChartPoint, verbRu: string, verbEn: string) => {
    if (!a.secondaryDisplay || !b.secondaryDisplay) return '';
    return ru
      ? ` Средний показатель ${verbRu} с ${a.secondaryDisplay} до ${b.secondaryDisplay}.`
      : ` Mean score ${verbEn} from ${a.secondaryDisplay} to ${b.secondaryDisplay}.`;
  };

  if (scenario === 'mixed') {
    badgeLabel = ru ? 'Разнонаправленно' : 'Mixed trend';
    headline = ru ? 'Разнонаправленная динамика показателей' : 'Mixed score trajectory';
    const overallAbs = Math.abs(deltaFromFirst);
    const overallDirRu = deltaFromFirst < 0 ? `снизился на ${formatToolNumber(overallAbs, primaryMetric.decimals, locale)} ${pluralizePointsRu(overallAbs)}` : deltaFromFirst > 0 ? `вырос на ${formatToolNumber(overallAbs, primaryMetric.decimals, locale)} ${pluralizePointsRu(overallAbs)}` : 'вернулся к исходному уровню';
    const overallDirEn = deltaFromFirst < 0 ? `decreased by ${formatToolNumber(overallAbs, primaryMetric.decimals, locale)} points` : deltaFromFirst > 0 ? `increased by ${formatToolNumber(overallAbs, primaryMetric.decimals, locale)} points` : 'returned to baseline';
    const prevAbs = Math.abs(deltaFromPrevious);
    const prevDirRu = deltaFromPrevious < 0 ? `снизился на ${formatToolNumber(prevAbs, primaryMetric.decimals, locale)}` : deltaFromPrevious > 0 ? `вырос на ${formatToolNumber(prevAbs, primaryMetric.decimals, locale)}` : 'не изменился';
    const prevDirEn = deltaFromPrevious < 0 ? `decreased by ${formatToolNumber(prevAbs, primaryMetric.decimals, locale)}` : deltaFromPrevious > 0 ? `increased by ${formatToolNumber(prevAbs, primaryMetric.decimals, locale)}` : 'remained unchanged';

    narrative = ru
      ? `За ${points.length} измерения значения менялись в разные стороны: по сравнению с первым замером суммарный показатель ${overallDirRu} (с ${first.displayValue} до ${latest.displayValue}), а относительно предыдущего — ${prevDirRu} (с ${prev.displayValue} до ${latest.displayValue}).`
      : `Across ${points.length} measurements, scores moved in both directions: compared with your first check, total score ${overallDirEn} (from ${first.displayValue} to ${latest.displayValue}), while since the previous check it ${prevDirEn} (from ${prev.displayValue} to ${latest.displayValue}).`;
  } else if (scenario === 'unchanged') {
    badgeLabel = ru ? 'Без изменений' : 'Unchanged';
    headline = ru ? 'Показатель без изменений' : 'Score unchanged';
    const vsFirstNoteRu =
      points.length >= 3 && deltaFromFirst !== 0
        ? ` По сравнению с первым измерением суммарный показатель ${deltaFromFirst < 0 ? 'снизился' : 'вырос'} на ${formatToolNumber(Math.abs(deltaFromFirst), primaryMetric.decimals, locale)} ${pluralizePointsRu(Math.abs(deltaFromFirst))} (с ${first.displayValue} до ${latest.displayValue}).`
        : '';
    const vsFirstNoteEn =
      points.length >= 3 && deltaFromFirst !== 0
        ? ` Compared with your first check, total score ${deltaFromFirst < 0 ? 'decreased' : 'increased'} by ${formatToolNumber(Math.abs(deltaFromFirst), primaryMetric.decimals, locale)} points (from ${first.displayValue} to ${latest.displayValue}).`
        : '';
    narrative = ru
      ? `Относительно предыдущего измерения суммарный показатель остался на уровне ${latest.displayValue}${latest.secondaryDisplay ? ` (средний показатель — ${latest.secondaryDisplay})` : ''}.${vsFirstNoteRu}`
      : `Compared with the previous check, total score remained at ${latest.displayValue}${latest.secondaryDisplay ? ` (mean score — ${latest.secondaryDisplay})` : ''}.${vsFirstNoteEn}`;
  } else if (scenario === 'decreased') {
    const absDelta = Math.abs(deltaFromPrevious);
    const absStr = formatToolNumber(absDelta, primaryMetric.decimals, locale);
    badgeLabel =
      tone === 'favorable'
        ? ru ? 'Благоприятное направление' : 'Favorable direction'
        : tone === 'unfavorable'
          ? ru ? 'Неблагоприятное направление' : 'Unfavorable direction'
          : ru ? 'Снижение показателя' : 'Lower score';
    headline =
      fatigue && direction === 'lower_is_better'
        ? ru ? 'Меньшая выраженность усталости по самооценке' : 'Lower self-reported fatigue'
        : ru ? 'Снижение показателя по самооценке' : 'Lower self-reported score';
    const vsFirstNoteRu =
      points.length >= 3
        ? ` По сравнению с первым измерением показатель изменился с ${first.displayValue} до ${latest.displayValue} (${formatSignedDelta(deltaFromFirst, primaryMetric.decimals, locale)}).`
        : '';
    const vsFirstNoteEn =
      points.length >= 3
        ? ` Compared with your first check, the score changed from ${first.displayValue} to ${latest.displayValue} (${formatSignedDelta(deltaFromFirst, primaryMetric.decimals, locale)}).`
        : '';
    narrative = ru
      ? `Суммарный показатель снизился на ${absStr} ${pluralizePointsRu(absDelta)}, с ${prev.displayValue} до ${latest.displayValue}.${secClause(prev, latest, 'снизился', 'decreased')}${vsFirstNoteRu}`
      : `Total score decreased by ${absStr} points, from ${prev.displayValue} to ${latest.displayValue}.${secClause(prev, latest, 'снизился', 'decreased')}${vsFirstNoteEn}`;
  } else {
    const absDelta = Math.abs(deltaFromPrevious);
    const absStr = formatToolNumber(absDelta, primaryMetric.decimals, locale);
    badgeLabel =
      tone === 'favorable'
        ? ru ? 'Благоприятное направление' : 'Favorable direction'
        : tone === 'unfavorable'
          ? ru ? 'Неблагоприятное направление' : 'Unfavorable direction'
          : ru ? 'Повышение показателя' : 'Higher score';
    headline =
      fatigue && direction === 'lower_is_better'
        ? ru ? 'Более выраженная усталость по самооценке' : 'Higher self-reported fatigue'
        : ru ? 'Повышение показателя по самооценке' : 'Higher self-reported score';
    const vsFirstNoteRu =
      points.length >= 3
        ? ` По сравнению с первым измерением показатель изменился с ${first.displayValue} до ${latest.displayValue} (${formatSignedDelta(deltaFromFirst, primaryMetric.decimals, locale)}).`
        : '';
    const vsFirstNoteEn =
      points.length >= 3
        ? ` Compared with your first check, the score changed from ${first.displayValue} to ${latest.displayValue} (${formatSignedDelta(deltaFromFirst, primaryMetric.decimals, locale)}).`
        : '';
    narrative = ru
      ? `Суммарный показатель вырос на ${absStr} ${pluralizePointsRu(absDelta)}, с ${prev.displayValue} до ${latest.displayValue}.${secClause(prev, latest, 'вырос', 'increased')}${vsFirstNoteRu}`
      : `Total score increased by ${absStr} points, from ${prev.displayValue} to ${latest.displayValue}.${secClause(prev, latest, 'вырос', 'increased')}${vsFirstNoteEn}`;
  }

  return {
    seriesKey: series?.key ?? `${def.toolId}|${def.instrumentVersion}|${def.adaptations[locale].languageVersion}`,
    instrumentVersion: series?.instrumentVersion ?? def.instrumentVersion,
    languageVersion: series?.languageVersion ?? def.adaptations[locale].languageVersion,
    scenario,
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
    shortIntervalNote,
    disclaimer,
    points,
    xDomain,
  };
}

