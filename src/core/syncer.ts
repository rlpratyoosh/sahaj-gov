import { isCardCompleted, recomputeSectionProgress } from './compiler';
import type { CardNode, FormAST, OptionItem } from './types';

export interface SyncCallbacks {
  onFieldValueChanged?: (fieldId: string, newValue: string | string[] | boolean) => void;
  onOptionsMutated?: (
    fieldId: string,
    newOptions: OptionItem[],
    clearedValue: boolean,
  ) => void;
}

interface ActiveSpotlight {
  el: HTMLElement;
  prevOutline: string;
  prevOutlineOffset: string;
  prevBoxShadow: string;
  timerId: ReturnType<typeof setTimeout> | null;
}

interface OwningWindowPrototypes {
  HTMLInputElement?: { prototype: object };
  HTMLSelectElement?: { prototype: object };
  HTMLTextAreaElement?: { prototype: object };
}

type ListenerTuple = readonly [HTMLElement, 'input' | 'change', () => void];

const DEFAULT_DEBOUNCE_MS = 150;
const DEFAULT_PULSE_MS = 1200;

function resolvePrototypeForTag(win: OwningWindowPrototypes, tag: string): object | undefined {
  if (tag === 'INPUT') {
    return win.HTMLInputElement?.prototype;
  }
  if (tag === 'SELECT') {
    return win.HTMLSelectElement?.prototype;
  }
  if (tag === 'TEXTAREA') {
    return win.HTMLTextAreaElement?.prototype;
  }
  return undefined;
}

function resolveNativeDescriptor(
  el: HTMLElement,
  propName: 'value' | 'checked',
): PropertyDescriptor | undefined {
  const tag = el.tagName.toUpperCase();
  const owningWin = (el.ownerDocument?.defaultView ?? globalThis) as unknown as OwningWindowPrototypes;
  const owningProto = resolvePrototypeForTag(owningWin, tag);
  const owningDesc = owningProto ? Object.getOwnPropertyDescriptor(owningProto, propName) : undefined;
  if (owningDesc?.set) {
    return owningDesc;
  }

  const fallbackWin = globalThis as unknown as OwningWindowPrototypes;
  const fallbackProto = resolvePrototypeForTag(fallbackWin, tag);
  return fallbackProto ? Object.getOwnPropertyDescriptor(fallbackProto, propName) : undefined;
}

function setNativeValue(el: HTMLElement, nextValue: string): void {
  // Resolve setter from owning frame prototype to prevent cross-iframe Illegal invocation errors.
  const descriptor = resolveNativeDescriptor(el, 'value');
  if (descriptor?.set) {
    descriptor.set.call(el, nextValue);
    return;
  }
  (el as unknown as { value: string }).value = nextValue;
}

function setNativeChecked(el: HTMLElement, checked: boolean): void {
  const descriptor = resolveNativeDescriptor(el, 'checked');
  if (descriptor?.set) {
    descriptor.set.call(el, checked);
    return;
  }
  (el as unknown as { checked: boolean }).checked = checked;
}

function dispatchControlEvents(el: HTMLElement): void {
  const eventInit: EventInit = { bubbles: true, cancelable: true };
  el.dispatchEvent(new Event('input', eventInit));
  el.dispatchEvent(new Event('change', eventInit));
  el.dispatchEvent(new Event('blur', eventInit));
}

function isCheckboxElement(el: HTMLElement): boolean {
  if (el.tagName.toUpperCase() !== 'INPUT') {
    return false;
  }
  const rawType = (el as unknown as { type?: string }).type || el.getAttribute('type') || '';
  return rawType.trim().toLowerCase() === 'checkbox';
}

function getControlStringValue(el: HTMLElement, fallback: string): string {
  return (el as unknown as { value?: string }).value ?? el.getAttribute('value') ?? fallback;
}

function readControlValue(
  card: CardNode,
  elements: readonly HTMLElement[],
): string | string[] | boolean {
  if (card.controlKind === 'checkbox_group') {
    const checkedValues: string[] = [];
    for (const el of elements) {
      if ((el as unknown as { checked?: unknown }).checked === true) {
        checkedValues.push(getControlStringValue(el, 'on'));
      }
    }
    return checkedValues;
  }

  // LEGAL_CONSENT cards promote controlKind to 'security_handoff', so check securityKind/input type explicitly.
  if (
    card.controlKind === 'checkbox' ||
    card.securityKind === 'LEGAL_CONSENT' ||
    (elements.length === 1 && isCheckboxElement(elements[0]))
  ) {
    return Boolean((elements[0] as unknown as { checked?: unknown }).checked);
  }

  if (card.controlKind === 'radio') {
    for (const el of elements) {
      if ((el as unknown as { checked?: unknown }).checked === true) {
        return getControlStringValue(el, '');
      }
    }
    return '';
  }

  return (elements[0] as unknown as { value?: string }).value ?? '';
}

function areFieldValuesEqual(
  prev: string | string[] | boolean,
  next: string | string[] | boolean,
): boolean {
  if (Array.isArray(prev) && Array.isArray(next)) {
    if (prev.length !== next.length) {
      return false;
    }
    for (let i = 0; i < prev.length; i++) {
      if (prev[i] !== next[i]) {
        return false;
      }
    }
    return true;
  }
  return prev === next;
}

function readSelectOptions(selectEl: HTMLElement): OptionItem[] {
  const optionEls = selectEl.querySelectorAll('option');
  const items: OptionItem[] = [];
  for (let i = 0; i < optionEls.length; i++) {
    const opt = optionEls[i];
    const optValue = (opt as unknown as { value?: string }).value ?? opt.getAttribute('value') ?? '';
    const optLabel = (opt.textContent ?? '').replace(/\s+/g, ' ').trim();
    const isDisabled =
      (opt as unknown as { disabled?: unknown }).disabled === true || opt.hasAttribute('disabled');
    items.push(
      isDisabled
        ? { value: optValue, label: optLabel, disabled: true }
        : { value: optValue, label: optLabel },
    );
  }
  return items;
}

function cloneOptions(options: readonly OptionItem[]): OptionItem[] {
  return options.map((opt) => ({ ...opt }));
}

function cloneFieldValue(value: string | string[] | boolean): string | string[] | boolean {
  return Array.isArray(value) ? [...value] : value;
}

export class DomSyncer {
  private readonly doc: Document;
  private readonly ast: FormAST;
  private readonly callbacks: SyncCallbacks;
  private readonly debounceMs: number;
  private readonly cardByFieldId = new Map<string, CardNode>();
  private readonly elementToFieldId = new WeakMap<HTMLElement, string>();
  private readonly listeners: ListenerTuple[] = [];
  private readonly observers: MutationObserver[] = [];
  private readonly pendingSelectIds = new Set<string>();
  private mutationTimerId: ReturnType<typeof setTimeout> | null = null;
  private activeSpotlight: ActiveSpotlight | null = null;
  private attached = false;
  private isSyncing = false;

  constructor(
    doc: Document,
    ast: FormAST,
    callbacks?: SyncCallbacks,
    options?: { debounceMs?: number },
  ) {
    this.doc = doc;
    this.ast = ast;
    this.callbacks = callbacks ?? {};
    this.debounceMs = options?.debounceMs ?? DEFAULT_DEBOUNCE_MS;

    for (const card of ast.cards) {
      this.cardByFieldId.set(card.fieldId, card);
    }
  }

  attach(): void {
    if (this.attached) {
      return;
    }
    this.attached = true;

    const ObserverCtor = this.doc.defaultView?.MutationObserver ?? globalThis.MutationObserver;

    for (const [fieldId, elements] of this.ast.elementMap.entries()) {
      for (const el of elements) {
        this.elementToFieldId.set(el, fieldId);

        const onInput = (): void => {
          this.handleNativeChange(el);
        };
        const onChange = (): void => {
          this.handleNativeChange(el);
        };

        el.addEventListener('input', onInput);
        el.addEventListener('change', onChange);
        this.listeners.push([el, 'input', onInput], [el, 'change', onChange]);

        if (el.tagName.toUpperCase() === 'SELECT' && typeof ObserverCtor === 'function') {
          const observer = new ObserverCtor((mutations) => {
            if (!this.attached || mutations.length === 0) {
              return;
            }
            this.scheduleSelectMutation(fieldId);
          });
          observer.observe(el, { childList: true, subtree: true });
          this.observers.push(observer);
        }
      }
    }
  }

  injectValue(fieldId: string, value: string | string[] | boolean): boolean {
    const card = this.cardByFieldId.get(fieldId);
    if (!card || card.isSecurityHandoff) {
      return false;
    }
    const elements = this.ast.elementMap.get(fieldId);
    if (!elements || elements.length === 0) {
      return false;
    }

    // Lock re-entrancy so dispatched DOM events do not echo back into onFieldValueChanged.
    this.isSyncing = true;
    try {
      const storedValue = this.applyValueToElements(card, elements, value);
      card.value = cloneFieldValue(storedValue);
      card.completed = isCardCompleted(card, card.value);
      recomputeSectionProgress(this.ast);
      return true;
    } finally {
      this.isSyncing = false;
    }
  }

  spotlightElement(fieldId: string, opts?: { scroll?: boolean; pulseMs?: number }): void {
    this.clearSpotlight();

    const card = this.cardByFieldId.get(fieldId);
    const elements = this.ast.elementMap.get(fieldId);
    if (!card || !elements || elements.length === 0) {
      return;
    }

    const el = elements[0];
    if (opts?.scroll !== false && typeof el.scrollIntoView === 'function') {
      try {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch {
        // Ignore environments where scrollIntoView options are unsupported.
      }
    }

    const prevOutline = el.style.outline;
    const prevOutlineOffset = el.style.outlineOffset;
    const prevBoxShadow = el.style.boxShadow;

    if (card.isSecurityHandoff) {
      el.style.outline = '3px solid #D97706';
      el.style.outlineOffset = '3px';
      el.style.boxShadow = '0 0 0 6px rgba(217, 119, 6, 0.28)';
    } else {
      el.style.outline = '3px solid #2563EB';
      el.style.outlineOffset = '3px';
      el.style.boxShadow = '0 0 0 6px rgba(37, 99, 235, 0.25)';
    }

    const pulseMs = opts?.pulseMs ?? DEFAULT_PULSE_MS;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    if (!card.isSecurityHandoff && pulseMs > 0) {
      timerId = setTimeout(() => {
        if (this.activeSpotlight?.el === el) {
          this.clearSpotlight();
        }
      }, pulseMs);
    }

    this.activeSpotlight = {
      el,
      prevOutline,
      prevOutlineOffset,
      prevBoxShadow,
      timerId,
    };
  }

  clearSpotlight(): void {
    if (!this.activeSpotlight) {
      return;
    }
    const { el, prevOutline, prevOutlineOffset, prevBoxShadow, timerId } = this.activeSpotlight;
    if (timerId !== null) {
      clearTimeout(timerId);
    }
    el.style.outline = prevOutline;
    el.style.outlineOffset = prevOutlineOffset;
    el.style.boxShadow = prevBoxShadow;
    this.activeSpotlight = null;
  }

  destroy(): void {
    this.attached = false;
    this.clearSpotlight();

    if (this.mutationTimerId !== null) {
      clearTimeout(this.mutationTimerId);
      this.mutationTimerId = null;
    }
    this.pendingSelectIds.clear();

    for (const observer of this.observers) {
      observer.disconnect();
    }
    this.observers.length = 0;

    for (const [el, eventType, listener] of this.listeners) {
      el.removeEventListener(eventType, listener);
    }
    this.listeners.length = 0;
  }

  private applyValueToElements(
    card: CardNode,
    elements: readonly HTMLElement[],
    value: string | string[] | boolean,
  ): string | string[] | boolean {
    if (card.controlKind === 'checkbox_group') {
      const nextArray = Array.isArray(value) ? [...value] : [];
      const changed: HTMLElement[] = [];
      for (const el of elements) {
        const cbVal = getControlStringValue(el, 'on');
        const prevChecked = Boolean((el as unknown as { checked?: unknown }).checked);
        const nextChecked = nextArray.includes(cbVal);
        setNativeChecked(el, nextChecked);
        if (prevChecked !== nextChecked) {
          changed.push(el);
        }
      }
      const dispatchTargets = changed.length > 0 ? changed : [elements[0]];
      for (const target of dispatchTargets) {
        dispatchControlEvents(target);
      }
      return nextArray;
    }

    if (card.controlKind === 'checkbox') {
      const checked = Boolean(value);
      setNativeChecked(elements[0], checked);
      dispatchControlEvents(elements[0]);
      return checked;
    }

    if (card.controlKind === 'radio') {
      const targetValue = typeof value === 'string' ? value : String(value);
      let dispatchTarget = elements[0];
      for (const el of elements) {
        const shouldCheck = getControlStringValue(el, '') === targetValue;
        setNativeChecked(el, shouldCheck);
        if (shouldCheck) {
          dispatchTarget = el;
        }
      }
      dispatchControlEvents(dispatchTarget);
      return targetValue;
    }

    const nextText = typeof value === 'string' ? value : String(value);
    setNativeValue(elements[0], nextText);
    dispatchControlEvents(elements[0]);
    return nextText;
  }

  private handleNativeChange(el: HTMLElement): void {
    if (!this.attached || this.isSyncing) {
      return;
    }
    const fieldId = this.elementToFieldId.get(el);
    if (!fieldId) {
      return;
    }
    const card = this.cardByFieldId.get(fieldId);
    const elements = this.ast.elementMap.get(fieldId);
    if (!card || !elements || elements.length === 0) {
      return;
    }

    const newValue = readControlValue(card, elements);
    if (areFieldValuesEqual(card.value, newValue)) {
      return;
    }

    card.value = cloneFieldValue(newValue);
    card.completed = isCardCompleted(card, card.value);
    recomputeSectionProgress(this.ast);
    this.callbacks.onFieldValueChanged?.(fieldId, cloneFieldValue(newValue));
  }

  private scheduleSelectMutation(fieldId: string): void {
    this.pendingSelectIds.add(fieldId);
    if (this.mutationTimerId !== null) {
      clearTimeout(this.mutationTimerId);
    }
    this.mutationTimerId = setTimeout(() => {
      this.mutationTimerId = null;
      this.flushPendingSelectMutations();
    }, this.debounceMs);
  }

  private flushPendingSelectMutations(): void {
    if (!this.attached || this.pendingSelectIds.size === 0) {
      return;
    }

    const snapshot = new Set(this.pendingSelectIds);
    this.pendingSelectIds.clear();

    for (const card of this.ast.cards) {
      if (!this.attached) {
        return;
      }
      if (!snapshot.has(card.fieldId)) {
        continue;
      }
      const elements = this.ast.elementMap.get(card.fieldId);
      const selectEl = elements?.[0];
      if (!selectEl || selectEl.tagName.toUpperCase() !== 'SELECT') {
        continue;
      }

      const newOptions = readSelectOptions(selectEl);
      card.options = cloneOptions(newOptions);

      const previousValue = typeof card.value === 'string' ? card.value : '';
      const isStillValid =
        previousValue !== '' &&
        newOptions.some((opt) => !opt.disabled && opt.value !== '' && opt.value === previousValue);
      const clearedValue = previousValue !== '' && !isStillValid;

      if (clearedValue) {
        card.value = '';
        card.completed = false;
        recomputeSectionProgress(this.ast);

        // Lock re-entrancy while resetting stale DOM value and dispatching change to trigger downstream cascades.
        this.isSyncing = true;
        try {
          setNativeValue(selectEl, '');
          selectEl.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }));
        } finally {
          this.isSyncing = false;
        }
      }

      this.callbacks.onOptionsMutated?.(card.fieldId, cloneOptions(newOptions), clearedValue);
    }
  }
}
