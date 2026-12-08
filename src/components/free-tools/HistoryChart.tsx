'use client';

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { computeAbsoluteDelta } from '@/lib/free-tools/report';
import type { FreeToolDefinition, ToolLocale } from '@/lib/free-tools/types';
import type { HistorySeries } from '@/lib/free-tools/history';

/**
 * DEV-TOOLS-001.5 — One chart per (instrument version × language version) series.
 * Incompatible series are never drawn together. No health-improvement claims.
 */
export default function HistoryChart({
  def,
  locale,
  series,
}: {
  def: FreeToolDefinition;
  locale: ToolLocale;
  series: HistorySeries[];
}) {
  const ru = locale === 'ru';
  const primary = def.scoring.metrics.find((m) => m.primary) || def.scoring.metrics[0];

  if (series.length === 0) {
    return (
      <p className="text-sm text-slate-500" data-testid="history-empty">
        {ru ? 'Пока нет сохранённых измерений.' : 'No saved measurements yet.'}
      </p>
    );
  }

  return (
    <div className="space-y-6" data-testid="history-charts">
      {series.map((s) => {
        const data = s.points.map((p) => ({
          date: new Date(p.createdAt).toLocaleDateString(ru ? 'ru-RU' : 'en-US'),
          value: p.values[primary.key],
        }));
        const delta = computeAbsoluteDelta(s, primary.key, primary.decimals, locale);
        const fmtDelta = (v: number | null) => (v === null ? '—' : v > 0 ? `+${v}` : String(v));
        return (
          <figure key={s.key} className="space-y-2" data-testid="history-series" data-series-key={s.key}>
            <figcaption className="text-xs text-slate-600">
              {primary.label[locale]} ({primary.min}–{primary.max}) · {ru ? 'версия' : 'version'} {s.instrumentVersion} ·{' '}
              {ru ? 'язык' : 'language'} {s.languageVersion}
            </figcaption>
            {delta && (
              <p className="text-xs font-medium text-slate-800" data-testid="history-delta">
                {ru ? 'Последнее' : 'Latest'}: {delta.latestValue} ·{' '}
                {ru ? 'Абс. изменение к предыдущему' : 'Abs. change vs previous'}: {fmtDelta(delta.deltaFromPrevious)} ·{' '}
                {ru ? 'К первому' : 'Vs baseline'}: {fmtDelta(delta.deltaFromFirst)}
              </p>
            )}
            <div className="h-56 w-full" role="img" aria-label={ru ? 'График динамики показателя' : 'Score trend chart'}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis domain={[primary.min, primary.max]} tick={{ fontSize: 11 }} width={32} />
                  <Tooltip />
                  <Line type="monotone" dataKey="value" stroke="#1B3B2B" strokeWidth={2} dot />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </figure>
        );
      })}
      <p className="text-xs text-slate-500">
        {ru
          ? 'Изменение балла само по себе не доказывает улучшения или ухудшения здоровья. Версии методик и языковые адаптации не объединяются на одном графике.'
          : 'A change in score alone does not prove improvement or deterioration of health. Instrument versions and language adaptations are never combined in one chart.'}
      </p>
    </div>
  );
}

