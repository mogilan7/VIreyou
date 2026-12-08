import type { FreeToolDefinition, ToolLocale } from '@/lib/free-tools/types';

export const FREE_TOOLS_NOTICE_TEXT: Record<ToolLocale, string[]> = {
  ru: [
    'Инструмент предоставляется бесплатно для ознакомительных и научно-образовательных целей, а также самостоятельного наблюдения за состоянием здоровья.',
    'Результаты не являются медицинским диагнозом и не заменяют консультацию врача.',
  ],
  en: [
    'This tool is provided free of charge for informational and scientific-educational purposes, and for self-monitoring of health.',
    'Results are not a medical diagnosis and do not replace a consultation with a doctor.',
  ],
};

/**
 * DEV-TOOLS-003 — Compact information & methodology notice (no duplicate headings above the runner).
 */
export default function ToolNotice({ def, locale }: { def: FreeToolDefinition; locale: ToolLocale }) {
  const ad = def.adaptations[locale];
  const ru = locale === 'ru';
  const text = FREE_TOOLS_NOTICE_TEXT[locale];

  return (
    <aside
      aria-label={ru ? 'Информация об инструменте' : 'Tool information'}
      className="rounded-3xl border border-brand-sage/40 bg-white p-4 sm:p-5 space-y-2.5 text-xs sm:text-sm text-slate-700 print:hidden"
      data-testid="tool-notice"
    >
      {def.isSynthetic && (
        <p
          role="alert"
          data-testid="tool-synthetic-warning"
          className="rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 font-semibold text-amber-900 text-xs sm:text-sm"
        >
          {ru
            ? 'Демонстрационный невалидированный опросник (закрытый Preview). Не является медицинским тестом и не используется для постановки диагноза.'
            : 'Unvalidated demonstration questionnaire (closed Preview). Not a medical test and must not be used for diagnosis.'}
        </p>
      )}

      <p className="leading-relaxed text-slate-600">{text.join(' ')}</p>

      <details className="text-xs text-slate-600">
        <summary className="cursor-pointer font-semibold text-brand-forest hover:underline select-none">
          {ru ? 'Сведения о методике, источниках и ограничениях' : 'Methodology, sources & limitations'}
        </summary>
        <div className="pt-3 space-y-3 border-t border-slate-100 mt-2">
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
            <div>
              <dt className="font-semibold text-slate-900">{ru ? 'Версия' : 'Version'}</dt>
              <dd>{def.instrumentVersion} ({ad.languageVersion})</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-900">{ru ? 'Период оценки' : 'Recall period'}</dt>
              <dd>{ad.recallPeriod}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-900">{ru ? 'Авторство' : 'Authors'}</dt>
              <dd>{ad.authors}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-900">{ru ? 'Лицензионные условия' : 'License terms'}</dt>
              <dd>{ad.licenseReference}</dd>
            </div>
          </dl>
          <ul className="list-disc pl-5 space-y-1">
            {ad.limitations.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </div>
      </details>
    </aside>
  );
}
