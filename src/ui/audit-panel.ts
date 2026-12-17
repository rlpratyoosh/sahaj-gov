import type {
  AuditReport,
  AuditViolation,
  Locale,
  ViolationSeverity,
  ViolationType,
} from '../core/types';

export interface AuditPanelOptions {
  locale?: Locale;
  onFocusViolation: (el: Element) => void;
}

const ORDERED_VIOLATION_TYPES: readonly ViolationType[] = [
  'ORPHANED_INPUT',
  'MICRO_TOUCH_TARGET',
  'TABLE_LAYOUT_SOUP',
  'CONTRAST_FAILURE',
  'TAB_ORDER_TRAP',
  'BUREAUCRATIC_JARGON',
  'COGNITIVE_OVERLOAD',
];

const RATING_CLASS: Readonly<Record<AuditReport['rating'], string>> = {
  HIGH_FRICTION: 'sahaj-rating-badge--high-friction',
  MODERATE_FRICTION: 'sahaj-rating-badge--moderate-friction',
  ACCESSIBLE: 'sahaj-rating-badge--accessible',
};

const RATING_LABELS: Readonly<Record<AuditReport['rating'], Record<Locale, string>>> = {
  HIGH_FRICTION: {
    en: 'HIGH FRICTION',
    hi: 'अत्यधिक बाधा (High Friction)',
    gu: 'વધુ અડચણ (High Friction)',
  },
  MODERATE_FRICTION: {
    en: 'MODERATE FRICTION',
    hi: 'मध्यम बाधा (Moderate Friction)',
    gu: 'મધ્યમ અડચણ (Moderate Friction)',
  },
  ACCESSIBLE: {
    en: 'ACCESSIBLE',
    hi: 'सुगम (Accessible)',
    gu: 'સુગમ (Accessible)',
  },
};

const VIOLATION_TYPE_LABELS: Readonly<Record<ViolationType, Record<Locale, string>>> = {
  ORPHANED_INPUT: {
    en: 'Orphaned Input',
    hi: 'लेबल-रहित इनपुट',
    gu: 'લેબલ વિનાનું ઇનપુટ',
  },
  MICRO_TOUCH_TARGET: {
    en: 'Micro Touch Target',
    hi: 'छोटा टच लक्ष्य',
    gu: 'નાનું ટચ બટન',
  },
  TABLE_LAYOUT_SOUP: {
    en: 'Table Layout Soup',
    hi: 'जटिल टेबल लेआउट',
    gu: 'જટિલ ટેબલ લેઆઉટ',
  },
  CONTRAST_FAILURE: {
    en: 'Contrast Failure',
    hi: 'कम रंग कंट्रास्ट',
    gu: 'ઓછો રંગ કોન્ટ્રાસ્ટ',
  },
  TAB_ORDER_TRAP: {
    en: 'Tab Order Trap',
    hi: 'टैब क्रम बाधा',
    gu: 'ટેબ ક્રમ અવરોધ',
  },
  BUREAUCRATIC_JARGON: {
    en: 'Bureaucratic Jargon',
    hi: 'कठिन सरकारी शब्द',
    gu: 'અઘરા સરકારી શબ્દો',
  },
  COGNITIVE_OVERLOAD: {
    en: 'Cognitive Overload',
    hi: 'अत्यधिक फ़ील्ड भार',
    gu: 'વધુ પડતા ફીલ્ડ',
  },
};

const SEVERITY_LABELS: Readonly<Record<ViolationSeverity, Record<Locale, string>>> = {
  critical: { en: 'Critical', hi: 'गंभीर', gu: 'ગંભીર' },
  major: { en: 'Major', hi: 'प्रमुख', gu: 'મુખ્ય' },
  minor: { en: 'Minor', hi: 'सामान्य', gu: 'સામાન્ય' },
};

const SCORE_TITLE: Readonly<Record<Locale, string>> = {
  en: 'GIGW 3.0 & WCAG Friction Score',
  hi: 'GIGW 3.0 और WCAG सुगमता स्कोर',
  gu: 'GIGW 3.0 અને WCAG સુગમતા સ્કોર',
};

const EMPTY_VIOLATIONS_TEXT: Readonly<Record<Locale, string>> = {
  en: 'No GIGW 3.0 or WCAG 2.1 AA friction violations detected.',
  hi: 'कोई GIGW 3.0 या WCAG 2.1 AA बाधा नहीं मिली।',
  gu: 'કોઈ GIGW 3.0 અથવા WCAG 2.1 AA અડચણ મળી નથી.',
};

function formatFieldCount(count: number, locale: Locale): string {
  if (locale === 'hi') {
    return `${count} फ़ॉर्म फ़ील्ड`;
  }
  if (locale === 'gu') {
    return `${count} ફોર્મ ફીલ્ડ`;
  }
  return `${count} interactive ${count === 1 ? 'field' : 'fields'}`;
}

function createScoreCard(doc: Document, report: AuditReport, locale: Locale): HTMLDivElement {
  const scoreCard = doc.createElement('div');
  scoreCard.className = 'sahaj-score-card';

  const summaryWrap = doc.createElement('div');

  const heading = doc.createElement('div');
  heading.className = 'sahaj-step-label';
  heading.textContent = SCORE_TITLE[locale];

  const gauge = doc.createElement('div');
  gauge.className = 'sahaj-score-gauge';

  const scoreValue = doc.createElement('span');
  scoreValue.className = 'sahaj-score-value';
  scoreValue.dataset.ref = 'friction-score';
  scoreValue.textContent = String(report.frictionScore);

  const scoreMax = doc.createElement('span');
  scoreMax.className = 'sahaj-score-max';
  scoreMax.textContent = '/ 100';

  gauge.appendChild(scoreValue);
  gauge.appendChild(scoreMax);

  const fieldsSummary = doc.createElement('div');
  fieldsSummary.className = 'sahaj-date-preview';
  fieldsSummary.textContent = formatFieldCount(report.totalInteractiveFields, locale);

  summaryWrap.appendChild(heading);
  summaryWrap.appendChild(gauge);
  summaryWrap.appendChild(fieldsSummary);

  const ratingBadge = doc.createElement('span');
  ratingBadge.className = `sahaj-rating-badge ${RATING_CLASS[report.rating]}`;
  ratingBadge.dataset.ref = 'rating-badge';
  ratingBadge.dataset.rating = report.rating;
  ratingBadge.textContent = RATING_LABELS[report.rating][locale];

  scoreCard.appendChild(summaryWrap);
  scoreCard.appendChild(ratingBadge);
  return scoreCard;
}

function createBreakdownGrid(doc: Document, report: AuditReport, locale: Locale): HTMLDivElement {
  const grid = doc.createElement('div');
  grid.className = 'sahaj-breakdown-grid';
  grid.dataset.ref = 'violation-breakdown';

  for (const type of ORDERED_VIOLATION_TYPES) {
    const count = report.countsByType[type] ?? 0;
    const chip = doc.createElement('span');
    chip.className = 'sahaj-breakdown-chip';
    chip.dataset.violationType = type;
    chip.dataset.count = String(count);
    chip.textContent = `${VIOLATION_TYPE_LABELS[type][locale]}: ${count}`;
    grid.appendChild(chip);
  }

  return grid;
}

function createViolationRow(
  doc: Document,
  violation: AuditViolation,
  locale: Locale,
  onFocusViolation: (el: Element) => void,
): HTMLButtonElement {
  const item = doc.createElement('button');
  item.type = 'button';
  item.className = `sahaj-violation-item sahaj-violation-item--${violation.severity}`;
  item.dataset.violationId = violation.id;
  item.dataset.violationType = violation.type;

  const topRow = doc.createElement('div');
  topRow.className = 'sahaj-violation-row-top';

  const typeLabel = doc.createElement('span');
  typeLabel.className = 'sahaj-violation-type';
  typeLabel.textContent = `${VIOLATION_TYPE_LABELS[violation.type][locale]} (${SEVERITY_LABELS[violation.severity][locale]})`;
  topRow.appendChild(typeLabel);

  if (violation.metric && violation.metric.trim().length > 0) {
    const metricBadge = doc.createElement('span');
    metricBadge.className = 'sahaj-violation-metric';
    metricBadge.textContent = violation.metric;
    topRow.appendChild(metricBadge);
  }

  const message = doc.createElement('span');
  message.className = 'sahaj-violation-msg';
  message.textContent = violation.message;

  item.appendChild(topRow);
  item.appendChild(message);
  item.addEventListener('click', () => {
    onFocusViolation(violation.element);
  });

  return item;
}

function createViolationList(
  doc: Document,
  report: AuditReport,
  locale: Locale,
  onFocusViolation: (el: Element) => void,
): HTMLDivElement {
  const list = doc.createElement('div');
  list.className = 'sahaj-violation-list';
  list.dataset.ref = 'violation-list';

  if (report.violations.length === 0) {
    const emptyNote = doc.createElement('div');
    emptyNote.className = 'sahaj-handoff-status is-complete';
    emptyNote.textContent = EMPTY_VIOLATIONS_TEXT[locale];
    list.appendChild(emptyNote);
    return list;
  }

  for (const violation of report.violations) {
    list.appendChild(createViolationRow(doc, violation, locale, onFocusViolation));
  }

  return list;
}

export function renderAuditPanel(
  report: AuditReport,
  options: AuditPanelOptions,
  doc: Document = document,
): HTMLDivElement {
  const locale: Locale = options.locale ?? 'en';
  const root = doc.createElement('div');
  root.className = 'sahaj-audit-panel';
  root.dataset.ref = 'audit-panel';

  root.appendChild(createScoreCard(doc, report, locale));
  root.appendChild(createBreakdownGrid(doc, report, locale));
  root.appendChild(createViolationList(doc, report, locale, options.onFocusViolation));

  return root;
}
