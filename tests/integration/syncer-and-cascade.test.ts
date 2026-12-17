import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { compileFormAST } from '../../src/core/compiler';
import { DomSyncer, type SyncCallbacks } from '../../src/core/syncer';
import { SahajEngine } from '../../src/core/index';
import type { CardNode, OptionItem } from '../../src/core/types';
import { createTestDomEnv } from '../helpers/mock-env';

function parseHtmlDocument(bodyHtml: string): Document {
  return new DOMParser().parseFromString(
    `<!DOCTYPE html><html><head></head><body>${bodyHtml}</body></html>`,
    'text/html'
  );
}

function requireElement<T extends HTMLElement = HTMLElement>(doc: Document, id: string): T {
  const element = doc.getElementById(id);
  if (!element) {
    throw new Error(`Expected element #${id}`);
  }
  return element as T;
}

function requireCardByElementId(
  cards: CardNode[],
  elementMap: Map<string, HTMLElement[]>,
  elementId: string
): CardNode {
  const matchedCard = cards.find((card) =>
    (elementMap.get(card.fieldId) ?? []).some((el) => el.id === elementId)
  );
  if (!matchedCard) {
    throw new Error(`Expected compiled card mapped to element #${elementId}`);
  }
  return matchedCard;
}

function replaceSelectOptions(
  selectEl: HTMLSelectElement,
  items: ReadonlyArray<{ value: string; label: string }>
): void {
  selectEl.innerHTML = '';
  const placeholder = selectEl.ownerDocument.createElement('option');
  placeholder.value = '';
  placeholder.textContent = '-- Select --';
  selectEl.appendChild(placeholder);

  for (const item of items) {
    const optionEl = selectEl.ownerDocument.createElement('option');
    optionEl.value = item.value;
    optionEl.textContent = item.label;
    selectEl.appendChild(optionEl);
  }
}

function toValueLabelPairs(options: OptionItem[]): Array<{ value: string; label: string }> {
  return options.map((option) => ({ value: option.value, label: option.label }));
}

describe('DomSyncer bi-directional sync, security immutability, spotlight, and cascades', () => {
  let activeSyncers: DomSyncer[] = [];
  let activeEngines: SahajEngine[] = [];

  beforeEach(() => {
    vi.useFakeTimers();
    activeSyncers = [];
    activeEngines = [];
  });

  afterEach(() => {
    for (const syncer of activeSyncers) {
      syncer.destroy();
    }
    for (const engine of activeEngines) {
      engine.destroy();
    }
    vi.useRealTimers();
  });

  function trackSyncer(syncer: DomSyncer): DomSyncer {
    activeSyncers.push(syncer);
    return syncer;
  }

  function trackEngine(engine: SahajEngine): SahajEngine {
    activeEngines.push(engine);
    return engine;
  }

  it('injects values across text, date, textarea, select, radio, checkbox, and checkbox_group while updating progress without re-entrancy', () => {
    const doc = parseHtmlDocument(`
      <form>
        <fieldset>
          <legend>Personal Details</legend>
          <label for="fullName">Full Name</label>
          <input id="fullName" type="text" required>

          <label for="pinCode">PIN Code</label>
          <input id="pinCode" type="text" pattern="[0-9]{6}" required>

          <label for="birthDate">Date of Birth</label>
          <input id="birthDate" type="date">

          <label for="remarksField">Remarks</label>
          <textarea id="remarksField"></textarea>

          <label for="categorySelect">Category</label>
          <select id="categorySelect" required>
            <option value="">-- Select --</option>
            <option value="gen">General</option>
            <option value="sc">SC</option>
            <option value="st">ST</option>
          </select>

          <div role="radiogroup" aria-label="Gender">
            <label><input id="genderM" type="radio" name="gender" value="M" required> Male</label>
            <label><input id="genderF" type="radio" name="gender" value="F"> Female</label>
            <label><input id="genderO" type="radio" name="gender" value="O"> Other</label>
          </div>
        </fieldset>

        <fieldset>
          <legend>Document Preferences</legend>
          <div>
            <input id="smsOptIn" type="checkbox"> Receive SMS Updates
          </div>
          <div role="group" aria-label="Supporting Proofs">
            <input id="proofId" type="checkbox" name="proofs" value="id"> ID Card
            <input id="proofAddr" type="checkbox" name="proofs" value="address"> Address Proof
            <input id="proofIncome" type="checkbox" name="proofs" value="income"> Income Proof
          </div>
        </fieldset>
      </form>
    `);

    const env = createTestDomEnv();
    const ast = compileFormAST(doc, env);
    const onFieldValueChanged = vi.fn<NonNullable<SyncCallbacks['onFieldValueChanged']>>();
    const syncer = trackSyncer(new DomSyncer(doc, ast, { onFieldValueChanged }));
    syncer.attach();

    const fullNameEl = requireElement<HTMLInputElement>(doc, 'fullName');
    const pinCodeEl = requireElement<HTMLInputElement>(doc, 'pinCode');
    const birthDateEl = requireElement<HTMLInputElement>(doc, 'birthDate');
    const remarksEl = requireElement<HTMLTextAreaElement>(doc, 'remarksField');
    const categoryEl = requireElement<HTMLSelectElement>(doc, 'categorySelect');
    const genderMEl = requireElement<HTMLInputElement>(doc, 'genderM');
    const genderFEl = requireElement<HTMLInputElement>(doc, 'genderF');
    const genderOEl = requireElement<HTMLInputElement>(doc, 'genderO');
    const smsEl = requireElement<HTMLInputElement>(doc, 'smsOptIn');
    const proofIdEl = requireElement<HTMLInputElement>(doc, 'proofId');
    const proofAddrEl = requireElement<HTMLInputElement>(doc, 'proofAddr');
    const proofIncomeEl = requireElement<HTMLInputElement>(doc, 'proofIncome');

    const fullNameCard = requireCardByElementId(ast.cards, ast.elementMap, 'fullName');
    const pinCard = requireCardByElementId(ast.cards, ast.elementMap, 'pinCode');
    const birthDateCard = requireCardByElementId(ast.cards, ast.elementMap, 'birthDate');
    const remarksCard = requireCardByElementId(ast.cards, ast.elementMap, 'remarksField');
    const categoryCard = requireCardByElementId(ast.cards, ast.elementMap, 'categorySelect');
    const genderCard = requireCardByElementId(ast.cards, ast.elementMap, 'genderM');
    const smsCard = requireCardByElementId(ast.cards, ast.elementMap, 'smsOptIn');
    const proofCard = requireCardByElementId(ast.cards, ast.elementMap, 'proofId');

    const observedEvents: Array<{ type: string; bubbles: boolean; cancelable: boolean }> = [];
    for (const eventName of ['input', 'change', 'blur']) {
      fullNameEl.addEventListener(eventName, (event) => {
        observedEvents.push({
          type: event.type,
          bubbles: event.bubbles,
          cancelable: event.cancelable,
        });
      });
    }

    expect(syncer.injectValue(fullNameCard.fieldId, 'Kiran Patel')).toBe(true);
    expect(fullNameEl.value).toBe('Kiran Patel');
    expect(fullNameCard.value).toBe('Kiran Patel');
    expect(fullNameCard.completed).toBe(true);
    expect(observedEvents).toEqual([
      { type: 'input', bubbles: true, cancelable: true },
      { type: 'change', bubbles: true, cancelable: true },
      { type: 'blur', bubbles: true, cancelable: true },
    ]);

    expect(syncer.injectValue(pinCard.fieldId, '3800')).toBe(true);
    expect(pinCodeEl.value).toBe('3800');
    expect(pinCard.completed).toBe(false);

    expect(syncer.injectValue(pinCard.fieldId, '380015')).toBe(true);
    expect(pinCard.completed).toBe(true);

    expect(syncer.injectValue(birthDateCard.fieldId, '1994-05-18')).toBe(true);
    expect(birthDateEl.value).toBe('1994-05-18');
    expect(birthDateCard.completed).toBe(true);

    expect(syncer.injectValue(remarksCard.fieldId, 'Verified copy')).toBe(true);
    expect(remarksEl.value).toBe('Verified copy');
    expect(remarksCard.completed).toBe(true);

    expect(syncer.injectValue(categoryCard.fieldId, 'sc')).toBe(true);
    expect(categoryEl.value).toBe('sc');
    expect(categoryCard.completed).toBe(true);

    const radioEvents: string[] = [];
    genderFEl.addEventListener('change', () => radioEvents.push('F-change'));
    expect(syncer.injectValue(genderCard.fieldId, 'F')).toBe(true);
    expect(genderMEl.checked).toBe(false);
    expect(genderFEl.checked).toBe(true);
    expect(genderOEl.checked).toBe(false);
    expect(genderCard.value).toBe('F');
    expect(genderCard.completed).toBe(true);
    expect(radioEvents).toEqual(['F-change']);
    expect(ast.sections[0].completedCount).toBe(6);

    expect(syncer.injectValue(pinCard.fieldId, '12')).toBe(true);
    expect(pinCard.completed).toBe(false);
    expect(ast.sections[0].completedCount).toBe(5);

    expect(syncer.injectValue(smsCard.fieldId, true)).toBe(true);
    expect(smsEl.checked).toBe(true);
    expect(smsCard.value).toBe(true);
    expect(smsCard.completed).toBe(true);

    expect(syncer.injectValue(proofCard.fieldId, ['id', 'income'])).toBe(true);
    expect(proofIdEl.checked).toBe(true);
    expect(proofAddrEl.checked).toBe(false);
    expect(proofIncomeEl.checked).toBe(true);
    expect(proofCard.value).toEqual(['id', 'income']);
    expect(proofCard.completed).toBe(true);
    expect(ast.sections[1].completedCount).toBe(2);

    expect(syncer.injectValue(smsCard.fieldId, false)).toBe(true);
    expect(smsEl.checked).toBe(false);
    expect(smsCard.completed).toBe(false);

    expect(syncer.injectValue(proofCard.fieldId, [])).toBe(true);
    expect(proofIdEl.checked).toBe(false);
    expect(proofAddrEl.checked).toBe(false);
    expect(proofIncomeEl.checked).toBe(false);
    expect(proofCard.completed).toBe(false);
    expect(ast.sections[1].completedCount).toBe(0);

    expect(syncer.injectValue('nonexistent_field_id', 'anything')).toBe(false);
    expect(onFieldValueChanged).not.toHaveBeenCalled();
  });

  it('keeps attach idempotent, reads back non-bubbling legacy edits across all controls, and suppresses duplicate unchanged callbacks', () => {
    const doc = parseHtmlDocument(`
      <form>
        <fieldset>
          <legend>Citizen Inputs</legend>
          <label for="applicantName">Full Name</label>
          <input id="applicantName" type="text" required>

          <label for="districtSel">District</label>
          <select id="districtSel">
            <option value="">-- Select --</option>
            <option value="north">North</option>
            <option value="south">South</option>
          </select>

          <div role="radiogroup" aria-label="Gender">
            <label><input id="radM" type="radio" name="gender" value="M"> Male</label>
            <label><input id="radF" type="radio" name="gender" value="F"> Female</label>
          </div>

          <div>
            <input id="alertChk" type="checkbox"> Alert Opt-In
          </div>

          <div role="group" aria-label="Proofs">
            <input id="docA" type="checkbox" name="docs" value="a"> Doc A
            <input id="docB" type="checkbox" name="docs" value="b"> Doc B
            <input id="docC" type="checkbox" name="docs" value="c"> Doc C
          </div>
        </fieldset>
      </form>
    `);

    const env = createTestDomEnv();
    const ast = compileFormAST(doc, env);
    const onFieldValueChanged = vi.fn<NonNullable<SyncCallbacks['onFieldValueChanged']>>();
    const syncer = trackSyncer(new DomSyncer(doc, ast, { onFieldValueChanged }));

    syncer.attach();
    syncer.attach();

    const nameEl = requireElement<HTMLInputElement>(doc, 'applicantName');
    const districtEl = requireElement<HTMLSelectElement>(doc, 'districtSel');
    const radFEl = requireElement<HTMLInputElement>(doc, 'radF');
    const alertChkEl = requireElement<HTMLInputElement>(doc, 'alertChk');
    const docAEl = requireElement<HTMLInputElement>(doc, 'docA');
    const docCEl = requireElement<HTMLInputElement>(doc, 'docC');

    const nameCard = requireCardByElementId(ast.cards, ast.elementMap, 'applicantName');
    const districtCard = requireCardByElementId(ast.cards, ast.elementMap, 'districtSel');
    const genderCard = requireCardByElementId(ast.cards, ast.elementMap, 'radM');
    const alertCard = requireCardByElementId(ast.cards, ast.elementMap, 'alertChk');
    const docsCard = requireCardByElementId(ast.cards, ast.elementMap, 'docA');

    nameEl.value = 'Meera Shah';
    nameEl.dispatchEvent(new Event('input'));
    expect(onFieldValueChanged).toHaveBeenCalledTimes(1);
    expect(onFieldValueChanged).toHaveBeenLastCalledWith(nameCard.fieldId, 'Meera Shah');
    expect(nameCard.value).toBe('Meera Shah');
    expect(nameCard.completed).toBe(true);
    expect(ast.sections[0].completedCount).toBe(1);

    nameEl.dispatchEvent(new Event('change'));
    expect(onFieldValueChanged).toHaveBeenCalledTimes(1);

    nameEl.value = 'Meera Ben Shah';
    nameEl.dispatchEvent(new Event('change'));
    expect(onFieldValueChanged).toHaveBeenCalledTimes(2);
    expect(onFieldValueChanged).toHaveBeenLastCalledWith(nameCard.fieldId, 'Meera Ben Shah');

    districtEl.value = 'south';
    districtEl.dispatchEvent(new Event('change'));
    expect(onFieldValueChanged).toHaveBeenCalledTimes(3);
    expect(onFieldValueChanged).toHaveBeenLastCalledWith(districtCard.fieldId, 'south');
    expect(districtCard.completed).toBe(true);

    radFEl.checked = true;
    radFEl.dispatchEvent(new Event('change'));
    expect(onFieldValueChanged).toHaveBeenCalledTimes(4);
    expect(onFieldValueChanged).toHaveBeenLastCalledWith(genderCard.fieldId, 'F');
    expect(genderCard.value).toBe('F');
    expect(genderCard.completed).toBe(true);

    radFEl.dispatchEvent(new Event('change'));
    expect(onFieldValueChanged).toHaveBeenCalledTimes(4);

    alertChkEl.checked = true;
    alertChkEl.dispatchEvent(new Event('change'));
    expect(onFieldValueChanged).toHaveBeenCalledTimes(5);
    expect(onFieldValueChanged).toHaveBeenLastCalledWith(alertCard.fieldId, true);
    expect(alertCard.value).toBe(true);
    expect(alertCard.completed).toBe(true);

    docAEl.checked = true;
    docCEl.checked = true;
    docCEl.dispatchEvent(new Event('change'));
    expect(onFieldValueChanged).toHaveBeenCalledTimes(6);
    expect(onFieldValueChanged).toHaveBeenLastCalledWith(docsCard.fieldId, ['a', 'c']);
    expect(docsCard.value).toEqual(['a', 'c']);
    expect(docsCard.completed).toBe(true);
    expect(ast.sections[0].completedCount).toBe(5);

    docAEl.dispatchEvent(new Event('change'));
    expect(onFieldValueChanged).toHaveBeenCalledTimes(6);
  });

  it('blocks injectValue on Security Handoff cards while reading back native CAPTCHA, OTP, and LEGAL_CONSENT edits', () => {
    const doc = parseHtmlDocument(`
      <form>
        <fieldset>
          <legend>Security Verification</legend>
          <div class="captcha-row">
            <img id="secImg" src="captcha.png" alt="Security Code">
            <input id="captchaInput" type="text" required>
          </div>
          <label for="otpInput">Enter OTP</label>
          <input id="otpInput" type="text" maxlength="6" required>
          <div class="consent-row">
            <input id="consentInput" type="checkbox" required> I hereby declare that every statement made in this application is completely true and accurate to the best of my knowledge.
          </div>
        </fieldset>
      </form>
    `);

    const env = createTestDomEnv();
    const ast = compileFormAST(doc, env);
    const onFieldValueChanged = vi.fn<NonNullable<SyncCallbacks['onFieldValueChanged']>>();
    const syncer = trackSyncer(new DomSyncer(doc, ast, { onFieldValueChanged }));
    syncer.attach();

    const captchaEl = requireElement<HTMLInputElement>(doc, 'captchaInput');
    const otpEl = requireElement<HTMLInputElement>(doc, 'otpInput');
    const consentEl = requireElement<HTMLInputElement>(doc, 'consentInput');

    const captchaCard = requireCardByElementId(ast.cards, ast.elementMap, 'captchaInput');
    const otpCard = requireCardByElementId(ast.cards, ast.elementMap, 'otpInput');
    const consentCard = requireCardByElementId(ast.cards, ast.elementMap, 'consentInput');

    expect(captchaCard.isSecurityHandoff).toBe(true);
    expect(otpCard.isSecurityHandoff).toBe(true);
    expect(consentCard.isSecurityHandoff).toBe(true);

    expect(syncer.injectValue(captchaCard.fieldId, 'AUTO1')).toBe(false);
    expect(syncer.injectValue(otpCard.fieldId, '123456')).toBe(false);
    expect(syncer.injectValue(consentCard.fieldId, true)).toBe(false);
    expect(captchaEl.value).toBe('');
    expect(otpEl.value).toBe('');
    expect(consentEl.checked).toBe(false);
    expect(onFieldValueChanged).not.toHaveBeenCalled();

    captchaEl.value = '7K9P';
    captchaEl.dispatchEvent(new Event('input'));
    expect(onFieldValueChanged).toHaveBeenCalledTimes(1);
    expect(onFieldValueChanged).toHaveBeenLastCalledWith(captchaCard.fieldId, '7K9P');
    expect(captchaCard.value).toBe('7K9P');
    expect(captchaCard.completed).toBe(true);
    expect(ast.sections[0].completedCount).toBe(1);

    captchaEl.dispatchEvent(new Event('change'));
    expect(onFieldValueChanged).toHaveBeenCalledTimes(1);

    otpEl.value = '482910';
    otpEl.dispatchEvent(new Event('input'));
    expect(onFieldValueChanged).toHaveBeenCalledTimes(2);
    expect(onFieldValueChanged).toHaveBeenLastCalledWith(otpCard.fieldId, '482910');
    expect(otpCard.completed).toBe(true);

    consentEl.checked = true;
    consentEl.dispatchEvent(new Event('change'));
    expect(onFieldValueChanged).toHaveBeenCalledTimes(3);
    expect(onFieldValueChanged).toHaveBeenLastCalledWith(consentCard.fieldId, true);
    expect(consentCard.value).toBe(true);
    expect(consentCard.completed).toBe(true);
    expect(ast.sections[0].completedCount).toBe(3);

    consentEl.checked = false;
    consentEl.dispatchEvent(new Event('change'));
    expect(onFieldValueChanged).toHaveBeenCalledTimes(4);
    expect(onFieldValueChanged).toHaveBeenLastCalledWith(consentCard.fieldId, false);
    expect(consentCard.value).toBe(false);
    expect(consentCard.completed).toBe(false);
    expect(ast.sections[0].completedCount).toBe(2);
  });

  it('spotlights elements safely with timed pulse on normal cards and persistent halo on Security Handoff cards', async () => {
    const doc = parseHtmlDocument(`
      <form>
        <label for="normalInput">Full Name</label>
        <input id="normalInput" type="text">
        <div class="captcha-row">
          <img id="secImg" src="captcha.png" alt="Security Code">
          <input id="captchaInput" type="text" required>
        </div>
      </form>
    `);

    const env = createTestDomEnv();
    const ast = compileFormAST(doc, env);
    const syncer = trackSyncer(new DomSyncer(doc, ast));
    syncer.attach();

    const normalEl = requireElement<HTMLInputElement>(doc, 'normalInput');
    const captchaEl = requireElement<HTMLInputElement>(doc, 'captchaInput');
    const normalCard = requireCardByElementId(ast.cards, ast.elementMap, 'normalInput');
    const captchaCard = requireCardByElementId(ast.cards, ast.elementMap, 'captchaInput');

    const scrollSpy = vi.fn();
    normalEl.scrollIntoView = scrollSpy;

    expect(() => syncer.spotlightElement(normalCard.fieldId, { pulseMs: 500 })).not.toThrow();
    expect(scrollSpy).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });
    expect(normalEl.style.outline.length > 0 || normalEl.style.boxShadow.length > 0).toBe(true);

    await vi.advanceTimersByTimeAsync(600);
    expect(normalEl.style.outline).toBe('');
    expect(normalEl.style.boxShadow).toBe('');

    scrollSpy.mockClear();
    syncer.spotlightElement(normalCard.fieldId, { scroll: false, pulseMs: 400 });
    expect(scrollSpy).not.toHaveBeenCalled();

    expect(() => syncer.spotlightElement(captchaCard.fieldId)).not.toThrow();
    expect(normalEl.style.outline).toBe('');
    expect(normalEl.style.boxShadow).toBe('');
    expect(captchaEl.style.outline.length > 0 || captchaEl.style.boxShadow.length > 0).toBe(true);

    await vi.advanceTimersByTimeAsync(5000);
    expect(captchaEl.style.outline.length > 0 || captchaEl.style.boxShadow.length > 0).toBe(true);

    syncer.spotlightElement(normalCard.fieldId, { pulseMs: 200 });
    expect(captchaEl.style.outline).toBe('');
    expect(captchaEl.style.boxShadow).toBe('');
  });

  it('handles single-hop and two-hop District -> Taluka -> Village select cascades without dropping updates', async () => {
    const talukasByDistrict: Record<string, Array<{ value: string; label: string }>> = {
      north: [
        { value: 'tal_n1', label: 'North Taluka 1' },
        { value: 'tal_n2', label: 'North Taluka 2' },
      ],
      south: [{ value: 'tal_s1', label: 'South Taluka 1' }],
    };

    const villagesByTaluka: Record<string, Array<{ value: string; label: string }>> = {
      tal_n1: [
        { value: 'vil_n1a', label: 'Village Alpha' },
        { value: 'vil_n1b', label: 'Village Beta' },
      ],
      tal_s1: [{ value: 'vil_s1a', label: 'Village Gamma' }],
    };

    const doc = parseHtmlDocument(`
      <form>
        <fieldset>
          <legend>Location Details</legend>
          <label for="districtSel">District</label>
          <select id="districtSel" required>
            <option value="">-- Select --</option>
            <option value="north">North District</option>
            <option value="south">South District</option>
          </select>

          <label for="talukaSel">Taluka</label>
          <select id="talukaSel" required>
            <option value="">-- Select --</option>
          </select>

          <label for="villageSel">Village</label>
          <select id="villageSel" required>
            <option value="">-- Select --</option>
          </select>
        </fieldset>
      </form>
    `);

    const districtEl = requireElement<HTMLSelectElement>(doc, 'districtSel');
    const talukaEl = requireElement<HTMLSelectElement>(doc, 'talukaSel');
    const villageEl = requireElement<HTMLSelectElement>(doc, 'villageSel');

    districtEl.addEventListener('change', () => {
      const selectedDistrict = districtEl.value;
      setTimeout(() => {
        replaceSelectOptions(talukaEl, talukasByDistrict[selectedDistrict] ?? []);
      }, 50);
    });

    talukaEl.addEventListener('change', () => {
      const selectedTaluka = talukaEl.value;
      setTimeout(() => {
        replaceSelectOptions(villageEl, villagesByTaluka[selectedTaluka] ?? []);
      }, 50);
    });

    const env = createTestDomEnv();
    const ast = compileFormAST(doc, env);
    const onFieldValueChanged = vi.fn<NonNullable<SyncCallbacks['onFieldValueChanged']>>();
    const onOptionsMutated = vi.fn<NonNullable<SyncCallbacks['onOptionsMutated']>>();
    const syncer = trackSyncer(
      new DomSyncer(doc, ast, { onFieldValueChanged, onOptionsMutated })
    );
    syncer.attach();

    const districtCard = requireCardByElementId(ast.cards, ast.elementMap, 'districtSel');
    const talukaCard = requireCardByElementId(ast.cards, ast.elementMap, 'talukaSel');
    const villageCard = requireCardByElementId(ast.cards, ast.elementMap, 'villageSel');

    expect(syncer.injectValue(districtCard.fieldId, 'north')).toBe(true);
    await vi.advanceTimersByTimeAsync(100);
    expect(onOptionsMutated).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(150);
    expect(onOptionsMutated).toHaveBeenCalledTimes(1);
    const [firstFieldId, firstOptions, firstCleared] = onOptionsMutated.mock.calls[0];
    expect(firstFieldId).toBe(talukaCard.fieldId);
    expect(firstCleared).toBe(false);
    expect(toValueLabelPairs(firstOptions)).toEqual([
      { value: '', label: '-- Select --' },
      { value: 'tal_n1', label: 'North Taluka 1' },
      { value: 'tal_n2', label: 'North Taluka 2' },
    ]);
    expect(toValueLabelPairs(talukaCard.options)).toEqual(toValueLabelPairs(firstOptions));
    expect(talukaCard.value).toBe('');

    expect(syncer.injectValue(talukaCard.fieldId, 'tal_n1')).toBe(true);
    await vi.advanceTimersByTimeAsync(250);
    expect(onOptionsMutated).toHaveBeenCalledTimes(2);
    expect(onOptionsMutated.mock.calls[1][0]).toBe(villageCard.fieldId);
    expect(onOptionsMutated.mock.calls[1][2]).toBe(false);

    expect(syncer.injectValue(villageCard.fieldId, 'vil_n1a')).toBe(true);
    expect(districtCard.completed).toBe(true);
    expect(talukaCard.completed).toBe(true);
    expect(villageCard.completed).toBe(true);
    expect(ast.sections[0].completedCount).toBe(3);

    onOptionsMutated.mockClear();
    onFieldValueChanged.mockClear();

    expect(syncer.injectValue(districtCard.fieldId, 'south')).toBe(true);
    await vi.advanceTimersByTimeAsync(600);

    expect(onOptionsMutated).toHaveBeenCalledTimes(2);
    const talukaMutationCall = onOptionsMutated.mock.calls.find(
      ([fieldId]) => fieldId === talukaCard.fieldId
    );
    const villageMutationCall = onOptionsMutated.mock.calls.find(
      ([fieldId]) => fieldId === villageCard.fieldId
    );

    expect(talukaMutationCall).toBeDefined();
    expect(talukaMutationCall?.[2]).toBe(true);
    expect(toValueLabelPairs(talukaMutationCall?.[1] ?? [])).toEqual([
      { value: '', label: '-- Select --' },
      { value: 'tal_s1', label: 'South Taluka 1' },
    ]);

    expect(villageMutationCall).toBeDefined();
    expect(villageMutationCall?.[2]).toBe(true);
    expect(toValueLabelPairs(villageMutationCall?.[1] ?? [])).toEqual([
      { value: '', label: '-- Select --' },
    ]);

    expect(districtCard.value).toBe('south');
    expect(districtCard.completed).toBe(true);
    expect(talukaEl.value).toBe('');
    expect(talukaCard.value).toBe('');
    expect(talukaCard.completed).toBe(false);
    expect(villageEl.value).toBe('');
    expect(villageCard.value).toBe('');
    expect(villageCard.completed).toBe(false);
    expect(ast.sections[0].completedCount).toBe(1);
    expect(onFieldValueChanged).not.toHaveBeenCalled();
  });

  it('batches simultaneous mutations across multiple selects and preserves valid selections when options remain available', async () => {
    const doc = parseHtmlDocument(`
      <form>
        <label for="primarySel">District</label>
        <select id="primarySel">
          <option value="">-- Select --</option>
          <option value="a">District A</option>
          <option value="b">District B</option>
        </select>

        <label for="secondarySel">Taluka</label>
        <select id="secondarySel">
          <option value="">-- Select --</option>
          <option value="common">Common Taluka</option>
        </select>

        <label for="tertiarySel">Village</label>
        <select id="tertiarySel">
          <option value="">-- Select --</option>
          <option value="v1">Village 1</option>
        </select>
      </form>
    `);

    const primaryEl = requireElement<HTMLSelectElement>(doc, 'primarySel');
    const secondaryEl = requireElement<HTMLSelectElement>(doc, 'secondarySel');
    const tertiaryEl = requireElement<HTMLSelectElement>(doc, 'tertiarySel');

    primaryEl.addEventListener('change', () => {
      setTimeout(() => {
        replaceSelectOptions(secondaryEl, [
          { value: 'common', label: 'Common Taluka' },
          { value: 'extra', label: 'Extra Taluka' },
        ]);
        replaceSelectOptions(tertiaryEl, [{ value: 'v2', label: 'Village 2' }]);
      }, 40);
    });

    const ast = compileFormAST(doc, createTestDomEnv());
    const onOptionsMutated = vi.fn<NonNullable<SyncCallbacks['onOptionsMutated']>>();
    const syncer = trackSyncer(
      new DomSyncer(doc, ast, { onOptionsMutated }, { debounceMs: 50 })
    );
    syncer.attach();

    const primaryCard = requireCardByElementId(ast.cards, ast.elementMap, 'primarySel');
    const secondaryCard = requireCardByElementId(ast.cards, ast.elementMap, 'secondarySel');
    const tertiaryCard = requireCardByElementId(ast.cards, ast.elementMap, 'tertiarySel');

    syncer.injectValue(secondaryCard.fieldId, 'common');
    syncer.injectValue(tertiaryCard.fieldId, 'v1');
    syncer.injectValue(primaryCard.fieldId, 'b');

    await vi.advanceTimersByTimeAsync(150);

    expect(onOptionsMutated).toHaveBeenCalledTimes(2);
    expect(onOptionsMutated.mock.calls.map(([fieldId]) => fieldId)).toEqual([
      secondaryCard.fieldId,
      tertiaryCard.fieldId,
    ]);
    expect(onOptionsMutated.mock.calls[0][2]).toBe(false);
    expect(onOptionsMutated.mock.calls[1][2]).toBe(true);
    expect(secondaryCard.value).toBe('common');
    expect(secondaryCard.completed).toBe(true);
    expect(tertiaryCard.value).toBe('');
    expect(tertiaryCard.completed).toBe(false);
  });

  it('tears down listeners, observers, and spotlights cleanly on destroy', async () => {
    const doc = parseHtmlDocument(`
      <form>
        <label for="nameInput">Full Name</label>
        <input id="nameInput" type="text">
        <label for="cascadeSelect">District</label>
        <select id="cascadeSelect">
          <option value="">-- Select --</option>
        </select>
      </form>
    `);

    const env = createTestDomEnv();
    const ast = compileFormAST(doc, env);
    const onFieldValueChanged = vi.fn<NonNullable<SyncCallbacks['onFieldValueChanged']>>();
    const onOptionsMutated = vi.fn<NonNullable<SyncCallbacks['onOptionsMutated']>>();
    const syncer = trackSyncer(
      new DomSyncer(doc, ast, { onFieldValueChanged, onOptionsMutated })
    );
    syncer.attach();

    const nameEl = requireElement<HTMLInputElement>(doc, 'nameInput');
    const selectEl = requireElement<HTMLSelectElement>(doc, 'cascadeSelect');
    const nameCard = requireCardByElementId(ast.cards, ast.elementMap, 'nameInput');

    syncer.spotlightElement(nameCard.fieldId, { pulseMs: 2000 });
    expect(nameEl.style.outline.length > 0 || nameEl.style.boxShadow.length > 0).toBe(true);

    syncer.destroy();
    expect(() => syncer.destroy()).not.toThrow();
    expect(nameEl.style.outline).toBe('');
    expect(nameEl.style.boxShadow).toBe('');

    nameEl.value = 'After Destroy';
    nameEl.dispatchEvent(new Event('input'));
    nameEl.dispatchEvent(new Event('change'));
    replaceSelectOptions(selectEl, [{ value: 'd1', label: 'District 1' }]);

    await vi.advanceTimersByTimeAsync(500);
    expect(onFieldValueChanged).not.toHaveBeenCalled();
    expect(onOptionsMutated).not.toHaveBeenCalled();
  });

  it('manages SahajEngine audit, lazy compile, attach replacement, and destroy lifecycle', async () => {
    const doc = parseHtmlDocument(`
      <form id="citizenPortalForm">
        <label for="applicantName">Full Name</label>
        <input id="applicantName" type="text" required>
        <label for="districtSel">District</label>
        <select id="districtSel">
          <option value="">-- Select --</option>
          <option value="d1">District 1</option>
        </select>
      </form>
    `);

    const engine = trackEngine(new SahajEngine(doc, createTestDomEnv()));
    expect(engine.getAuditReport()).toBeNull();
    expect(engine.getAST()).toBeNull();
    expect(engine.getSyncer()).toBeNull();

    const report = engine.audit();
    expect(report.totalInteractiveFields).toBe(2);
    expect(engine.getAuditReport()).toBe(report);

    const firstCallbacks = {
      onFieldValueChanged: vi.fn<NonNullable<SyncCallbacks['onFieldValueChanged']>>(),
      onOptionsMutated: vi.fn<NonNullable<SyncCallbacks['onOptionsMutated']>>(),
    };
    const firstSyncer = engine.attach(firstCallbacks);
    expect(engine.getAST()).not.toBeNull();
    expect(engine.getSyncer()).toBe(firstSyncer);

    const nameEl = requireElement<HTMLInputElement>(doc, 'applicantName');
    const selectEl = requireElement<HTMLSelectElement>(doc, 'districtSel');

    nameEl.value = 'First Edit';
    nameEl.dispatchEvent(new Event('input'));
    expect(firstCallbacks.onFieldValueChanged).toHaveBeenCalledTimes(1);

    const secondCallbacks = {
      onFieldValueChanged: vi.fn<NonNullable<SyncCallbacks['onFieldValueChanged']>>(),
      onOptionsMutated: vi.fn<NonNullable<SyncCallbacks['onOptionsMutated']>>(),
    };
    const secondSyncer = engine.attach(secondCallbacks);
    expect(engine.getSyncer()).toBe(secondSyncer);

    nameEl.value = 'Second Edit';
    nameEl.dispatchEvent(new Event('input'));
    expect(firstCallbacks.onFieldValueChanged).toHaveBeenCalledTimes(1);
    expect(secondCallbacks.onFieldValueChanged).toHaveBeenCalledTimes(1);

    engine.destroy();
    expect(engine.getAuditReport()).toBeNull();
    expect(engine.getAST()).toBeNull();
    expect(engine.getSyncer()).toBeNull();

    nameEl.value = 'Third Edit';
    nameEl.dispatchEvent(new Event('input'));
    replaceSelectOptions(selectEl, [{ value: 'd2', label: 'District 2' }]);
    await vi.advanceTimersByTimeAsync(300);

    expect(secondCallbacks.onFieldValueChanged).toHaveBeenCalledTimes(1);
    expect(secondCallbacks.onOptionsMutated).not.toHaveBeenCalled();
  });
});
