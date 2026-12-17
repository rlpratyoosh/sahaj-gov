import type { DomEnv } from './env';
import { createBrowserDomEnv } from './env';
import type { ExtractedField, SecurityKind } from './types';
import { isActionableControl } from './visibility';

const NEGATIVE_GUARD_RE =
  /\b(security\s*deposit|social\s*security|security\s*guard|verification\s*officer|confirm\s*(email|mobile|phone|account))\b/i;

const CITIZEN_ID_GUARD_RE =
  /\b(aadhaar|ration\s*card|pan\s*card|voter\s*id|epic|passport|driving\s*licen[cs]e)\s*(card\s*)?(no|num|number)\b/i;

const CAPTCHA_MEDIA_RE = /captcha|seccode|verify.?img|chkcode|security.?code/i;
const CAPTCHA_LEXICAL_RE =
  /\b(captcha|security\s*code|verification\s*code|enter\s*(the\s*)?(characters|code|text)\s*(shown|above|below))\b/i;

const OTP_RE = /\b(otp|one[\s-]?time[\s-]?pass(word|code)?)\b/i;

const LEGAL_CONSENT_RE =
  /\b(hereby\s*declare|solemnly|undertake|e[\s-]?kyc|aadhaar\s*consent|legal\s*declaration|self[\s-]?declaration|true\s*to\s*the\s*best\s*of\s*my\s*knowledge)\b/i;

const LEGAL_MIN_WORDS = 15;
const MAX_OTP_LENGTH = 8;
const MAX_SIBLING_DISTANCE = 2;

function resolveDomEnv(doc: Document, env?: DomEnv): DomEnv {
  if (env) {
    return env;
  }
  return createBrowserDomEnv(doc.defaultView ?? window);
}

function isCaptchaMediaElement(el: Element): boolean {
  const tag = el.tagName.toUpperCase();
  if (tag !== 'CANVAS' && tag !== 'IMG') {
    return false;
  }
  const fields = [
    el.id,
    el.getAttribute('class') ?? '',
    el.getAttribute('alt') ?? '',
    el.getAttribute('src') ?? '',
  ];
  return fields.some((value) => CAPTCHA_MEDIA_RE.test(value));
}

function containsCaptchaMedia(container: Element): boolean {
  if (isCaptchaMediaElement(container)) {
    return true;
  }
  const mediaNodes = container.querySelectorAll('canvas, img');
  for (let i = 0; i < mediaNodes.length; i++) {
    if (isCaptchaMediaElement(mediaNodes[i])) {
      return true;
    }
  }
  return false;
}

function getActionableControls(container: Element, env: DomEnv): Element[] {
  const nodes = container.querySelectorAll('input, select, textarea');
  const actionable: Element[] = [];
  for (let i = 0; i < nodes.length; i++) {
    if (isActionableControl(nodes[i], env)) {
      actionable.push(nodes[i]);
    }
  }
  return actionable;
}

function siblingHasActionableControl(sib: Element, env: DomEnv): boolean {
  if (isActionableControl(sib, env)) {
    return true;
  }
  return getActionableControls(sib, env).length > 0;
}

function isTextOrNumberInput(el: Element): boolean {
  if (el.tagName.toUpperCase() !== 'INPUT') {
    return false;
  }
  const rawType = ((el as { type?: string }).type || el.getAttribute('type') || 'text')
    .trim()
    .toLowerCase();
  return (
    rawType === 'text' ||
    rawType === 'number' ||
    rawType === 'email' ||
    rawType === 'tel' ||
    rawType === 'url' ||
    rawType === 'search' ||
    rawType === 'password'
  );
}

function siblingHasActionableTextOrNumberInput(sib: Element, env: DomEnv): boolean {
  if (isActionableControl(sib, env) && isTextOrNumberInput(sib)) {
    return true;
  }
  const controls = getActionableControls(sib, env);
  return controls.some((ctrl) => isTextOrNumberInput(ctrl));
}

function hasDirectionalCaptchaMediaSibling(target: Element, env: DomEnv): boolean {
  const parent = target.parentElement;
  if (!parent) {
    return false;
  }
  const children = parent.children;
  let targetIndex = -1;
  for (let i = 0; i < children.length; i++) {
    if (children[i] === target) {
      targetIndex = i;
      break;
    }
  }
  if (targetIndex < 0) {
    return false;
  }

  for (let dist = 1; dist <= MAX_SIBLING_DISTANCE; dist++) {
    const prevIdx = targetIndex - dist;
    if (prevIdx < 0) {
      break;
    }
    const prevSib = children[prevIdx];
    if (siblingHasActionableControl(prevSib, env)) {
      break;
    }
    if (containsCaptchaMedia(prevSib)) {
      return true;
    }
  }

  for (let dist = 1; dist <= MAX_SIBLING_DISTANCE; dist++) {
    const nextIdx = targetIndex + dist;
    if (nextIdx >= children.length) {
      break;
    }
    const nextSib = children[nextIdx];
    if (siblingHasActionableControl(nextSib, env)) {
      break;
    }
    if (!containsCaptchaMedia(nextSib)) {
      continue;
    }
    // Block preceding inputs in flat forms when the actual CAPTCHA input follows the media node.
    let hasTrailingTextInput = false;
    for (let afterDist = 1; afterDist <= MAX_SIBLING_DISTANCE; afterDist++) {
      const afterIdx = nextIdx + afterDist;
      if (afterIdx >= children.length) {
        break;
      }
      if (siblingHasActionableTextOrNumberInput(children[afterIdx], env)) {
        hasTrailingTextInput = true;
        break;
      }
    }
    if (!hasTrailingTextInput) {
      return true;
    }
  }

  return false;
}

function isStructuralCaptcha(el: HTMLElement, env: DomEnv): boolean {
  const tr = el.closest('tr');
  if (tr && containsCaptchaMedia(tr)) {
    const controlsInTr = getActionableControls(tr, env);
    if (controlsInTr.length <= 2) {
      return true;
    }
  }

  const parent = el.parentElement;
  if (parent) {
    const parentTag = parent.tagName.toUpperCase();
    if (parentTag !== 'FORM' && parentTag !== 'BODY' && parentTag !== 'HTML') {
      const controlsInParent = getActionableControls(parent, env);
      if (
        controlsInParent.length === 1 &&
        controlsInParent[0] === el &&
        containsCaptchaMedia(parent)
      ) {
        return true;
      }
    }
  }

  if (hasDirectionalCaptchaMediaSibling(el, env)) {
    return true;
  }

  if (parent && parent.tagName.toUpperCase() === 'LABEL') {
    const controlsInLabel = getActionableControls(parent, env);
    if (controlsInLabel.length === 1 && hasDirectionalCaptchaMediaSibling(parent, env)) {
      return true;
    }
  }

  return false;
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) {
    return 0;
  }
  return trimmed.split(/\s+/).length;
}

function getStandaloneCellText(el: HTMLElement, env: DomEnv): string {
  const td = el.closest('td');
  if (!td || td.querySelector('table, tr') !== null) {
    return '';
  }
  if (getActionableControls(td, env).length !== 1) {
    return '';
  }
  return (td.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function isLegalConsentCheckbox(field: ExtractedField, env: DomEnv): boolean {
  if (field.tagType !== 'checkbox') {
    return false;
  }
  const labelText = field.rawLabel;
  if (countWords(labelText) >= LEGAL_MIN_WORDS || LEGAL_CONSENT_RE.test(labelText)) {
    return true;
  }
  const cellText = getStandaloneCellText(field.elements[0], env);
  return cellText !== '' && (countWords(cellText) >= LEGAL_MIN_WORDS || LEGAL_CONSENT_RE.test(cellText));
}

export function classifySecurityControl(
  field: ExtractedField,
  doc: Document,
  env?: DomEnv,
): SecurityKind | undefined {
  if (field.elements.length === 0) {
    return undefined;
  }

  const combinedText = `${field.rawLabel} ${field.attributeTokens.join(' ')}`.toLowerCase();
  if (NEGATIVE_GUARD_RE.test(combinedText)) {
    return undefined;
  }

  const isTextOrNumber = field.tagType === 'text' || field.tagType === 'number';
  if (
    isTextOrNumber &&
    CITIZEN_ID_GUARD_RE.test(combinedText) &&
    !OTP_RE.test(combinedText) &&
    !CAPTCHA_LEXICAL_RE.test(field.rawLabel)
  ) {
    return undefined;
  }

  const resolvedEnv = resolveDomEnv(doc, env);
  const el = field.elements[0];

  if (isTextOrNumber) {
    if (isStructuralCaptcha(el, resolvedEnv) || CAPTCHA_LEXICAL_RE.test(field.rawLabel)) {
      return 'CAPTCHA';
    }
    if (
      OTP_RE.test(combinedText) &&
      (field.constraints.maxLength === undefined || field.constraints.maxLength <= MAX_OTP_LENGTH)
    ) {
      return 'OTP';
    }
  }

  if (isLegalConsentCheckbox(field, resolvedEnv)) {
    return 'LEGAL_CONSENT';
  }

  return undefined;
}
