import type { ResolvedNextSteps } from '@/lib/free-tools/report';
import type { ToolLocale } from '@/lib/free-tools/types';

/** DEV-TOOLS-002.4 — Contract-driven next steps & retest interval component. */
export default function NextStepsCard({
  nextSteps,
  locale,
}: {
  nextSteps: ResolvedNextSteps;
  locale: ToolLocale;
}) {
  const ru = locale === 'ru';

  return (
    <section
      className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 space-y-3"
      data-testid="tool-next-steps"
    >
      <h3 className="text-lg font-bold text-slate-900">
        {ru ? 'Дальнейшие действия' : 'Next steps'}
      </h3>
      <p className="text-sm text-slate-700">{nextSteps.note}</p>
      {nextSteps.approved && nextSteps.items.length > 0 && (
        <ul className="list-disc pl-5 space-y-1 text-sm text-slate-800">
          {nextSteps.items.map((it) => (
            <li key={it.id}>{it.text}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

