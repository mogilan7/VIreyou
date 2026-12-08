import type { FreeToolDefinition, ToolScoreResult, MetricDefinition } from './types';

/**
 * DEV-TOOLS-001.4 — Deterministic scoring engine (no LLM, no client-trusted scores).
 * Add new algorithms to SCORING_ALGORITHMS as approved scales appear; UI needs no change.
 */
export type ScoringAlgorithm = (answers: number[], metric: MetricDefinition) => number;

export const SCORING_ALGORITHMS: Record<string, ScoringAlgorithm> = {
  sum: (answers) => answers.reduce((a, b) => a + b, 0),
  mean: (answers) => answers.reduce((a, b) => a + b, 0) / answers.length,
};

export type ValidationResult =
  | { valid: true; answers: number[] }
  | {
      valid: false;
      errorCode: 'INVALID_ARRAY' | 'INCOMPLETE_ANSWERS' | 'INVALID_VALUE';
      missingIndices: number[];
      invalidIndices: number[];
    };

/** Rejects missing, non-integer, out-of-range and non-numeric answers. Never auto-fills. */
export function validateAnswers(def: FreeToolDefinition, raw: unknown): ValidationResult {
  if (!Array.isArray(raw) || raw.length !== def.itemCount) {
    return { valid: false, errorCode: 'INVALID_ARRAY', missingIndices: [], invalidIndices: [] };
  }
  const allowed = new Set(def.responseOptions.map((o) => o.value));
  const missing: number[] = [];
  const invalid: number[] = [];
  raw.forEach((v, i) => {
    if (v === null || v === undefined) missing.push(i);
    else if (typeof v !== 'number' || !Number.isInteger(v) || !allowed.has(v)) invalid.push(i);
  });
  if (missing.length > 0) {
    return { valid: false, errorCode: 'INCOMPLETE_ANSWERS', missingIndices: missing, invalidIndices: invalid };
  }
  if (invalid.length > 0) {
    return { valid: false, errorCode: 'INVALID_VALUE', missingIndices: [], invalidIndices: invalid };
  }
  return { valid: true, answers: raw as number[] };
}

export type ScoreOutcome =
  | { ok: true; result: ToolScoreResult }
  | { ok: false; errorCode: 'INVALID_ARRAY' | 'INCOMPLETE_ANSWERS' | 'INVALID_VALUE' | 'UNKNOWN_ALGORITHM'; missingIndices: number[] };

export function scoreTool(def: FreeToolDefinition, raw: unknown): ScoreOutcome {
  const v = validateAnswers(def, raw);
  if (!v.valid) return { ok: false, errorCode: v.errorCode, missingIndices: v.missingIndices };

  const metrics = [];
  for (const m of def.scoring.metrics) {
    const fn = SCORING_ALGORITHMS[m.algorithm];
    if (!fn) return { ok: false, errorCode: 'UNKNOWN_ALGORITHM', missingIndices: [] };
    const value = fn(v.answers, m);
    metrics.push({
      key: m.key,
      value,
      display: value.toFixed(m.decimals),
      primary: m.primary,
      min: m.min,
      max: m.max,
    });
  }
  return {
    ok: true,
    result: {
      toolId: def.toolId,
      instrumentVersion: def.instrumentVersion,
      testType: def.testType,
      isSynthetic: def.isSynthetic,
      itemCount: def.itemCount,
      metrics,
    },
  };
}

