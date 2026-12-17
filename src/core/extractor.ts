import type { DomEnv } from './env';
import { createBrowserDomEnv } from './env';
import type {
  ExtractedField,
  FieldConstraints,
  LabelTier,
  OptionItem,
  RawControlKind,
} from './types';
import {
  hasDirectNonWhitespaceText,
  isActionableControl,
  isElementVisible,
} from './visibility';

interface ResolvedLabel {
  text: string;
  tier: LabelTier;
  hasRequiredMarker?: boolean;
}

const CONTAINER_SEGMENT_RE = /^(ctl\d+|contentplaceholder\d*|main|form\d*)$/i;
const HUNGARIAN_PREFIX_RE = /^(txt|ddl|cmb|chk|rdo|btn|lbl|hdn|fld|inp|sel)$/i;

const CIVIC_ABBREVIATIONS: Readonly<Record<string, string>> = {
  nm: 'Name',
  dob: 'Date of Birth',
  dt: 'Date',
  no: 'Number',
  mob: 'Mobile',
  addr: 'Address',
  pin: 'Pincode',
  dist: 'District',
  tal: 'Taluka',
  vil: 'Village',
  inc: 'Income',
  app: 'Applicant',
  fth: 'Father',
  mth: 'Mother',
  cat: 'Category',
  occ: 'Occupation',
};

const EXCLUDED_LABEL_TAGS = new Set([
  'SELECT',
  'OPTION',
  'OPTGROUP',
  'DATALIST',
  'TEXTAREA',
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
]);

const INLINE_LABEL_TAGS = new Set([
  'SPAN',
  'FONT',
  'B',
  'STRONG',
  'LABEL',
  'I',
  'EM',
  'U',
  'SMALL',
]);

const INLINE_PREV_TAGS = new Set([
  'SPAN',
  'FONT',
  'B',
  'STRONG',
  'I',
  'EM',
  'U',
  'SMALL',
]);

const BLOCK_OR_CONTROL_TAGS = new Set([
  'INPUT',
  'SELECT',
  'TEXTAREA',
  'BUTTON',
  'BR',
  'DIV',
  'TD',
  'TH',
  'TR',
  'P',
  'TABLE',
  'FIELDSET',
  'HR',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'UL',
  'OL',
  'LI',
]);

const TEXT_NODE_TYPE = 3;
const ELEMENT_NODE_TYPE = 1;

function resolveDomEnv(doc: Document, env?: DomEnv): DomEnv {
  if (env) {
    return env;
  }
  return createBrowserDomEnv(doc.defaultView ?? window);
}

function capitalizeWord(word: string): string {
  if (!word) {
    return word;
  }
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function splitCamelCase(segment: string): string[] {
  return segment
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/\s+/)
    .filter(Boolean);
}

function stripEdgePunctuation(token: string): string {
  return token.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '');
}

export function tokenizeAttribute(raw: string): string[] {
  if (!raw) {
    return [];
  }
  const segments = raw
    .split(/[_\-$\s:]+/)
    .filter((seg) => seg.length > 0 && !CONTAINER_SEGMENT_RE.test(seg));

  const tokens: string[] = [];
  for (const segment of segments) {
    const camelParts = splitCamelCase(segment);
    for (let i = 0; i < camelParts.length; i++) {
      const cleaned = stripEdgePunctuation(camelParts[i]);
      if (!cleaned) {
        continue;
      }
      const isLeadingOrStandalone = i === 0 || camelParts.length === 1;
      if (isLeadingOrStandalone && HUNGARIAN_PREFIX_RE.test(cleaned)) {
        continue;
      }
      const expanded = CIVIC_ABBREVIATIONS[cleaned.toLowerCase()];
      tokens.push(expanded ?? capitalizeWord(cleaned));
    }
  }
  return tokens;
}

function cleanLabelText(raw: string): { text: string; hasRequiredMarker: boolean } {
  const hasRequiredMarker = raw.includes('*');
  const text = raw
    .replace(/\*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[:\s]+$/, '')
    .trim();
  return { text, hasRequiredMarker };
}

function makeResolvedLabel(
  text: string,
  tier: LabelTier,
  hasRequiredMarker: boolean,
): ResolvedLabel {
  if (hasRequiredMarker) {
    return { text, tier, hasRequiredMarker: true };
  }
  return { text, tier };
}

function appendSmartText(parts: string[], chunk: string): void {
  if (!chunk) {
    return;
  }
  const prev = parts.length > 0 ? parts[parts.length - 1] : '';
  if (prev && /[a-zA-Z0-9]$/.test(prev) && /^[a-zA-Z0-9]/.test(chunk)) {
    parts.push(' ');
  }
  parts.push(chunk);
}

function collectElementText(node: Node, parts: string[]): void {
  if (node.nodeType === TEXT_NODE_TYPE) {
    appendSmartText(parts, node.textContent ?? '');
    return;
  }
  if (node.nodeType !== ELEMENT_NODE_TYPE) {
    return;
  }
  const el = node as Element;
  if (EXCLUDED_LABEL_TAGS.has(el.tagName.toUpperCase())) {
    return;
  }
  for (let i = 0; i < el.childNodes.length; i++) {
    collectElementText(el.childNodes[i], parts);
  }
}

function extractLabelElementText(el: Element): string {
  const parts: string[] = [];
  collectElementText(el, parts);
  return parts.join('');
}

function getInputTypeLower(el: Element): string {
  const rawType = (el as { type?: string }).type || el.getAttribute('type') || 'text';
  return rawType.trim().toLowerCase();
}

function getRawControlKind(el: Element): RawControlKind {
  const tag = el.tagName.toUpperCase();
  if (tag === 'SELECT') {
    return 'select';
  }
  if (tag === 'TEXTAREA') {
    return 'textarea';
  }
  const inputType = getInputTypeLower(el);
  if (inputType === 'number') {
    return 'number';
  }
  if (inputType === 'date') {
    return 'date';
  }
  if (inputType === 'radio') {
    return 'radio';
  }
  if (inputType === 'checkbox') {
    return 'checkbox';
  }
  return 'text';
}

function containsActionableControl(container: Element, env: DomEnv): boolean {
  if (isActionableControl(container, env)) {
    return true;
  }
  const controls = container.querySelectorAll('input, select, textarea');
  for (let i = 0; i < controls.length; i++) {
    if (isActionableControl(controls[i], env)) {
      return true;
    }
  }
  return false;
}

function isHiddenInlineSibling(el: Element, env: DomEnv): boolean {
  if (el.hasAttribute('hidden')) {
    return true;
  }
  if ((el.getAttribute('aria-hidden') ?? '').trim().toLowerCase() === 'true') {
    return true;
  }
  const style = env.getStyle(el);
  return (
    style.display.trim().toLowerCase() === 'none' ||
    style.visibility.trim().toLowerCase() === 'hidden'
  );
}

function resolveAriaLabelledByText(el: Element, doc: Document): string {
  const attr = el.getAttribute('aria-labelledby');
  if (!attr) {
    return '';
  }
  const ids = attr.trim().split(/\s+/).filter(Boolean);
  const segments: string[] = [];
  for (const id of ids) {
    const target = doc.getElementById(id);
    if (!target) {
      continue;
    }
    const text = extractLabelElementText(target).trim();
    if (text) {
      segments.push(text);
    }
  }
  return segments.join(' ');
}

function resolveTier1Label(el: HTMLElement, doc: Document): ResolvedLabel | null {
  const labelledByRaw = resolveAriaLabelledByText(el, doc);
  if (labelledByRaw) {
    const cleaned = cleanLabelText(labelledByRaw);
    if (cleaned.text) {
      return makeResolvedLabel(cleaned.text, 1, cleaned.hasRequiredMarker);
    }
  }

  const ariaLabel = el.getAttribute('aria-label');
  if (ariaLabel) {
    const cleaned = cleanLabelText(ariaLabel);
    if (cleaned.text) {
      return makeResolvedLabel(cleaned.text, 1, cleaned.hasRequiredMarker);
    }
  }

  if (el.id) {
    // Iterate label[for] rather than querySelector so ASP.NET IDs with '$' or ':' never throw.
    const labels = doc.querySelectorAll('label[for]');
    for (let i = 0; i < labels.length; i++) {
      const lbl = labels[i];
      const htmlFor = (lbl as { htmlFor?: string }).htmlFor || lbl.getAttribute('for') || '';
      if (htmlFor !== el.id) {
        continue;
      }
      const cleaned = cleanLabelText(extractLabelElementText(lbl));
      if (cleaned.text) {
        return makeResolvedLabel(cleaned.text, 1, cleaned.hasRequiredMarker);
      }
    }
  }

  let ancestor = el.parentElement;
  while (ancestor) {
    if (ancestor.tagName.toUpperCase() === 'LABEL') {
      const cleaned = cleanLabelText(extractLabelElementText(ancestor));
      if (cleaned.text) {
        return makeResolvedLabel(cleaned.text, 1, cleaned.hasRequiredMarker);
      }
      break;
    }
    ancestor = ancestor.parentElement;
  }

  return null;
}

function resolveFollowingSiblingText(el: HTMLElement, env: DomEnv): ResolvedLabel | null {
  const parts: string[] = [];
  let sib: ChildNode | null = el.nextSibling;

  while (sib) {
    if (sib.nodeType === TEXT_NODE_TYPE) {
      appendSmartText(parts, sib.textContent ?? '');
    } else if (sib.nodeType === ELEMENT_NODE_TYPE) {
      const sibEl = sib as Element;
      const tag = sibEl.tagName.toUpperCase();
      if (BLOCK_OR_CONTROL_TAGS.has(tag) || !INLINE_LABEL_TAGS.has(tag)) {
        break;
      }
      if (containsActionableControl(sibEl, env)) {
        break;
      }
      if (!isHiddenInlineSibling(sibEl, env)) {
        appendSmartText(parts, extractLabelElementText(sibEl));
      }
    }
    sib = sib.nextSibling;
  }

  const cleaned = cleanLabelText(parts.join(''));
  return cleaned.text ? makeResolvedLabel(cleaned.text, 2, cleaned.hasRequiredMarker) : null;
}

function resolvePrecedingSiblingText(el: HTMLElement, env: DomEnv): ResolvedLabel | null {
  const rawChunks: string[] = [];
  let sib: ChildNode | null = el.previousSibling;

  while (sib) {
    if (sib.nodeType === TEXT_NODE_TYPE) {
      rawChunks.push(sib.textContent ?? '');
    } else if (sib.nodeType === ELEMENT_NODE_TYPE) {
      const sibEl = sib as Element;
      const tag = sibEl.tagName.toUpperCase();
      if (tag === 'LABEL' || BLOCK_OR_CONTROL_TAGS.has(tag) || !INLINE_PREV_TAGS.has(tag)) {
        break;
      }
      if (containsActionableControl(sibEl, env)) {
        break;
      }
      if (!isHiddenInlineSibling(sibEl, env)) {
        rawChunks.push(extractLabelElementText(sibEl));
      }
    }
    sib = sib.previousSibling;
  }

  rawChunks.reverse();
  const orderedParts: string[] = [];
  for (const chunk of rawChunks) {
    appendSmartText(orderedParts, chunk);
  }
  const cleaned = cleanLabelText(orderedParts.join(''));
  return cleaned.text ? makeResolvedLabel(cleaned.text, 2, cleaned.hasRequiredMarker) : null;
}

function resolveAdjacentTdLabel(
  el: HTMLElement,
  direction: 'prev' | 'next',
  env: DomEnv,
): ResolvedLabel | null {
  const td = el.closest('td');
  if (!td) {
    return null;
  }
  const sibling = direction === 'prev' ? td.previousElementSibling : td.nextElementSibling;
  if (!sibling) {
    return null;
  }
  const tag = sibling.tagName.toUpperCase();
  if (tag !== 'TD' && tag !== 'TH') {
    return null;
  }
  if (containsActionableControl(sibling, env)) {
    return null;
  }
  const cleaned = cleanLabelText(extractLabelElementText(sibling));
  return cleaned.text ? makeResolvedLabel(cleaned.text, 2, cleaned.hasRequiredMarker) : null;
}

interface GeometricCandidate {
  el: Element;
  text: string;
  hasRequiredMarker: boolean;
  rect: ReturnType<DomEnv['getRect']>;
}

function collectGeometricCandidates(
  el: HTMLElement,
  doc: Document,
  env: DomEnv,
): GeometricCandidate[] {
  if (!doc.body) {
    return [];
  }
  const nodes = doc.body.querySelectorAll('label, span, td, th, p, b, strong, font, dt, div');
  const candidates: GeometricCandidate[] = [];

  for (let i = 0; i < nodes.length; i++) {
    const cand = nodes[i];
    if (cand === el || cand.contains(el)) {
      continue;
    }
    if (cand.querySelector('input, select, textarea, button') !== null) {
      continue;
    }
    const tag = cand.tagName.toUpperCase();
    if (tag === 'DIV' && !hasDirectNonWhitespaceText(cand)) {
      continue;
    }
    if (tag === 'LABEL') {
      const forAttr = cand.getAttribute('for');
      if (forAttr && forAttr !== el.id && doc.getElementById(forAttr) !== null) {
        continue;
      }
    }
    if (!isElementVisible(cand, env)) {
      continue;
    }
    const cleaned = cleanLabelText(extractLabelElementText(cand));
    if (!cleaned.text) {
      continue;
    }
    candidates.push({
      el: cand,
      text: cleaned.text,
      hasRequiredMarker: cleaned.hasRequiredMarker,
      rect: env.getRect(cand),
    });
  }
  return candidates;
}

function pickNearestGeometric(
  candidates: readonly GeometricCandidate[],
  elRect: ReturnType<DomEnv['getRect']>,
  direction: 'right' | 'left' | 'above',
): GeometricCandidate | null {
  let best: GeometricCandidate | null = null;
  let bestDistance = Infinity;

  for (const cand of candidates) {
    const r = cand.rect;
    let matches = false;
    let distance = Infinity;

    if (direction === 'right') {
      matches =
        r.top < elRect.bottom &&
        r.bottom > elRect.top &&
        r.left >= elRect.right - 8 &&
        r.left - elRect.right <= 250;
      distance = Math.max(0, r.left - elRect.right);
    } else if (direction === 'left') {
      matches =
        r.top < elRect.bottom &&
        r.bottom > elRect.top &&
        r.right <= elRect.left + 8 &&
        elRect.left - r.right <= 250;
      distance = Math.max(0, elRect.left - r.right);
    } else {
      matches =
        r.left < elRect.right &&
        r.right > elRect.left &&
        r.bottom <= elRect.top + 8 &&
        elRect.top - r.bottom <= 60;
      distance = Math.max(0, elRect.top - r.bottom);
    }

    if (matches && distance < bestDistance) {
      bestDistance = distance;
      best = cand;
    }
  }

  return best;
}

function resolveGeometricLabel(
  el: HTMLElement,
  doc: Document,
  env: DomEnv,
  isChoiceInput: boolean,
): ResolvedLabel | null {
  const elRect = env.getRect(el);
  if (elRect.width <= 0 || elRect.height <= 0) {
    return null;
  }
  const candidates = collectGeometricCandidates(el, doc, env);
  const directions: readonly ('right' | 'left' | 'above')[] = isChoiceInput
    ? ['right', 'left', 'above']
    : ['left', 'above'];

  for (const dir of directions) {
    const match = pickNearestGeometric(candidates, elRect, dir);
    if (match) {
      return makeResolvedLabel(match.text, 2, match.hasRequiredMarker);
    }
  }
  return null;
}

function resolveTier2Label(
  el: HTMLElement,
  doc: Document,
  env: DomEnv,
  isChoiceInput: boolean,
): ResolvedLabel | null {
  if (isChoiceInput) {
    return (
      resolveFollowingSiblingText(el, env) ??
      resolveAdjacentTdLabel(el, 'next', env) ??
      resolveAdjacentTdLabel(el, 'prev', env) ??
      resolveGeometricLabel(el, doc, env, true)
    );
  }

  return (
    resolveAdjacentTdLabel(el, 'prev', env) ??
    resolvePrecedingSiblingText(el, env) ??
    resolveGeometricLabel(el, doc, env, false)
  );
}

function resolveTier3Label(el: HTMLElement): ResolvedLabel | null {
  for (const attrName of ['name', 'id', 'placeholder'] as const) {
    const raw = el.getAttribute(attrName);
    if (!raw) {
      continue;
    }
    const tokens = tokenizeAttribute(raw);
    if (tokens.length === 0) {
      continue;
    }
    const cleaned = cleanLabelText(tokens.join(' '));
    if (cleaned.text) {
      return makeResolvedLabel(cleaned.text, 3, cleaned.hasRequiredMarker);
    }
  }
  return null;
}

export function resolveLabel(
  el: HTMLElement,
  doc: Document,
  env?: DomEnv,
): { text: string; tier: LabelTier; hasRequiredMarker?: boolean } {
  const resolvedEnv = resolveDomEnv(doc, env);
  const isChoiceInput =
    el.tagName.toUpperCase() === 'INPUT' &&
    (getInputTypeLower(el) === 'radio' || getInputTypeLower(el) === 'checkbox');

  return (
    resolveTier1Label(el, doc) ??
    resolveTier2Label(el, doc, resolvedEnv, isChoiceInput) ??
    resolveTier3Label(el) ?? { text: '', tier: 'NONE' }
  );
}

function collectAttributeTokens(
  elements: readonly HTMLElement[],
  isGrouped: boolean,
): string[] {
  const tokens: string[] = [];
  const seenSources = new Set<string>();
  const targetElements = isGrouped ? [elements[0]] : elements;
  const attrs: readonly ('name' | 'id' | 'placeholder')[] = isGrouped
    ? ['name']
    : ['name', 'id', 'placeholder'];

  for (const el of targetElements) {
    for (const attr of attrs) {
      const raw = el.getAttribute(attr)?.trim();
      if (!raw || seenSources.has(raw)) {
        continue;
      }
      seenSources.add(raw);
      tokens.push(...tokenizeAttribute(raw));
    }
  }
  return tokens;
}

function findDirectFieldsetLegend(fieldset: Element): Element | null {
  const legends = fieldset.querySelectorAll('legend');
  for (let i = 0; i < legends.length; i++) {
    if (legends[i].closest('fieldset') === fieldset) {
      return legends[i];
    }
  }
  return null;
}

function resolveGroupContainerPrecedingLabel(
  elements: readonly HTMLElement[],
  env: DomEnv,
): ResolvedLabel | null {
  const firstEl = elements[0];
  let anchor: Element = firstEl;
  if (firstEl.parentElement && firstEl.parentElement.tagName.toUpperCase() === 'LABEL') {
    anchor = firstEl.parentElement;
  }

  let container = anchor.parentElement;
  if (elements.length >= 2) {
    let candidate = container;
    while (candidate && !elements.every((item) => candidate?.contains(item))) {
      candidate = candidate.parentElement;
    }
    if (candidate) {
      container = candidate;
      while (anchor.parentElement && anchor.parentElement !== container) {
        anchor = anchor.parentElement;
      }
    }
  }

  if (!container) {
    return null;
  }

  let sib: ChildNode | null = anchor.previousSibling;
  while (sib) {
    if (sib.nodeType === TEXT_NODE_TYPE) {
      const cleaned = cleanLabelText(sib.textContent ?? '');
      if (cleaned.text) {
        return makeResolvedLabel(cleaned.text, 2, cleaned.hasRequiredMarker);
      }
    } else if (sib.nodeType === ELEMENT_NODE_TYPE) {
      const sibEl = sib as Element;
      if (containsActionableControl(sibEl, env)) {
        break;
      }
      if (!isHiddenInlineSibling(sibEl, env)) {
        const cleaned = cleanLabelText(extractLabelElementText(sibEl));
        if (cleaned.text) {
          return makeResolvedLabel(cleaned.text, 2, cleaned.hasRequiredMarker);
        }
      }
    }
    sib = sib.previousSibling;
  }
  return null;
}

function resolveGroupLabel(
  elements: readonly HTMLElement[],
  doc: Document,
  env: DomEnv,
): ResolvedLabel {
  const firstEl = elements[0];

  const fieldset = firstEl.closest('fieldset');
  if (fieldset) {
    const legend = findDirectFieldsetLegend(fieldset);
    if (legend) {
      const cleaned = cleanLabelText(extractLabelElementText(legend));
      if (cleaned.text) {
        return makeResolvedLabel(cleaned.text, 1, cleaned.hasRequiredMarker);
      }
    }
  }

  const ariaGroup = firstEl.closest('[role="radiogroup"], [role="group"]');
  if (ariaGroup) {
    const byIdText = resolveAriaLabelledByText(ariaGroup, doc);
    const rawAria = byIdText || ariaGroup.getAttribute('aria-label') || '';
    if (rawAria) {
      const cleaned = cleanLabelText(rawAria);
      if (cleaned.text) {
        return makeResolvedLabel(cleaned.text, 1, cleaned.hasRequiredMarker);
      }
    }
  }

  const prevTdLabel = resolveAdjacentTdLabel(firstEl, 'prev', env);
  if (prevTdLabel) {
    return prevTdLabel;
  }

  const containerLabel = resolveGroupContainerPrecedingLabel(elements, env);
  if (containerLabel) {
    return containerLabel;
  }

  const sharedName = firstEl.getAttribute('name') ?? '';
  if (sharedName) {
    const tokens = tokenizeAttribute(sharedName);
    if (tokens.length > 0) {
      const cleaned = cleanLabelText(tokens.join(' '));
      if (cleaned.text) {
        return makeResolvedLabel(cleaned.text, 3, cleaned.hasRequiredMarker);
      }
    }
  }

  if (elements.length === 1) {
    return resolveLabel(firstEl, doc, env);
  }
  return { text: '', tier: 'NONE' };
}

function isFontBold(rawWeight: string): boolean {
  const normalized = rawWeight.trim().toLowerCase();
  if (normalized === 'bold' || normalized === 'bolder') {
    return true;
  }
  const numeric = parseInt(normalized, 10);
  return Number.isFinite(numeric) && numeric >= 600;
}

function isTableHeaderRow(tr: Element, env: DomEnv): boolean {
  if (containsActionableControl(tr, env)) {
    return false;
  }
  const rowText = cleanLabelText(extractLabelElementText(tr)).text;
  if (!rowText) {
    return false;
  }
  const rowClass = tr.getAttribute('class') ?? '';
  if (/header|sec|title/i.test(rowClass)) {
    return true;
  }
  for (let i = 0; i < tr.children.length; i++) {
    const cell = tr.children[i];
    const cellTag = cell.tagName.toUpperCase();
    if (cellTag !== 'TD' && cellTag !== 'TH') {
      continue;
    }
    const colspan = parseInt(cell.getAttribute('colspan') ?? '1', 10);
    if (!Number.isFinite(colspan) || colspan < 2) {
      continue;
    }
    if (!cleanLabelText(extractLabelElementText(cell)).text) {
      continue;
    }
    if (cellTag === 'TH') {
      return true;
    }
    if (cell.querySelector('h1, h2, h3, h4, h5, h6, b, strong') !== null) {
      return true;
    }
    if (/header|sec|title/i.test(cell.getAttribute('class') ?? '')) {
      return true;
    }
    const inlineWeight = (cell as { style?: { fontWeight?: string } }).style?.fontWeight ?? '';
    if (isFontBold(env.getStyle(cell).fontWeight) || isFontBold(inlineWeight)) {
      return true;
    }
  }
  return false;
}

function precedesElement(candidate: Element, target: Element): boolean {
  if (candidate.contains(target)) {
    return false;
  }
  // Node.DOCUMENT_POSITION_FOLLOWING === 4
  return (candidate.compareDocumentPosition(target) & 4) !== 0;
}

function resolveSectionTitle(firstEl: HTMLElement, doc: Document, env: DomEnv): string {
  let ancestor: Element | null = firstEl.parentElement;
  while (ancestor) {
    if (ancestor.tagName.toUpperCase() === 'FIELDSET') {
      const legend = findDirectFieldsetLegend(ancestor);
      if (legend) {
        const cleaned = cleanLabelText(extractLabelElementText(legend));
        if (cleaned.text) {
          return cleaned.text;
        }
      }
    }
    ancestor = ancestor.parentElement;
  }

  let tableAncestor: Element | null = firstEl.closest('table');
  while (tableAncestor) {
    const rows = tableAncestor.querySelectorAll('tr');
    let lastHeaderText = '';
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!precedesElement(row, firstEl)) {
        continue;
      }
      if (isTableHeaderRow(row, env)) {
        const text = cleanLabelText(extractLabelElementText(row)).text;
        if (text) {
          lastHeaderText = text;
        }
      }
    }
    if (lastHeaderText) {
      return lastHeaderText;
    }
    tableAncestor = tableAncestor.parentElement?.closest('table') ?? null;
  }

  if (doc.body) {
    const headings = doc.body.querySelectorAll('h1, h2, h3, h4');
    let lastHeadingText = '';
    for (let i = 0; i < headings.length; i++) {
      const heading = headings[i];
      if (!precedesElement(heading, firstEl) || !isElementVisible(heading, env)) {
        continue;
      }
      const text = cleanLabelText(extractLabelElementText(heading)).text;
      if (text) {
        lastHeadingText = text;
      }
    }
    if (lastHeadingText) {
      return lastHeadingText;
    }
  }

  return 'General Details';
}

function parseNonNegativeIntAttr(el: Element, attrName: string): number | undefined {
  // Guard against DOM .maxLength === -1 when attribute is omitted or negative.
  if (!el.hasAttribute(attrName)) {
    return undefined;
  }
  const raw = el.getAttribute(attrName);
  if (raw === null) {
    return undefined;
  }
  const parsed = parseInt(raw.trim(), 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

function buildConstraints(
  elements: readonly HTMLElement[],
  hasRequiredMarker: boolean,
): FieldConstraints {
  const firstEl = elements[0];
  const isRequired =
    hasRequiredMarker ||
    elements.some(
      (el) =>
        el.hasAttribute('required') ||
        (el as { required?: unknown }).required === true ||
        (el.getAttribute('aria-required') ?? '').trim().toLowerCase() === 'true',
    );

  const constraints: FieldConstraints = { required: isRequired };
  const minLength = parseNonNegativeIntAttr(firstEl, 'minlength');
  if (minLength !== undefined) {
    constraints.minLength = minLength;
  }
  const maxLength = parseNonNegativeIntAttr(firstEl, 'maxlength');
  if (maxLength !== undefined) {
    constraints.maxLength = maxLength;
  }
  const patternAttr = firstEl.getAttribute('pattern');
  if (patternAttr !== null && patternAttr !== '') {
    constraints.pattern = patternAttr;
  }
  const minAttr = firstEl.getAttribute('min');
  if (minAttr !== null && minAttr.trim() !== '') {
    constraints.min = minAttr.trim();
  }
  const maxAttr = firstEl.getAttribute('max');
  if (maxAttr !== null && maxAttr.trim() !== '') {
    constraints.max = maxAttr.trim();
  }
  return constraints;
}

function extractOptions(
  elements: readonly HTMLElement[],
  tagType: RawControlKind,
  doc: Document,
  env: DomEnv,
): OptionItem[] {
  if (tagType === 'select') {
    const selectEl = elements[0];
    const optionEls = selectEl.querySelectorAll('option');
    const items: OptionItem[] = [];
    for (let i = 0; i < optionEls.length; i++) {
      const opt = optionEls[i];
      const optValue = (opt as { value?: string }).value ?? opt.getAttribute('value') ?? '';
      const optLabel = (opt.textContent ?? '').replace(/\s+/g, ' ').trim();
      const isDisabled =
        (opt as { disabled?: unknown }).disabled === true || opt.hasAttribute('disabled');
      items.push(
        isDisabled
          ? { value: optValue, label: optLabel, disabled: true }
          : { value: optValue, label: optLabel },
      );
    }
    return items;
  }

  if (tagType === 'radio' || tagType === 'checkbox_group') {
    return elements.map((el) => {
      const resolved = resolveLabel(el, doc, env);
      const val = (el as { value?: string }).value ?? el.getAttribute('value') ?? 'on';
      return {
        value: val,
        label: resolved.text || val,
      };
    });
  }

  return [];
}

function readInitialValue(
  elements: readonly HTMLElement[],
  tagType: RawControlKind,
): string | string[] | boolean {
  if (tagType === 'checkbox') {
    return Boolean((elements[0] as { checked?: unknown }).checked);
  }
  if (tagType === 'checkbox_group') {
    const checkedValues: string[] = [];
    for (const el of elements) {
      if ((el as { checked?: unknown }).checked === true) {
        checkedValues.push((el as { value?: string }).value ?? el.getAttribute('value') ?? 'on');
      }
    }
    return checkedValues;
  }
  if (tagType === 'radio') {
    for (const el of elements) {
      if ((el as { checked?: unknown }).checked === true) {
        return (el as { value?: string }).value ?? el.getAttribute('value') ?? '';
      }
    }
    return '';
  }
  return (elements[0] as { value?: string }).value ?? '';
}

interface PendingGroup {
  rawKind: RawControlKind;
  elements: HTMLElement[];
}

export function extractFields(doc: Document, env?: DomEnv): ExtractedField[] {
  if (!doc.body) {
    return [];
  }
  const resolvedEnv = resolveDomEnv(doc, env);
  const rawNodes = doc.body.querySelectorAll('input, select, textarea');

  const orderedGroups: PendingGroup[] = [];
  const namedGroupMap = new Map<string, PendingGroup>();

  for (let i = 0; i < rawNodes.length; i++) {
    const node = rawNodes[i] as HTMLElement;
    if (!isActionableControl(node, resolvedEnv)) {
      continue;
    }
    const rawKind = getRawControlKind(node);
    const nameAttr = node.getAttribute('name') ?? '';

    if ((rawKind === 'radio' || rawKind === 'checkbox') && nameAttr !== '') {
      const groupKey = `${rawKind}:${nameAttr}`;
      const existing = namedGroupMap.get(groupKey);
      if (existing) {
        existing.elements.push(node);
      } else {
        const group: PendingGroup = { rawKind, elements: [node] };
        namedGroupMap.set(groupKey, group);
        orderedGroups.push(group);
      }
      continue;
    }

    orderedGroups.push({ rawKind, elements: [node] });
  }

  return orderedGroups.map((group, index): ExtractedField => {
    const tagType: RawControlKind =
      group.rawKind === 'checkbox' && group.elements.length >= 2
        ? 'checkbox_group'
        : group.rawKind;
    const isGrouped = tagType === 'radio' || tagType === 'checkbox_group';
    const labelResult = isGrouped
      ? resolveGroupLabel(group.elements, doc, resolvedEnv)
      : resolveLabel(group.elements[0], doc, resolvedEnv);

    return {
      fieldId: `f_${index}`,
      elements: [...group.elements],
      tagType,
      sectionTitle: resolveSectionTitle(group.elements[0], doc, resolvedEnv),
      rawLabel: labelResult.text,
      labelTier: labelResult.tier,
      attributeTokens: collectAttributeTokens(group.elements, isGrouped),
      options: extractOptions(group.elements, tagType, doc, resolvedEnv),
      constraints: buildConstraints(group.elements, labelResult.hasRequiredMarker === true),
      value: readInitialValue(group.elements, tagType),
    };
  });
}
