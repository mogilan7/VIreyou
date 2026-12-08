import type {
  FreeToolDefinition,
  ToolCategoryDefinition,
  ToolCategoryId,
  ToolLocale,
  ToolAdaptation,
} from './types';

/**
 * DEV-TOOLS-001.2 / .6 — Tool registry. Content, scoring, review and publication status are separate fields.
 *
 * FSS-9 status (TOOL-FSS.01): RIGHTS_NOT_CONFIRMED / LICENSE_PENDING / CLINICAL_REVIEW_PENDING /
 * RELEASE_NOT_AUTHORIZED. Only SYNTHETIC technical placeholders are present. Original FSS items,
 * Russian adaptations (incl. Zolotareva 2025, DOI 10.11621/TEP-25-35) and clinical thresholds are
 * intentionally NOT reproduced. Free of charge does not mean licensed.
 */

export const TOOL_CATEGORIES: ToolCategoryDefinition[] = [
  {
    id: 'energy-fatigue',
    title: { ru: 'Энергия и усталость', en: 'Energy & fatigue' },
    description: {
      ru: 'Шкалы самооценки усталости и энергии.',
      en: 'Self-report scales for fatigue and energy.',
    },
  },
  {
    id: 'sleep',
    title: { ru: 'Сон', en: 'Sleep' },
    description: { ru: 'Шкалы оценки сна.', en: 'Sleep assessment scales.' },
  },
  {
    id: 'cognition',
    title: { ru: 'Когнитивные функции', en: 'Cognition' },
    description: { ru: 'Скрининг когнитивных функций.', en: 'Cognitive screening.' },
  },
  {
    id: 'nutrition',
    title: { ru: 'Питание', en: 'Nutrition' },
    description: { ru: 'Оценка питания.', en: 'Nutrition assessment.' },
  },
  {
    id: 'mood',
    title: { ru: 'Настроение', en: 'Mood' },
    description: { ru: 'Шкалы самооценки настроения.', en: 'Self-report mood scales.' },
  },
];

function syntheticAdaptation(locale: ToolLocale): ToolAdaptation {
  const ru = locale === 'ru';
  return {
    languageVersion: ru ? 'ru-synthetic-1' : 'en-synthetic-1',
    languageRightsStatus: 'NOT_APPLICABLE_SYNTHETIC',
    title: ru ? 'Оценка усталости — синтетический тест (не FSS-9)' : 'Fatigue assessment — synthetic test (not FSS-9)',
    description: ru
      ? 'Технический прототип для проверки интерфейса, расчёта и сохранения. Не является официальной шкалой FSS-9.'
      : 'Technical prototype to verify UI, scoring and saving. It is not the official FSS-9 scale.',
    instructions: ru
      ? 'Для каждого из 9 утверждений выберите целое значение от 1 до 7.'
      : 'For each of the 9 statements choose an integer value from 1 to 7.',
    targetPopulation: ru ? 'Только технические тесты' : 'Technical testing only',
    recallPeriod: ru ? 'Не определён (синтетический тест)' : 'Not defined (synthetic test)',
    items: Array.from({ length: 9 }, (_, i) =>
      ru
        ? `[Синтетическое тестовое утверждение ${i + 1} из 9] Проверка выбора целого значения от 1 до 7 для расчёта среднего балла.`
        : `[Synthetic test statement ${i + 1} of 9] Technical placeholder for selecting an integer value from 1 to 7 to verify average score calculation.`
    ),
    scaleMinLabel: ru ? '1 — минимум шкалы' : '1 — scale minimum',
    scaleMaxLabel: ru ? '7 — максимум шкалы' : '7 — scale maximum',
    limitations: ru
      ? [
          'Утверждения синтетические и не имеют медицинской валидности.',
          'Результат не является оценкой состояния здоровья.',
          'Клинические пороги и категории не применяются.',
        ]
      : [
          'Statements are synthetic and have no medical validity.',
          'The result is not a health assessment.',
          'Clinical thresholds and categories are not applied.',
        ],
    authors: ru ? 'VIReYou (технический прототип)' : 'VIReYou (technical prototype)',
    copyrightNotice: ru
      ? 'Синтетический технический материал VIReYou; не воспроизводит оригинальные шкалы.'
      : 'Synthetic VIReYou technical material; does not reproduce any original scale.',
    licenseReference: ru
      ? 'Не требуется для синтетики. Для FSS-9: RIGHTS_NOT_CONFIRMED (TOOL-FSS.01).'
      : 'Not required for synthetic items. For FSS-9: RIGHTS_NOT_CONFIRMED (TOOL-FSS.01).',
    references: [],
    comparableLanguageVersions: [],
  };
}

export const FSS9_SYNTHETIC: FreeToolDefinition = {
  toolId: 'fss-9',
  slug: 'fatigue',
  category: 'energy-fatigue',
  isSynthetic: true,
  instrumentVersion: 'synthetic-test-v1',
  testType: 'tool-fss-synthetic',
  itemCount: 9,
  responseOptions: [1, 2, 3, 4, 5, 6, 7].map((value) => ({ value })),
  scoring: {
    missingPolicy: 'reject_incomplete',
    metrics: [
      {
        key: 'sum',
        algorithm: 'sum',
        primary: true,
        min: 9,
        max: 63,
        decimals: 0,
        label: { ru: 'Суммарный показатель', en: 'Total score' },
      },
      {
        key: 'mean',
        algorithm: 'mean',
        primary: false,
        min: 1,
        max: 7,
        decimals: 2,
        label: { ru: 'Средний показатель', en: 'Mean score' },
      },
    ],
  },
  interpretation: { policy: 'none', approvalStatus: 'NOT_STARTED' },
  nextSteps: {
    approvalStatus: 'NOT_STARTED',
    retestIntervalDays: null,
    items: [],
  },
  presentation: { itemsPerScreen: 1, allowBack: true, allowChangeAnswer: true, showProgress: true },
  release: {
    licenseStatus: 'RIGHTS_NOT_CONFIRMED',
    methodVersionApproved: false,
    scientificReviewStatus: 'PENDING',
    clinicalReviewStatus: 'PENDING',
    publicationApprovalStatus: 'NOT_AUTHORIZED',
  },
  adaptations: { ru: syntheticAdaptation('ru'), en: syntheticAdaptation('en') },
};

export const FREE_TOOLS: FreeToolDefinition[] = [FSS9_SYNTHETIC];

export function getToolBySlug(slug: string): FreeToolDefinition | null {
  return FREE_TOOLS.find((t) => t.slug === slug) || null;
}

export function getToolById(toolId: string): FreeToolDefinition | null {
  return FREE_TOOLS.find((t) => t.toolId === toolId) || null;
}

export function getCategory(id: ToolCategoryId): ToolCategoryDefinition | null {
  return TOOL_CATEGORIES.find((c) => c.id === id) || null;
}

