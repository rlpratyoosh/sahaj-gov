import type { DomEnv } from './env';
import { createBrowserDomEnv } from './env';

const NON_RENDERED_TAGS = new Set([
  'HEAD',
  'TITLE',
  'META',
  'LINK',
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEMPLATE',
  'OPTION',
  'OPTGROUP',
  'DATALIST',
]);

const EXCLUDED_INPUT_TYPES = new Set([
  'hidden',
  'submit',
  'button',
  'reset',
  'image',
  'file',
]);

const TEXT_NODE_TYPE = 3;

function resolveDomEnv(el: Element, env?: DomEnv): DomEnv {
  if (env) {
    return env;
  }
  const win = el.ownerDocument?.defaultView ?? window;
  return createBrowserDomEnv(win);
}

function getInputTypeLower(el: Element): string {
  const input = el as { type?: string };
  const rawType = input.type || el.getAttribute('type') || 'text';
  return rawType.trim().toLowerCase();
}

function isHiddenInputElement(el: Element): boolean {
  if (el.tagName.toUpperCase() !== 'INPUT') {
    return false;
  }
  return getInputTypeLower(el) === 'hidden';
}

function isNodeSelfOrAncestorHidden(node: Element, env: DomEnv): boolean {
  if (node.hasAttribute('hidden')) {
    return true;
  }
  if ((node.getAttribute('aria-hidden') ?? '').trim().toLowerCase() === 'true') {
    return true;
  }
  if (NON_RENDERED_TAGS.has(node.tagName.toUpperCase())) {
    return true;
  }
  const style = env.getStyle(node);
  if (style.display.trim().toLowerCase() === 'none') {
    return true;
  }
  if (style.visibility.trim().toLowerCase() === 'hidden') {
    return true;
  }
  if (parseFloat(style.opacity) === 0) {
    return true;
  }
  return false;
}

export function isElementVisible(el: Element, env?: DomEnv): boolean {
  if (isHiddenInputElement(el)) {
    return false;
  }
  const resolvedEnv = resolveDomEnv(el, env);
  let current: Element | null = el;
  while (current !== null) {
    if (isNodeSelfOrAncestorHidden(current, resolvedEnv)) {
      return false;
    }
    current = current.parentElement;
  }
  const rect = resolvedEnv.getRect(el);
  return rect.width > 0 && rect.height > 0;
}

export function isActionableControl(el: Element, env?: DomEnv): boolean {
  if (!isElementVisible(el, env)) {
    return false;
  }
  const tagName = el.tagName.toUpperCase();
  if (tagName !== 'SELECT' && tagName !== 'TEXTAREA' && tagName !== 'INPUT') {
    return false;
  }
  if (tagName === 'INPUT' && EXCLUDED_INPUT_TYPES.has(getInputTypeLower(el))) {
    return false;
  }
  const control = el as { disabled?: unknown; readOnly?: unknown };
  if (el.hasAttribute('disabled') || control.disabled === true) {
    return false;
  }
  if (el.hasAttribute('readonly') || control.readOnly === true) {
    return false;
  }
  return true;
}

export function hasDirectNonWhitespaceText(el: Element): boolean {
  for (let i = 0; i < el.childNodes.length; i++) {
    const child = el.childNodes[i];
    if (
      child.nodeType === TEXT_NODE_TYPE &&
      (child.textContent ?? '').trim().length > 0
    ) {
      return true;
    }
  }
  return false;
}
