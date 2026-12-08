import { describe, it, expect } from 'vitest';
import { buildDemoSeries, groupHistorySeries } from '../history';
import type { SavedToolResultSummary } from '../types';

const row = (id: string, v: string, lv: string, sum: number, d: string, toolId = 'fss-9'): SavedToolResultSummary => ({
  id, toolId, createdAt: d, instrumentVersion: v, languageVersion: lv, locale: lv.startsWith('en') ? 'en' : 'ru',
  isSynthetic: true, metrics: [{ key: 'sum', value: sum, display: String(sum) }],
});

describe('DEV-TOOLS-001.5 — history series', () => {
  it('never merges different instrument versions, language versions or tools', () => {
    const s = groupHistorySeries([
      row('1', 'v1', 'ru-1', 10, '2026-01-01'),
      row('2', 'v2', 'ru-1', 20, '2026-01-02'),
      row('3', 'v1', 'en-1', 30, '2026-01-03'),
      row('4', 'v1', 'ru-1', 40, '2026-01-04'),
      row('5', 'v1', 'ru-1', 50, '2026-01-05', 'other-tool'),
    ]);
    expect(s).toHaveLength(4);
    const first = s.find((x) => x.key === 'fss-9|v1|ru-1')!;
    expect(first.points.map((p) => p.id)).toEqual(['1', '4']);
  });
  it('orders points chronologically', () => {
    const s = groupHistorySeries([row('b', 'v1', 'ru-1', 2, '2026-02-01'), row('a', 'v1', 'ru-1', 1, '2026-01-01')]);
    expect(s[0].points.map((p) => p.id)).toEqual(['a', 'b']);
  });
  it('demo series is synthetic fixtures forming exactly one comparable series', () => {
    const demo = buildDemoSeries('ru');
    expect(demo.every((d) => d.isSynthetic && d.id.startsWith('demo-'))).toBe(true);
    expect(groupHistorySeries(demo)).toHaveLength(1);
    expect(groupHistorySeries([...buildDemoSeries('ru'), ...buildDemoSeries('en')])).toHaveLength(2);
  });
});
