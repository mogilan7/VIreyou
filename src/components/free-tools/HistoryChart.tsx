'use client';

import { ArrowLeftRight, Minus, TrendingDown, TrendingUp } from 'lucide-react';
import {
  CartesianGrid,
  LabelList,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  analyzeSeriesDynamics,
  formatChartPointLabels,
  type DynamicsTone,
  type SeriesDynamicsAnalysis,
} from '@/lib/free-tools/dynamics';
import type { HistorySeries } from '@/lib/free-tools/history';
import type { FreeToolDefinition, ToolLocale } from '@/lib/free-tools/types';

const TONE_CLASSES: Record<DynamicsTone, string> = {
  favorable: 'bg-emerald-50 text-emerald-900 border-emerald-200',
  unfavorable: 'bg-amber-50 text-amber-950 border-amber-200',
  neutral: 'bg-slate-100 text-slate-800 border-slate-200',
};

function DirectionBadge({ analysis }: { analysis: SeriesDynamicsAnalysis }) {
  const Icon = analysis.isMixed
    ? ArrowLeftRight
    : analysis.scenario === 'decreased'
      ? TrendingDown
      : analysis.scenario === 'increased'
        ? TrendingUp
        : Minus;

  return (
    <span
      data-testid="dynamics-direction-badge"
      data-tone={analysis.tone}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${TONE_CLASSES[analysis.tone]}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{analysis.badgeLabel}</span>
    </span>
  );
}

/**
 * DEV-TOOLS-004.3 — Unified, human-readable health dynamics component.
 * Used identically on the result page, in "Measurement history", and in "My health dynamics".
 * Never merges incompatible instrument versions, language adaptations, or synthetic/real data.
 */
export default function HistoryChart({
  def,
  locale,
  series,
  showSummaryCards = true,
}: {
  def: FreeToolDefinition;
  locale: ToolLocale;
  series: HistorySeries[];
  showSummaryCards?: boolean;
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
        const analysis = analyzeSeriesDynamics(def, s, locale);
        const spansMultipleYears =
          analysis.points.length >= 2 &&
          new Date(analysis.points[0].timestamp).getFullYear() !==
            new Date(analysis.points[analysis.points.length - 1].timestamp).getFullYear();

        const xTicks =
          analysis.points.length <= 6
            ? analysis.points.map((p) => p.timestamp)
            : undefined;

        return (
          <figure
            key={s.key}
            className="space-y-3 rounded-2xl border border-slate-200/80 bg-brand-bg/50 p-3.5 sm:p-4"
            data-testid="history-series"
            data-series-key={s.key}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <figcaption className="text-sm font-semibold text-slate-900">
                {primary.label[locale]} ({primary.min}–{primary.max})
              </figcaption>
              <DirectionBadge analysis={analysis} />
            </div>

            <div className="space-y-1.5" data-testid="dynamics-interpretation">
              <p className="text-sm font-bold text-slate-900">{analysis.headline}</p>
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">{analysis.narrative}</p>
              {analysis.mixedNote && (
                <p
                  data-testid="dynamics-mixed-note"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"
                >
                  {analysis.mixedNote}
                </p>
              )}
              {analysis.shortIntervalNote && (
                <p
                  data-testid="dynamics-short-interval-note"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"
                >
                  {analysis.shortIntervalNote}
                </p>
              )}
            </div>

            {showSummaryCards && analysis.pointCount >= 1 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs" data-testid="dynamics-summary-grid">
                <div className="rounded-xl bg-white border border-slate-200 p-2.5">
                  <p className="text-slate-500">{ru ? 'Первое измерение' : 'First measurement'}</p>
                  <p className="text-base sm:text-lg font-bold text-slate-900 mt-0.5">
                    {analysis.firstDisplay ?? '—'}
                  </p>
                </div>
                <div className="rounded-xl bg-white border border-slate-200 p-2.5">
                  <p className="text-slate-500">{ru ? 'Последнее измерение' : 'Latest measurement'}</p>
                  <p className="text-base sm:text-lg font-bold text-[#1B3B2B] mt-0.5">
                    {analysis.latestDisplay ?? '—'}
                  </p>
                </div>
                <div className="rounded-xl bg-white border border-slate-200 p-2.5">
                  <p className="text-slate-500">{ru ? 'С прошлого измерения' : 'Since previous'}</p>
                  <p className="text-base sm:text-lg font-bold text-slate-900 mt-0.5">
                    {analysis.deltaFromPreviousDisplay ?? '—'}
                  </p>
                </div>
                <div className="rounded-xl bg-white border border-slate-200 p-2.5">
                  <p className="text-slate-500">{ru ? 'С первого измерения' : 'Since first'}</p>
                  <p className="text-base sm:text-lg font-bold text-slate-900 mt-0.5">
                    {analysis.deltaFromFirstDisplay ?? '—'}
                  </p>
                </div>
              </div>
            )}

            <div className="rounded-xl bg-white border border-slate-200 p-3 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 px-1">
                <span data-testid="chart-axis-high">↑ {analysis.axisHighLabel}</span>
                <span className="text-slate-400">
                  {primary.max}
                </span>
              </div>
              <div
                className="h-56 sm:h-64 w-full"
                role="img"
                aria-label={ru ? 'График динамики показателя' : 'Score trend chart'}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={analysis.points}
                    margin={{ top: 22, right: 20, bottom: 6, left: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      dataKey="timestamp"
                      type="number"
                      scale="time"
                      domain={analysis.xDomain}
                      ticks={xTicks}
                      tickFormatter={(ts: number) =>
                        formatChartPointLabels(
                          ts,
                          analysis.hasSameDayPoints,
                          spansMultipleYears,
                          locale
                        ).axisLabel
                      }
                      tick={{ fontSize: 11, fill: '#475569' }}
                      minTickGap={24}
                    />
                    <YAxis
                      domain={[primary.min, primary.max]}
                      tick={{ fontSize: 11, fill: '#475569' }}
                      width={34}
                    />
                    <Tooltip
                      labelFormatter={(ts) =>
                        formatChartPointLabels(
                          Number(ts),
                          analysis.hasSameDayPoints,
                          spansMultipleYears,
                          locale
                        ).fullDateTimeLabel
                      }
                      formatter={(_val, _name, item) => {
                        const pt = item?.payload as (typeof analysis.points)[number] | undefined;
                        if (!pt) return ['', ''];
                        const secText =
                          pt.secondaryDisplay && analysis.secondaryMetric
                            ? ` (${analysis.secondaryMetric.label[locale]}: ${pt.secondaryDisplay})`
                            : '';
                        return [`${pt.displayValue}${secText}`, primary.label[locale]];
                      }}
                    />
                    <Line
                      type="linear"
                      dataKey="value"
                      stroke="#1B3B2B"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: '#1B3B2B', stroke: '#ffffff', strokeWidth: 1.5 }}
                      activeDot={{ r: 6 }}
                      isAnimationActive={false}
                    >
                      <LabelList
                        dataKey="displayValue"
                        position="top"
                        offset={8}
                        style={{ fontSize: 11, fontWeight: 700, fill: '#0f172a' }}
                      />
                    </Line>
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 px-1">
                <span data-testid="chart-axis-low">↓ {analysis.axisLowLabel}</span>
                <span className="text-slate-400">
                  {primary.min}
                </span>
              </div>
            </div>

            <details className="text-xs text-slate-500 pt-0.5" data-testid="dynamics-methodology-details">
              <summary className="cursor-pointer hover:text-slate-700 font-medium select-none">
                {ru ? 'Сведения о методике' : 'Methodology details'}
              </summary>
              <p className="mt-1">
                {ru ? 'Версия методики' : 'Instrument version'}: {analysis.instrumentVersion} ·{' '}
                {ru ? 'Языковая адаптация' : 'Language adaptation'}: {analysis.languageVersion}
              </p>
            </details>

            <p className="text-xs text-slate-500">{analysis.disclaimer}</p>
          </figure>
        );
      })}
    </div>
  );
}
