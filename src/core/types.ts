export type Locale = 'en' | 'hi' | 'gu';

export type ViolationType =
  | 'ORPHANED_INPUT'
  | 'MICRO_TOUCH_TARGET'
  | 'TABLE_LAYOUT_SOUP'
  | 'CONTRAST_FAILURE'
  | 'TAB_ORDER_TRAP'
  | 'BUREAUCRATIC_JARGON'
  | 'COGNITIVE_OVERLOAD';

export type ViolationSeverity = 'critical' | 'major' | 'minor';

export interface AuditViolation {
  id: string;
  type: ViolationType;
  severity: ViolationSeverity;
  element: Element;
  message: string;
  metric?: string;
}

export interface AuditReport {
  frictionScore: number;
  rating: 'HIGH_FRICTION' | 'MODERATE_FRICTION' | 'ACCESSIBLE';
  totalInteractiveFields: number;
  countsByType: Record<ViolationType, number>;
  violations: AuditViolation[];
}

export type LabelTier = 1 | 2 | 3 | 'NONE';

export type RawControlKind =
  | 'text'
  | 'number'
  | 'date'
  | 'select'
  | 'radio'
  | 'checkbox'
  | 'checkbox_group'
  | 'textarea';

export type ControlKind = RawControlKind | 'security_handoff';

export type SecurityKind = 'CAPTCHA' | 'OTP' | 'LEGAL_CONSENT';

export interface OptionItem {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface FieldConstraints {
  required: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  min?: string;
  max?: string;
  outputDateFormat?: 'DD/MM/YYYY' | 'YYYY-MM-DD';
}

export interface ExtractedField {
  fieldId: string;
  elements: HTMLElement[];
  tagType: RawControlKind;
  sectionTitle: string;
  rawLabel: string;
  labelTier: LabelTier;
  attributeTokens: string[];
  options: OptionItem[];
  constraints: FieldConstraints;
  value: string | string[] | boolean;
  securityKind?: SecurityKind;
}

export interface CivicIntentEntry {
  intentId: string;
  keywords: string[];
  expectedControl?: ControlKind[];
  maxLengthHint?: number;
  validationRegex?: string;
  questions: Record<Locale, string>;
  hints: Record<Locale, string>;
  svgCueId?: string;
  recommendedWidget?: 'date_picker' | 'tile_grid' | 'numeric_keypad' | 'text' | 'yes_no';
}

export interface CardNode {
  cardId: string;
  fieldId: string;
  sectionId: string;
  sectionTitle: string;
  intentId: string | null;
  confidence: number;
  isGeneric: boolean;
  isSecurityHandoff: boolean;
  securityKind?: SecurityKind;
  controlKind: ControlKind;
  rawLabel: string;
  question: Record<Locale, string>;
  hint?: Record<Locale, string>;
  svgCueMarkup?: string;
  options: OptionItem[];
  constraints: FieldConstraints;
  value: string | string[] | boolean;
  completed: boolean;
  error?: Record<Locale, string> | null;
}

export interface SectionTab {
  sectionId: string;
  title: string;
  cardIndices: number[];
  completedCount: number;
  totalCount: number;
}

export interface FormAST {
  formId: string;
  cards: CardNode[];
  sections: SectionTab[];
  elementMap: Map<string, HTMLElement[]>;
}

export interface ValidationResult {
  valid: boolean;
  errorCode?:
    | 'REQUIRED'
    | 'MIN_LENGTH'
    | 'MAX_LENGTH'
    | 'PATTERN_MISMATCH'
    | 'INVALID_DATE'
    | 'INVALID_OPTION'
    | 'OUT_OF_RANGE';
  messages?: Record<Locale, string>;
}
