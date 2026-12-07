import {
  TOOL_FSS_SYNTHETIC_VERSION,
  TOOL_FSS_TEST_TYPE_SYNTHETIC,
  type ToolFssQuestionnaireDefinition,
} from './types';

/**
 * TOOL-FSS Questionnaire Registry.
 *
 * LICENSING & CLINICAL RELEASE GATE (TOOL-FSS.01 / TOOL-FSS.6):
 *   - Status: SYNTHETIC TEST ONLY (RIGHTS_NOT_CONFIRMED / LICENSE_PENDING / CLINICAL_REVIEW_PENDING).
 *   - Original Fatigue Severity Scale (Krupp et al. 1989) items, Russian translations (Gavrilov 2018 /
 *     Zolotareva 2025), and clinical thresholds are STRICTLY EXCLUDED until formal licensing and
 *     clinical approval are obtained.
 *   - All 9 items below are explicitly labeled synthetic technical placeholders for verifying UI,
 *     validation, scoring (sum / 9), persistence, privacy, and analytics mechanics only.
 */
export const SYNTHETIC_FSS_DEFINITION: ToolFssQuestionnaireDefinition = {
  version: TOOL_FSS_SYNTHETIC_VERSION,
  testType: TOOL_FSS_TEST_TYPE_SYNTHETIC,
  isSynthetic: true,
  itemCount: 9,
  scaleMin: 1,
  scaleMax: 7,
  interpretationPolicy: 'none_until_clinical_approval',
  banner: {
    ru: 'Тестовая версия инструмента. Утверждения являются синтетическими и не предназначены для медицинской оценки или диагностики.',
    en: 'Test version of the tool. Statements are synthetic and are not intended for medical assessment or diagnosis.',
  },
  scaleLabels: {
    ru: { minLabel: '1 — минимум шкалы', maxLabel: '7 — максимум шкалы' },
    en: { minLabel: '1 — scale minimum', maxLabel: '7 — scale maximum' },
  },
  items: {
    ru: Array.from({ length: 9 }, (_, i) => ({
      index: i,
      code: `synth_${String(i + 1).padStart(2, '0')}`,
      text: `[Синтетическое тестовое утверждение ${i + 1} из 9] Проверка выбора целого значения от 1 до 7 для расчёта среднего балла.`,
    })),
    en: Array.from({ length: 9 }, (_, i) => ({
      index: i,
      code: `synth_${String(i + 1).padStart(2, '0')}`,
      text: `[Synthetic test statement ${i + 1} of 9] Technical placeholder for selecting an integer value from 1 to 7 to verify average score calculation.`,
    })),
  },
};

export const TOOL_FSS_REGISTRY: Record<string, ToolFssQuestionnaireDefinition> = {
  [TOOL_FSS_SYNTHETIC_VERSION]: SYNTHETIC_FSS_DEFINITION,
};

export function getActiveToolFssDefinition(version: string = TOOL_FSS_SYNTHETIC_VERSION): ToolFssQuestionnaireDefinition {
  return TOOL_FSS_REGISTRY[version] || SYNTHETIC_FSS_DEFINITION;
}

