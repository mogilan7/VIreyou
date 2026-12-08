import type { FreeToolDefinition, ToolLocale } from './types';

/**
 * DEV-TOOLS-003 — Deterministic answer profile & descriptive summary (NO LLM).
 * - Summarizes what the user actually reported over the recall period.
 * - Handles identical scores, all-min, all-max, and ties cleanly.
 * - Never applies clinical thresholds, diagnoses, causes, or risk categories.
 */

export interface AnswerProfileItem {
  index: number;
  label: string;
  question: string;
  value: number;
  optionLabel: string;
}

export interface AnswerProfile {
  answeredCount: number;
  itemCount: number;
  minScore: number;
  maxScore: number;
  uniformValue: number | null;
  mostFrequent: AnswerProfileItem[];
  leastFrequent: AnswerProfileItem[];
  /** Purely descriptive frequency counts across the user's own ratings (never clinical categories). */
  distribution: {
    lowFrequency: number;      // 1..2 (Никогда / Очень редко)
    moderateFrequency: number; // 3..5 (Редко / Иногда / Часто)
    highFrequency: number;     // 6..7 (Очень часто / Постоянно)
  };
  narrative: string;
}

function joinLabels(labels: string[], locale: ToolLocale, limit = 3): string {
  const slice = labels.slice(0, limit);
  if (slice.length === 1) return slice[0];
  const conj = locale === 'ru' ? ' и ' : ' and ';
  if (slice.length === 2) return `${slice[0]}${conj}${slice[1]}`;
  return `${slice.slice(0, -1).join(', ')}${conj}${slice[slice.length - 1]}`;
}

export function buildAnswerProfile(
  def: FreeToolDefinition,
  answers: number[],
  locale: ToolLocale
): AnswerProfile {
  const ru = locale === 'ru';
  const ad = def.adaptations[locale];

  const items: AnswerProfileItem[] = answers.map((val, idx) => {
    const opt = def.responseOptions.find((o) => o.value === val);
    const optionLabel = opt?.label?.[locale] || String(val);
    return {
      index: idx,
      label: ad.itemLabels?.[idx] || ad.items[idx],
      question: ad.items[idx],
      value: val,
      optionLabel,
    };
  });

  const values = items.map((i) => i.value);
  const minScore = Math.min(...values);
  const maxScore = Math.max(...values);
  const isUniform = minScore === maxScore;

  const mostFrequent = items.filter((i) => i.value === maxScore);
  const leastFrequent = isUniform ? [] : items.filter((i) => i.value === minScore);

  const distribution = {
    lowFrequency: values.filter((v) => v <= 2).length,
    moderateFrequency: values.filter((v) => v >= 3 && v <= 5).length,
    highFrequency: values.filter((v) => v >= 6).length,
  };

  let narrative: string;
  if (isUniform) {
    const optText = items[0]?.optionLabel || String(minScore);
    narrative = ru
      ? `За ${ad.recallPeriod.toLowerCase()} вы оценили все ${def.itemCount} проявлений одинаково: «${optText}» (${minScore} из 7). Эти наблюдения могут помочь вам описать своё самочувствие при разговоре с врачом.`
      : `Over the ${ad.recallPeriod.toLowerCase()}, you rated all ${def.itemCount} items identically: "${optText}" (${minScore} of 7). These observations may help you describe how you feel when speaking with a doctor.`;
  } else {
    const topPhrase = joinLabels(mostFrequent.map((i) => i.label), locale, 2);
    const lowPhrase = joinLabels(leastFrequent.map((i) => i.label), locale, 2);
    const extraTop =
      mostFrequent.length > 2
        ? ru
          ? ` (и ещё ${mostFrequent.length - 2})`
          : ` (and ${mostFrequent.length - 2} more)`
        : '';
    const extraLow =
      leastFrequent.length > 2
        ? ru
          ? ` (и ещё ${leastFrequent.length - 2})`
          : ` (and ${leastFrequent.length - 2} more)`
        : '';

    narrative = ru
      ? `За ${ad.recallPeriod.toLowerCase()} вы чаще всего отмечали ${topPhrase}${extraTop} (${maxScore} из 7). При этом ${lowPhrase}${extraLow} отмечалось реже (${minScore} из 7). Эти наблюдения могут помочь вам описать своё самочувствие при разговоре с врачом.`
      : `Over the ${ad.recallPeriod.toLowerCase()}, you most often noted ${topPhrase}${extraTop} (${maxScore} of 7), while ${lowPhrase}${extraLow} occurred less often (${minScore} of 7). These observations may help you describe how you feel when speaking with a doctor.`;
  }

  return {
    answeredCount: items.length,
    itemCount: def.itemCount,
    minScore,
    maxScore,
    uniformValue: isUniform ? minScore : null,
    mostFrequent,
    leastFrequent,
    distribution,
    narrative,
  };
}
