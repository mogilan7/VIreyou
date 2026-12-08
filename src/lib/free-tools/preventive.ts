import type { ToolLocale } from './types';

/**
 * DEV-TOOLS-004 (§3) — Optional VIReYou preventive context block.
 * - Offered after completing the questionnaire; NEVER alters FSS-9 or scale scores.
 * - Deterministic rule-based summary (NO LLM).
 * - Recommends consulting a doctor when fatigue is prolonged, unexplained/worsening,
 *   unrelieved by rest, or limiting daily activities — regardless of the numeric score.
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
  summaryText: string;
}

export function evaluatePreventiveContext(
  input: PreventiveContextAnswers,
  locale: ToolLocale
): PreventiveContextSummary {
  const ru = locale === 'ru';
  const answeredCount = [input.duration, input.trajectory, input.recovery, input.limitation].filter(Boolean).length;
  const reasons: string[] = [];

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
  } else if (suggestDoctorConsult) {
    summaryText = ru
      ? `Независимо от числового балла опросника рекомендуется обсудить самочувствие с врачом, так как вы отметили: ${reasons.join('; ')}.`
      : `Regardless of the numeric score, discussing this with a doctor is recommended because you noted: ${reasons.join('; ')}.`;
  } else {
    summaryText = ru
      ? 'По вашим дополнительным ответам выраженных признаков длительного ухудшения или стойкого ограничения повседневной активности не отмечено. Если самочувствие изменится, обратитесь к врачу.'
      : 'Based on your optional answers, no prolonged worsening or marked limitation of daily activities was reported. Consult a doctor if your wellbeing changes.';
  }

  return { answeredCount, suggestDoctorConsult, reasons, summaryText };
}

