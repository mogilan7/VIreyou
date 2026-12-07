import { getActiveToolFssDefinition } from './registry';
import { TOOL_FSS_SYNTHETIC_VERSION, type ToolFssCalculationResult } from './types';

export type FssValidationResult =
  | { valid: true; answers: number[] }
  | { valid: false; errorCode: 'INVALID_ARRAY' | 'INCOMPLETE_ANSWERS' | 'INVALID_VALUE'; missingIndices: number[]; invalidIndices: number[] };

/**
 * Strictly validates 9 integer answers in [1..7].
 * - Rejects missing items (never auto-fills).
 * - Rejects 0, 8, floats, strings, NaN, null, undefined.
 */
export function validateFssAnswers(
  rawAnswers: unknown,
  version: string = TOOL_FSS_SYNTHETIC_VERSION
): FssValidationResult {
  const def = getActiveToolFssDefinition(version);

  if (!Array.isArray(rawAnswers) || rawAnswers.length !== def.itemCount) {
    const missingIndices = Array.from({ length: def.itemCount }, (_, i) => i).filter((i) => {
      if (!Array.isArray(rawAnswers)) return true;
      const v = rawAnswers[i];
      return v === null || v === undefined;
    });
    return {
      valid: false,
      errorCode: Array.isArray(rawAnswers) ? 'INCOMPLETE_ANSWERS' : 'INVALID_ARRAY',
      missingIndices,
      invalidIndices: [],
    };
  }

  const missingIndices: number[] = [];
  const invalidIndices: number[] = [];
  const answers: number[] = [];

  for (let i = 0; i < def.itemCount; i++) {
    const v = rawAnswers[i];
    if (v === null || v === undefined) {
      missingIndices.push(i);
      continue;
    }
    if (typeof v !== 'number' || !Number.isFinite(v) || !Number.isInteger(v) || v < def.scaleMin || v > def.scaleMax) {
      invalidIndices.push(i);
      continue;
    }
    answers.push(v);
  }

  if (missingIndices.length > 0) {
    return { valid: false, errorCode: 'INCOMPLETE_ANSWERS', missingIndices, invalidIndices };
  }
  if (invalidIndices.length > 0) {
    return { valid: false, errorCode: 'INVALID_VALUE', missingIndices, invalidIndices };
  }

  return { valid: true, answers };
}

/**
 * Computes exact unrounded average = sum(9 answers) / 9 in [1..7].
 * No intermediate rounding. Display string uses 2 decimal places (toFixed(2)).
 * No clinical categories or risk zones until TOOL-FSS.6 clinical sign-off.
 */
export function calculateFssScore(
  rawAnswers: unknown,
  version: string = TOOL_FSS_SYNTHETIC_VERSION
): { ok: true; result: ToolFssCalculationResult } | { ok: false; errorCode: string; missingIndices: number[]; invalidIndices: number[] } {
  const validation = validateFssAnswers(rawAnswers, version);
  if (!validation.valid) {
    return {
      ok: false,
      errorCode: validation.errorCode,
      missingIndices: validation.missingIndices,
      invalidIndices: validation.invalidIndices,
    };
  }

  const def = getActiveToolFssDefinition(version);
  const sum = validation.answers.reduce((acc, n) => acc + n, 0);
  const mean = sum / def.itemCount;

  return {
    ok: true,
    result: {
      version: def.version,
      testType: def.testType,
      isSynthetic: def.isSynthetic,
      itemCount: def.itemCount,
      sum,
      mean,
      formattedMean: mean.toFixed(2),
    },
  };
}

