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
      aria-label={ru ? 'Сведения о методике и ограничениях' : 'Methodology and limitations'}
      className="rounded-3xl border border-brand-sage/40 bg-white p-4 sm:p-5 space-y-2.5 text-xs sm:text-sm text-slate-700 print:hidden"
      data-testid="tool-notice"
    >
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
          {ad.references.length > 0 && (
            <div className="space-y-1">
              <p className="font-semibold text-slate-900">{ru ? 'Научные источники' : 'Scientific references'}</p>
              <ul className="list-disc pl-5 space-y-1">
                {ad.references.map((ref) => (
                  <li key={ref.citation}>
                    {ref.citation}{' '}
                    {ref.doi && (
                      <a
                        href={`https://doi.org/${ref.doi}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline text-brand-forest"
                      >
                        DOI: {ref.doi}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </details>
    </aside>
  );
}
