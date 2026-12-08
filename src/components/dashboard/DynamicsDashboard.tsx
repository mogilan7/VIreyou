'use client';

import { useState } from 'react';
import { deleteFreeToolResult } from '@/actions/free-tools';
import { groupHistorySeries } from '@/lib/free-tools/history';
import { computeAbsoluteDelta } from '@/lib/free-tools/report';
import { formatToolNumber } from '@/lib/free-tools/summary';
import type { FreeToolDefinition, SavedToolResultSummary, ToolLocale } from '@/lib/free-tools/types';
import HistoryChart from '@/components/free-tools/HistoryChart';
import CalendarReminderCard from '@/components/free-tools/CalendarReminderCard';

/**
 * DEV-TOOLS-004 (004.5) — Cabinet section "Моё здоровье в динамике".
 * - Shows ONLY real saved results scoped to the authenticated user.
 * - Never fills empty history with fictional numbers.
 * - Never mixes different tools, versions, or language adaptations.
 */
export default function DynamicsDashboard({
  locale,
  initialGroups,
}: {
  locale: ToolLocale;
  initialGroups: Array<{ def: FreeToolDefinition; items: SavedToolResultSummary[] }>;
}) {
  const ru = locale === 'ru';
  const [groups, setGroups] = useState(initialGroups);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const handleDelete = async (toolId: string, resultId: string) => {
    setBusyId(resultId);
    setErr(null);
    const res = await deleteFreeToolResult(toolId, resultId, locale);
    setBusyId(null);
    if (res.success) {
      setGroups((prev) =>
        prev
          .map((g) =>
            g.def.toolId === toolId ? { ...g, items: g.items.filter((it) => it.id !== resultId) } : g
          )
          .filter((g) => g.items.length > 0)
      );
    } else {
      setErr(res.error);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6" data-testid="cabinet-dynamics">
      <header className="space-y-1">
        <h1 className="font-serif text-2xl sm:text-3xl text-brand-text font-bold">
          {ru ? 'Моё здоровье в динамике' : 'My health dynamics'}
        </h1>
        <p className="text-sm text-brand-gray">
          {ru
            ? 'Ваши сохранённые измерения бесплатных научных инструментов. История, графики и напоминания всегда бесплатны.'
            : 'Your saved measurements from free scientific tools. History, charts, and reminders are always free.'}
        </p>
      </header>

      {err && (
        <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {err}
        </p>
      )}

      {groups.length === 0 ? (
        <section
          className="rounded-3xl border border-brand-sage/40 bg-white p-6 text-center space-y-3"
          data-testid="dynamics-empty"
        >
          <h2 className="text-lg font-bold text-slate-900">
            {ru ? 'Сохранённых измерений пока нет' : 'No saved measurements yet'}
          </h2>
          <p className="text-sm text-slate-600">
            {ru
              ? 'Пройдите любой доступный инструмент в разделе «Инструменты» и сохраните результат с вашим согласием, чтобы отслеживать динамику.'
              : 'Complete any available tool in the Tools section and save your result with consent to track changes over time.'}
          </p>
          <a
            href={`/${locale}/tools`}
            className="inline-flex min-h-[44px] items-center px-5 rounded-2xl bg-[#1B3B2B] text-white text-sm font-bold"
          >
            {ru ? 'Перейти к инструментам' : 'Go to tools'}
          </a>
        </section>
      ) : (
        <div className="space-y-6">
          {groups.map(({ def, items }) => {
            const ad = def.adaptations[locale];
            const series = groupHistorySeries(items);
            const primaryDef = def.scoring.metrics.find((m) => m.primary) || def.scoring.metrics[0];
            const latestSeries = series[0];
            const delta = computeAbsoluteDelta(latestSeries, primaryDef.key, primaryDef.decimals, locale);
            const fmtDelta = (v: number | null) =>
              v === null ? '—' : v > 0 ? `+${formatToolNumber(v, primaryDef.decimals, locale)}` : formatToolNumber(v, primaryDef.decimals, locale);

            return (
              <section
                key={def.toolId}
                className="rounded-3xl border border-brand-sage/40 bg-white p-5 sm:p-6 space-y-4"
                data-testid={`dynamics-tool-${def.toolId}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    {def.isSynthetic && (
                      <span className="inline-block mb-1 text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200">
                        {ru ? 'Демонстрационный тест' : 'Demonstration test'}
                      </span>
                    )}
                    <h2 className="text-xl font-bold text-slate-900">{ad.title}</h2>
                  </div>
                  <a
                    href={`/${locale}/tools/${def.slug}`}
                    className="min-h-[40px] px-4 rounded-xl border border-[#1B3B2B] text-[#1B3B2B] text-xs font-bold inline-flex items-center"
                  >
                    {ru ? 'Пройти повторно' : 'Take again'}
                  </a>
                </div>

                {delta && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="rounded-2xl bg-brand-bg border border-slate-200 p-3">
                      <p className="text-slate-500">{ru ? 'Первое измерение' : 'First measurement'}</p>
                      <p className="text-lg font-bold text-slate-900">
                        {formatToolNumber(delta.firstValue, primaryDef.decimals, locale)}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-brand-bg border border-slate-200 p-3">
                      <p className="text-slate-500">{ru ? 'Последнее измерение' : 'Latest measurement'}</p>
                      <p className="text-lg font-bold text-[#1B3B2B]">
                        {formatToolNumber(delta.latestValue, primaryDef.decimals, locale)}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-brand-bg border border-slate-200 p-3">
                      <p className="text-slate-500">{ru ? 'Изменение (пред. / первое)' : 'Change (prev / first)'}</p>
                      <p className="text-lg font-bold text-slate-900">
                        {fmtDelta(delta.deltaFromPrevious)} / {fmtDelta(delta.deltaFromFirst)}
                      </p>
                    </div>
                  </div>
                )}

                {items.length === 1 && (
                  <p className="text-xs text-slate-600">
                    {ru
                      ? 'Зафиксирована начальная точка. После второго измерения на графике появится динамика.'
                      : 'Initial baseline recorded. A trend line will appear after your second measurement.'}
                  </p>
                )}

                <HistoryChart def={def} locale={locale} series={series} />

                <ul className="divide-y divide-slate-100 text-xs sm:text-sm" data-testid="dynamics-rows">
                  {items.map((it) => (
                    <li key={it.id} className="flex items-center justify-between py-2.5 gap-3">
                      <div>
                        <span className="font-medium text-slate-800">
                          {new Date(it.createdAt).toLocaleString(ru ? 'ru-RU' : 'en-US')}
                        </span>{' '}
                        ·{' '}
                        <span className="text-slate-600">
                          {it.metrics
                            .map((m) => {
                              const mDef = def.scoring.metrics.find((x) => x.key === m.key);
                              return `${mDef?.label[locale] ?? m.key}: ${formatToolNumber(m.value, mDef?.decimals ?? 0, locale)}`;
                            })
                            .join(', ')}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={busyId === it.id}
                        onClick={() => handleDelete(def.toolId, it.id)}
                        className="min-h-[38px] px-3 text-red-700 underline text-xs disabled:opacity-50"
                      >
                        {ru ? 'Удалить' : 'Delete'}
                      </button>
                    </li>
                  ))}
                </ul>

                <CalendarReminderCard
                  toolId={def.toolId}
                  instrumentVersion={def.instrumentVersion}
                  isSynthetic={def.isSynthetic}
                  locale={locale}
                />
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

