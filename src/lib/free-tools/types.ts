/**
 * DEV-TOOLS-001.2 — Universal free scientific tool registry types.
 *
 * Strictly separates:
 *   1. instrument CONTENT (adaptations: items, instructions, limitations, authorship),
 *   2. scoring ALGORITHM (scoring definition + deterministic engine),
 *   3. scientific/clinical REVIEW,
 *   4. PUBLICATION permission (Publication Gate).
 * Any unknown / missing status means DENY.
 */

export type ToolLocale = 'ru' | 'en';
export const TOOL_LOCALES: ToolLocale[] = ['ru', 'en'];

export type ToolCategoryId = 'energy-fatigue' | 'sleep' | 'cognition' | 'nutrition' | 'mood';

export type LicenseStatus = 'CONFIRMED' | 'PENDING' | 'RIGHTS_NOT_CONFIRMED' | 'NOT_APPLICABLE_SYNTHETIC';
export type ReviewStatus = 'APPROVED' | 'PENDING' | 'NOT_STARTED' | 'NOT_REQUIRED';
export type ApprovalStatus = 'AUTHORIZED' | 'NOT_AUTHORIZED';
export type ScoreDirection = 'lower_is_better' | 'higher_is_better' | 'neutral';

export interface ResponseOption {
  value: number;
  label?: Partial<Record<ToolLocale, string>>;
}

/** One computed metric of a scale (e.g. total sum 9..63, mean 1..7). */
export interface MetricDefinition {
  key: string;
  algorithm: string; // key into SCORING_ALGORITHMS
  primary: boolean;
  min: number;
  max: number;
  decimals: number;
  label: Record<ToolLocale, string>;
}

export interface ScoringDefinition {
  /** Missing answers are never substituted unless an approved scientific contract says otherwise. */
  missingPolicy: 'reject_incomplete';
  /** Interpretation direction for the primary score (per instrument and version). */
  scoreDirection?: ScoreDirection;
  /** Optional human-readable labels for the top and bottom of the chart axis. */
  scaleAxisLabels?: {
    high: Record<ToolLocale, string>;
    low: Record<ToolLocale, string>;
  };
  metrics: MetricDefinition[];
}

export interface InterpretationBand {
  id: string;
  metricKey: string;
  min: number;
  max: number;
  label: Record<ToolLocale, string>;
  summary: Record<ToolLocale, string>;
}

export interface InterpretationDefinition {
  /** 'none' => no thresholds/categories are shown (default until clinical approval). */
  policy: 'none' | 'approved';
  approvalStatus: ReviewStatus;
  contractVersion?: string;
  baseSummary?: Record<ToolLocale, string>;
  researchThreshold?: {
    metricKey: string;
    sumCutoff: number;
    meanCutoff: number;
    enabledForGeneralPublic: boolean;
  };
  bands?: InterpretationBand[];
}

export interface NextStepItem {
  id: string;
  audience: 'user' | 'doctor';
  text: Record<ToolLocale, string>;
}

export interface NextStepsDefinition {
  approvalStatus: ReviewStatus;
  contractVersion?: string;
  retestIntervalDays?: number | null;
  items: NextStepItem[];
}

/** Presentation constraints required by a concrete licensed electronic version. */
export interface PresentationContract {
  itemsPerScreen: 1;
  allowBack: boolean;
  allowChangeAnswer: boolean;
  showProgress: boolean;
}

export interface ToolReference {
  citation: string;
  doi?: string;
}

export interface ToolAdaptation {
  /** Independent version of this language adaptation. */
  languageVersion: string;
  languageRightsStatus: LicenseStatus;
  title: string;
  description: string;
  instructions: string;
  targetPopulation: string;
  recallPeriod: string;
  items: string[];
  /** Concise noun-phrase labels for each item, used in deterministic answer summaries. */
  itemLabels?: string[];
  scaleMinLabel?: string;
  scaleMaxLabel?: string;
  limitations: string[];
  authors: string;
  copyrightNotice: string;
  licenseReference: string;
  references: ToolReference[];
  /** Language versions this adaptation is scientifically confirmed comparable with. Empty => never compared. */
  comparableLanguageVersions: string[];
}

export interface ToolReleaseStatus {
  licenseStatus: LicenseStatus;
  methodVersionApproved: boolean;
  scientificReviewStatus: ReviewStatus;
  clinicalReviewStatus: ReviewStatus;
  publicationApprovalStatus: ApprovalStatus;
}

export interface FreeToolDefinition {
  toolId: string;
  slug: string;
  category: ToolCategoryId;
  /** 'frequency' (author demo) vs 'agreement' (FSS-9). Never apply frequency profiles to agreement scales. */
  scaleMode?: 'frequency' | 'agreement';
  /** Synthetic tools can NEVER be public, whatever their release statuses say. */
  isSynthetic: boolean;
  instrumentVersion: string;
  /** test_results.test_type used for voluntary saved results. */
  testType: string;
  itemCount: number;
  responseOptions: ResponseOption[];
  scoring: ScoringDefinition;
  interpretation: InterpretationDefinition;
  nextSteps?: NextStepsDefinition;
  presentation: PresentationContract;
  release: ToolReleaseStatus;
  adaptations: Record<ToolLocale, ToolAdaptation>;
}

export interface ToolCategoryDefinition {
  id: ToolCategoryId;
  title: Record<ToolLocale, string>;
  description: Record<ToolLocale, string>;
}

export interface ToolMetricValue {
  key: string;
  value: number;
  display: string;
  primary: boolean;
  min: number;
  max: number;
}

export interface ToolScoreResult {
  toolId: string;
  instrumentVersion: string;
  testType: string;
  isSynthetic: boolean;
  itemCount: number;
  metrics: ToolMetricValue[];
}

export interface SavedToolResultSummary {
  id: string;
  toolId: string;
  createdAt: string;
  instrumentVersion: string;
  languageVersion: string;
  locale: ToolLocale;
  isSynthetic: boolean;
  metrics: Array<{ key: string; value: number; display: string }>;
}

