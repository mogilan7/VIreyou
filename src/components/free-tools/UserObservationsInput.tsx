'use client';

import type { ToolLocale } from '@/lib/free-tools/types';

/**
 * DEV-TOOLS-002.9 — Voluntary user observations block.
 * - Stored strictly in browser memory for local PDF / print report generation.
 * - NEVER sent to analytics, LLM, or server DB automatically.
 * - Personal label / notes are included in the report ONLY when the user explicitly opts in.
 */
export default function UserObservationsInput({
  locale,
  includeInReport,
  onIncludeChange,
  participantLabel,
  onParticipantLabelChange,
  observations,
  onObservationsChange,
}: {
  locale: ToolLocale;
  includeInReport: boolean;
  onIncludeChange: (v: boolean) => void;
  participantLabel: string;
  onParticipantLabelChange: (v: string) => void;
  observations: string;
  onObservationsChange: (v: string) => void;
}) {
  const ru = locale === 'ru';

  return (
    <section
      className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 space-y-3 print:hidden"
      data-testid="user-observations"
    >
      <h3 className="text-lg font-bold text-slate-900">
        {ru ? 'Дополнительные наблюдения (по желанию)' : 'Voluntary observations (optional)'}
      </h3>
      <p className="text-xs text-slate-600">
        {ru
          ? 'Эти заметки остаются только в вашем браузере и не отправляются на сервер, в аналитику или ИИ. Они попадут в PDF/печать только при вашем явном согласии.'
          : 'These notes stay strictly in your browser and are never sent to the server, analytics, or AI. They appear in PDF/print only with your explicit consent.'}
      </p>

      <label className="flex items-start gap-2.5 text-sm text-slate-800 cursor-pointer">
        <input
          type="checkbox"
          data-testid="obs-consent"
          checked={includeInReport}
          onChange={(e) => onIncludeChange(e.target.checked)}
          className="mt-1 h-4 w-4 accent-[#1B3B2B]"
        />
        <span>
          {ru
            ? 'Включить мои добровольные заметки (и по желанию имя/метку) в локальный отчёт для врача'
            : 'Include my voluntary notes (and optional name/label) in the local doctor report'}
        </span>
      </label>

      {includeInReport && (
        <div className="space-y-3 pt-1">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="obs-participant">
              {ru ? 'Имя или метка для врача (необязательно)' : 'Name or label for doctor (optional)'}
            </label>
            <input
              id="obs-participant"
              data-testid="obs-label-input"
              type="text"
              maxLength={120}
              value={participantLabel}
              onChange={(e) => onParticipantLabelChange(e.target.value)}
              placeholder={ru ? 'Например: Иван И.' : 'e.g., Alex M.'}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="obs-notes">
              {ru ? 'Наблюдения о самочувствии, сне, нагрузке или симптомах' : 'Notes on wellbeing, sleep, workload, or symptoms'}
            </label>
            <textarea
              id="obs-notes"
              data-testid="obs-textarea"
              rows={3}
              maxLength={1500}
              value={observations}
              onChange={(e) => onObservationsChange(e.target.value)}
              placeholder={
                ru
                  ? 'Опишите контекст, который хотите обсудить с врачом...'
                  : 'Describe context you would like to discuss with your doctor...'
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
        </div>
      )}
    </section>
  );
}

