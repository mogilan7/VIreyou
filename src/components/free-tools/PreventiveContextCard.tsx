'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  evaluatePreventiveContext,
  type ActivityLimitation,
  type ExertionResponse,
  type FatigueDuration,
  type PreventiveContextAnswers,
  type PreventiveContextSummary,
  type RestRecovery,
} from '@/lib/free-tools/preventive';
import type { ToolLocale } from '@/lib/free-tools/types';

/**
 * DEV-TOOLS-004.8 — Voluntary non-scoring preventive observations block (TOOL-FSS.03-v1.0 §5).
 * - Entire block can be skipped.
 * - Free-text doctor note stays strictly in local React state (never sent to server/analytics/LLM/Telegram).
 */
export default function PreventiveContextCard({
  locale,
  onObservationsChange,
}: {
  locale: ToolLocale;
  onObservationsChange?: (obs: { summary: PreventiveContextSummary; doctorNote: string }) => void;
}) {
  const ru = locale === 'ru';
  const [ctx, setCtx] = useState<PreventiveContextAnswers>({});
  const [doctorNote, setDoctorNote] = useState('');
  const summary = useMemo(() => evaluatePreventiveContext(ctx, locale), [ctx, locale]);
  const onChangeRef = useRef(onObservationsChange);
  onChangeRef.current = onObservationsChange;

  useEffect(() => {
    onChangeRef.current?.({ summary, doctorNote });
  }, [summary, doctorNote]);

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

  const exertions: Array<{ value: ExertionResponse; label: string }> = ru
    ? [
        { value: 'tolerable', label: 'Переносится спокойно' },
        { value: 'tired_same_day', label: 'Усталость в тот же день' },
        { value: 'delayed_worsening', label: 'Отсроченное или длительное ухудшение (в т.ч. на следующий день)' },
      ]
    : [
        { value: 'tolerable', label: 'Tolerated well' },
        { value: 'tired_same_day', label: 'Tiredness on the same day' },
        { value: 'delayed_worsening', label: 'Delayed or prolonged worsening (including next day)' },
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
    `min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-medium text-left transition-colors ${
      active ? 'bg-[#1B3B2B] text-white border-[#1B3B2B]' : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
    }`;

  const toggle = <K extends keyof PreventiveContextAnswers>(key: K, val: PreventiveContextAnswers[K]) => {
    setCtx((c) => ({ ...c, [key]: c[key] === val ? undefined : val }));
  };

  const hasAnyInput = summary.answeredCount > 0 || doctorNote.trim().length > 0;

  return (
    <section
      className="rounded-3xl border border-brand-sage/40 bg-white p-5 sm:p-6 space-y-4"
      data-testid="preventive-context"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-lg font-bold text-slate-900">
            {ru ? 'Дополнительные наблюдения о самочувствии' : 'Additional wellbeing observations'}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {ru
              ? 'Добровольный блок VIReYou (можно пропустить). Не входит в расчёт опросника и не изменяет балл.'
              : 'Voluntary VIReYou block (optional). Not part of scoring and does not change your score.'}
          </p>
        </div>
        {hasAnyInput && (
          <button
            type="button"
            data-testid="prev-clear"
            onClick={() => {
              setCtx({});
              setDoctorNote('');
            }}
            className="min-h-[36px] px-3 rounded-xl border border-slate-200 text-xs text-slate-600 hover:bg-slate-50"
          >
            {ru ? 'Очистить блок' : 'Clear block'}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
        <div className="space-y-1.5">
          <p className="font-semibold text-slate-800">{ru ? '1. Продолжительность усталости' : '1. Duration of fatigue'}</p>
          <div className="flex flex-wrap gap-1.5">
            {durations.map((d) => (
              <button
                key={d.value}
                type="button"
                aria-pressed={ctx.duration === d.value}
                data-testid={`prev-dur-${d.value}`}
                onClick={() => toggle('duration', d.value)}
                className={pillClass(ctx.duration === d.value)}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="font-semibold text-slate-800">{ru ? '2. Восстановление после сна и отдыха' : '2. Recovery after sleep and rest'}</p>
          <div className="flex flex-wrap gap-1.5">
            {recoveries.map((r) => (
              <button
                key={r.value}
                type="button"
                aria-pressed={ctx.recovery === r.value}
                data-testid={`prev-rec-${r.value}`}
                onClick={() => toggle('recovery', r.value)}
                className={pillClass(ctx.recovery === r.value)}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <p className="font-semibold text-slate-800">
            {ru
              ? '3. Реакция на физическую и умственную нагрузку (в т.ч. на следующий день)'
              : '3. Response to physical and mental exertion (including the next day)'}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {exertions.map((ex) => (
              <button
                key={ex.value}
                type="button"
                aria-pressed={ctx.exertion === ex.value}
                data-testid={`prev-ex-${ex.value}`}
                onClick={() => toggle('exertion', ex.value)}
                className={pillClass(ctx.exertion === ex.value)}
              >
                {ex.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <p className="font-semibold text-slate-800">
            {ru ? '4. Ограничения повседневной деятельности' : '4. Limitation of daily activities'}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {limitations.map((l) => (
              <button
                key={l.value}
                type="button"
                aria-pressed={ctx.limitation === l.value}
                data-testid={`prev-lim-${l.value}`}
                onClick={() => toggle('limitation', l.value)}
                className={pillClass(ctx.limitation === l.value)}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-1.5 pt-1">
        <label htmlFor="prev-doctor-note" className="block text-xs font-semibold text-slate-800">
          {ru ? '5. Необязательная заметка для обсуждения с врачом' : '5. Optional note to discuss with a healthcare professional'}
        </label>
        <textarea
          id="prev-doctor-note"
          data-testid="prev-doctor-note"
          rows={2}
          maxLength={600}
          value={doctorNote}
          onChange={(e) => setDoctorNote(e.target.value)}
          placeholder={
            ru
              ? 'Например: какие дела стали труднее или что хотите спросить на приёме…'
              : 'For example: which daily tasks became harder or questions for your appointment…'
          }
          className="w-full rounded-2xl border border-slate-300 bg-brand-bg/40 px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1B3B2B] focus:bg-white focus:outline-none"
        />
        <p className="text-[11px] text-slate-500">
          {ru
            ? 'Заметка остаётся только в вашем браузере, не сохраняется автоматически и не передаётся на сервер, в аналитику или боты.'
            : 'This note stays in your browser only, is not auto-saved, and is never sent to the server, analytics, or bots.'}
        </p>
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
