import type { SavedToolResultSummary, ToolLocale } from './types';

/**
 * DEV-TOOLS-001.5 — History series. Incompatible versions are NEVER merged:
 * a series is keyed by toolId + instrumentVersion + languageVersion. Different language adaptations are
 * compared only when explicitly listed as comparable (not the case for synthetic tools).
 */
export interface HistorySeries {
  key: string;
  toolId: string;
  instrumentVersion: string;
  languageVersion: string;
  locale: ToolLocale;
  points: Array<{ id: string; createdAt: string; values: Record<string, number> }>;
}

export function seriesKey(r: Pick<SavedToolResultSummary, 'toolId' | 'instrumentVersion' | 'languageVersion'>): string {
  return `${r.toolId}|${r.instrumentVersion}|${r.languageVersion}`;
}

export function groupHistorySeries(items: SavedToolResultSummary[]): HistorySeries[] {
  const map = new Map<string, HistorySeries>();
  for (const it of items) {
    const key = seriesKey(it);
    let s = map.get(key);
    if (!s) {
      s = {
        key,
        toolId: it.toolId,
        instrumentVersion: it.instrumentVersion,
        languageVersion: it.languageVersion,
        locale: it.locale,
        points: [],
      };
      map.set(key, s);
    }
    const values: Record<string, number> = {};
    for (const m of it.metrics) values[m.key] = m.value;
    s.points.push({ id: it.id, createdAt: it.createdAt, values });
  }
  for (const s of map.values()) {
    s.points.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  }
  return Array.from(map.values());
}

/** Synthetic demo series (fixtures only; never read from or written to the database). */
export function buildDemoSeries(locale: ToolLocale): SavedToolResultSummary[] {
  const sums = [31, 27, 36, 22, 18];
  const base = Date.UTC(2026, 10, 1);
  return sums.map((sum, i) => ({
    id: `demo-${i + 1}`,
    toolId: 'fatigue-recovery-demo',
    createdAt: new Date(base + i * 7 * 24 * 3600 * 1000).toISOString(),
    instrumentVersion: 'author-demo-v1',
    languageVersion: locale === 'ru' ? 'ru-author-demo-1' : 'en-author-demo-1',
    locale,
    isSynthetic: true,
    metrics: [
      { key: 'sum', value: sum, display: String(sum) },
      { key: 'mean', value: sum / 9, display: (sum / 9).toFixed(2) },
    ],
  }));
}

