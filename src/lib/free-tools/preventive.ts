import type { ToolLocale } from './types';

/**
 * DEV-TOOLS-004.8 — Voluntary VIReYou preventive observations block (TOOL-FSS.03-v1.0 §5).
 * - Offered after completing the questionnaire; NEVER alters FSS-9 or scale scores.
 * - Deterministic rule-based summary (NO LLM).
 * - Never concludes the absence of medical problems from the optional answers.
 * - Never recommends increasing physical exercise when delayed/prolonged post-exertional worsening is reported.
 * - Free-text doctor note stays strictly local in component state (never sent to server/analytics/LLM/Telegram).
 */

export type FatigueDuration = 'under_2w' | '2_4w' | '1_3m' | 'over_3m';
export type RestRecovery = 'usually' | 'partially' | 'rarely';
export type ExertionResponse = 'tolerable' | 'tired_same_day' | 'delayed_worsening';
export type ActivityLimitation = 'none' | 'sometimes' | 'significant';

export interface PreventiveContextAnswers {
  duration?: FatigueDuration;
  recovery?: RestRecovery;
  exertion?: ExertionResponse;
  limitation?: ActivityLimitation;
}

export interface PreventiveContextSummary {
  answeredCount: number;
  suggestDoctorConsult: boolean;
  hasDelayedExertionWorsening: boolean;
  reasons: string[];
  factualHighlights: string[];
  summaryText: string;
}

const DURATION_TEXT: Record<FatigueDuration, Record<ToolLocale, string>> = {
  under_2w: { ru: 'продолжительность усталости — менее 2 недель', en: 'fatigue duration — under 2 weeks' },
  '2_4w': { ru: 'продолжительность усталости — 2–4 недели', en: 'fatigue duration — 2–4 weeks' },
  '1_3m': { ru: 'продолжительность усталости — 1–3 месяца', en: 'fatigue duration — 1–3 months' },
  over_3m: { ru: 'продолжительность усталости — более 3 месяцев', en: 'fatigue duration — over 3 months' },
};

const RECOVERY_TEXT: Record<RestRecovery, Record<ToolLocale, string>> = {
  usually: { ru: 'восстановление после сна и отдыха — обычно восстанавливаюсь', en: 'recovery after sleep and rest — usually recover' },
  partially: { ru: 'восстановление после сна и отдыха — частично', en: 'recovery after sleep and rest — partially' },
  rarely: { ru: 'восстановление после сна и отдыха — редко помогает', en: 'recovery after sleep and rest — rarely helps' },
};

const EXERTION_TEXT: Record<ExertionResponse, Record<ToolLocale, string>> = {
  tolerable: {
    ru: 'реакция на нагрузку — переносится спокойно',
    en: 'response to exertion — tolerated well',
  },
  tired_same_day: {
    ru: 'реакция на нагрузку — усталость в тот же день',
    en: 'response to exertion — tiredness on the same day',
  },
  delayed_worsening: {
    ru: 'реакция на нагрузку — отсроченное или длительное ухудшение (в т.ч. на следующий день)',
    en: 'response to exertion — delayed or prolonged worsening (including the next day)',
  },
};

const LIMITATION_TEXT: Record<ActivityLimitation, Record<ToolLocale, string>> = {
  none: { ru: 'ограничения повседневной деятельности — не ограничивает', en: 'limitation of daily activities — no limitation' },
  sometimes: { ru: 'ограничения повседневной деятельности — иногда мешает', en: 'limitation of daily activities — sometimes interferes' },
  significant: { ru: 'ограничения повседневной деятельности — заметно ограничивает', en: 'limitation of daily activities — significantly limits' },
};

export function evaluatePreventiveContext(
  input: PreventiveContextAnswers,
  locale: ToolLocale
): PreventiveContextSummary {
  const ru = locale === 'ru';
  const answeredCount = [input.duration, input.recovery, input.exertion, input.limitation].filter(Boolean).length;
  const reasons: string[] = [];
  const factualHighlights: string[] = [];

  if (input.duration) factualHighlights.push(DURATION_TEXT[input.duration][locale]);
  if (input.recovery) factualHighlights.push(RECOVERY_TEXT[input.recovery][locale]);
  if (input.exertion) factualHighlights.push(EXERTION_TEXT[input.exertion][locale]);
  if (input.limitation) factualHighlights.push(LIMITATION_TEXT[input.limitation][locale]);

  if (input.duration === '1_3m' || input.duration === 'over_3m') {
    reasons.push(
      ru
        ? 'ощущение усталости сохраняется 1 месяц и более'
        : 'fatigue has lasted 1 month or longer'
    );
  }
  if (input.recovery === 'rarely') {
    reasons.push(
      ru
        ? 'сон и отдых редко приносят восстановление сил'
        : 'sleep and rest rarely restore your energy'
    );
  }
  const hasDelayedExertionWorsening = input.exertion === 'delayed_worsening';
  if (hasDelayedExertionWorsening) {
    reasons.push(
      ru
        ? 'после физической или умственной нагрузки возникает отсроченное или длительное ухудшение'
        : 'physical or mental exertion causes delayed or prolonged worsening'
    );
  }
  if (input.limitation === 'significant') {
    reasons.push(
      ru
        ? 'усталость заметно ограничивает повседневную деятельность'
        : 'fatigue significantly limits daily activities'
    );
  }

  const suggestDoctorConsult = reasons.length > 0;

  let summaryText: string;
  if (answeredCount === 0) {
    summaryText = ru
      ? 'Вы можете пропустить этот блок или по желанию отметить дополнительные наблюдения — они не влияют на расчёт опросника.'
      : 'You may skip this block or optionally note additional observations — they do not affect your questionnaire score.';
  } else {
    const factualSentence = ru
      ? `Ваши ответы: ${factualHighlights.join('; ')}.`
      : `Your answers: ${factualHighlights.join('; ')}.`;

    const pacingNote = hasDelayedExertionWorsening
      ? ru
        ? ' Не пытайтесь преодолевать это состояние увеличением физической нагрузки — выбирайте щадящий режим и обсудите реакцию на нагрузку с врачом.'
        : ' Do not try to push through this by increasing physical activity — pace your activity and discuss this response with a healthcare professional.'
      : '';

    if (suggestDoctorConsult) {
      summaryText = ru
        ? `${factualSentence} Независимо от числового балла опросника рекомендуется обсудить самочувствие с врачом, так как вы отметили: ${reasons.join('; ')}.${pacingNote}`
        : `${factualSentence} Regardless of the numeric score, discussing this with a healthcare professional is recommended because you noted: ${reasons.join('; ')}.${pacingNote}`;
    } else {
      summaryText = ru
        ? `${factualSentence} Эти ответы не исключают медицинских причин усталости и не заменяют консультацию врача. Если усталость беспокоит вас или влияет на самочувствие, обсудите её со специалистом независимо от балла.`
        : `${factualSentence} These answers do not rule out medical causes of fatigue and do not replace a medical consultation. If fatigue concerns you or affects your wellbeing, discuss it with a healthcare professional regardless of your score.`;
    }
  }

  return {
    answeredCount,
    suggestDoctorConsult,
    hasDelayedExertionWorsening,
    reasons,
    factualHighlights,
    summaryText,
  };
}
