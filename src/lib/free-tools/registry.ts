import type {
  FreeToolDefinition,
  ToolCategoryDefinition,
  ToolCategoryId,
  ToolLocale,
  ToolAdaptation,
} from './types';

/**
 * DEV-TOOLS-003 — Tool Registry.
 *
 * Currently active demonstration instrument:
 *   - `fatigue-recovery-demo` (`author-demo-v1`): original VIReYou author demonstration
 *     questionnaire "Усталость и восстановление" / "Fatigue & Recovery" (7-day recall, 9 items, 1–7).
 *   - Explicitly NOT FSS-9 and does NOT reproduce any original FSS items.
 *   - Remains strictly behind the closed Preview Publication Gate (`isSynthetic: true`) until
 *     scientific/licensing gates (TOOL-FSS.02) are completed.
 */

export const TOOL_CATEGORIES: ToolCategoryDefinition[] = [
  {
    id: 'energy-fatigue',
    title: { ru: 'Энергия и усталость', en: 'Energy & fatigue' },
    description: {
      ru: 'Инструменты самонаблюдения за уровнем энергии, утомляемостью и восстановлением.',
      en: 'Self-observation tools for energy levels, fatigue, and recovery.',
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

const RESPONSE_LABELS_RU = [
  'Никогда',
  'Очень редко',
  'Редко',
  'Иногда',
  'Часто',
  'Очень часто',
  'Постоянно',
];

const RESPONSE_LABELS_EN = [
  'Never',
  'Very rarely',
  'Rarely',
  'Sometimes',
  'Often',
  'Very often',
  'Always',
];

function authorDemoAdaptation(locale: ToolLocale): ToolAdaptation {
  const ru = locale === 'ru';
  return {
    languageVersion: ru ? 'ru-author-demo-1' : 'en-author-demo-1',
    languageRightsStatus: 'NOT_APPLICABLE_SYNTHETIC',
    title: ru ? 'Усталость и восстановление' : 'Fatigue & Recovery',
    description: ru
      ? 'Авторский демонстрационный опросник самонаблюдения за уровнем энергии, усталостью и восстановлением за последние 7 дней.'
      : 'Author demonstration self-observation questionnaire on energy levels, fatigue, and recovery over the last 7 days.',
    instructions: ru
      ? 'Оцените, как часто за последние 7 дней вы замечали описанные ниже состояния (от 1 — Никогда до 7 — Постоянно).'
      : 'Rate how often over the last 7 days you noticed each state below (from 1 — Never to 7 — Always).',
    targetPopulation: ru ? 'Взрослые (демонстрационный сценарий)' : 'Adults (demonstration scenario)',
    recallPeriod: ru ? 'Последние 7 дней' : 'Last 7 days',
    items: ru
      ? [
          'Как часто вы просыпались с ощущением усталости?',
          'Как часто вам требовался дополнительный отдых в течение дня?',
          'Как часто к середине дня вы ощущали недостаток энергии?',
          'Как часто после обычных повседневных дел у вас не оставалось сил на другие занятия?',
          'Как часто вы замечали снижение концентрации на фоне усталости?',
          'Как часто вам не удавалось восстановить силы после отдыха?',
          'Как часто вы откладывали запланированные дела из-за недостатка энергии?',
          'Как часто вы чувствовали себя уставшим даже в дни с небольшой нагрузкой?',
          'Как часто к концу недели вы ощущали накопившуюся усталость?',
        ]
      : [
          'How often did you wake up feeling tired?',
          'How often did you need extra rest during the day?',
          'How often did you feel a lack of energy by midday?',
          'How often did you have no energy left for other activities after routine daily tasks?',
          'How often did you notice reduced concentration due to fatigue?',
          'How often did you fail to recover your strength after resting?',
          'How often did you postpone planned tasks due to lack of energy?',
          'How often did you feel tired even on days with light workload?',
          'How often did you feel accumulated fatigue by the end of the week?',
        ],
    itemLabels: ru
      ? [
          'пробуждение с ощущением усталости',
          'потребность в дополнительном отдыхе днём',
          'недостаток энергии к середине дня',
          'истощение сил после обычных повседневных дел',
          'снижение концентрации на фоне усталости',
          'недостаточное восстановление сил после отдыха',
          'откладывание дел из-за нехватки энергии',
          'ощущение усталости даже при небольшой нагрузке',
          'накопившаяся усталость к концу недели',
        ]
      : [
          'waking up feeling tired',
          'needing extra rest during the day',
          'lacking energy by midday',
          'running out of energy after routine tasks',
          'reduced concentration due to fatigue',
          'insufficient recovery after resting',
          'postponing plans due to low energy',
          'feeling tired even on light-workload days',
          'accumulated fatigue by the end of the week',
        ],
    scaleMinLabel: ru ? '1 — Никогда' : '1 — Never',
    scaleMaxLabel: ru ? '7 — Постоянно' : '7 — Always',
    limitations: ru
      ? [
          'Авторский демонстрационный опросник не прошёл клиническую валидацию и не является медицинским тестом.',
          'Результат отражает субъективную самооценку за последние 7 дней и не устанавливает диагноз или причину усталости.',
          'Клинические пороги и категории медицинского риска не применяются.',
        ]
      : [
          'This author demonstration questionnaire is not clinically validated and is not a medical test.',
          'The result reflects subjective self-report over the last 7 days and does not establish a diagnosis or cause of fatigue.',
          'Clinical thresholds and medical risk categories are not applied.',
        ],
    authors: ru ? 'VIReYou (авторский демонстрационный прототип)' : 'VIReYou (author demonstration prototype)',
    copyrightNotice: ru
      ? 'Авторский демонстрационный материал VIReYou.'
      : 'Original VIReYou demonstration material.',
    licenseReference: ru
      ? 'Невалидированный демонстрационный опросник VIReYou (закрытый Preview).'
      : 'Unvalidated VIReYou demonstration questionnaire (closed Preview).',
    references: [],
    comparableLanguageVersions: [],
  };
}

export const FATIGUE_RECOVERY_DEMO: FreeToolDefinition = {
  toolId: 'fatigue-recovery-demo',
  slug: 'fatigue',
  category: 'energy-fatigue',
  isSynthetic: true,
  instrumentVersion: 'author-demo-v1',
  testType: 'tool-fss-synthetic',
  itemCount: 9,
  responseOptions: [1, 2, 3, 4, 5, 6, 7].map((value, idx) => ({
    value,
    label: {
      ru: RESPONSE_LABELS_RU[idx],
      en: RESPONSE_LABELS_EN[idx],
    },
  })),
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
  adaptations: { ru: authorDemoAdaptation('ru'), en: authorDemoAdaptation('en') },
};

/** Alias retained for internal test compatibility. */
export const FSS9_SYNTHETIC = FATIGUE_RECOVERY_DEMO;

export const FREE_TOOLS: FreeToolDefinition[] = [FATIGUE_RECOVERY_DEMO];

export function getToolBySlug(slug: string): FreeToolDefinition | null {
  return FREE_TOOLS.find((t) => t.slug === slug) || null;
}

export function getToolById(toolId: string): FreeToolDefinition | null {
  return FREE_TOOLS.find((t) => t.toolId === toolId) || null;
}

export function getCategory(id: ToolCategoryId): ToolCategoryDefinition | null {
  return TOOL_CATEGORIES.find((c) => c.id === id) || null;
}
