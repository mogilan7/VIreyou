import type {
  FreeToolDefinition,
  InterpretationBand,
  NextStepItem,
  ToolCategoryDefinition,
  ToolCategoryId,
  ToolLocale,
  ToolAdaptation,
  ToolReference,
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
  scaleMode: 'frequency',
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
    scoreDirection: 'lower_is_better',
    scaleAxisLabels: {
      high: { ru: 'Более выраженная усталость', en: 'Higher fatigue' },
      low: { ru: 'Менее выраженная усталость', en: 'Lower fatigue' },
    },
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

/**
 * DEV-TOOLS-004.1 — Validated FSS-9 Scientific Contract (LOCKED behind Publication Gate).
 * - Reference: Krupp LB et al., Arch Neurol 1989 (DOI: 10.1001/archneur.1989.00520460115022);
 *   Gavrilov et al., 2018 (DOI: 10.1111/ane.12993); Zolotareva A.A., 2025 (DOI: 10.11621/TEP-25-35).
 * - Status: RIGHTS_NOT_CONFIRMED / LICENSE_PENDING / CLINICAL_REVIEW_PENDING / RELEASE_NOT_AUTHORIZED.
 * - Original copyrighted items are STRICTLY EXCLUDED until formal permission & owner-approved texts arrive.
 * - Answers reflect degree of agreement (1..7), NOT symptom frequency.
 */
export const FSS9_VALIDATED_CONTRACT: FreeToolDefinition = {
  toolId: 'fss-9',
  slug: 'fss-9',
  category: 'energy-fatigue',
  scaleMode: 'agreement',
  isSynthetic: false,
  instrumentVersion: 'fss-9-v1',
  testType: 'tool-fss-9',
  itemCount: 9,
  responseOptions: [1, 2, 3, 4, 5, 6, 7].map((value) => ({
    value,
    label: {
      ru: value === 1 ? '1 — Полностью не согласен' : value === 7 ? '7 — Полностью согласен' : String(value),
      en: value === 1 ? '1 — Strongly disagree' : value === 7 ? '7 — Strongly agree' : String(value),
    },
  })),
  scoring: {
    missingPolicy: 'reject_incomplete',
    scoreDirection: 'lower_is_better',
    scaleAxisLabels: {
      high: { ru: 'Более выраженная усталость', en: 'Higher fatigue' },
      low: { ru: 'Менее выраженная усталость', en: 'Lower fatigue' },
    },
    metrics: [
      { key: 'sum', algorithm: 'sum', primary: true, min: 9, max: 63, decimals: 0, label: { ru: 'Суммарный балл', en: 'Total score' } },
      { key: 'mean', algorithm: 'mean', primary: false, min: 1, max: 7, decimals: 2, label: { ru: 'Средний балл', en: 'Mean score' } },
    ],
  },
  interpretation: {
    policy: 'none',
    approvalStatus: 'PENDING',
    contractVersion: 'fss-9-interp-v1',
    baseSummary: {
      ru: 'Ваш результат отражает субъективную выраженность усталости и её влияние на повседневную жизнь за последнюю неделю. Более высокий балл соответствует более выраженному влиянию усталости.',
      en: 'Your result reflects the subjective severity of fatigue and its impact on daily life over the past week. A higher score corresponds to a greater impact of fatigue.',
    },
    researchThreshold: {
      metricKey: 'sum',
      sumCutoff: 36,
      meanCutoff: 4,
      enabledForGeneralPublic: false,
    },
  },
  nextSteps: {
    approvalStatus: 'PENDING',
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
  adaptations: {
    ru: {
      languageVersion: 'ru-awaiting-official-license',
      languageRightsStatus: 'RIGHTS_NOT_CONFIRMED',
      title: 'Шкала тяжести усталости (FSS-9)',
      description: 'Оценка субъективной выраженности усталости за предшествующую неделю (ожидает лицензионного и научного утверждения).',
      instructions: 'Оцените степень согласия с каждым утверждением за предшествующую неделю от 1 до 7.',
      targetPopulation: 'Взрослые (требует клинического согласования для 40+)',
      recallPeriod: 'Предшествующая неделя',
      items: Array.from({ length: 9 }, (_, i) => `[Ожидает утверждённой лицензионной формулировки FSS-9 · пункт ${i + 1}]`),
      scaleMinLabel: '1 — Полностью не согласен',
      scaleMaxLabel: '7 — Полностью согласен',
      limitations: [
        'FSS-9 не устанавливает диагноз, причину усталости, биологический возраст или эффективность лечения.',
        'Официальный текст и клинические пороги заблокированы до завершения лицензионного и научного согласования.',
      ],
      authors: 'Krupp LB et al., 1989; RU-адаптации: Гаврилов и соавт. 2018 / Золотарева А.А. 2025',
      copyrightNotice: '© Dr. Lauren Krupp / Mapi Research Trust (права для электронного использования в VIReYou не подтверждены).',
      licenseReference: 'RIGHTS_NOT_CONFIRMED / LICENSE_PENDING (TOOL-FSS.01)',
      references: [
        { citation: 'Krupp LB et al. Arch Neurol. 1989;46(10):1121–1123.', doi: '10.1001/archneur.1989.00520460115022' },
        { citation: 'Gavrilov YV et al. Acta Neurol Scand. 2018.', doi: '10.1111/ane.12993' },
        { citation: 'Золотарева А.А., 2025.', doi: '10.11621/TEP-25-35' },
      ],
      comparableLanguageVersions: [],
    },
    en: {
      languageVersion: 'en-awaiting-official-license',
      languageRightsStatus: 'RIGHTS_NOT_CONFIRMED',
      title: 'Fatigue Severity Scale (FSS-9)',
      description: 'Assessment of subjective fatigue severity over the past week (awaiting licensing and scientific approval).',
      instructions: 'Rate how strongly you agree with each statement over the past week from 1 to 7.',
      targetPopulation: 'Adults (clinical review pending for 40+)',
      recallPeriod: 'Past week',
      items: Array.from({ length: 9 }, (_, i) => `[Awaiting licensed official FSS-9 wording · item ${i + 1}]`),
      scaleMinLabel: '1 — Strongly disagree',
      scaleMaxLabel: '7 — Strongly agree',
      limitations: [
        'FSS-9 does not establish a diagnosis, cause of fatigue, biological age, or treatment efficacy.',
        'Official wording and clinical thresholds remain locked until licensing and scientific approval.',
      ],
      authors: 'Krupp LB et al., 1989',
      copyrightNotice: '© Dr. Lauren Krupp / Mapi Research Trust (digital commercial rights not yet confirmed for VIReYou).',
      licenseReference: 'RIGHTS_NOT_CONFIRMED / LICENSE_PENDING (TOOL-FSS.01)',
      references: [
        { citation: 'Krupp LB et al. Arch Neurol. 1989;46(10):1121–1123.', doi: '10.1001/archneur.1989.00520460115022' },
      ],
      comparableLanguageVersions: [],
    },
  },
};

/** Alias retained for internal test compatibility. */
export const FSS9_SYNTHETIC = FATIGUE_RECOVERY_DEMO;

export const FREE_TOOLS: FreeToolDefinition[] = [FATIGUE_RECOVERY_DEMO, FSS9_VALIDATED_CONTRACT];

export function getToolBySlug(slug: string): FreeToolDefinition | null {
  return FREE_TOOLS.find((t) => t.slug === slug) || null;
}

export function getToolById(toolId: string): FreeToolDefinition | null {
  return FREE_TOOLS.find((t) => t.toolId === toolId) || null;
}

export function getCategory(id: ToolCategoryId): ToolCategoryDefinition | null {
  return TOOL_CATEGORIES.find((c) => c.id === id) || null;
}

/**
 * DEV-TOOLS-004 (§6) — Pure contract-swap helper for activating official FSS-9 once
 * licensing, clinical review, and approved RU/EN texts are confirmed by the owner.
 * Zero UI or backend code needs to be rewritten.
 */
const DEFAULT_APPROVED_FSS9_NEXT_STEPS: NextStepItem[] = [
  {
    id: 'fss9-ns-observe',
    audience: 'user',
    text: {
      ru: 'Используйте результат как ориентир самооценки и отслеживайте динамику при повторных прохождениях в личном кабинете.',
      en: 'Use this result as a self-report reference and track changes across repeat checks in your personal account.',
    },
  },
  {
    id: 'fss9-ns-doctor',
    audience: 'doctor',
    text: {
      ru: 'Если усталость сохраняется длительно, усиливается, не проходит после отдыха или мешает повседневным делам, обратитесь к врачу независимо от числового балла.',
      en: 'If fatigue persists, worsens, does not improve with rest, or limits daily activities, consult a doctor regardless of your numeric score.',
    },
  },
  {
    id: 'fss9-ns-urgent',
    audience: 'doctor',
    text: {
      ru: 'При внезапной сильной слабости, одышке, боли в груди, головокружении или предобморочном состоянии немедленно обратитесь за неотложной медицинской помощью.',
      en: 'Seek urgent medical care immediately if you experience sudden severe weakness, shortness of breath, chest pain, dizziness, or fainting.',
    },
  },
];

export function createApprovedFss9Definition(params: {
  ruItems: string[];
  enItems: string[];
  licenseReference: string;
  ruLanguageVersion: string;
  enLanguageVersion: string;
  ruInstructions?: string;
  enInstructions?: string;
  ruRecallPeriod?: string;
  enRecallPeriod?: string;
  ruItemLabels?: string[];
  enItemLabels?: string[];
  interpretationContractVersion?: string;
  interpretationBands?: InterpretationBand[];
  nextStepsItems?: NextStepItem[];
  retestIntervalDays?: number | null;
  ruAuthors?: string;
  enAuthors?: string;
  ruCopyrightNotice?: string;
  enCopyrightNotice?: string;
  ruReferences?: ToolReference[];
  enReferences?: ToolReference[];
  enableThresholdForPublic?: boolean;
}): FreeToolDefinition {
  if (params.ruItems.length !== 9 || params.enItems.length !== 9) {
    throw new Error('FSS-9 requires exactly 9 RU and 9 EN items');
  }
  return {
    ...FSS9_VALIDATED_CONTRACT,
    interpretation: {
      ...FSS9_VALIDATED_CONTRACT.interpretation,
      policy: 'approved',
      approvalStatus: 'APPROVED',
      contractVersion: params.interpretationContractVersion || 'fss-9-interp-approved-v1',
      ...(params.interpretationBands ? { bands: params.interpretationBands } : {}),
      researchThreshold: FSS9_VALIDATED_CONTRACT.interpretation.researchThreshold
        ? {
            ...FSS9_VALIDATED_CONTRACT.interpretation.researchThreshold,
            enabledForGeneralPublic: Boolean(params.enableThresholdForPublic),
          }
        : undefined,
    },
    nextSteps: {
      approvalStatus: 'APPROVED',
      contractVersion: params.interpretationContractVersion || 'fss-9-next-steps-v1',
      retestIntervalDays: params.retestIntervalDays ?? null,
      items:
        params.nextStepsItems && params.nextStepsItems.length > 0
          ? params.nextStepsItems
          : DEFAULT_APPROVED_FSS9_NEXT_STEPS,
    },
    release: {
      licenseStatus: 'CONFIRMED',
      methodVersionApproved: true,
      scientificReviewStatus: 'APPROVED',
      clinicalReviewStatus: 'APPROVED',
      publicationApprovalStatus: 'AUTHORIZED',
    },
    adaptations: {
      ru: {
        ...FSS9_VALIDATED_CONTRACT.adaptations.ru,
        languageVersion: params.ruLanguageVersion,
        languageRightsStatus: 'CONFIRMED',
        licenseReference: params.licenseReference,
        items: params.ruItems,
        ...(params.ruInstructions ? { instructions: params.ruInstructions } : {}),
        ...(params.ruRecallPeriod ? { recallPeriod: params.ruRecallPeriod } : {}),
        ...(params.ruItemLabels ? { itemLabels: params.ruItemLabels } : {}),
        ...(params.ruAuthors ? { authors: params.ruAuthors } : {}),
        ...(params.ruCopyrightNotice ? { copyrightNotice: params.ruCopyrightNotice } : {}),
        ...(params.ruReferences ? { references: params.ruReferences } : {}),
      },
      en: {
        ...FSS9_VALIDATED_CONTRACT.adaptations.en,
        languageVersion: params.enLanguageVersion,
        languageRightsStatus: 'CONFIRMED',
        licenseReference: params.licenseReference,
        items: params.enItems,
        ...(params.enInstructions ? { instructions: params.enInstructions } : {}),
        ...(params.enRecallPeriod ? { recallPeriod: params.enRecallPeriod } : {}),
        ...(params.enItemLabels ? { itemLabels: params.enItemLabels } : {}),
        ...(params.enAuthors ? { authors: params.enAuthors } : {}),
        ...(params.enCopyrightNotice ? { copyrightNotice: params.enCopyrightNotice } : {}),
        ...(params.enReferences ? { references: params.enReferences } : {}),
      },
    },
  };
}
