import type { ToolLocale } from './types';

/**
 * DEV-TOOLS-004 (§3) & DEV-TOOLS-004.3 (R06) — Optional VIReYou preventive context block.
 * - Offered after completing the questionnaire; NEVER alters FSS-9 or scale scores.
 * - Deterministic rule-based summary (NO LLM).
 * - Never concludes the absence of medical problems from the 4 optional answers.
 * - Describes actual selected answers and preserves doctor-consultation warnings regardless of score.
 */

export type FatigueDuration = 'under_2w' | '2_4w' | '1_3m' | 'over_3m';
export type FatigueTrajectory = 'improving' | 'stable' | 'worsening';
export type RestRecovery = 'usually' | 'partially' | 'rarely';
export type ActivityLimitation = 'none' | 'sometimes' | 'significant';

export interface PreventiveContextAnswers {
  duration?: FatigueDuration;
  trajectory?: FatigueTrajectory;
  recovery?: RestRecovery;
  limitation?: ActivityLimitation;
}

export interface PreventiveContextSummary {
  answeredCount: number;
  suggestDoctorConsult: boolean;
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

const TRAJECTORY_TEXT: Record<FatigueTrajectory, Record<ToolLocale, string>> = {
  improving: { ru: 'изменение со временем — становится легче', en: 'change over time — improving' },
  stable: { ru: 'изменение со временем — без изменений', en: 'change over time — stable' },
  worsening: { ru: 'изменение со временем — усиливается', en: 'change over time — worsening' },
};

const RECOVERY_TEXT: Record<RestRecovery, Record<ToolLocale, string>> = {
  usually: { ru: 'восстановление после отдыха — обычно восстанавливаюсь', en: 'recovery after rest — usually recover' },
  partially: { ru: 'восстановление после отдыха — частично', en: 'recovery after rest — partially' },
  rarely: { ru: 'восстановление после отдыха — редко помогает', en: 'recovery after rest — rarely helps' },
};

const LIMITATION_TEXT: Record<ActivityLimitation, Record<ToolLocale, string>> = {
  none: { ru: 'влияние на повседневные дела — не ограничивает', en: 'impact on daily activities — no limitation' },
  sometimes: { ru: 'влияние на повседневные дела — иногда мешает', en: 'impact on daily activities — sometimes interferes' },
  significant: { ru: 'влияние на повседневные дела — заметно ограничивает', en: 'impact on daily activities — significantly limits' },
};

export function evaluatePreventiveContext(
  input: PreventiveContextAnswers,
  locale: ToolLocale
): PreventiveContextSummary {
  const ru = locale === 'ru';
  const answeredCount = [input.duration, input.trajectory, input.recovery, input.limitation].filter(Boolean).length;
  const reasons: string[] = [];
  const factualHighlights: string[] = [];

  if (input.duration) factualHighlights.push(DURATION_TEXT[input.duration][locale]);
  if (input.trajectory) factualHighlights.push(TRAJECTORY_TEXT[input.trajectory][locale]);
  if (input.recovery) factualHighlights.push(RECOVERY_TEXT[input.recovery][locale]);
  if (input.limitation) factualHighlights.push(LIMITATION_TEXT[input.limitation][locale]);

  if (input.duration === '1_3m' || input.duration === 'over_3m') {
    reasons.push(
      ru
        ? 'ощущение усталости сохраняется 1 месяц и более'
        : 'fatigue has lasted 1 month or longer'
    );
  }
  if (input.trajectory === 'worsening') {
    reasons.push(
      ru
        ? 'самочувствие постепенно ухудшается со временем'
        : 'wellbeing is worsening over time'
    );
  }
  if (input.recovery === 'rarely') {
    reasons.push(
      ru
        ? 'отдых и сон редко приносят восстановление сил'
        : 'rest rarely restores your energy'
    );
  }
  if (input.limitation === 'significant') {
    reasons.push(
      ru
        ? 'усталость заметно ограничивает привычную повседневную активность'
        : 'fatigue significantly limits routine daily activities'
    );
  }

  const suggestDoctorConsult = reasons.length > 0;

  let summaryText: string;
  if (answeredCount === 0) {
    summaryText = ru
      ? 'Вы можете по желанию ответить на 4 коротких вопроса о контексте самочувствия — они не меняют балл опросника.'
      : 'You may optionally answer 4 short context questions — they do not change your questionnaire score.';
  } else {
    const factualSentence = ru
      ? `Ваши ответы: ${factualHighlights.join('; ')}.`
      : `Your answers: ${factualHighlights.join('; ')}.`;

    if (suggestDoctorConsult) {
      summaryText = ru
        ? `${factualSentence} Независимо от числового балла опросника рекомендуется обсудить самочувствие с врачом, так как вы отметили: ${reasons.join('; ')}.`
        : `${factualSentence} Regardless of the numeric score, discussing this with a doctor is recommended because you noted: ${reasons.join('; ')}.`;
    } else {
      summaryText = ru
        ? `${factualSentence} Эти ответы не исключают медицинских причин усталости и не заменяют консультацию врача. Если усталость беспокоит вас или влияет на самочувствие, обсудите её со специалистом независимо от балла.`
        : `${factualSentence} These answers do not rule out medical causes of fatigue and do not replace a medical consultation. If fatigue concerns you or affects your wellbeing, discuss it with a doctor regardless of your score.`;
    }
  }

  return { answeredCount, suggestDoctorConsult, reasons, factualHighlights, summaryText };
}
