import { matchCivicIntent } from './classifier';
import type { DomEnv } from './env';
import { extractFields } from './extractor';
import { CIVIC_INTENT_REGISTRY, SVG_DOCUMENT_CUES } from './registry';
import { classifySecurityControl } from './security';
import type {
  CardNode,
  CivicIntentEntry,
  ControlKind,
  ExtractedField,
  FieldConstraints,
  FormAST,
  Locale,
  SectionTab,
  SecurityKind,
  ValidationResult,
} from './types';

type ErrorCode = NonNullable<ValidationResult['errorCode']>;

interface SecurityPromptCopy {
  question: Record<Locale, string>;
  hint: Record<Locale, string>;
}

const SECURITY_HANDOFF_PROMPTS: Readonly<Record<SecurityKind, SecurityPromptCopy>> = {
  CAPTCHA: {
    question: {
      en: 'Security Check (CAPTCHA) — Complete on Original Form',
      hi: 'सुरक्षा जांच (कैप्चा) — मूल फ़ॉर्म पर पूरा करें',
      gu: 'સુરક્ષા તપાસ (કેપ્ચા) — મૂળ ફોર્મ પર પૂર્ણ કરો',
    },
    hint: {
      en: 'For your security, please read the image characters on the original portal form and enter them directly there.',
      hi: 'आपकी सुरक्षा के लिए, कृपया मूल पोर्टल फ़ॉर्म पर दिख रहे अक्षर पढ़कर सीधे वहीं दर्ज करें।',
      gu: 'તમારી સુરક્ષા માટે, કૃપા કરીને મૂળ પોર્ટલ ફોર્મ પર દેખાતા અક્ષરો વાંચીને સીધા ત્યાં જ લખો.',
    },
  },
  OTP: {
    question: {
      en: 'One-Time Password (OTP) — Complete on Original Form',
      hi: 'वन-टाइम पासवर्ड (OTP) — मूल फ़ॉर्म पर पूरा करें',
      gu: 'વન-ટાઇમ પાસવર્ડ (OTP) — મૂળ ફોર્મ પર પૂર્ણ કરો',
    },
    hint: {
      en: 'For your security, please enter the OTP code directly in the highlighted box on the original portal form.',
      hi: 'आपकी सुरक्षा के लिए, कृपया अपना OTP कोड सीधे मूल पोर्टल फ़ॉर्म के हाइलाइट किए गए बॉक्स में दर्ज करें।',
      gu: 'તમારી સુરક્ષા માટે, કૃપા કરીને તમારો OTP કોડ સીધો મૂળ પોર્ટલ ફોર્મના હાઇલાઇટ કરેલા બોક્સમાં લખો.',
    },
  },
  LEGAL_CONSENT: {
    question: {
      en: 'Legal Declaration & Consent — Confirm on Original Form',
      hi: 'कानूनी घोषणा और सहमति — मूल फ़ॉर्म पर पुष्टि करें',
      gu: 'કાનૂની ઘોષણા અને સંમતિ — મૂળ ફોર્મ પર મંજૂરી આપો',
    },
    hint: {
      en: 'Please read the full declaration carefully and tick the consent checkbox directly on the original portal form.',
      hi: 'कृपया पूरी घोषणा ध्यान से पढ़ें और मूल पोर्टल फ़ॉर्म पर सहमति बॉक्स को स्वयं टिक करें।',
      gu: 'કૃપા કરીને સંપૂર્ણ ઘોષણા ધ્યાનથી વાંચો અને મૂળ પોર્ટલ ફોર્મ પર સંમતિ બોક્સ પર જાતે ટિક કરો.',
    },
  },
};

const DMY_REGEX = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const YMD_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const TEXT_DATE_MARKER_RE = /dd[\/-]mm[\/-]yyyy/i;

const INTENT_REGEX_BY_ID: ReadonlyMap<string, string> = new Map(
  CIVIC_INTENT_REGISTRY.flatMap((entry) =>
    entry.validationRegex !== undefined ? [[entry.intentId, entry.validationRegex]] : [],
  ),
);

function buildError(errorCode: ErrorCode, messages: Record<Locale, string>): ValidationResult {
  return { valid: false, errorCode, messages };
}

function makeRequiredMessages(): Record<Locale, string> {
  return {
    en: 'This field is required. Please provide a value.',
    hi: 'यह जानकारी भरना आवश्यक है। कृपया विवरण दर्ज करें।',
    gu: 'આ માહિતી ભરવી ફરજિયાત છે. કૃપા કરીને વિગત લખો.',
  };
}

function makeMinLengthMessages(minLength: number): Record<Locale, string> {
  return {
    en: `Please enter at least ${minLength} characters.`,
    hi: `कृपया कम से कम ${minLength} अक्षर या अंक दर्ज करें।`,
    gu: `કૃપા કરીને ઓછામાં ઓછા ${minLength} અક્ષર કે અંક લખો.`,
  };
}

function makeMaxLengthMessages(maxLength: number): Record<Locale, string> {
  return {
    en: `Please enter no more than ${maxLength} characters.`,
    hi: `कृपया ${maxLength} से अधिक अक्षर या अंक न लिखें।`,
    gu: `કૃપા કરીને ${maxLength} થી વધુ અક્ષર કે અંક ન લખો.`,
  };
}

function makeInvalidDateMessages(format: 'DD/MM/YYYY' | 'YYYY-MM-DD'): Record<Locale, string> {
  return {
    en: `Please enter a valid calendar date in ${format} format.`,
    hi: `कृपया ${format} प्रारूप में एक मान्य तारीख दर्ज करें।`,
    gu: `કૃપા કરીને ${format} ફોર્મેટમાં માન્ય તારીખ લખો.`,
  };
}

function makeInvalidOptionMessages(): Record<Locale, string> {
  return {
    en: 'Please choose one of the available valid options.',
    hi: 'कृपया उपलब्ध मान्य विकल्पों में से ही चुनें।',
    gu: 'કૃપા કરીને ઉપલબ્ધ માન્ય વિકલ્પોમાંથી જ પસંદ કરો.',
  };
}

function makeRangeMessages(minText?: string, maxText?: string): Record<Locale, string> {
  if (minText !== undefined && maxText !== undefined) {
    return {
      en: `Please enter a value between ${minText} and ${maxText}.`,
      hi: `कृपया ${minText} से ${maxText} के बीच का मान दर्ज करें।`,
      gu: `કૃપા કરીને ${minText} થી ${maxText} વચ્ચેની સંખ્યા લખો.`,
    };
  }
  if (minText !== undefined) {
    return {
      en: `Please enter a value of at least ${minText}.`,
      hi: `कृपया कम से कम ${minText} या उससे बड़ा मान दर्ज करें।`,
      gu: `કૃપા કરીને ઓછામાં ઓછી ${minText} કે તેથી મોટી સંખ્યા લખો.`,
    };
  }
  const bound = maxText ?? '';
  return {
    en: `Please enter a value of at most ${bound}.`,
    hi: `कृपया अधिक से अधिक ${bound} या उससे छोटा मान दर्ज करें।`,
    gu: `કૃપા કરીને વધુમાં વધુ ${bound} કે તેથી નાની સંખ્યા લખો.`,
  };
}

function makePatternMessages(intentId: string | null, isNumberControl: boolean): Record<Locale, string> {
  if (isNumberControl) {
    return {
      en: 'Please enter a valid number using digits only.',
      hi: 'कृपया केवल अंकों में एक मान्य संख्या दर्ज करें।',
      gu: 'કૃપા કરીને માત્ર આંકડામાં માન્ય સંખ્યા લખો.',
    };
  }
  if (intentId === 'mobile_no') {
    return {
      en: 'Please enter a valid 10-digit mobile number starting with 6, 7, 8, or 9.',
      hi: 'कृपया 6, 7, 8 या 9 से शुरू होने वाला 10 अंकों का मान्य मोबाइल नंबर दर्ज करें।',
      gu: 'કૃપા કરીને 6, 7, 8 અથવા 9 થી શરૂ થતો ૧૦ અંકનો માન્ય મોબાઇલ નંબર લખો.',
    };
  }
  if (intentId === 'aadhaar_id') {
    return {
      en: 'Please enter a valid 12-digit Aadhaar number.',
      hi: 'कृपया 12 अंकों का मान्य आधार नंबर दर्ज करें।',
      gu: 'કૃપા કરીને ૧૨ અંકનો માન્ય આધાર નંબર લખો.',
    };
  }
  if (intentId === 'pincode') {
    return {
      en: 'Please enter a valid 6-digit PIN code.',
      hi: 'कृपया 6 अंकों का मान्य पिन कोड दर्ज करें।',
      gu: 'કૃપા કરીને ૬ અંકનો માન્ય પિન કોડ લખો.',
    };
  }
  return {
    en: 'The entered value does not match the required format.',
    hi: 'दर्ज किया गया मान आवश्यक प्रारूप से मेल नहीं खाता है।',
    gu: 'દાખલ કરેલી વિગત જરૂરી ફોર્મેટ મુજબ નથી.',
  };
}

function parseFiniteNumber(raw: string | undefined): number | undefined {
  if (raw === undefined || raw.trim() === '') {
    return undefined;
  }
  const num = Number(raw);
  return Number.isFinite(num) ? num : undefined;
}

function validateDateValue(
  value: string | string[] | boolean,
  format: 'DD/MM/YYYY' | 'YYYY-MM-DD',
): ValidationResult {
  if (typeof value !== 'string') {
    return buildError('INVALID_DATE', makeInvalidDateMessages(format));
  }
  const match = format === 'DD/MM/YYYY' ? DMY_REGEX.exec(value) : YMD_REGEX.exec(value);
  if (!match) {
    return buildError('INVALID_DATE', makeInvalidDateMessages(format));
  }

  const year = parseInt(format === 'DD/MM/YYYY' ? match[3] : match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(format === 'DD/MM/YYYY' ? match[1] : match[3], 10);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return buildError('INVALID_DATE', makeInvalidDateMessages(format));
  }

  const utcDate = new Date(Date.UTC(year, month - 1, day));
  const isRealCalendarDate =
    utcDate.getUTCFullYear() === year &&
    utcDate.getUTCMonth() === month - 1 &&
    utcDate.getUTCDate() === day;

  if (!isRealCalendarDate) {
    return buildError('INVALID_DATE', makeInvalidDateMessages(format));
  }
  return { valid: true };
}

function validateOptionValue(
  card: CardNode,
  value: string | string[] | boolean,
): ValidationResult {
  const allowed = new Set(
    card.options.filter((opt) => !opt.disabled && opt.value !== '').map((opt) => opt.value),
  );

  if (card.controlKind === 'checkbox_group') {
    if (!Array.isArray(value)) {
      return buildError('INVALID_OPTION', makeInvalidOptionMessages());
    }
    const allValid = value.every((entry) => typeof entry === 'string' && allowed.has(entry));
    return allValid ? { valid: true } : buildError('INVALID_OPTION', makeInvalidOptionMessages());
  }

  if (typeof value !== 'string' || !allowed.has(value)) {
    return buildError('INVALID_OPTION', makeInvalidOptionMessages());
  }
  return { valid: true };
}

function validateNumberValue(
  card: CardNode,
  value: string | string[] | boolean,
): ValidationResult {
  if (typeof value !== 'string') {
    return buildError('PATTERN_MISMATCH', makePatternMessages(card.intentId, true));
  }
  const trimmed = value.trim();
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return buildError('PATTERN_MISMATCH', makePatternMessages(card.intentId, true));
  }

  const minBound = parseFiniteNumber(card.constraints.min);
  const maxBound = parseFiniteNumber(card.constraints.max);
  const minText = minBound !== undefined ? card.constraints.min?.trim() : undefined;
  const maxText = maxBound !== undefined ? card.constraints.max?.trim() : undefined;

  if (minBound !== undefined && parsed < minBound) {
    return buildError('OUT_OF_RANGE', makeRangeMessages(minText, maxText));
  }

  if (maxBound !== undefined && parsed > maxBound) {
    return buildError('OUT_OF_RANGE', makeRangeMessages(minText, maxText));
  }

  return { valid: true };
}

function normalizeStringForValidation(card: CardNode, value: string): string {
  if (card.intentId === 'aadhaar_id' || card.intentId === 'mobile_no') {
    return value.replace(/\s+/g, '');
  }
  if (card.controlKind === 'number') {
    return value.trim();
  }
  return value;
}

function resolveCardPattern(card: CardNode): string | undefined {
  if (card.constraints.pattern) {
    return card.constraints.pattern;
  }
  if (card.intentId) {
    return INTENT_REGEX_BY_ID.get(card.intentId);
  }
  return undefined;
}

function testAnchoredPattern(pattern: string, candidate: string): boolean {
  try {
    const anchored = new RegExp(`^(?:${pattern})$`);
    return anchored.test(candidate);
  } catch {
    // Ignore malformed portal regex attributes without breaking citizen input.
    return true;
  }
}

function validateStringConstraints(card: CardNode, value: string): ValidationResult {
  const str = normalizeStringForValidation(card, value);
  const { minLength, maxLength } = card.constraints;

  if (minLength !== undefined && str.length < minLength) {
    return buildError('MIN_LENGTH', makeMinLengthMessages(minLength));
  }
  if (maxLength !== undefined && str.length > maxLength) {
    return buildError('MAX_LENGTH', makeMaxLengthMessages(maxLength));
  }

  const pattern = resolveCardPattern(card);
  if (pattern && !testAnchoredPattern(pattern, str)) {
    return buildError('PATTERN_MISMATCH', makePatternMessages(card.intentId, false));
  }

  return { valid: true };
}

export function isValueEmpty(value: string | string[] | boolean): boolean {
  if (typeof value === 'string') {
    return value.trim() === '';
  }
  if (Array.isArray(value)) {
    return value.length === 0;
  }
  if (typeof value === 'boolean') {
    return value === false;
  }
  return true;
}

export function validateCardValue(
  card: CardNode,
  value: string | string[] | boolean,
): ValidationResult {
  if (isValueEmpty(value)) {
    return card.constraints.required
      ? buildError('REQUIRED', makeRequiredMessages())
      : { valid: true };
  }

  if (card.controlKind === 'date') {
    return validateDateValue(value, card.constraints.outputDateFormat ?? 'YYYY-MM-DD');
  }

  if (
    card.controlKind === 'select' ||
    card.controlKind === 'radio' ||
    card.controlKind === 'checkbox_group'
  ) {
    return validateOptionValue(card, value);
  }

  if (card.controlKind === 'number') {
    const numberResult = validateNumberValue(card, value);
    if (!numberResult.valid) {
      return numberResult;
    }
  }

  if (typeof value !== 'string') {
    return { valid: true };
  }

  return validateStringConstraints(card, value);
}

export function isCardCompleted(
  card: CardNode,
  value: string | string[] | boolean = card.value,
): boolean {
  if (isValueEmpty(value)) {
    return false;
  }
  if (card.isSecurityHandoff) {
    return true;
  }
  return validateCardValue(card, value).valid;
}

export function recomputeSectionProgress(ast: FormAST): void {
  for (const section of ast.sections) {
    section.totalCount = section.cardIndices.length;
    let completed = 0;
    for (const cardIndex of section.cardIndices) {
      const card = ast.cards[cardIndex];
      if (card && card.completed) {
        completed += 1;
      }
    }
    section.completedCount = completed;
  }
}

function shouldPromoteTextToDate(
  field: ExtractedField,
  intent: CivicIntentEntry | null,
): boolean {
  if (field.tagType !== 'text') {
    return false;
  }
  if (intent?.intentId === 'date_of_birth') {
    return true;
  }
  const placeholder = field.elements[0]?.getAttribute('placeholder') ?? '';
  return TEXT_DATE_MARKER_RE.test(field.rawLabel) || TEXT_DATE_MARKER_RE.test(placeholder);
}

function cloneFieldValue(value: string | string[] | boolean): string | string[] | boolean {
  return Array.isArray(value) ? [...value] : value;
}

function cloneFieldConstraints(constraints: FieldConstraints): FieldConstraints {
  return { ...constraints };
}

function buildSecurityCard(
  field: ExtractedField,
  sectionId: string,
  securityKind: SecurityKind,
): CardNode {
  const prompt = SECURITY_HANDOFF_PROMPTS[securityKind];
  const card: CardNode = {
    cardId: field.fieldId,
    fieldId: field.fieldId,
    sectionId,
    sectionTitle: field.sectionTitle,
    intentId: null,
    confidence: 1,
    isGeneric: false,
    isSecurityHandoff: true,
    securityKind,
    controlKind: 'security_handoff',
    rawLabel: field.rawLabel,
    question: { ...prompt.question },
    hint: { ...prompt.hint },
    options: field.options.map((opt) => ({ ...opt })),
    constraints: cloneFieldConstraints(field.constraints),
    value: cloneFieldValue(field.value),
    completed: false,
    error: null,
  };
  card.completed = isCardCompleted(card);
  return card;
}

function buildRegularCard(field: ExtractedField, sectionId: string): CardNode {
  const { intent, confidence } = matchCivicIntent(field);
  const constraints = cloneFieldConstraints(field.constraints);

  let controlKind: ControlKind = field.tagType;
  if (field.tagType === 'date') {
    constraints.outputDateFormat = 'YYYY-MM-DD';
  } else if (shouldPromoteTextToDate(field, intent)) {
    controlKind = 'date';
    constraints.outputDateFormat = 'DD/MM/YYYY';
  }

  if (intent?.validationRegex && !constraints.pattern) {
    constraints.pattern = intent.validationRegex;
  }

  const fallbackText = field.rawLabel || 'Portal Input';
  const isGeneric = intent === null;
  const question: Record<Locale, string> = isGeneric
    ? { en: fallbackText, hi: fallbackText, gu: fallbackText }
    : { ...intent.questions };

  const svgCueMarkup = intent?.svgCueId ? SVG_DOCUMENT_CUES[intent.svgCueId] : undefined;

  const card: CardNode = {
    cardId: field.fieldId,
    fieldId: field.fieldId,
    sectionId,
    sectionTitle: field.sectionTitle,
    intentId: intent ? intent.intentId : null,
    confidence,
    isGeneric,
    isSecurityHandoff: false,
    controlKind,
    rawLabel: field.rawLabel,
    question,
    ...(intent ? { hint: { ...intent.hints } } : {}),
    ...(svgCueMarkup ? { svgCueMarkup } : {}),
    options: field.options.map((opt) => ({ ...opt })),
    constraints,
    value: cloneFieldValue(field.value),
    completed: false,
    error: null,
  };
  card.completed = isCardCompleted(card);
  return card;
}

export function compileFormAST(doc: Document, env?: DomEnv): FormAST {
  const formEl = doc.querySelector('form');
  const formId = (formEl?.id || '').trim() || 'sahaj-form-0';
  const fields = extractFields(doc, env);

  const cards: CardNode[] = [];
  const sections: SectionTab[] = [];
  const sectionByTitle = new Map<string, SectionTab>();
  const elementMap = new Map<string, HTMLElement[]>();

  for (let i = 0; i < fields.length; i++) {
    const field = fields[i];
    const sectionTitle = field.sectionTitle || 'General Details';
    let section = sectionByTitle.get(sectionTitle);
    if (!section) {
      section = {
        sectionId: `sec_${sections.length}`,
        title: sectionTitle,
        cardIndices: [],
        completedCount: 0,
        totalCount: 0,
      };
      sectionByTitle.set(sectionTitle, section);
      sections.push(section);
    }

    const securityKind = classifySecurityControl(field, doc, env);
    const card = securityKind
      ? buildSecurityCard(field, section.sectionId, securityKind)
      : buildRegularCard(field, section.sectionId);

    section.cardIndices.push(cards.length);
    cards.push(card);
    elementMap.set(field.fieldId, [...field.elements]);
  }

  const ast: FormAST = { formId, cards, sections, elementMap };
  recomputeSectionProgress(ast);
  return ast;
}
