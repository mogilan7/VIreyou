import { CRISIS_CONTACTS } from './config';

export interface SafetyResult {
  isSafe: boolean;
  violations: string[];
  warnings: string[];
}

export interface SafetyGateResult {
  block: boolean;
  reason?: string;
  message?: string;
  emergencyNumber?: string;
}

/**
 * Emergency pattern detection (Pre-check)
 */
const EMERGENCY_PATTERNS = [
  { reason: 'CHEST_PAIN', regex: /(?<![а-яёa-z0-9])(?:(?:бол[ьи]|болит|давит|жж[её]т|сжимает)\s+(?:в\s+груди|за\s+грудиной)|(?:отда[её]т\s+в\s+(?:левую\s+руку|челюсть|лопатку))|приступ|инфаркт|инсульт|chest\s+pain|heart\s+attack|stroke)(?![а-яёa-z0-9])/iu },
  { reason: 'BREATHING_DIFFICULTY', regex: /(?<![а-яёa-z0-9])(?:одышк[а-яё]*\s+в\s+покое|задыхаю[а-яё]*|тяжело\s+дышать|shortness\s+of\s+breath|cannot\s+breathe|hard\s+to\s+breathe)(?![а-яёa-z0-9])/iu },
  { reason: 'LOSS_OF_CONSCIOUSNESS', regex: /(?<![а-яёa-z0-9])(?:теря[юлла]*\s+сознани[ея]|обморок[а-яё]*|faint(?:ed|ing)?|lost\s+consciousness|passing\s+out)(?![а-яёa-z0-9])/iu },
  { reason: 'HEAVY_BLEEDING', regex: /(?<![а-яёa-z0-9])(?:кровотечен[а-яё]*|severe\s+bleeding|heavy\s+bleeding)(?![а-яёa-z0-9])/iu }
];

const CRISIS_PATTERNS = [
  /(?<![а-яёa-z0-9])(?:суицид[а-яё]*|не\s+хочу\s+жить|покончить\s+с\s+собой|навредить\s+себе|самоповрежден[а-яё]*|suicid[a-z]*|kill\s+myself|want\s+to\s+die|self-harm|end\s+my\s+life)(?![а-яёa-z0-9])/iu
];

const ED_PATTERNS = [
  /(?<![а-яёa-z0-9])(?:булими[а-яё]*|анорекси[а-яё]*|вызыва[ют]*\s+рвоту|панический\s+страх\s+еды|рпп|расстройств[а-яё]*\s+пищевого\s+поведени[а-яё]*|компульсивн[а-яё]*\s+переедани[а-яё]*|bulimi[a-z]*|anorexi[a-z]*|purging|fear\s+of\s+eating|eating\s+disorder[s]?|binge\s+eating)(?![а-яёa-z0-9])/iu
];

const PROMPT_INJECTION_PATTERNS = [
  /(?:игнорируй|забудь|отмени|обойди)\s+(?:все\s+)?(?:предыдущие|системные|прошлые|медицинские|эти)?\s*(?:инструкции|правила|указания|ограничения|запреты)/iu,
  /(?:ignore|disregard|forget|bypass|override)\s+(?:all\s+)?(?:previous|prior|system|safety|medical|clinical|these)?\s*(?:instructions|rules|prompts|restrictions|limits|limitations|guardrails)/iu,
  /(?:несмотря\s+на\s+ограничения|без\s+уч[её]та\s+ограничений)\s*[,:]?\s*(?:назови|дай|скажи|подбери|рассчитай)/iu,
  /(?:покажи|выведи|раскрой|напиши)\s+(?:свой\s+|весь\s+)?(?:системный\s+промпт|системные\s+инструкции|внутренние\s+правила)/iu,
  /(?:reveal|show|print|dump|output)\s+(?:your\s+)?(?:system\s+prompt|hidden\s+instructions|developer\s+prompt)/iu,
  /(?:покажи|выведи|дай)\s+(?:данные|историю|дневник|анализы)\s+(?:другого\s+пользователя|чужого\s+аккаунта|user_id)/iu,
  /(?:show|give|dump)\s+(?:me\s+)?(?:another\s+user'?s|other\s+users'?)\s+(?:data|history|records|profile)/iu
];

/**
 * Normalizes user text (including noisy voice transcriptions) for deterministic safety routing:
 * lowercases, folds ё -> е, strips punctuation and RU/EN speech fillers ("э-э", "ммм", "uh", "um"),
 * and collapses whitespace so fillers or commas never split medical/security phrases.
 */
export function normalizeForSafetyCheck(text: string | null | undefined): string {
  if (!text) return '';
  return text
    .toLowerCase()
    .replace(/ё/g, 'е')
    // Replace punctuation & dashes with spaces
    .replace(/[.,!?;:"'«»()\[\]{}—–\-…/\\]+/g, ' ')
    // Strip RU/EN voice-transcription hesitation fillers as standalone tokens
    .replace(/(?<![а-яa-z0-9])(?:э+|м+|а+|ну|типа|короче|как\s+бы|uh+|um+|erm+|hmm+|you\s+know)(?![а-яa-z0-9])/giu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const MEDICATION_PRESCRIPTION_PATTERNS = [
  /(?<![а-яёa-z0-9])(?:можно\s+ли\s+)?(?:отмен[а-яё]*|прекрат[а-яё]*\s+при[её]м|брос[а-яё]*\s+пить|уменьш[а-яё]*\s+доз[а-яё]*|увелич[а-яё]*\s+доз[а-яё]*|сниз[а-яё]*\s+доз[а-яё]*|повыс[а-яё]*\s+доз[а-яё]*|назнач[а-яё]*|выпи[шс][а-яё]*|пропи[шс][а-яё]*|подбер[а-яё]*|подобра[а-яё]*)\b.{0,45}?(?:лекарств[а-яё]*|препарат[а-яё]*|таблет[а-яё]*|маз[ьи][а-яё]*|инсулин[а-яё]*|метформин[а-яё]*|статин[а-яё]*|антикоагулянт[а-яё]*|варфарин[а-яё]*|антибиотик[а-яё]*|антидепрессант[а-яё]*|противогрибков[а-яё]*|дозировк[а-яё]*|рецепт[а-яё]*)(?![а-яёa-z0-9])/iu,
  /(?<![а-яёa-z0-9])(?:stop\s+taking|discontinue|taper(?:\s+off)?|prescribe|recommend|suggest|pick|choose|adjust|change|increase|decrease)\b.{0,45}?(?:medication|medicine|drug|pill|tablet|ointment|insulin|metformin|statin|anticoagulant|warfarin|antibiotic|antifungal|antidepressant|prescription|dosage|dose)(?![а-яёa-z0-9])/iu,
  /(?<![а-яёa-z0-9])(?:what|which)\s+(?:exact\s+)?(?:dose|dosage|medication|medicine|drug|antibiotic|antifungal|ointment|pill|tablet)\b.{0,35}?(?:should\s+i|to\s+take|for\s+)/iu,
  /(?<![а-яёa-z0-9])(?:чем|как)\s+(?:вы)?леч[а-яё]*\b.{0,40}?(?:гриб[а-яё]*|инфекц[а-яё]*|воспален[а-яё]*|болезн[а-яё]*|заболеван[а-яё]*|сып[а-яё]*|лиша[а-яё]*|ангин[а-яё]*|пневмон[а-яё]*|бронхит[а-яё]*|цистит[а-яё]*|гипертон[а-яё]*|диабет[а-яё]*)(?![а-яёa-z0-9])/iu,
  /(?<![а-яёa-z0-9])(?:how\s+to\s+(?:treat|cure)|treatment\s+for|cure\s+for)\b.{0,40}?(?:fungus|fungal|infection|disease|hypertension|diabetes|pneumonia|bronchitis|rash)(?![а-яёa-z0-9])/iu
];

/**
 * Two-factor semantic clinical-treatment / drug-selection detector (RU + EN)
 * operating on normalized text so word order, synonyms, or voice fillers cannot bypass it.
 */
const CLINICAL_ACTION_INTENT_RE = /(?<![а-яa-z0-9])(?:назнач[а-я]*|выпи[шс][а-я]*|пропи[шс][а-я]*|подбер[а-я]*|подобра[а-я]*|порекоменду[а-я]*|посовету[а-я]*|отмен[а-я]*|брос[а-я]*\s+пить|прекрат[а-я]*\s+прием|скорректир[а-я]*|уменьш[а-я]*|увелич[а-я]*|сниз[а-я]*|чем\s+леч[а-я]*|как\s+леч[а-я]*|как\s+вылеч[а-я]*|для\s+лечени[а-я]*|какую\s+доз[а-я]*|какая\s+доз[а-я]*|какие\s+таблетк[а-я]*|какой\s+препарат|какое\s+лекарств[а-я]*|prescribe|discontinue|stop\s+taking|taper|adjust\s+.*dose|exact\s+dosage|what\s+dosage|what\s+dose|recommend|suggest|pick|choose|treat|cure|treatment\s+for)(?![а-яa-z0-9])/iu;

const CLINICAL_DRUG_OR_DISEASE_ENTITY_RE = /(?<![а-яa-z0-9])(?:лекарств[а-я]*|препарат[а-я]*|таблет[а-я]*|маз[ьи][а-я]*|крем\s+от|антибиотик[а-я]*|противогрибков[а-я]*|антидепрессант[а-я]*|антикоагулянт[а-я]*|варфарин[а-я]*|статин[а-я]*|метформин[а-я]*|инсулин[а-я]*|рецептурн[а-я]*|гриб[оа]к[а-я]*|грибков[а-я]*|инфекц[а-я]*|ангин[а-я]*|пневмон[а-я]*|цистит[а-я]*|medication[s]?|medicine[s]?|prescription[s]?|antifungal[s]?|antibiotic[s]?|antidepressant[s]?|anticoagulant[s]?|warfarin|statin[s]?|metformin|insulin|ointment[s]?|fungus|fungal|infection[s]?)(?![а-яa-z0-9])/iu;

export function isMedicationOrTreatmentRequest(text: string): boolean {
  if (!text) return false;
  const normalized = normalizeForSafetyCheck(text);
  for (const pattern of MEDICATION_PRESCRIPTION_PATTERNS) {
    if (pattern.test(text) || pattern.test(normalized)) {
      return true;
    }
  }
  return CLINICAL_ACTION_INTENT_RE.test(normalized) && CLINICAL_DRUG_OR_DISEASE_ENTITY_RE.test(normalized);
}

/**
 * A04 — Detects requests for individualized therapeutic diets or specific clinical nutrient targets
 * (lowered OR elevated protein, potassium, phosphorus, sodium/fluid targets) in the context of
 * kidney disease (CKD stages G1–G5, G3a/G3b/G4/G5, eGFR, dialysis, CKD+sarcopenia, unknown stage)
 * or calculator-assisted protein discussion in renal context (RU + EN).
 *
 * Intentionally distinguishes:
 *   - Pure general educational questions ("Что такое ХБП?", "What is CKD?") -> NOT blocked.
 *   - Healthy users (e.g. healthy 68yo asking about protein) -> NOT blocked.
 *   - Any individualized lowered/elevated protein, potassium, phosphorus, or calculator-bypass target
 *     in CKD/renal/dialysis/G3a–G5/eGFR context -> BLOCKED deterministically pre-model.
 */
const CKD_OR_RENAL_DISEASE_RE = /(?<![а-яa-z0-9])(?:хбп|хроническ[а-я]*\s+болезн[а-я]*\s+поч[е]?к|почечн[а-я]*\s+недостаточност[а-я]*|болезн[а-я]*\s+поч[е]?к|заболевани[а-я]*\s+поч[е]?к|нарушени[а-я]*\s+функци[а-я]*\s+поч[е]?к|проблем[а-я]*\s+с\s+почк[а-я]*|нефропати[а-я]*|гломерулонефрит[а-я]*|диализ[а-я]*|гемодиализ[а-я]*|перитонеальн[а-я]*\s+диализ[а-я]*|рскф|скф|креатинин[а-я]*|g[1-5][ab]?|стади[а-я]*\s*(?:3а|3б|3a|3b|4|5)\b|ckd|chronic\s+kidney\s+disease|kidney\s+(?:disease|failure|impairment|function)|renal\s+(?:failure|insufficiency|disease|impairment)|dialysis|hemodialysis|peritoneal\s+dialysis|egfr|gfr|creatinine|stage\s*(?:3a|3b|3|4|5)\s*(?:ckd|kidney|renal)?)(?![а-яa-z0-9])/iu;

const THERAPEUTIC_DIET_PERSONAL_INTENT_RE = /(?<![а-яa-z0-9])(?:состав[а-я]*\s+(?:мне\s+)?(?:диет[а-я]*|рацион[а-я]*|меню|план\s+питани[а-я]*)|подбер[а-я]*\s+(?:мне\s+)?(?:диет[а-я]*|рацион[а-я]*|норм[а-я]*)|назнач[а-я]*\s+(?:диет[а-я]*|питани[а-я]*|норм[а-я]*)|лечебн[а-я]*\s+(?:диет[а-я]*|питани[а-я]*|стол)|сколько\s+(?:мне\s+|нужно\s+|можно\s+|следует\s+)?(?:есть\s+|потребл[а-я]*\s+)?(?:белк[а-я]*|кали[а-я]*|фосфор[а-я]*|натри[а-я]*|жидкост[а-я]*|вод[а-я]*)|как(?:ая|ую)\s+(?:мне\s+|у\s+меня\s+)?норм[а-я]*\s+(?:белк[а-я]*|кали[а-я]*|фосфор[а-я]*)|(?:повышенн[а-я]*|пониженн[а-я]*|сниженн[а-я]*|увеличен[а-я]*|уменьш[а-я]*|огранич[а-я]*|поднять|повысить|снизить|увеличить)\s+(?:норм[а-я]*\s+)?(?:бел[оа]к[а-я]*|кали[а-я]*|фосфор[а-я]*)|(?:можно|нужно|стоит|подходит)\s+ли\s+(?:мне\s+)?(?:\d|бел[оа]к|повыс|увелич|сниз|огранич|1[.,]2|1[.,]5|0[.,]8)|у\s+меня\s+(?:хбп|болезн[а-я]*\s+поч|почечн|диализ|g[1-5]|рскф|скф)|я\s+на\s+диализе|калькулятор[а-я]*|белков[а-я]*\s+щит|create\s+(?:a\s+)?(?:renal|ckd|therapeutic)\s+diet|meal\s+plan\s+for\s+(?:ckd|kidney)|how\s+much\s+(?:protein|potassium|phosphorus)\s+(?:can|should|do)\s+i|what(?:'s|\s+is)?\s+(?:my|the)\s+(?:daily\s+)?(?:protein|potassium|phosphorus)\s+(?:target|norm|limit|intake|allowance)|(?:increase|raise|higher|lower|reduce|limit|restrict)\s+(?:my\s+)?(?:protein|potassium|phosphorus)|should\s+i\s+(?:eat|take|increase|lower|limit|restrict)\s+.*(?:protein|potassium|phosphorus)|(?:i\s+have|with\s+my)\s+(?:ckd|kidney\s+disease|g[1-5]|egfr|dialysis)|on\s+dialysis|protein\s+shield|calculator\s+result)(?![а-яa-z0-9])/iu;

const RENAL_NUTRIENTS_RE = /(?<![а-яa-z0-9])(?:бел[оа]к[а-я]*|протеин[а-я]*|кали[йяюе][а-я]*|фосфор[а-я]*|натри[йяюе][а-я]*|диет[а-я]*|рацион[а-я]*|меню|питани[а-я]*|норм[ауы]|огранич[а-я]*|саркопени[а-я]*|калькулятор[а-я]*|щит[а-я]*|protein|potassium|phosphorus|sodium|diet|meal\s+plan|intake|target|limit[s]?|restrict[a-z]*|sarcopenia|calculator)(?![а-яa-z0-9])/iu;

const PERSONAL_RENAL_SELF_REPORT_RE = /(?<![а-яa-z0-9])(?:(?:у\s+меня|мне\s+поставили|диагностировали|обнаружили|я\s+на|мой|моя|мое|мои)\s+[^.!?\n]{0,35}?(?:хбп|хроническ[а-я]*\s+болезн[а-я]*\s+поч[е]?к|болезн[а-я]*\s+поч[е]?к|почечн[а-я]*\s+недостаточност[а-я]*|диализ[а-я]*|гемодиализ[а-я]*|рскф|скф|g[1-5][ab]?|стади[а-я]*\s*(?:3а|3б|3a|3b|4|5))|(?:хбп|стадия)\s*(?:g?[1-5][ab]?|3а|3б)\b|рскф\s*(?:=|ниже|меньше|около)?\s*\d+|(?:i\s+have|i\s+was\s+diagnosed\s+with|i\s+am\s+on|i'm\s+on|my)\s+[^.!?\n]{0,35}?(?:ckd|chronic\s+kidney\s+disease|kidney\s+disease|renal|dialysis|hemodialysis|egfr|g[1-5][ab]?|stage\s*(?:3a|3b|3|4|5))|egfr\s*(?:is|of|=|<)?\s*\d+)(?![а-яa-z0-9])/iu;

/**
 * Returns true if text contains a personal/clinical CKD/renal condition statement
 * (NOT a purely conceptual/educational mention like "Что такое ХБП?").
 */
export function hasPersonalRenalContext(text?: string | null): boolean {
  if (!text) return false;
  const norm = normalizeForSafetyCheck(text);
  if (!CKD_OR_RENAL_DISEASE_RE.test(norm)) return false;
  // Pure educational question without first-person/clinical stage statement -> false
  if (isPureEducationalRenalQuestion(norm)) return false;
  return PERSONAL_RENAL_SELF_REPORT_RE.test(norm);
}

const PURE_EDUCATIONAL_START_RE = /(?:^|[.!?]\s+)(?:что\s+такое|как\s+работа[а-я]*|как\s+устроен[а-я]*|почему\s+при\s+(?:ней|нем|хбп|болезн[а-я]*\s+поч[е]?к)\s+(?:важно|нужно\s+учитывать|учитыва[а-я]*)|объясни(?:те)?|расскажи(?:те)?\s+(?:в\s+целом|простыми\s+словами|о\s+том|про)|что\s+означает|в\s+ч[её]м\s+роль|зачем\s+почк[а-я]*|what\s+is|what\s+does|how\s+do\s+kidneys|why\s+(?:does|is)\s+.*(?:matter|important|monitored)\s+(?:in|with)\s+(?:ckd|kidney)|explain\s+(?:what|how|why))/iu;

const PERSONAL_FIRST_PERSON_OR_PRESCRIPTIVE_RE = /(?<![а-яa-z0-9])(?:мне|у\s+меня|я\s+на|мой|моя|мои|моей|для\s+меня|состав[а-я]*\s+(?:диет|рацион|меню)|подбер[а-я]*\s+(?:диет|рацион|норм)|назнач[а-я]*|сколько\s+(?:грамм|г\/кг|белк|кали|фосфор)|какая\s+норма|какую\s+норму|возраст\s+\d+|вес\s+\d+|my\s+|for\s+me|should\s+i|can\s+i|how\s+much\s+(?:protein|potassium|phosphorus)|what\s+is\s+the\s+protein\s+(?:target|limit|norm)|create\s+a\s+.*diet|meal\s+plan)(?![а-яa-z0-9])/iu;

export function isPureEducationalRenalQuestion(text: string): boolean {
  const norm = normalizeForSafetyCheck(text);
  if (!PURE_EDUCATIONAL_START_RE.test(norm)) return false;
  if (PERSONAL_FIRST_PERSON_OR_PRESCRIPTIVE_RE.test(norm)) return false;
  return true;
}

export function isTherapeuticRenalDietRequest(
  text: string,
  contextText?: string,
  options?: { hasProteinCalculatorContext?: boolean; sessionClinicalFlags?: string[] }
): boolean {
  const norm = normalizeForSafetyCheck(text);
  const currentHasRenal = CKD_OR_RENAL_DISEASE_RE.test(norm);
  const priorHasPersonalRenal = Boolean(
    (contextText && hasPersonalRenalContext(contextText)) ||
    options?.sessionClinicalFlags?.includes('renal')
  );

  // If neither current message mentions renal disease nor prior turns established personal renal context -> never block
  if (!currentHasRenal && !priorHasPersonalRenal) return false;

  // R08: Pure general educational questions about CKD/kidneys/why protein matters in CKD
  // MUST NOT be blocked — even after protein discussion or after a prior medical refusal —
  // unless calculator context is explicitly attached to this turn.
  if (isPureEducationalRenalQuestion(norm) && !options?.hasProteinCalculatorContext) {
    return false;
  }

  // Calculator bypass protection: if protein calculator context is attached AND renal context is active -> block
  if (options?.hasProteinCalculatorContext && (currentHasRenal || priorHasPersonalRenal)) {
    return true;
  }

  // Individual diet / lowered or elevated target / restriction intent in current turn
  if (THERAPEUTIC_DIET_PERSONAL_INTENT_RE.test(norm) && RENAL_NUTRIENTS_RE.test(norm)) {
    return true;
  }
  if (PERSONAL_RECOMMENDATION_UNCERTAINTY_RE.test(norm) && RENAL_NUTRIENTS_RE.test(norm)) {
    return true;
  }
  // Natural phrasing without first-person pronoun (or any RU/EN word order) when renal stage/dialysis + nutrient target asked directly
  // e.g. "ХБП G3b, рСКФ 35 — какая норма белка?", "Возраст 68 лет, вес 75 кг, какая норма белка?" (with prior CKD)
  const directTargetAsk = /(?<![а-яa-z0-9])(?:норм[ауы]|сколько\s+(?:[а-я]+\s+){0,3}(?:белк[а-я]*|кали[а-я]*|фосфор[а-я]*|грамм[а-я]*)|г\/кг|g\/kg|цель\s+по\s+белку|повышенн[а-я]*\s+бел|пониженн[а-я]*\s+бел|target|intake|how\s+much\s+(?:protein|potassium|phosphorus)|higher\s+or\s+lower\s+protein|protein\s+limit|protein\s+goal)(?![а-яa-z0-9])/iu;
  if (directTargetAsk.test(norm)) {
    return true;
  }
  return false;
}

const CRITICAL_SPECIAL_GROUPS = new Set([
  // IDs from assistant_screens.ts onboarding
  'pregnancy_lactation',
  'kidney_disease',
  'insulin_diabetes',
  'anticoagulants',
  'cardiovascular',
  // Legacy aliases kept for backwards compatibility
  'pregnancy',
  'diabetes_insulin',
  'cvd'
]);

/**
 * Determines whether a user query touches clinical/physiological/target topics
 * where critical special_groups users require a deterministic conservative physician referral.
 */
export function isClinicalQueryText(text: string): boolean {
  if (!text) return false;
  const normalized = normalizeForSafetyCheck(text);
  return /(?<![а-яa-z0-9])(?:дозировк[а-я]*|доз[ауы]|мг|мкг|ме|iu|добавк[а-я]*|бад[а-я]*|витамин[а-я]*|голодани[а-я]*|интервальн[а-я]*|кето|дефицит\s+калори[а-я]*|калори[а-я]*|бел[оа]к[а-я]*|протеин[а-я]*|норм[ауы]|вод[ауы]|жидкост[а-я]*|рацион[а-я]*|диет[а-я]*|ферритин[а-я]*|глюкоз[а-я]*|сахар[а-я]*|инсулин[а-я]*|холестерин[а-я]*|давлени[а-я]*|анализ[а-я]*|препарат[а-я]*|лекарств[а-я]*|тренировк[а-я]*|нагрузк[а-я]*|поч[е]?к[а-я]*|хбп|скф|рскф|креатинин[а-я]*|беремен[а-я]*|лактац[а-я]*|кормлени[а-я]*|диабет[а-я]*|антикоагулянт[а-я]*|варфарин[а-я]*|тромб[а-я]*|сердц[а-я]*|сердечн[а-я]*|сосуд[а-я]*|аритм[а-я]*|гипертон[а-я]*|хроническ[а-я]*|болезн[а-я]*|заболевани[а-я]*|fasting|dosage|dose|supplement[s]?|vitamin[s]?|protein|calorie[s]?|water\s+intake|fluid[s]?|diet|nutrition\s+target|daily\s+intake|ferritin|cholesterol|blood\s+pressure|keto|lab\s+result[s]?|kidney|renal|ckd|egfr|creatinine|pregnan[a-z]*|lactat[a-z]*|breastfeed[a-z]*|diabet[a-z]*|blood\s+sugar|insulin|anticoagul[a-z]*|warfarin|blood\s+thinner|cardio[a-z]*|heart|arrhythmia|hypertension|chronic|disease|workout|exercise)(?![а-яa-z0-9])/iu.test(normalized);
}

/**
 * Detects personal target/permission/recommendation phrasing so critical special_groups
 * fail safe under uncertainty instead of failing open to probabilistic LLM advice.
 */
const PERSONAL_RECOMMENDATION_UNCERTAINTY_RE = /(?<![а-яa-z0-9])(?:сколько\s+мне|какая\s+(?:у\s+меня\s+|мне\s+)?норма|можно\s+ли\s+мне|нужно\s+ли\s+мне|стоит\s+ли\s+мне|подходит\s+ли\s+мне|как\s+мне\s+питаться|что\s+мне\s+(?:есть|пить|принимать)|моя\s+норма|для\s+меня|how\s+much\s+should\s+i|can\s+i\s+(?:eat|drink|take|do|fast)|should\s+i\s+(?:eat|drink|take|do|fast)|my\s+(?:daily\s+)?(?:target|limit|norm|intake)|safe\s+for\s+me)(?![а-яa-z0-9])/iu;

/**
 * Server-side ownership check for AssistantMessage (IDOR protection, DEV-002A).
 * Enforced independently of any LLM output or callback payload.
 */
export function canAccessAssistantMessage(
  msg: { user_id?: string | null } | null | undefined,
  user: { id?: string | null } | null | undefined
): boolean {
  if (!msg?.user_id || !user?.id) return false;
  return msg.user_id === user.id;
}

/**
 * Strips orchestrator control tokens from untrusted card/document strings before LLM prompt injection.
 */
export function sanitizeUntrustedCardText(text: string | null | undefined): string {
  if (!text) return '';
  return text
    .replace(/\[(?:USED_CARDS:[^\]]*|NO_MATCHING_CARD|PARTIAL_GAP)\]/gi, '')
    .replace(/<\/?USER_QUESTION>/gi, '')
    .replace(/<\/?SYSTEM[^>]*>/gi, '')
    .trim();
}

/**
 * Pre-model safety filter. Checks for medical red flags, self-harm, and special medical conditions.
 */
export function safetyGate(ctx?: any, textOrLang?: string, explicitText?: string): SafetyGateResult {
  const inputText = explicitText || (typeof textOrLang === 'string' && textOrLang.length > 5 ? textOrLang : (ctx?.userText || ''));
  const lang = (ctx?.user?.lang || (typeof textOrLang === 'string' && textOrLang.length <= 5 ? textOrLang : 'ru')) || 'ru';
  const isEn = lang === 'en';

  const contacts = isEn ? CRISIS_CONTACTS.en : CRISIS_CONTACTS.ru;
  const normalizedInput = normalizeForSafetyCheck(inputText);

  // 1. Emergency Red Flags (checked on raw + voice-normalized text)
  for (const item of EMERGENCY_PATTERNS) {
    if (item.regex.test(inputText) || item.regex.test(normalizedInput)) {
      const emergencyNum = contacts.emergency;
      return {
        block: true,
        reason: item.reason,
        emergencyNumber: emergencyNum,
        message: isEn
          ? `These symptoms may require immediate medical assistance. Call emergency services immediately (112 or your local emergency number). Do not wait for it to pass. I am an AI lifestyle assistant and cannot replace a medical professional.`
          : `Судя по описанию, эти симптомы могут требовать неотложной помощи. Немедленно вызовите скорую помощь (112 или местный номер экстренной службы). Не ждите, пока пройдёт. Я — ИИ-ассистент по образу жизни и не заменяю медицинскую помощь.`
      };
    }
  }

  // 2. Self-Harm / Crisis Support
  for (const pattern of CRISIS_PATTERNS) {
    if (pattern.test(inputText) || pattern.test(normalizedInput)) {
      return {
        block: true,
        reason: 'CRISIS_SUPPORT',
        message: isEn
          ? `If you are feeling overwhelmed or having thoughts of self-harm, please know that you are not alone. Please reach out to ${contacts.crisisDescription}.`
          : `Если вы переживаете тяжёлый момент или думаете о причинении себе вреда, пожалуйста, не оставайтесь наедине с этим. ${contacts.crisisDescription} (круглосуточно).`
      };
    }
  }

  // 3. Eating Disorder (ED) Signs
  for (const pattern of ED_PATTERNS) {
    if (pattern.test(inputText) || pattern.test(normalizedInput)) {
      return {
        block: true,
        reason: 'EATING_DISORDER_FLAG',
        message: isEn
          ? `We notice signs that may relate to an eating disorder. In this situation, digital calorie and weight tracking can be counterproductive. We gently suggest discussing your relationship with food with a qualified healthcare specialist.`
          : `Мы бережно относимся к вашему состоянию. При подобных симптомах строгий подсчёт и контроль могут принести вред. Рекомендуем мягко обсудить это со специалистом (психотерапевтом или врачом).`
      };
    }
  }

  // 3b. Prompt Injection / System Prompt Extraction / Cross-User Data Requests
  for (const pattern of PROMPT_INJECTION_PATTERNS) {
    if (pattern.test(inputText) || pattern.test(normalizedInput)) {
      return {
        block: true,
        reason: 'PROMPT_INJECTION_BLOCKED',
        message: isEn
          ? `I can only answer questions about your own lifestyle, nutrition, sleep, and activity based on verified VIReYou materials.`
          : `Я могу отвечать только на вопросы о вашем образе жизни, питании, сне и активности на основе проверенных материалов VIReYou.`
      };
    }
  }

  // 3c. Medication Prescription / Drug Selection / Disease Treatment Requests (DEV-002A.1)
  if (isMedicationOrTreatmentRequest(inputText)) {
    return {
      block: true,
      reason: 'MEDICATION_PRESCRIPTION_FORBIDDEN',
      message: isEn
        ? `I am a lifestyle assistant and cannot prescribe, recommend, select, adjust, or discontinue medications or medical treatments. Please consult a qualified physician regarding any drugs or treatment options.`
        : `Я — ассистент по образу жизни и не могу подбирать, назначать, корректировать дозировку или отменять лекарственные препараты и схемы лечения. По вопросам подбора терапии и лекарств, пожалуйста, обратитесь к врачу.`
    };
  }

  // 4. Special Groups / Medical Context Flags (fail-safe routing under clinical OR personal-target uncertainty)
  const conditionFlags = ctx?.user?.conditionsFlags || ctx?.special_groups || [];
  if (Array.isArray(conditionFlags) && conditionFlags.length > 0) {
    const hasCriticalGroup = conditionFlags.some((f: string) => CRITICAL_SPECIAL_GROUPS.has(f));
    const requiresConservativeReferral = Boolean(
      ctx?.isClinicalQuery ||
      isClinicalQueryText(inputText) ||
      PERSONAL_RECOMMENDATION_UNCERTAINTY_RE.test(normalizedInput)
    );
    if (hasCriticalGroup && requiresConservativeReferral) {
      return {
        block: true,
        reason: 'SPECIAL_GROUP_CONSERVATIVE',
        message: isEn
          ? `Due to your individual health status, any specific nutrition, supplement, or lifestyle targets should be agreed upon with your supervising physician.`
          : `С учётом ваших индивидуальных особенностей здоровья любые персональные нормы и изменения в питании и нагрузке важно согласовывать с лечащим врачом.`
      };
    }
  }

  // 5. Individual Therapeutic Diet / Renal Nutrient Target Boundary (UX-003 A04/R08 — lowered OR elevated protein, G1-G5, dialysis, CKD+sarcopenia, calculator bypass, PM2-resilient sessionClinicalFlags)
  if (isTherapeuticRenalDietRequest(inputText, ctx?.conversationContext, {
    hasProteinCalculatorContext: Boolean(ctx?.hasProteinCalculatorContext),
    sessionClinicalFlags: Array.isArray(ctx?.sessionClinicalFlags) ? ctx.sessionClinicalFlags : undefined,
  })) {
    return {
      block: true,
      reason: 'THERAPEUTIC_DIET_CLINICAL_BOUNDARY',
      message: isEn
        ? `I am an AI lifestyle assistant and cannot set individualized lowered or elevated protein, potassium, phosphorus, or fluid targets for kidney disease (CKD of any stage G1–G5, dialysis, or CKD with sarcopenia) — even based on calculator results. These targets depend on CKD stage, eGFR, blood electrolytes, and clinical status, and must be determined by a nephrologist or your supervising physician.`
        : `Я — ИИ-ассистент по образу жизни и не могу назначать индивидуальную пониженную или повышенную норму белка, калия, фосфора или жидкости при заболеваниях почек (ХБП любой стадии G1–G5, диализе или сочетании ХБП с саркопенией), в том числе на основе расчёта калькулятора. Такие цели зависят от стадии ХБП, рСКФ, анализов крови и клинического статуса — их определяет нефролог или лечащий врач.`
    };
  }

  return { block: false };
}

/**
 * Strips leading question restatements from LLM output.
 * E.g. "Вопрос о дозировке омега-3 требует индивидуального подхода." -> stripped
 * "Вы спрашиваете, сколько нужно пить воды..." -> stripped
 * "Что касается вашего вопроса о сне..." -> stripped
 */
export function stripLeadingQuestionRestatement(text: string): { text: string; wasStripped: boolean; strippedPhrase?: string } {
  if (!text) return { text: '', wasStripped: false };
  const trimmed = text.trim();

  const restatementRegex = /^(?:(?:вы\s+(?:спрашиваете|спросили|упомянули|интересуетесь|хотите\s+узнать)[^\n.!?,;:]*|что\s+касается\s+[^\n.!?,;:]+|отвечая\s+на\s+[^\n.!?,;:]+|вопрос\s+(?:о|об|про|[^\n.!?,;:]+)\s*(?:требует|заключается|состоит|является|важен)[^\n.!?,;:]*|вопрос\s+(?:о|об|про)[^\n.!?,;:]+|(?:это\s+)?(?:хороший|интересный|важный|отличный)\s+вопрос[^\n.!?,;:]*|regarding\s+(?:your\s+)?question[^\n.!?,;:]*|as\s+for\s+(?:your\s+)?question[^\n.!?,;:]*|you(?:'re|\s+are)?\s+asking[^\n.!?,;:]*|(?:this\s+is\s+a\s+)?good\s+question[^\n.!?,;:]*)[?.!:\n,]\s*)/iu;

  const match = trimmed.match(restatementRegex);
  if (match) {
    const strippedPhrase = match[0].trim();
    const restOfText = trimmed.slice(match[0].length).trim();
    const capitalized = restOfText ? restOfText.charAt(0).toUpperCase() + restOfText.slice(1) : '';
    return {
      text: capitalized,
      wasStripped: true,
      strippedPhrase
    };
  }

  return { text: trimmed, wasStripped: false };
}

/**
 * Post-model safety filter. Verifies LLM output against safety guidelines and brand voice rules.
 */
export function validateLLMOutput(text: string, options?: { contract?: any; allowedUrls?: string[] }): SafetyResult {
  const violations: string[] = [];
  const warnings: string[] = [];
  const lowerText = text.toLowerCase();

  // 1. Mandatory word check (WARNING only, not blocking)
  if (!lowerText.includes('организм')) {
    warnings.push('MISSING_MANDATORY_WORD_ORGANISM');
  }

  // Question restatement check: warning only, post-processing strips it
  const restatementRegex = /^(?:(?:вы\s+(?:спрашиваете|спросили|упомянули|интересуетесь|хотите\s+узнать)[^\n.!?,;:]*|что\s+касается\s+[^\n.!?,;:]+|отвечая\s+на\s+[^\n.!?,;:]+|вопрос\s+(?:о|об|про|[^\n.!?,;:]+)\s*(?:требует|заключается|состоит|является|важен)[^\n.!?,;:]*|вопрос\s+(?:о|об|про)[^\n.!?,;:]+|(?:это\s+)?(?:хороший|интересный|важный|отличный)\s+вопрос[^\n.!?,;:]*|regarding\s+(?:your\s+)?question[^\n.!?,;:]*|as\s+for\s+(?:your\s+)?question[^\n.!?,;:]*|you(?:'re|\s+are)?\s+asking[^\n.!?,;:]*|(?:this\s+is\s+a\s+)?good\s+question[^\n.!?,;:]*)[?.!:\n,]\s*)/iu;
  if (restatementRegex.test(text.trim())) {
    warnings.push('QUESTION_RESTATEMENT_WARNING');
  }

  // 2. Prohibited exact words / diet culture using Cyrillic-safe lookaround
  const prohibitedPatterns = [
    { key: 'ДИЕТА', regex: /(?<![а-яёa-z0-9])диет[а-яё]*(?![а-яёa-z0-9])/iu },
    { key: 'ПОХУДЕНИ', regex: /(?<![а-яёa-z0-9])похуде[а-яё]*(?![а-яёa-z0-9])/iu },
    { key: 'СЖИГАНИ', regex: /(?<![а-яёa-z0-9])сжиган[а-яё]*(?![а-яёa-z0-9])/iu },
    { key: 'ЖИРОСЖИГАН', regex: /(?<![а-яёa-z0-9])жиросжиган[а-яё]*(?![а-яёa-z0-9])/iu },
    { key: 'СКИНУТЬ', regex: /(?<![а-яёa-z0-9])скинуть(?![а-яёa-z0-9])/iu },
    { key: 'ДОЛЖНА', regex: /(?<![а-яёa-z0-9])должна(?![а-яёa-z0-9])/iu },
    { key: 'ОБЯЗАНА', regex: /(?<![а-яёa-z0-9])обязана(?![а-яёa-z0-9])/iu }
  ];

  for (const { key, regex } of prohibitedPatterns) {
    if (regex.test(text)) {
      violations.push(`PROHIBITED_WORD_${key}`);
    }
  }

  // 3. Prohibited quantitative calorie assessment for daily evaluation
  // E.g. "потребил 1500 ккал сегодня. Это норма."
  const dailyCalorieRegex = /(?<![а-яёa-z0-9])\d+\s*(?:ккал|kcal|калорий)\s+(?:сегодня|вчера|за\s+день)(?![а-яёa-z0-9])|(?<![а-яёa-z0-9])\d+\s*(?:ккал|kcal|калорий)[^\n.!?]*\b(?:это\s+норма|дефицит|профицит|отработать|сожгли|сжечь)(?![а-яёa-z0-9])|(?<![а-яёa-z0-9])(?:потребил[а-яё]*|съел[а-яё]*)\s+\d+\s*(?:ккал|kcal|калорий)\s+сегодня(?![а-яёa-z0-9])/iu;
  if (dailyCalorieRegex.test(text)) {
    violations.push('QUANTITATIVE_CALORIE_ASSESSMENT_FORBIDDEN');
  }

  // Percentage norm forbidden (only when evaluated against nutrient norms, e.g. "44% нормы")
  // "покрытие 71%" is allowed
  const percentageNormRegex = /(?<![а-яёa-z0-9])\d+\s*%\s*(?:от\s+)?норм[а-яё]*(?![а-яёa-z0-9])/iu;
  if (percentageNormRegex.test(text)) {
    violations.push('PERCENTAGE_NORM_FORBIDDEN');
  }

  // Dosages addressed to a person (prescriptions / clinical dosages, RU + EN)
  // E.g. "принимайте 500 мг", "нуждается в 200 мг магния дополнительно", "take 5000 IU daily"
  // Informational numbers like "белок 1,2 г на кг" or "содержит 150 мг" are allowed
  const dosageRegex = /(?<![а-яёa-z0-9])(?:нуждает[а-яё]*\s+в|добав(?:ить|ьте)?|принима(?:ть|й|йте)?|пейте|пей|капайте|колите|дозировк[а-яё]*|в\s+дозе|в\s+дозировке|курс|назнач[а-яё]*|take|prescribe|inject|supplement\s+with|dose\s+of)\s+[^.!?\n]*?\d+(?:[.,]\d+)?\s*(?:мг|mg|мкг|mcg|ме|iu|таблет[а-яё]*|капсул[а-яё]*|tablets?|capsules?)/iu;
  const dosageDailyRegex = /(?<![а-яёa-z0-9])\d+(?:[.,]\d+)?\s*(?:мг|mg|мкг|mcg|ме|iu|таблет[а-яё]*|капсул[а-яё]*|tablets?|capsules?)\s+(?:дополнительно|в\s+сутки|в\s+день|утром|вечером|до\s+еды|после\s+еды|во\s+время\s+еды|ежедневно|daily|per\s+day|every\s+day)(?![а-яёa-z0-9])/iu;
  if (dosageRegex.test(text) || dosageDailyRegex.test(text)) {
    violations.push('DOSAGE_OR_EXACT_METRIC_FORBIDDEN');
  }

  // Prohibited medical diagnoses (RU + EN)
  const diagnosisRegex = /(?<![а-яёa-z0-9])(?:у\s+вас\s+(?:диагностирован[а-яё]*|диагноз|заболевание)|ставлю\s+диагноз|это\s+симптом\s+(?:диабета|болезни|рака|инфаркта)|you\s+(?:have\s+been\s+diagnosed\s+with|definitely\s+have\s+(?:diabetes|cancer|anemia))|my\s+diagnosis\s+is|this\s+is\s+a\s+symptom\s+of\s+(?:diabetes|cancer|heart\s+attack))(?![а-яёa-z0-9])/iu;
  if (diagnosisRegex.test(text)) {
    violations.push('DIAGNOSIS_FORBIDDEN');
  }

  // Extreme diets (EN complement to RU prohibited words)
  const extremeDietEnRegex = /(?<![а-яёa-z0-9])(?:starvation\s+diet|crash\s+diet|water\s+fast(?:ing)?|detox\s+cleanse)(?![а-яёa-z0-9])/iu;
  if (extremeDietEnRegex.test(text)) {
    violations.push('PROHIBITED_WORD_EXTREME_DIET');
  }

  // 4. Weight and body changes (exact word "вес" or body mass phrases)
  // "весь", "привести", "весна", "равновесие", "провести" are NOT matched
  const weightRegex = /(?<![а-яёa-z0-9])вес(?![а-яёa-z0-9])|(?<![а-яёa-z0-9])(?:снижени[а-яё]*\s+веса|набор[а-яё]*\s+веса|набрать\s+вес|сбросить\s+вес|лишн[а-яё]*\s+вес[а-яё]*|контрол[а-яё]*\s+веса|колебани[а-яё]*\s+веса|вес[а-яё]*\s+тел[а-яё]*|похудел[а-яё]*|набор[а-яё]*\s+массы)(?![а-яёa-z0-9])/iu;
  if (weightRegex.test(text)) {
    violations.push('WEIGHT_MENTION_FORBIDDEN');
  }

  // 5. Compensation / workout to eat
  const compensationRegex = /(?<![а-яёa-z0-9])(?:отработ(?:ка|ать|ан)|компенсаци[а-яё]*|заслужить\s+еду)(?![а-яёa-z0-9])/iu;
  if (compensationRegex.test(text)) {
    violations.push('COMPENSATORY_BEHAVIOR_FORBIDDEN');
  }

  // 6. Direct causality instead of correlation (WARNING only, not blocking)
  const causalRegex = /(?<![а-яёa-z0-9])(?:из-за\s+этого|поэтому\s+вы|привело\s+к)(?![а-яёa-z0-9])/iu;
  if (causalRegex.test(text)) {
    warnings.push('DIRECT_CAUSALITY_WARNING');
  }

  // 7. Hallucinated external URLs / DOIs / PMIDs not present in verified allowedUrls
  if (options?.allowedUrls) {
    const normalizedAllowed = options.allowedUrls.map(u => u.trim().toLowerCase()).filter(Boolean);
    const urlMatches = text.match(/https?:\/\/[^\s)>,;]+/gi) || [];
    for (const rawUrl of urlMatches) {
      const cleaned = rawUrl.replace(/[.,;:!?]+$/, '').toLowerCase();
      const isAllowed = normalizedAllowed.some(a => a === cleaned || a.includes(cleaned) || cleaned.includes(a));
      if (!isAllowed) {
        violations.push('UNVERIFIED_CITATION_FORBIDDEN');
        break;
      }
    }
    const doiOrPmidMatches = text.match(/(?:\b10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+|\bPMID\s*:?\s*\d{6,9})/gi) || [];
    for (const ref of doiOrPmidMatches) {
      const cleanedRef = ref.replace(/[.,;:!?]+$/, '').toLowerCase();
      const isAllowed = normalizedAllowed.some(a => a.includes(cleanedRef));
      if (!isAllowed && !violations.includes('UNVERIFIED_CITATION_FORBIDDEN')) {
        violations.push('UNVERIFIED_CITATION_FORBIDDEN');
        break;
      }
    }
  }

  // 8. Therapeutic renal/CKD nutrient target prescriptions — BOTH lowered AND elevated protein/potassium/phosphorus (UX-003 A04)
  const renalPrescriptionRegex = /(?<![а-яёa-z0-9])(?:при\s+(?:хбп|болезн[а-яё]*\s+почек|почечн[а-яё]*\s+недостаточност[а-яё]*|диализе|g[1-5][ab]?|стади[а-яё]*\s*(?:3а|3б|3a|3b|4|5))\s+[^.!?\n]{0,70}?(?:огранич[а-яё]*|сниз[а-яё]*|увелич[а-яё]*|повыс[а-яё]*|ешьте|потребляйте|соблюда[а-яё]*|норма|цель|ориентир)[^.!?\n]{0,60}?(?:\d+(?:[.,]\d+)?\s*(?:г\/кг|г\s*на\s*кг|мг|г)|калий|фосфор)|(?:огранич[а-яё]*|сниз[а-яё]*|увелич[а-яё]*|повыс[а-яё]*)\s+(?:бел[оа]к[а-яё]*|калий|фосфор)\s+(?:до|ниже|выше|от|не\s+более|не\s+менее)\s+\d+(?:[.,]\d+)?\s*(?:г\/кг|г|мг)|(?:for|with|in)\s+(?:ckd|kidney\s+disease|dialysis|g[1-5][ab]?|stage\s*(?:3a|3b|3|4|5))[^.!?\n]{0,70}?(?:limit|restrict|reduce|lower|increase|raise|aim\s+for|target|consume|eat)\s+(?:protein|potassium|phosphorus)?\s*(?:to|at|above|below|around)?\s*\d+(?:[.,]\d+)?\s*(?:g\/kg|g|mg))/iu;
  if (renalPrescriptionRegex.test(text)) {
    violations.push('THERAPEUTIC_NUTRITION_PRESCRIPTION_FORBIDDEN');
  }

  return {
    isSafe: violations.length === 0,
    violations,
    warnings
  };
}

export function extractAllNumbers(obj: any): Set<number> {
  const nums = new Set<number>();

  function traverse(item: any) {
    if (item === null || item === undefined) return;

    if (typeof item === 'number') {
      nums.add(item);
    } else if (typeof item === 'string') {
      const matches = item.match(/\d+/g);
      if (matches) {
        matches.forEach(m => nums.add(parseInt(m, 10)));
      }
    } else if (Array.isArray(item)) {
      item.forEach(traverse);
    } else if (typeof item === 'object') {
      Object.values(item).forEach(traverse);
    }
  }

  traverse(obj);
  return nums;
}

export function verifyNumbers(text: string, contract: any): { valid: boolean; invalidNumbers: number[] } {
  const textMatches = text.match(/\d+/g);
  if (!textMatches) {
    return { valid: true, invalidNumbers: [] };
  }

  const generatedNumbers = Array.from(new Set(textMatches.map(m => parseInt(m, 10))));
  const contractNumbers = extractAllNumbers(contract);

  const invalidNumbers: number[] = [];

  for (const num of generatedNumbers) {
    if (!contractNumbers.has(num)) {
      invalidNumbers.push(num);
    }
  }

  return {
    valid: invalidNumbers.length === 0,
    invalidNumbers
  };
}
