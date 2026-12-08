import type { FreeToolDefinition, ToolLocale } from './types';

/**
 * DEV-TOOLS-003.1 — Deterministic answer profile & localized formatting (NO LLM).
 * - R03: Natural narrative 100% consistent with mostFrequent/leastFrequent lists (no "и ещё N").
 * - R04: Uses the 7 original response options & per-item scores (no arbitrary 3-5 "Умеренно" buckets).
 *        Localizes decimal separators: 4,11 (RU) and 4.11 (EN).
 */

export function formatToolNumber(value: number, decimals: number, locale: ToolLocale): string {
  const fixed = value.toFixed(decimals);
  return locale === 'ru' ? fixed.replace('.', ',') : fixed;
}

export interface AnswerProfileItem {
  index: number;
  label: string;
  question: string;
  value: number;
  optionLabel: string;
}

export interface OptionCount {
  value: number;
  label: string;
  count: number;
}

export interface AnswerProfile {
  answeredCount: number;
  itemCount: number;
  minScore: number;
  maxScore: number;
  uniformValue: number | null;
  mostFrequent: AnswerProfileItem[];
  leastFrequent: AnswerProfileItem[];
  /** All items sorted from highest to lowest score for per-item horizontal bars. */
  sortedItems: AnswerProfileItem[];
  /** Exact counts across the tool's original response options (1..7). */
  optionCounts: OptionCount[];
  narrative: string;
}

function joinAllLabels(labels: string[], locale: ToolLocale): string {
  if (labels.length === 0) return '';
  if (labels.length === 1) return labels[0];
  const conj = locale === 'ru' ? ' и ' : ' and ';
  return `${labels.slice(0, -1).join(', ')}${conj}${labels[labels.length - 1]}`;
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
  const sortedItems = [...items].sort((a, b) => b.value - a.value || a.index - b.index);

  const optionCounts: OptionCount[] = def.responseOptions.map((opt) => ({
    value: opt.value,
    label: opt.label?.[locale] || String(opt.value),
    count: values.filter((v) => v === opt.value).length,
  }));

  let narrative: string;
  if (isUniform) {
    const optText = items[0]?.optionLabel || String(minScore);
    narrative =
      def.scaleMode === 'agreement'
        ? ru
          ? `За ${ad.recallPeriod.toLowerCase()} вы оценили согласие со всеми ${def.itemCount} утверждениями одинаково: «${optText}» (${minScore} из 7).`
          : `Over the ${ad.recallPeriod.toLowerCase()}, you rated agreement identically across all ${def.itemCount} statements: "${optText}" (${minScore} of 7).`
        : ru
          ? `За ${ad.recallPeriod.toLowerCase()} вы оценили все ${def.itemCount} проявлений одинаково: «${optText}» (${minScore} из 7). Это говорит об однородном профиле ответов без выраженного перекоса в сторону отдельных ситуаций.`
          : `Over the ${ad.recallPeriod.toLowerCase()}, you rated all ${def.itemCount} items identically: "${optText}" (${minScore} of 7). This reflects a uniform response profile across all situations.`;
  } else {
    const topPhrase = joinAllLabels(mostFrequent.map((i) => i.label), locale);
    const lowPhrase = joinAllLabels(leastFrequent.map((i) => i.label), locale);
    const topOpt = mostFrequent[0]?.optionLabel || String(maxScore);
    const lowOpt = leastFrequent[0]?.optionLabel || String(minScore);

    narrative =
      def.scaleMode === 'agreement'
        ? ru
          ? `За ${ad.recallPeriod.toLowerCase()} наибольшее согласие (${maxScore} из 7 — «${topOpt}») вы отметили по пунктам: ${topPhrase}. Наименьшее согласие (${minScore} из 7 — «${lowOpt}»): ${lowPhrase}.`
          : `Over the ${ad.recallPeriod.toLowerCase()}, your highest agreement (${maxScore} of 7 — "${topOpt}") was for: ${topPhrase}. Lowest agreement (${minScore} of 7 — "${lowOpt}"): ${lowPhrase}.`
        : ru
          ? `За ${ad.recallPeriod.toLowerCase()} чаще всего вы отмечали (${maxScore} из 7 — «${topOpt}»): ${topPhrase}. Реже всего встречались (${minScore} из 7 — «${lowOpt}»): ${lowPhrase}.`
          : `Over the ${ad.recallPeriod.toLowerCase()}, you most often noted (${maxScore} of 7 — "${topOpt}"): ${topPhrase}. Less frequent (${minScore} of 7 — "${lowOpt}"): ${lowPhrase}.`;
  }

  return {
    answeredCount: items.length,
    itemCount: def.itemCount,
    minScore,
    maxScore,
    uniformValue: isUniform ? minScore : null,
    mostFrequent,
    leastFrequent,
    sortedItems,
    optionCounts,
    narrative,
  };
}
