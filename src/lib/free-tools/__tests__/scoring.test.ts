import { describe, it, expect } from 'vitest';
import { scoreTool, validateAnswers, SCORING_ALGORITHMS } from '../scoring';
import { FSS9_SYNTHETIC } from '../registry';
import type { FreeToolDefinition } from '../types';

const metric = (r: any, key: string) => r.result.metrics.find((m: any) => m.key === key);

describe('DEV-TOOLS-001.4 — deterministic scoring engine (FSS-9 synthetic)', () => {
  it('all 1 → sum 9, mean 1', () => {
    const r: any = scoreTool(FSS9_SYNTHETIC, Array(9).fill(1));
    expect(r.ok).toBe(true);
    expect(metric(r, 'sum').value).toBe(9);
    expect(metric(r, 'mean').value).toBe(1);
  });
  it('all 7 → sum 63, mean 7', () => {
    const r: any = scoreTool(FSS9_SYNTHETIC, Array(9).fill(7));
    expect(metric(r, 'sum').value).toBe(63);
    expect(metric(r, 'mean').value).toBe(7);
  });
  it('all 4 → sum 36, mean 4', () => {
    const r: any = scoreTool(FSS9_SYNTHETIC, Array(9).fill(4));
    expect(metric(r, 'sum').value).toBe(36);
    expect(metric(r, 'mean').value).toBe(4);
  });
  it('1,2,3,4,5,6,7,1,2 → sum 31, mean 3.44 (31/9)', () => {
    const r: any = scoreTool(FSS9_SYNTHETIC, [1, 2, 3, 4, 5, 6, 7, 1, 2]);
    expect(metric(r, 'sum').value).toBe(31);
    expect(metric(r, 'mean').display).toBe('3.44');
    expect(metric(r, 'mean').value).toBeCloseTo(31 / 9, 10);
  });
  it('never scores an incomplete questionnaire and never substitutes answers', () => {
    const r: any = scoreTool(FSS9_SYNTHETIC, [1, 2, 3, 4, null, 6, 7, 1, 2]);
    expect(r.ok).toBe(false);
    expect(r.errorCode).toBe('INCOMPLETE_ANSWERS');
    expect(r.missingIndices).toEqual([4]);
  });
  it('rejects invalid values: 0, 8, float, string, NaN, wrong length, non-array', () => {
    for (const bad of [0, 8, 3.5, '4', NaN, -1, Infinity]) {
      const a: any[] = Array(9).fill(4);
      a[0] = bad;
      expect(validateAnswers(FSS9_SYNTHETIC, a).valid, String(bad)).toBe(false);
    }
    expect(validateAnswers(FSS9_SYNTHETIC, [1, 2, 3]).valid).toBe(false);
    expect(validateAnswers(FSS9_SYNTHETIC, 'x').valid).toBe(false);
    expect(validateAnswers(FSS9_SYNTHETIC, null).valid).toBe(false);
  });
  it('supports other scale sizes and extra algorithms without UI changes', () => {
    const five: FreeToolDefinition = {
      ...FSS9_SYNTHETIC,
      toolId: 'demo-5',
      itemCount: 5,
      responseOptions: [0, 1, 2, 3].map((value) => ({ value })),
      scoring: {
        missingPolicy: 'reject_incomplete',
        metrics: [
          { key: 'sum', algorithm: 'sum', primary: true, min: 0, max: 15, decimals: 0, label: { ru: 'S', en: 'S' } },
        ],
      },
    };
    const r: any = scoreTool(five, [0, 1, 2, 3, 3]);
    expect(metric(r, 'sum').value).toBe(9);
    expect(scoreTool(five, [4, 0, 0, 0, 0]).ok).toBe(false);
    expect(Object.keys(SCORING_ALGORITHMS)).toEqual(expect.arrayContaining(['sum', 'mean']));
  });
  it('reports unknown algorithms instead of guessing', () => {
    const bad: FreeToolDefinition = {
      ...FSS9_SYNTHETIC,
      scoring: {
        missingPolicy: 'reject_incomplete',
        metrics: [{ key: 'x', algorithm: 'llm', primary: true, min: 0, max: 1, decimals: 0, label: { ru: '', en: '' } }],
      },
    };
    const r: any = scoreTool(bad, Array(9).fill(1));
    expect(r.ok).toBe(false);
    expect(r.errorCode).toBe('UNKNOWN_ALGORITHM');
  });
});
