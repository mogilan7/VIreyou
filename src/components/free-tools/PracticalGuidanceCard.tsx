import type { AnswerProfile } from '@/lib/free-tools/summary';
import type { ToolLocale } from '@/lib/free-tools/types';

/** DEV-TOOLS-003.1 (R16 #1) — "Что показал опрос" (individual descriptive summary). */
export function AnswerSummaryCard({
  profile,
  locale,
  scaleMode = 'frequency',
}: {
  profile: AnswerProfile;
  locale: ToolLocale;
  scaleMode?: 'frequency' | 'agreement';
}) {
  const ru = locale === 'ru';
  const isAgreement = scaleMode === 'agreement';
  return (
    <section
      className="rounded-3xl border border-brand-sage/40 bg-white p-5 sm:p-6 space-y-3"
      data-testid="answer-summary"
    >
      <h2 className="text-xl font-bold text-slate-900">
        {ru ? 'Что показал опрос' : 'What your answers show'}
      </h2>
      <p className="text-sm text-slate-700 leading-relaxed" data-testid="answer-narrative">
        {profile.narrative}
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
        <div className="rounded-2xl bg-brand-bg border border-brand-sage/30 p-4 space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wide text-brand-forest">
            {profile.uniformValue !== null
              ? ru ? 'Оценка по всем пунктам' : 'Rating across all items'
              : isAgreement
                ? ru ? `Наиболее выраженное согласие (${profile.maxScore} из 7)` : `Highest agreement (${profile.maxScore} of 7)`
                : ru ? `Отмечалось чаще (${profile.maxScore} из 7)` : `Noted most often (${profile.maxScore} of 7)`}
          </p>
          <ul className="list-disc pl-4 space-y-1 text-slate-800" data-testid="most-frequent-list">
            {profile.mostFrequent.map((item) => (
              <li key={item.index}>
                {item.label} <span className="text-slate-500">({item.optionLabel})</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl bg-brand-bg border border-brand-sage/30 p-4 space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wide text-brand-forest">
            {isAgreement
              ? ru ? `Наименее выраженное согласие (${profile.minScore} из 7)` : `Lowest agreement (${profile.minScore} of 7)`
              : ru ? `Отмечалось реже (${profile.minScore} из 7)` : `Noted less often (${profile.minScore} of 7)`}
          </p>
          {profile.leastFrequent.length === 0 ? (
            <p className="text-slate-600">
              {ru ? 'Все ответы имеют одинаковую оценку.' : 'All items received the same rating.'}
            </p>
          ) : (
            <ul className="list-disc pl-4 space-y-1 text-slate-800" data-testid="least-frequent-list">
              {profile.leastFrequent.map((item) => (
                <li key={item.index}>
                  {item.label} <span className="text-slate-500">({item.optionLabel})</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

/** DEV-TOOLS-003.1 (R16 #3) — "Индивидуальный профиль ответов" (per-item 1..7 scales). */
export function AnswerProfileCard({
  profile,
  locale,
}: {
  profile: AnswerProfile;
  locale: ToolLocale;
}) {
  const ru = locale === 'ru';
  return (
    <section
      className="rounded-3xl border border-brand-sage/40 bg-white p-5 sm:p-6 space-y-4"
      data-testid="answer-profile"
    >
      <div>
        <h3 className="text-lg font-bold text-slate-900">
          {ru ? 'Индивидуальный профиль ответов' : 'Individual answer profile'}
        </h3>
        <p className="text-xs text-slate-500 mt-0.5">
          {ru
            ? 'Оценки по каждому вопросу (от 1 — Никогда до 7 — Постоянно), отсортированные по частоте.'
            : 'Ratings per question (from 1 — Never to 7 — Always), sorted by frequency.'}
        </p>
      </div>

      <ul className="space-y-2.5" data-testid="per-item-bars">
        {profile.sortedItems.map((item) => {
          const pct = Math.round((item.value / 7) * 100);
          return (
            <li key={item.index} className="space-y-1 text-xs sm:text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-slate-800 font-medium">{item.label}</span>
                <span className="text-slate-600 shrink-0 font-semibold">
                  {item.value}/7 · {item.optionLabel}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                <div className="h-full rounded-full bg-[#1B3B2B]" style={{ width: `${pct}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** DEV-TOOLS-003.1 (R16 #4) — "Что можно сделать дальше" (observation, doctor questions, red flags). */
export function NextStepsCombinedCard({
  profile,
  locale,
}: {
  profile: AnswerProfile;
  locale: ToolLocale;
}) {
  const ru = locale === 'ru';
  const topFocus = profile.mostFrequent.slice(0, 3).map((i) => i.label);

  const observeItems = ru
    ? [
        ...(topFocus.length > 0
          ? [`Отслеживайте, в какие дни и часы сильнее проявляются: ${topFocus.join(', ')}.`]
          : []),
        'Сопоставьте самочувствие с длительностью и регулярностью сна за последние дни.',
        'Отмечайте, насколько восстанавливаются силы после отдыха или выходного дня.',
      ]
    : [
        ...(topFocus.length > 0
          ? [`Track which days or hours these are most noticeable: ${topFocus.join(', ')}.`]
          : []),
        'Compare how you feel with your sleep duration and regularity over recent days.',
        'Note how well your energy recovers after rest or a day off.',
      ];

  const discussItems = ru
    ? [
        'Как давно появились эти проявления и меняются ли они в течение недели.',
        'Какие именно состояния из вашего профиля ответов мешают повседневным делам больше всего.',
        'Помогает ли отдых или сон восстановить работоспособность.',
      ]
    : [
        'How long these feelings have been present and whether they vary across the week.',
        'Which specific items in your answer profile affect daily tasks the most.',
        'Whether rest or sleep restores your energy.',
      ];

  const urgentRedFlags = ru
    ? [
        'Внезапная выраженная слабость, боль или стеснение в груди, одышка, предобморочное состояние или потеря сознания.',
      ]
    : [
        'Sudden severe weakness, chest pain or tightness, shortness of breath, feeling faint, or fainting.',
      ];

  const timelyRedFlags = ru
    ? [
        'Усталость сопровождается необъяснимым снижением веса, длительным повышением температуры или ночной потливостью.',
        'Самочувствие последовательно ухудшается на протяжении нескольких недель и мешает обычным делам.',
      ]
    : [
        'Fatigue accompanied by unexplained weight loss, persistent fever, or night sweats.',
        'Wellbeing steadily worsens over several weeks and interferes with routine daily activities.',
      ];

  return (
    <section
      className="rounded-3xl border border-brand-sage/40 bg-white p-5 sm:p-6 space-y-4"
      data-testid="next-steps-combined"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-bold text-slate-900">
          {ru ? 'Что можно сделать дальше' : 'What you can do next'}
        </h3>
        <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900">
          {ru ? 'Демонстрационные ориентиры (ожидают научного согласования)' : 'Demo guidance (pending scientific review)'}
        </span>
      </div>

      <div className="space-y-3 text-sm text-slate-700">
        <div>
          <h4 className="font-bold text-slate-900 mb-1">
            {ru ? 'Направления самонаблюдения' : 'Self-observation focus'}
          </h4>
          <ul className="list-disc pl-5 space-y-1">
            {observeItems.map((it) => (
              <li key={it}>{it}</li>
            ))}
          </ul>
        </div>

        <div>
          <h4 className="font-bold text-slate-900 mb-1">
            {ru ? 'Что обсудить с врачом' : 'What to discuss with a doctor'}
          </h4>
          <ul className="list-disc pl-5 space-y-1">
            {discussItems.map((it) => (
              <li key={it}>{it}</li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-amber-300 bg-amber-50/70 p-4 space-y-2 text-amber-950">
          <h4 className="font-bold">
            {ru ? 'Когда обратиться за медицинской помощью' : 'When to seek medical care'}
          </h4>
          <div className="space-y-1.5 text-xs sm:text-sm">
            <p className="font-semibold">{ru ? 'Неотложная помощь (немедленно):' : 'Emergency care (immediately):'}</p>
            <ul className="list-disc pl-5 space-y-1">
              {urgentRedFlags.map((it) => (
                <li key={it}>{it}</li>
              ))}
            </ul>
            <p className="font-semibold pt-1">{ru ? 'Своевременное обращение к врачу:' : 'Timely doctor visit:'}</p>
            <ul className="list-disc pl-5 space-y-1">
              {timelyRedFlags.map((it) => (
                <li key={it}>{it}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function PracticalGuidanceCard({
  profile,
  locale,
}: {
  profile: AnswerProfile;
  locale: ToolLocale;
}) {
  return (
    <div className="space-y-4" data-testid="practical-guidance">
      <AnswerSummaryCard profile={profile} locale={locale} />
      <AnswerProfileCard profile={profile} locale={locale} />
      <NextStepsCombinedCard profile={profile} locale={locale} />
    </div>
  );
}
