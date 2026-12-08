import type { AnswerProfile } from '@/lib/free-tools/summary';
import type { ToolLocale } from '@/lib/free-tools/types';

/**
 * DEV-TOOLS-003.5 — Practical guidance blocks.
 * - Summarizes user's own answers deterministically.
 * - Marks clinical/medical guidance as demonstration-only (awaiting scientific review).
 * - Never recommends medications, supplements, treatments, or mandatory lab panels.
 */
export default function PracticalGuidanceCard({
  profile,
  locale,
}: {
  profile: AnswerProfile;
  locale: ToolLocale;
}) {
  const ru = locale === 'ru';

  const observeItems = ru
    ? [
        'Режим сна и время засыпания/пробуждения в будни и выходные.',
        'В какое время дня уровень энергии снижается заметнее всего.',
        'Как быстро восстанавливаются силы после отдыха или выходного дня.',
        'Как соотносится нагрузка за день с самочувствием на следующий день.',
      ]
    : [
        'Sleep schedule and wake/sleep times on weekdays and weekends.',
        'Which time of day your energy drops most noticeably.',
        'How well you recover after rest or a day off.',
        'How daily workload relates to how you feel the next day.',
      ];

  const discussItems = ru
    ? [
        'Как давно появились эти ощущения и меняются ли они в течение недели.',
        'Какие именно проявления (утренняя усталость, спад днём, снижение концентрации) мешают больше всего.',
        'Помогает ли отдых или сон чувствовать себя более бодро.',
        'Какие факторы образа жизни или нагрузки совпадают с периодами упадка сил.',
      ]
    : [
        'How long these feelings have been present and whether they vary across the week.',
        'Which specific aspects (morning tiredness, midday slump, reduced focus) affect you most.',
        'Whether rest or sleep helps you feel more refreshed.',
        'Which lifestyle or workload factors coincide with low-energy periods.',
      ];

  const redFlags = ru
    ? [
        'Внезапная выраженная слабость, боль в груди, одышка или предобморочное состояние.',
        'Усталость, сопровождающаяся необъяснимым снижением веса, длительной температурой или ночной потливостью.',
        'Быстро нарастающее ухудшение самочувствия, мешающее обычным повседневным действиям.',
      ]
    : [
        'Sudden severe weakness, chest pain, shortness of breath, or feeling faint.',
        'Fatigue accompanied by unexplained weight loss, persistent fever, or night sweats.',
        'Rapidly worsening condition that interferes with routine daily activities.',
      ];

  return (
    <div className="space-y-4 print:hidden" data-testid="practical-guidance">
      {/* 1. What I noted in my answers */}
      <section className="rounded-3xl border border-brand-sage/40 bg-white p-5 sm:p-6 space-y-4">
        <h3 className="text-lg font-bold text-slate-900">
          {ru ? 'Что я отметил в своих ответах' : 'What I noted in my answers'}
        </h3>
        <p className="text-sm text-slate-700 leading-relaxed" data-testid="answer-narrative">
          {profile.narrative}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-1.5">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
              {profile.uniformValue !== null
                ? ru ? 'Оценка по всем пунктам' : 'Rating across all items'
                : ru ? 'Отмечалось чаще' : 'Noted most often'}
            </p>
            <ul className="list-disc pl-4 space-y-1 text-slate-800">
              {profile.mostFrequent.slice(0, 4).map((item) => (
                <li key={item.index}>
                  {item.label} <span className="text-slate-500">({item.optionLabel}, {item.value}/7)</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-1.5">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
              {ru ? 'Отмечалось реже' : 'Noted less often'}
            </p>
            {profile.leastFrequent.length === 0 ? (
              <p className="text-slate-600">
                {ru
                  ? 'Все ответы имеют одинаковую частоту.'
                  : 'All items were rated with the same frequency.'}
              </p>
            ) : (
              <ul className="list-disc pl-4 space-y-1 text-slate-800">
                {profile.leastFrequent.slice(0, 4).map((item) => (
                  <li key={item.index}>
                    {item.label} <span className="text-slate-500">({item.optionLabel}, {item.value}/7)</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Answer profile distribution */}
        <div className="rounded-2xl bg-brand-bg border border-brand-sage/30 p-4 space-y-2" data-testid="answer-profile">
          <p className="text-xs font-bold uppercase tracking-wide text-brand-forest">
            {ru ? 'Профиль ответов (по частоте)' : 'Answer profile (by frequency)'}
          </p>
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-xl bg-white p-2.5 border border-slate-200">
              <p className="text-slate-500">{ru ? 'Редко (1–2)' : 'Rare (1–2)'}</p>
              <p className="text-lg font-bold text-slate-900">{profile.distribution.lowFrequency}</p>
            </div>
            <div className="rounded-xl bg-white p-2.5 border border-slate-200">
              <p className="text-slate-500">{ru ? 'Умеренно (3–5)' : 'Moderate (3–5)'}</p>
              <p className="text-lg font-bold text-slate-900">{profile.distribution.moderateFrequency}</p>
            </div>
            <div className="rounded-xl bg-white p-2.5 border border-slate-200">
              <p className="text-slate-500">{ru ? 'Часто (6–7)' : 'Frequent (6–7)'}</p>
              <p className="text-lg font-bold text-slate-900">{profile.distribution.highFrequency}</p>
            </div>
          </div>
        </div>
      </section>

      {/* 2. What to observe going forward */}
      <section className="rounded-3xl border border-brand-sage/40 bg-white p-5 sm:p-6 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-bold text-slate-900">
            {ru ? 'За чем можно наблюдать дальше' : 'What to observe going forward'}
          </h3>
          <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900">
            {ru ? 'Демонстрационный блок' : 'Demonstration block'}
          </span>
        </div>
        <ul className="list-disc pl-5 space-y-1 text-sm text-slate-700">
          {observeItems.map((it) => (
            <li key={it}>{it}</li>
          ))}
        </ul>
      </section>

      {/* 3. What to discuss with a doctor */}
      <section className="rounded-3xl border border-brand-sage/40 bg-white p-5 sm:p-6 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-bold text-slate-900">
            {ru ? 'Что обсудить с врачом' : 'What to discuss with a doctor'}
          </h3>
          <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900">
            {ru ? 'Демонстрационный блок' : 'Demonstration block'}
          </span>
        </div>
        <ul className="list-disc pl-5 space-y-1 text-sm text-slate-700">
          {discussItems.map((it) => (
            <li key={it}>{it}</li>
          ))}
        </ul>
      </section>

      {/* 4. When not to delay seeking medical care */}
      <section className="rounded-3xl border border-amber-300 bg-amber-50/70 p-5 sm:p-6 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-bold text-amber-950">
            {ru ? 'Когда не следует откладывать обращение за медицинской помощью' : 'When not to delay seeking medical care'}
          </h3>
          <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-200 text-amber-950">
            {ru ? 'Демонстрационная памятка (ожидает согласования)' : 'Demo notice (pending scientific review)'}
          </span>
        </div>
        <ul className="list-disc pl-5 space-y-1 text-sm text-amber-950">
          {redFlags.map((it) => (
            <li key={it}>{it}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
