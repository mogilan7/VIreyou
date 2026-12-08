'use client';

import { useState } from 'react';
import type { DoctorReportModel } from '@/lib/free-tools/report';
import { generateDoctorReportPdfBytes } from '@/lib/free-tools/pdf-builder';

/**
 * DEV-TOOLS-002.7 / .8 — Free local browser PDF export + Print-ready report view.
 * - Available without registration.
 * - Zero server calls, zero public links, zero external PDF services.
 */
export default function DoctorReportActions({ model }: { model: DoctorReportModel }) {
  const ru = model.locale === 'ru';
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const downloadPdf = () => {
    setBusy(true);
    setErr(null);
    try {
      const bytes = generateDoctorReportPdfBytes(model);
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const dateStr = model.generatedAtIso.slice(0, 10);
      a.download = `vireyou-${model.toolId}-${model.locale}-${dateStr}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setErr(ru ? 'Не удалось сформировать PDF в браузере.' : 'Could not generate PDF in browser.');
    } finally {
      setBusy(false);
    }
  };

  const printReport = () => {
    window.print();
  };

  return (
    <div className="space-y-4">
      <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 space-y-3 print:hidden">
        <h3 className="text-lg font-bold text-slate-900">
          {ru ? 'Отчёт для врача (бесплатно, без регистрации)' : 'Doctor report (free, no registration)'}
        </h3>
        <p className="text-xs text-slate-600">
          {ru
            ? 'PDF формируется локально в вашем браузере и не сохраняется на сервере. Публичные ссылки не создаются.'
            : 'PDF is generated locally in your browser and never stored on the server. No public links are created.'}
        </p>
        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            data-testid="export-pdf"
            disabled={busy}
            onClick={downloadPdf}
            className="min-h-[44px] px-5 rounded-2xl bg-[#1B3B2B] text-white text-sm font-bold disabled:opacity-50"
          >
            {busy
              ? ru ? 'Формирование PDF…' : 'Generating PDF…'
              : ru ? 'Скачать отчёт в PDF' : 'Download PDF report'}
          </button>
          <button
            type="button"
            data-testid="print-report"
            onClick={printReport}
            className="min-h-[44px] px-5 rounded-2xl border border-[#1B3B2B] text-[#1B3B2B] text-sm font-semibold"
          >
            {ru ? 'Версия для печати' : 'Print report'}
          </button>
        </div>
        {err && <p className="text-sm text-red-700">{err}</p>}
      </div>

      {/* Dedicated print-only structured report layout */}
      <article
        className="hidden print:block bg-white text-slate-900 p-6 space-y-4 text-sm"
        data-testid="printable-report"
      >
        <header className="border-b border-slate-300 pb-3 space-y-1">
          <h1 className="text-xl font-bold text-[#1B3B2B]">
            {ru ? 'VIReYou · Отчёт по результатам инструмента (для врача)' : 'VIReYou · Scientific Tool Report (For Doctor Discussion)'}
          </h1>
          <p className="text-xs text-slate-600">
            {model.toolTitle} · {model.instrumentVersion} ({model.languageVersion}) ·{' '}
            {new Date(model.generatedAtIso).toLocaleString(ru ? 'ru-RU' : 'en-US')}
          </p>
          {model.participantLabel && (
            <p className="text-xs font-semibold">
              {ru ? 'Участник' : 'Participant'}: {model.participantLabel}
            </p>
          )}
        </header>

        {model.syntheticWarning && (
          <p className="border border-amber-400 bg-amber-50 p-3 font-semibold text-amber-950 text-xs">
            {model.syntheticWarning}
          </p>
        )}

        <section>
          <h2 className="font-bold text-base mb-1">{ru ? '1. Количественный результат' : '1. Quantitative Result'}</h2>
          <ul className="list-disc pl-5">
            {model.metrics.map((m) => (
              <li key={m.label}>
                {m.label}: <strong>{m.display}</strong> ({m.range})
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h2 className="font-bold text-base mb-1">{ru ? '2. Научная интерпретация' : '2. Scientific Interpretation'}</h2>
          {model.interpretation.approved ? (
            <p>
              <strong>{model.interpretation.label}:</strong> {model.interpretation.summary}
            </p>
          ) : (
            <p>
              <strong>{model.interpretation.headline}.</strong> {model.interpretation.explanation}
            </p>
          )}
        </section>

        {model.delta && (
          <section>
            <h2 className="font-bold text-base mb-1">{ru ? '3. Динамика и абсолютное изменение' : '3. Trend & Absolute Change'}</h2>
            <p className="text-xs text-slate-700">{model.delta.disclaimer}</p>
            <p>
              {ru ? 'Последнее' : 'Latest'}: {model.delta.latestValue} · {ru ? 'К предыдущему' : 'Vs previous'}:{' '}
              {model.delta.deltaFromPrevious ?? '—'} · {ru ? 'К первому' : 'Vs baseline'}:{' '}
              {model.delta.deltaFromFirst ?? '—'}
            </p>
          </section>
        )}

        <section>
          <h2 className="font-bold text-base mb-1">{ru ? '4. Ограничения методики' : '4. Limitations'}</h2>
          <ul className="list-disc pl-5 text-xs">
            {model.limitations.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </section>

        <section>
          <h2 className="font-bold text-base mb-1">{ru ? '5. Дальнейшие действия' : '5. Next Steps'}</h2>
          <p className="text-xs">{model.nextSteps.note}</p>
        </section>

        {model.userObservations && (
          <section>
            <h2 className="font-bold text-base mb-1">
              {ru ? '6. Дополнительные наблюдения пользователя' : '6. Voluntary User Observations'}
            </h2>
            <p className="whitespace-pre-wrap text-xs">{model.userObservations}</p>
          </section>
        )}

        <footer className="border-t border-slate-300 pt-2 text-[11px] text-slate-500">
          {model.generalDisclaimer}
        </footer>
      </article>
    </div>
  );
}

