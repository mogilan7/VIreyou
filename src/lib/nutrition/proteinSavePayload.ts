import type { ProteinInput, ProteinResult } from './proteinShield';

export interface ProteinSavePayload {
  testType: 'protein';
  score: number;
  interpretation: string;
  rawData: {
    gender: ProteinInput['sex'];
    age: number;
    weight: number;
    height: number;
    activity: ProteinInput['activity'];
    goal: ProteinInput['goal'];
    kidneyDisease: ProteinInput['kidneyDisease'];
    mealsPerDay: number;
    results: ProteinResult;
  };
}

/**
 * Builds the exact payload persisted to test_results for the Protein Shield calculator (UX-005).
 * Pure helper separated from proteinShield.ts so scientific formulas remain completely untouched.
 */
export function buildProteinSavePayload(
  input: ProteinInput | null | undefined,
  result: ProteinResult | null | undefined,
  unitLabel: string
): ProteinSavePayload | null {
  if (!input || !result || result.status !== 'ok') return null;
  if (
    typeof result.gramsLow !== 'number' ||
    typeof result.gramsHigh !== 'number' ||
    !Number.isFinite(input.age) ||
    !Number.isFinite(input.weightKg) ||
    !Number.isFinite(input.heightCm)
  ) {
    return null;
  }

  const score = Math.round((result.gramsLow + result.gramsHigh) / 2);
  const mealsPerDay = result.mealsPerDay ?? input.mealsPerDay ?? 3;

  return {
    testType: 'protein',
    score,
    interpretation: `${result.gramsLow}–${result.gramsHigh} ${unitLabel}`,
    rawData: {
      gender: input.sex,
      age: input.age,
      weight: input.weightKg,
      height: input.heightCm,
      activity: input.activity,
      goal: input.goal,
      kidneyDisease: input.kidneyDisease,
      mealsPerDay,
      results: result,
    },
  };
}
