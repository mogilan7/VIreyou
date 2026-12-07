/**
 * TOOL-FSS — Fatigue Assessment Tool Types.
 * Strictly separates questionnaire version, localization, calculation, and interpretation rules
 * so synthetic test items can be swapped for a licensed, clinically approved version later
 * without reworking architecture or mixing saved results.
 */

export type ToolFssLocale = 'ru' | 'en';

export const TOOL_FSS_TEST_TYPE_SYNTHETIC = 'tool-fss-synthetic' as const;
export const TOOL_FSS_SYNTHETIC_VERSION = 'synthetic-test-v1' as const;

export interface ToolFssItem {
  index: number; // 0..8
  code: string;  // e.g. 'synth_01'
  text: string;
}

export interface ToolFssQuestionnaireDefinition {
  version: string;
  testType: string;
  isSynthetic: boolean;
  itemCount: number;
  scaleMin: number;
  scaleMax: number;
  interpretationPolicy: 'none_until_clinical_approval';
  banner: Record<ToolFssLocale, string>;
  scaleLabels: Record<ToolFssLocale, { minLabel: string; maxLabel: string }>;
  items: Record<ToolFssLocale, ToolFssItem[]>;
}

export interface ToolFssCalculationResult {
  version: string;
  testType: string;
  isSynthetic: boolean;
  itemCount: number;
  sum: number;          // Exact integer sum (9..63)
  mean: number;         // Exact unrounded average = sum / 9 (1..7)
  formattedMean: string; // Display string with 2 decimals (e.g. "3.44")
}

export interface ToolFssSavedSummary {
  id: string;
  createdAt: string;
  score: number;
  formattedMean: string;
  sum: number | null;
  questionnaireVersion: string;
  isSynthetic: boolean;
  testType: string;
}

