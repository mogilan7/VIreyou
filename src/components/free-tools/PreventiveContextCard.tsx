'use client';

import { useState } from 'react';
import {
  evaluatePreventiveContext,
  type ActivityLimitation,
  type FatigueDuration,
  type FatigueTrajectory,
  type PreventiveContextAnswers,
  type RestRecovery,
} from '@/lib/free-tools/preventive';
import type { ToolLocale } from '@/lib/free-tools/types';

/** DEV-TOOLS-004 (§3) — Optional non-scoring preventive context card. */
export default function PreventiveContextCard({ locale }: { locale: ToolLocale }) {
  const ru = locale === 'ru';
  const [ctx, setCtx] = useState<PreventiveContextAnswers>({});
  const summary = evaluatePreventiveContext(ctx, locale);

  const durations: Array<{ value: FatigueDuration; label: string }> = ru
    ? [
        { value: 'under_2w', label: 'Менее 2 недель' },
        { value: '2_4w', label: '2–4 недели' },
        { value: '1_3m', label: '1–3 месяца' },
        { value: 'over_3m', label: 'Более 3 месяцев' },
      ]
    : [
        { value: 'under_2w', label: 'Under 2 weeks' },
        { value: '2_4w', label: '2–4 weeks' },
        { value: '1_3m', label: '1–3 months' },
        { value: 'over_3m', label: 'Over 3 months' },
      ];

  const trajectories: Array<{ value: FatigueTrajectory; label: string }> = ru
    ? [
        { value: 'improving', label: 'Становится легче' },
        { value: 'stable', label: 'Без изменений' },
        { value: 'worsening', label: 'Усиливается' },
      ]
    : [
        { value: 'improving', label: 'Improving' },
        { value: 'stable', label: 'Stable' },
        { value: 'worsening', label: 'Worsening' },
      ];

  const recoveries: Array<{ value: RestRecovery; label: string }> = ru
    ? [
        { value: 'usually', label: 'Обычно восстанавливаюсь' },
        { value: 'partially', label: 'Частично' },
        { value: 'rarely', label: 'Редко помогает' },
      ]
    : [
        { value: 'usually', label: 'Usually recover' },
        { value: 'partially', label: 'Partially' },
        { value: 'rarely', label: 'Rarely helps' },
      ];

  const limitations: Array<{ value: ActivityLimitation; label: string }> = ru
    ? [
        { value: 'none', label: 'Не ограничивает' },
        { value: 'sometimes', label: 'Иногда мешает' },
        { value: 'significant', label: 'Заметно ограничивает' },
      ]
    : [
        { value: 'none', label: 'No limitation' },
        { value: 'sometimes', label: 'Sometimes' },
        { value: 'significant', label: 'Significantly' },
      ];

  const pillClass = (active: boolean) =>
    `min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-medium text-left transition-colors ${
      active ? 'bg-[#1B3B2B] text-white border-[#1B3B2B]' : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
    }`;

  return (
    <section
      className="rounded-3xl border border-brand-sage/40 bg-white p-5 sm:p-6 space-y-4"
      data-testid="preventive-context"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-bold text-slate-900">
            {ru ? 'Дополнительная информация о самочувствии' : 'Additional wellbeing context'}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {ru
              ? 'Необязательные вопросы VIReYou. Они не входят в методику и не изменяют балл опросника.'
              : 'Optional VIReYou questions. Not part of the scale and do not change your score.'}
          </p>
        </div>
        <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900">
          {ru ? 'На согласовании' : 'Pending review'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
        <div className="space-y-1.5">
          <p className="font-semibold text-slate-800">{ru ? '1. Продолжительность усталости' : '1. Duration of fatigue'}</p>
          <div className="flex flex-wrap gap-1.5">
            {durations.map((d) => (
              <button
                key={d.value}
                type="button"
                data-testid={`prev-dur-${d.value}`}
                onClick={() => setCtx((c) => ({ ...c, duration: d.value }))}
                className={pillClass(ctx.duration === d.value)}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="font-semibold text-slate-800">{ru ? '2. Изменение со временем' : '2. Change over time'}</p>
          <div className="flex flex-wrap gap-1.5">
            {trajectories.map((t) => (
              <button
                key={t.value}
                type="button"
                data-testid={`prev-traj-${t.value}`}
                onClick={() => setCtx((c) => ({ ...c, trajectory: t.value }))}
                className={pillClass(ctx.trajectory === t.value)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="font-semibold text-slate-800">{ru ? '3. Восстановление после отдыха' : '3. Recovery after rest'}</p>
          <div className="flex flex-wrap gap-1.5">
            {recoveries.map((r) => (
              <button
                key={r.value}
                type="button"
                data-testid={`prev-rec-${r.value}`}
                onClick={() => setCtx((c) => ({ ...c, recovery: r.value }))}
                className={pillClass(ctx.recovery === r.value)}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="font-semibold text-slate-800">{ru ? '4. Ограничение привычных дел' : '4. Limitation of daily activities'}</p>
          <div className="flex flex-wrap gap-1.5">
            {limitations.map((l) => (
              <button
                key={l.value}
                type="button"
                data-testid={`prev-lim-${l.value}`}
                onClick={() => setCtx((c) => ({ ...c, limitation: l.value }))}
                className={pillClass(ctx.limitation === l.value)}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {summary.answeredCount > 0 && (
        <div
          data-testid="preventive-summary"
          className={`rounded-2xl border p-3.5 text-xs sm:text-sm ${
            summary.suggestDoctorConsult
              ? 'border-amber-300 bg-amber-50 text-amber-950 font-medium'
              : 'border-slate-200 bg-brand-bg text-slate-700'
          }`}
        >
          {summary.summaryText}
        </div>
      )}
    </section>
  );
}

