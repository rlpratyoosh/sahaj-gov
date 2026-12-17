import {
  compositeOver,
  computeContrastRatio,
  parseCssColor,
  resolveEffectiveBackground,
} from './contrast';
import type { DomEnv } from './env';
import { createBrowserDomEnv } from './env';
import { extractFields } from './extractor';
import type {
  AuditReport,
  AuditViolation,
  ViolationSeverity,
  ViolationType,
} from './types';
import {
  hasDirectNonWhitespaceText,
  isActionableControl,
  isElementVisible,
} from './visibility';

const TEXT_NODE_TYPE = 3;
const MIN_TOUCH_TARGET_PX = 44;
const COGNITIVE_OVERLOAD_FIELD_THRESHOLD = 20;

const CONTRAST_TARGET_SELECTOR =
  'label, td, th, span, p, font, button, a, div, legend, h1, h2, h3, h4';

const JARGON_TARGET_SELECTOR =
  'label, td, th, span, p, font, button, a, div, legend, h1, h2, h3, h4, li, dt, dd';

const NON_FOCUSABLE_CLICKABLE_TAGS = new Set(['DIV', 'SPAN', 'IMG']);

interface JargonPattern {
  readonly term: string;
  readonly pattern: RegExp;
}

const JARGON_PATTERNS: readonly JargonPattern[] = [
  { term: 'khata no', pattern: /\bkhata\s+no\b/i },
  { term: 'domicile', pattern: /\bdomicile\b/i },
  { term: 'affidavit', pattern: /\baffidavit\b/i },
  { term: 'tehsil', pattern: /\btehsil\b/i },
  { term: 'taluka', pattern: /\btaluka\b/i },
  { term: 'mamlatdar', pattern: /\bmamlatdar\b/i },
  { term: 'caste validity', pattern: /\bcaste\s+validity\b/i },
  { term: 'c/o', pattern: /\bc\/o\b/i },
  { term: 's/o', pattern: /\bs\/o\b/i },
  { term: 'd/o', pattern: /\bd\/o\b/i },
  { term: 'w/o', pattern: /\bw\/o\b/i },
  { term: 'survey no', pattern: /\bsurvey\s+no\b/i },
  { term: 'hissa', pattern: /\bhissa\b/i },
  { term: 'barcode', pattern: /\bbarcode\b/i },
  { term: 'creamy layer', pattern: /\bcreamy\s+layer\b/i },
  { term: '8a', pattern: /\b8a\b/i },
  { term: 'khasra', pattern: /\bkhasra\b/i },
  { term: 'mouje', pattern: /\bmouje\b/i },
  { term: 'ror', pattern: /\bror\b/i },
  { term: 'parishisht', pattern: /\bparishisht\b/i },
  { term: '7/12', pattern: /(?<![\d/])7\/12(?![\d/])/ },
];

const PENALTY_RULES: Readonly<Record<ViolationType, { weight: number; cap: number }>> = {
  ORPHANED_INPUT: { weight: 5, cap: 25 },
  MICRO_TOUCH_TARGET: { weight: 2, cap: 20 },
  TABLE_LAYOUT_SOUP: { weight: 4, cap: 15 },
  CONTRAST_FAILURE: { weight: 3, cap: 15 },
  TAB_ORDER_TRAP: { weight: 5, cap: 10 },
  BUREAUCRATIC_JARGON: { weight: 2, cap: 8 },
  COGNITIVE_OVERLOAD: { weight: 7, cap: 7 },
};

type ViolationEmitter = (
  type: ViolationType,
  severity: ViolationSeverity,
  element: Element,
  message: string,
  metric?: string,
) => void;

function createEmptyCounts(): Record<ViolationType, number> {
  return {
    ORPHANED_INPUT: 0,
    MICRO_TOUCH_TARGET: 0,
    TABLE_LAYOUT_SOUP: 0,
    CONTRAST_FAILURE: 0,
    TAB_ORDER_TRAP: 0,
    BUREAUCRATIC_JARGON: 0,
    COGNITIVE_OVERLOAD: 0,
  };
}

function resolveDomEnv(doc: Document, env?: DomEnv): DomEnv {
  if (env) {
    return env;
  }
  return createBrowserDomEnv(doc.defaultView ?? window);
}

function computeFrictionScore(counts: Record<ViolationType, number>): number {
  let totalDeductions = 0;
  const types = Object.keys(PENALTY_RULES) as ViolationType[];
  for (const type of types) {
    const rule = PENALTY_RULES[type];
    totalDeductions += Math.min(rule.cap, counts[type] * rule.weight);
  }
  return Math.max(0, Math.min(100, Math.round(100 - totalDeductions)));
}

function computeRating(frictionScore: number): AuditReport['rating'] {
  if (frictionScore <= 45) {
    return 'HIGH_FRICTION';
  }
  if (frictionScore <= 74) {
    return 'MODERATE_FRICTION';
  }
  return 'ACCESSIBLE';
}

function collectLabelForIds(body: HTMLElement): Set<string> {
  const ids = new Set<string>();
  const labels = body.querySelectorAll('label[for]');
  for (let i = 0; i < labels.length; i++) {
    const lbl = labels[i];
    const htmlFor = lbl.getAttribute('for') ?? (lbl as { htmlFor?: string }).htmlFor ?? '';
    if (htmlFor !== '') {
      ids.add(htmlFor);
    }
  }
  return ids;
}

function hasWrappingLabel(el: Element, boundary: Element): boolean {
  let current = el.parentElement;
  while (current !== null) {
    if (current.tagName.toUpperCase() === 'LABEL') {
      return true;
    }
    if (current === boundary) {
      break;
    }
    current = current.parentElement;
  }
  return false;
}

function hasValidAriaLabelledBy(el: Element, doc: Document): boolean {
  const raw = el.getAttribute('aria-labelledby');
  if (!raw) {
    return false;
  }
  const ids = raw.trim().split(/\s+/).filter(Boolean);
  for (const id of ids) {
    const target = doc.getElementById(id);
    if (target && (target.textContent ?? '').trim().length > 0) {
      return true;
    }
  }
  return false;
}

function hasAccessibleName(
  el: Element,
  doc: Document,
  boundary: Element,
  labelForIds: Set<string>,
): boolean {
  const elId = el.getAttribute('id') ?? el.id ?? '';
  if (elId !== '' && labelForIds.has(elId)) {
    return true;
  }
  if (hasWrappingLabel(el, boundary)) {
    return true;
  }
  const ariaLabel = el.getAttribute('aria-label');
  if (ariaLabel && ariaLabel.trim().length > 0) {
    return true;
  }
  return hasValidAriaLabelledBy(el, doc);
}

function collectOrphanedInputViolations(
  doc: Document,
  body: HTMLElement,
  env: DomEnv,
  emit: ViolationEmitter,
): void {
  const labelForIds = collectLabelForIds(body);
  const controls = body.querySelectorAll('input, select, textarea');
  for (let i = 0; i < controls.length; i++) {
    const control = controls[i];
    if (!isActionableControl(control, env)) {
      continue;
    }
    if (!hasAccessibleName(control, doc, body, labelForIds)) {
      emit(
        'ORPHANED_INPUT',
        'critical',
        control,
        'Form control lacks an explicit <label>, aria-label, or valid aria-labelledby.',
      );
    }
  }
}

function formatPxValue(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function collectMicroTouchTargetViolations(
  body: HTMLElement,
  env: DomEnv,
  emit: ViolationEmitter,
): void {
  const targets = body.querySelectorAll('input, select, textarea, button, a[href]');
  for (let i = 0; i < targets.length; i++) {
    const target = targets[i];
    if (!isElementVisible(target, env)) {
      continue;
    }
    const rect = env.getRect(target);
    if (rect.width < MIN_TOUCH_TARGET_PX || rect.height < MIN_TOUCH_TARGET_PX) {
      const metric = `${formatPxValue(rect.width)}x${formatPxValue(rect.height)}px`;
      emit(
        'MICRO_TOUCH_TARGET',
        'major',
        target,
        `Interactive target is smaller than 44x44px (${metric}).`,
        metric,
      );
    }
  }
}

function getTableNestingDepth(table: Element, boundary: Element): number {
  let depth = 1;
  let current = table.parentElement;
  while (current !== null) {
    if (current.tagName.toUpperCase() === 'TABLE') {
      depth += 1;
    }
    if (current === boundary) {
      break;
    }
    current = current.parentElement;
  }
  return depth;
}

function countActionableDescendants(container: Element, env: DomEnv): number {
  let count = 0;
  const controls = container.querySelectorAll('input, select, textarea');
  for (let i = 0; i < controls.length; i++) {
    if (isActionableControl(controls[i], env)) {
      count += 1;
    }
  }
  return count;
}

function collectTableLayoutSoupViolations(
  body: HTMLElement,
  env: DomEnv,
  emit: ViolationEmitter,
): void {
  const tables = body.querySelectorAll('table');
  for (let i = 0; i < tables.length; i++) {
    const table = tables[i];
    if (!isElementVisible(table, env)) {
      continue;
    }
    const actionableCount = countActionableDescendants(table, env);
    if (actionableCount < 1) {
      continue;
    }
    const depth = getTableNestingDepth(table, body);
    const hasPresentationRole =
      (table.getAttribute('role') ?? '').trim().toLowerCase() === 'presentation';
    const hasHeaderCell = table.querySelector('th') !== null;

    if (depth >= 2) {
      emit(
        'TABLE_LAYOUT_SOUP',
        'major',
        table,
        `Nested layout table (depth=${depth}) wraps interactive form controls.`,
        `depth=${depth}`,
      );
      continue;
    }
    if (actionableCount >= 3 && !hasPresentationRole && !hasHeaderCell) {
      emit(
        'TABLE_LAYOUT_SOUP',
        'major',
        table,
        `Table lays out ${actionableCount} form controls without <th> headers or role="presentation".`,
        `${actionableCount} controls`,
      );
    }
  }
}

function parseFontSizePx(raw: string): number {
  const trimmed = raw.trim().toLowerCase();
  const numeric = Number.parseFloat(trimmed);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return 16;
  }
  if (trimmed.endsWith('pt')) {
    return numeric * (96 / 72);
  }
  return numeric;
}

function parseFontWeight(raw: string): number {
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'bold' || normalized === 'bolder') {
    return 700;
  }
  if (normalized === 'normal') {
    return 400;
  }
  if (normalized === 'lighter') {
    return 300;
  }
  const parsed = Number.parseInt(normalized, 10);
  return Number.isNaN(parsed) ? 400 : parsed;
}

function collectContrastFailureViolations(
  body: HTMLElement,
  env: DomEnv,
  emit: ViolationEmitter,
): void {
  const elements = body.querySelectorAll(CONTRAST_TARGET_SELECTOR);
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    if (!isElementVisible(el, env) || !hasDirectNonWhitespaceText(el)) {
      continue;
    }
    const style = env.getStyle(el);
    const fg = parseCssColor(style.color);
    if (fg === null) {
      continue;
    }
    const bg = resolveEffectiveBackground(el, env);
    const ratio = computeContrastRatio(compositeOver(fg, bg), bg);
    const fontSizePx = parseFontSizePx(style.fontSize);
    const weight = parseFontWeight(style.fontWeight);
    const isLargeText = fontSizePx >= 24 || (fontSizePx >= 18.66 && weight >= 700);
    const minRatio = isLargeText ? 3.0 : 4.5;

    if (ratio < minRatio) {
      const metric = `${ratio.toFixed(1)}:1`;
      emit(
        'CONTRAST_FAILURE',
        'major',
        el,
        `Text contrast ratio ${metric} fails WCAG 2.1 AA (${minRatio.toFixed(1)}:1 minimum).`,
        metric,
      );
    }
  }
}

function parseTabIndex(el: Element): number | null {
  const raw = el.getAttribute('tabindex');
  if (raw === null) {
    return null;
  }
  const parsed = Number.parseInt(raw.trim(), 10);
  return Number.isNaN(parsed) ? null : parsed;
}

function hasButtonRole(el: Element): boolean {
  const roleAttr = el.getAttribute('role');
  if (!roleAttr) {
    return false;
  }
  return roleAttr.trim().toLowerCase().split(/\s+/).includes('button');
}

function collectTabOrderTrapViolations(
  body: HTMLElement,
  env: DomEnv,
  emit: ViolationEmitter,
): void {
  const elements = body.querySelectorAll('*');
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    if (!isElementVisible(el, env)) {
      continue;
    }
    const tabIndex = parseTabIndex(el);
    if (tabIndex !== null && tabIndex > 0) {
      emit(
        'TAB_ORDER_TRAP',
        'critical',
        el,
        `Positive tabindex="${tabIndex}" disrupts natural keyboard navigation order.`,
        `tabindex=${tabIndex}`,
      );
      continue;
    }
    if (!NON_FOCUSABLE_CLICKABLE_TAGS.has(el.tagName.toUpperCase())) {
      continue;
    }
    const hasClickTrigger = el.hasAttribute('onclick') || hasButtonRole(el);
    if (hasClickTrigger && (tabIndex === null || tabIndex < 0)) {
      const triggerKind = el.hasAttribute('onclick') ? 'onclick' : 'role="button"';
      emit(
        'TAB_ORDER_TRAP',
        'critical',
        el,
        `Clickable <${el.tagName.toLowerCase()}> with ${triggerKind} is not keyboard focusable.`,
        triggerKind,
      );
    }
  }
}

function extractDirectText(el: Element): string {
  const chunks: string[] = [];
  for (let i = 0; i < el.childNodes.length; i++) {
    const child = el.childNodes[i];
    if (child.nodeType === TEXT_NODE_TYPE) {
      const content = child.textContent ?? '';
      if (content.trim().length > 0) {
        chunks.push(content);
      }
    }
  }
  return chunks.join(' ').replace(/\s+/g, ' ').trim();
}

function findMatchingJargon(directText: string): string | null {
  for (const entry of JARGON_PATTERNS) {
    if (entry.pattern.test(directText)) {
      return entry.term;
    }
  }
  return null;
}

function collectBureaucraticJargonViolations(
  body: HTMLElement,
  env: DomEnv,
  emit: ViolationEmitter,
): void {
  const elements = body.querySelectorAll(JARGON_TARGET_SELECTOR);
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    if (!isElementVisible(el, env) || !hasDirectNonWhitespaceText(el)) {
      continue;
    }
    const directText = extractDirectText(el);
    const matchedTerm = findMatchingJargon(directText);
    if (matchedTerm !== null) {
      emit(
        'BUREAUCRATIC_JARGON',
        'minor',
        el,
        `Bureaucratic or unexplained administrative term detected ("${matchedTerm}").`,
        matchedTerm,
      );
    }
  }
}

function collectCognitiveOverloadViolation(
  body: HTMLElement,
  totalInteractiveFields: number,
  emit: ViolationEmitter,
): void {
  if (totalInteractiveFields < COGNITIVE_OVERLOAD_FIELD_THRESHOLD) {
    return;
  }
  const primaryContainer = body.querySelector('form') ?? body;
  const metric = `${totalInteractiveFields} fields`;
  emit(
    'COGNITIVE_OVERLOAD',
    'critical',
    primaryContainer,
    `Single-view form exposes ${totalInteractiveFields} interactive fields without progressive disclosure.`,
    metric,
  );
}

export function auditDocument(doc: Document, env?: DomEnv): AuditReport {
  const countsByType = createEmptyCounts();
  if (!doc.body) {
    return {
      frictionScore: 100,
      rating: 'ACCESSIBLE',
      totalInteractiveFields: 0,
      countsByType,
      violations: [],
    };
  }

  const resolvedEnv = resolveDomEnv(doc, env);
  const violations: AuditViolation[] = [];
  const emit: ViolationEmitter = (type, severity, element, message, metric) => {
    const violation: AuditViolation = {
      id: `v_${violations.length}`,
      type,
      severity,
      element,
      message,
      ...(metric !== undefined ? { metric } : {}),
    };
    violations.push(violation);
    countsByType[type] += 1;
  };

  const body = doc.body;
  collectOrphanedInputViolations(doc, body, resolvedEnv, emit);
  collectMicroTouchTargetViolations(body, resolvedEnv, emit);
  collectTableLayoutSoupViolations(body, resolvedEnv, emit);
  collectContrastFailureViolations(body, resolvedEnv, emit);
  collectTabOrderTrapViolations(body, resolvedEnv, emit);
  collectBureaucraticJargonViolations(body, resolvedEnv, emit);

  const totalInteractiveFields = extractFields(doc, resolvedEnv).length;
  collectCognitiveOverloadViolation(body, totalInteractiveFields, emit);

  const frictionScore = computeFrictionScore(countsByType);
  return {
    frictionScore,
    rating: computeRating(frictionScore),
    totalInteractiveFields,
    countsByType,
    violations,
  };
}
