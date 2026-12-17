import { isCardCompleted, isValueEmpty } from '../core/compiler';
import type { CardNode, Locale, OptionItem, SecurityKind } from '../core/types';

export interface CardShellOptions {
  locale: Locale;
  cardIndex: number;
  totalCards: number;
  voiceOptIn: boolean;
  isRecognizing?: boolean;
  onValueChange: (value: string | string[] | boolean) => void;
  onPrev?: () => void;
  onNext?: () => void;
  onSpeak?: () => void;
  onDictate?: () => void;
  onSpotlightField?: (fieldId: string) => void;
  onGoPrevious?: () => void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DMY_DATE_RE = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const NUMERIC_INTENT_IDS: ReadonlySet<string> = new Set([
  'mobile_no',
  'pincode',
  'aadhaar_id',
]);

const HIGHLIGHT_TIMERS = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();

const UI_COPY: Readonly<
  Record<
    Locale,
    {
      autoExtracted: string;
      speakLabel: string;
      micLabel: string;
      audioUnavailable: string;
      searchPlaceholder: string;
      noSearchResults: string;
      emptyCascadePrompt: string;
      goPreviousStep: string;
      yesLabel: string;
      noLabel: string;
      handoffCompleted: string;
      handoffPending: string;
      spotlightBtn: string;
      prevBtn: string;
      nextBtn: string;
      selectedDatePrefix: string;
      dateHintPrefix: string;
    }
  >
> = {
  en: {
    autoExtracted: 'Auto-Extracted',
    speakLabel: 'Read question aloud',
    micLabel: 'Speak your answer',
    audioUnavailable: 'Audio unavailable on this OS',
    searchPlaceholder: 'Search options...',
    noSearchResults: 'No matching options found.',
    emptyCascadePrompt: 'Select the previous parent option first (e.g., District)',
    goPreviousStep: 'Go to Previous Step',
    yesLabel: 'Yes',
    noLabel: 'No',
    handoffCompleted: 'Completed ✓',
    handoffPending: 'Complete on original form',
    spotlightBtn: 'Spotlight on Original Form',
    prevBtn: 'Previous',
    nextBtn: 'Next',
    selectedDatePrefix: 'Selected:',
    dateHintPrefix: 'Format:',
  },
  hi: {
    autoExtracted: 'स्वतः प्राप्त',
    speakLabel: 'प्रश्न सुनें',
    micLabel: 'बोलकर उत्तर दें',
    audioUnavailable: 'इस डिवाइस पर ऑडियो उपलब्ध नहीं है',
    searchPlaceholder: 'विकल्प खोजें...',
    noSearchResults: 'कोई मिलता-जुलता विकल्प नहीं मिला।',
    emptyCascadePrompt: 'कृपया पहले पिछला विकल्प चुनें (जैसे ज़िला)',
    goPreviousStep: 'पिछले चरण पर जाएं',
    yesLabel: 'हाँ',
    noLabel: 'नहीं',
    handoffCompleted: 'पूर्ण ✓',
    handoffPending: 'मूल फ़ॉर्म पर पूरा करें',
    spotlightBtn: 'मूल फ़ॉर्म पर दिखाएं',
    prevBtn: 'पिछला',
    nextBtn: 'अगला',
    selectedDatePrefix: 'चुनी गई तारीख:',
    dateHintPrefix: 'प्रारूप:',
  },
  gu: {
    autoExtracted: 'આપોઆપ મેળવેલ',
    speakLabel: 'પ્રશ્ન સાંભળો',
    micLabel: 'બોલીને જવાબ આપો',
    audioUnavailable: 'આ ઉપકરણ પર ઓડિયો ઉપલબ્ધ નથી',
    searchPlaceholder: 'વિકલ્પ શોધો...',
    noSearchResults: 'કોઈ મેળ ખાતો વિકલ્પ મળ્યો નથી.',
    emptyCascadePrompt: 'કૃપા કરીને પહેલા આગળનો વિકલ્પ પસંદ કરો (જેમ કે જિલ્લો)',
    goPreviousStep: 'પાછલા પગલા પર જાઓ',
    yesLabel: 'હા',
    noLabel: 'ના',
    handoffCompleted: 'પૂર્ણ ✓',
    handoffPending: 'મૂળ ફોર્મ પર પૂર્ણ કરો',
    spotlightBtn: 'મૂળ ફોર્મ પર બતાવો',
    prevBtn: 'પાછળ',
    nextBtn: 'આગળ',
    selectedDatePrefix: 'પસંદ કરેલ તારીખ:',
    dateHintPrefix: 'ફોર્મેટ:',
  },
};

const HANDOFF_TITLES: Readonly<Record<SecurityKind, Record<Locale, string>>> = {
  CAPTCHA: {
    en: 'Security Verification (CAPTCHA)',
    hi: 'सुरक्षा सत्यापन (कैप्चा)',
    gu: 'સુરક્ષા ચકાસણી (કેપ્ચા)',
  },
  OTP: {
    en: 'One-Time Password (OTP)',
    hi: 'वन-टाइम पासवर्ड (OTP)',
    gu: 'વન-ટાઇમ પાસવર્ડ (OTP)',
  },
  LEGAL_CONSENT: {
    en: 'Legal Declaration & Consent',
    hi: 'कानूनी घोषणा और सहमति',
    gu: 'કાનૂની ઘોષણા અને સંમતિ',
  },
};

const HANDOFF_FALLBACK_HINTS: Readonly<Record<SecurityKind, Record<Locale, string>>> = {
  CAPTCHA: {
    en: 'Please read the security code on the original portal form and enter it there directly.',
    hi: 'कृपया मूल पोर्टल फ़ॉर्म पर सुरक्षा कोड पढ़ें और सीधे वहीं दर्ज करें।',
    gu: 'કૃપા કરીને મૂળ પોર્ટલ ફોર્મ પર સુરક્ષા કોડ વાંચીને સીધો ત્યાં જ દાખલ કરો.',
  },
  OTP: {
    en: 'Please enter the OTP code directly in the highlighted field on the original portal form.',
    hi: 'कृपया अपना OTP कोड सीधे मूल पोर्टल फ़ॉर्म के हाइलाइट किए गए बॉक्स में दर्ज करें।',
    gu: 'કૃપા કરીને તમારો OTP કોડ સીધો મૂળ પોર્ટલ ફોર્મના હાઇલાઇટ કરેલા બોક્સમાં દાખલ કરો.',
  },
  LEGAL_CONSENT: {
    en: 'Please review the legal declaration and tick the consent checkbox directly on the original form.',
    hi: 'कृपया कानूनी घोषणा पढ़ें और मूल फ़ॉर्म पर सहमति बॉक्स को स्वयं टिक करें।',
    gu: 'કૃપા કરીને કાનૂની ઘોષણા વાંચીને મૂળ ફોર્મ પર સંમતિ બોક્સ પર જાતે ટિક કરો.',
  },
};

function isValidGregorianDate(year: number, month: number, day: number): boolean {
  if (year < 1000 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

export function isoToDmy(iso: string): string {
  const match = ISO_DATE_RE.exec(iso.trim());
  if (!match) {
    return '';
  }
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);
  if (!isValidGregorianDate(year, month, day)) {
    return '';
  }
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function dmyToIso(dmy: string): string {
  const match = DMY_DATE_RE.exec(dmy.trim());
  if (!match) {
    return '';
  }
  const day = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const year = parseInt(match[3], 10);
  if (!isValidGregorianDate(year, month, day)) {
    return '';
  }
  return `${match[3]}-${match[2]}-${match[1]}`;
}

function resolveIsoValueForDateInput(
  rawValue: string,
  outputDateFormat?: 'DD/MM/YYYY' | 'YYYY-MM-DD',
): string {
  const trimmed = rawValue.trim();
  if (trimmed === '') {
    return '';
  }
  if (outputDateFormat === 'DD/MM/YYYY') {
    const converted = dmyToIso(trimmed);
    if (converted !== '') {
      return converted;
    }
  }
  return isoToDmy(trimmed) !== '' ? trimmed : '';
}

function formatStepLabel(
  cardIndex: number,
  totalCards: number,
  sectionTitle: string,
  locale: Locale,
): string {
  const stepNum = cardIndex + 1;
  const total = Math.max(1, totalCards);
  if (locale === 'hi') {
    return `चरण ${stepNum} / ${total} • ${sectionTitle}`;
  }
  if (locale === 'gu') {
    return `પગલું ${stepNum} / ${total} • ${sectionTitle}`;
  }
  return `Step ${stepNum} of ${total} • ${sectionTitle}`;
}

function createSvgElement(
  doc: Document,
  tag: string,
  attrs: Readonly<Record<string, string>>,
): SVGElement {
  const el = doc.createElementNS(SVG_NS, tag);
  for (const [key, val] of Object.entries(attrs)) {
    el.setAttribute(key, val);
  }
  return el;
}

function createSpeakerIcon(doc: Document): SVGElement {
  const svg = createSvgElement(doc, 'svg', {
    width: '20',
    height: '20',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  });
  svg.appendChild(createSvgElement(doc, 'polygon', { points: '11 5 6 9 2 9 2 15 6 15 11 19 11 5' }));
  svg.appendChild(createSvgElement(doc, 'path', { d: 'M15.54 8.46a5 5 0 0 1 0 7.07' }));
  svg.appendChild(createSvgElement(doc, 'path', { d: 'M19.07 4.93a10 10 0 0 1 0 14.14' }));
  return svg;
}

function createMicIcon(doc: Document): SVGElement {
  const svg = createSvgElement(doc, 'svg', {
    width: '20',
    height: '20',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  });
  svg.appendChild(createSvgElement(doc, 'path', { d: 'M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z' }));
  svg.appendChild(createSvgElement(doc, 'path', { d: 'M19 10v2a7 7 0 0 1-14 0v-2' }));
  svg.appendChild(createSvgElement(doc, 'line', { x1: '12', y1: '19', x2: '12', y2: '22' }));
  return svg;
}

function createLockIcon(doc: Document): SVGElement {
  const svg = createSvgElement(doc, 'svg', {
    width: '20',
    height: '20',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  });
  svg.appendChild(
    createSvgElement(doc, 'rect', { x: '3', y: '11', width: '18', height: '11', rx: '2', ry: '2' }),
  );
  svg.appendChild(createSvgElement(doc, 'path', { d: 'M7 11V7a5 5 0 0 1 10 0v4' }));
  return svg;
}

function isElementFocused(cardEl: HTMLElement, targetEl: HTMLElement): boolean {
  // Check ShadowRoot.activeElement when mounted inside Shadow DOM; document.activeElement points to host.
  const root = cardEl.getRootNode();
  if (root && 'activeElement' in root) {
    return (root as { activeElement: Element | null }).activeElement === targetEl;
  }
  return cardEl.ownerDocument.activeElement === targetEl;
}

function setElementVisibility(el: HTMLElement, visible: boolean): void {
  el.hidden = !visible;
  // Override explicit CSS display rules (e.g. inline-flex / flex) that beat the UA [hidden] rule.
  el.style.display = visible ? '' : 'none';
}

function formatDatePreviewText(
  rawDisplayValue: string,
  outputDateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD',
  locale: Locale,
): string {
  const copy = UI_COPY[locale];
  const trimmed = rawDisplayValue.trim();
  if (trimmed.length > 0) {
    return `${copy.selectedDatePrefix} ${trimmed}`;
  }
  return `${copy.dateHintPrefix} ${outputDateFormat}`;
}

function buildMetaRow(doc: Document, card: CardNode, options: CardShellOptions): HTMLDivElement {
  const metaRow = doc.createElement('div');
  metaRow.className = 'sahaj-card-meta';

  const stepLabel = doc.createElement('span');
  stepLabel.className = 'sahaj-step-label';
  stepLabel.dataset.ref = 'step-label';
  stepLabel.textContent = formatStepLabel(
    options.cardIndex,
    options.totalCards,
    card.sectionTitle,
    options.locale,
  );
  metaRow.appendChild(stepLabel);

  if (card.isGeneric) {
    const genericBadge = doc.createElement('span');
    genericBadge.className = 'sahaj-generic-badge';
    genericBadge.dataset.ref = 'generic-badge';
    genericBadge.textContent = UI_COPY[options.locale].autoExtracted;
    metaRow.appendChild(genericBadge);
  }

  return metaRow;
}

function buildHeaderRow(doc: Document, card: CardNode, options: CardShellOptions): HTMLDivElement {
  const copy = UI_COPY[options.locale];
  const header = doc.createElement('div');
  header.className = 'sahaj-card-header';

  const questionEl = doc.createElement('h2');
  questionEl.className = 'sahaj-card-question';
  questionEl.dataset.ref = 'card-question';
  questionEl.textContent = card.question[options.locale] || card.rawLabel;

  if (card.constraints.required) {
    const mark = doc.createElement('span');
    mark.className = 'sahaj-required-mark';
    mark.setAttribute('aria-hidden', 'true');
    mark.textContent = '*';
    questionEl.appendChild(mark);
  }

  const actions = doc.createElement('div');
  actions.className = 'sahaj-card-audio-actions';

  const speakBtn = doc.createElement('button');
  speakBtn.type = 'button';
  speakBtn.className = 'sahaj-icon-btn';
  speakBtn.dataset.ref = 'speak-btn';
  speakBtn.setAttribute('aria-label', copy.speakLabel);
  speakBtn.title = copy.speakLabel;
  speakBtn.appendChild(createSpeakerIcon(doc));
  speakBtn.addEventListener('click', () => {
    options.onSpeak?.();
  });
  actions.appendChild(speakBtn);

  if (!card.isSecurityHandoff) {
    const micBtn = doc.createElement('button');
    micBtn.type = 'button';
    micBtn.className = 'sahaj-icon-btn';
    micBtn.dataset.ref = 'mic-btn';
    micBtn.setAttribute('aria-label', copy.micLabel);
    micBtn.title = copy.micLabel;
    const isRecognizing = options.isRecognizing === true;
    micBtn.setAttribute('aria-pressed', isRecognizing ? 'true' : 'false');
    if (isRecognizing) {
      micBtn.classList.add('is-listening');
    }
    setElementVisibility(micBtn, options.voiceOptIn);
    micBtn.appendChild(createMicIcon(doc));
    micBtn.addEventListener('click', () => {
      options.onDictate?.();
    });
    actions.appendChild(micBtn);
  }

  header.appendChild(questionEl);
  header.appendChild(actions);
  return header;
}

function buildSecurityHandoffWidget(
  doc: Document,
  card: CardNode,
  options: CardShellOptions,
): HTMLDivElement {
  const copy = UI_COPY[options.locale];
  const kind: SecurityKind = card.securityKind ?? 'CAPTCHA';
  const box = doc.createElement('div');
  box.className = 'sahaj-handoff-card';
  box.dataset.ref = 'handoff-card';

  const header = doc.createElement('div');
  header.className = 'sahaj-handoff-header';
  header.appendChild(createLockIcon(doc));
  const titleSpan = doc.createElement('span');
  titleSpan.textContent = HANDOFF_TITLES[kind][options.locale];
  header.appendChild(titleSpan);

  const instructions = doc.createElement('p');
  instructions.className = 'sahaj-handoff-instructions';
  instructions.textContent =
    card.hint?.[options.locale] || HANDOFF_FALLBACK_HINTS[kind][options.locale];

  const statusPill = doc.createElement('div');
  statusPill.dataset.ref = 'handoff-status';
  statusPill.className = card.completed
    ? 'sahaj-handoff-status is-complete'
    : 'sahaj-handoff-status is-pending';
  statusPill.textContent = card.completed ? copy.handoffCompleted : copy.handoffPending;

  const spotlightBtn = doc.createElement('button');
  spotlightBtn.type = 'button';
  spotlightBtn.className = 'sahaj-btn';
  spotlightBtn.dataset.ref = 'spotlight-btn';
  spotlightBtn.textContent = copy.spotlightBtn;
  spotlightBtn.addEventListener('click', () => {
    options.onSpotlightField?.(card.fieldId);
  });

  box.appendChild(header);
  box.appendChild(instructions);
  box.appendChild(statusPill);
  box.appendChild(spotlightBtn);
  return box;
}

function buildDateWidget(doc: Document, card: CardNode, options: CardShellOptions): HTMLDivElement {
  const wrap = doc.createElement('div');
  const format = card.constraints.outputDateFormat ?? 'YYYY-MM-DD';
  const initialRaw = typeof card.value === 'string' ? card.value : '';
  const initialIso = resolveIsoValueForDateInput(initialRaw, format);

  const inputEl = doc.createElement('input');
  inputEl.type = 'date';
  inputEl.className = 'sahaj-input';
  inputEl.dataset.ref = 'card-input';
  inputEl.value = initialIso;

  if (card.constraints.min) {
    const minIso = resolveIsoValueForDateInput(card.constraints.min, format);
    if (minIso) {
      inputEl.min = minIso;
    }
  }
  if (card.constraints.max) {
    const maxIso = resolveIsoValueForDateInput(card.constraints.max, format);
    if (maxIso) {
      inputEl.max = maxIso;
    }
  }

  if (card.error?.[options.locale]) {
    inputEl.setAttribute('aria-invalid', 'true');
  }

  const preview = doc.createElement('div');
  preview.className = 'sahaj-date-preview';
  preview.dataset.ref = 'date-preview';
  preview.textContent = formatDatePreviewText(initialRaw, format, options.locale);
  inputEl.dataset.lastEmitted = initialRaw;

  const handleDateChange = (): void => {
    const iso = inputEl.value;
    const outgoing = iso === '' ? '' : format === 'DD/MM/YYYY' ? isoToDmy(iso) : iso;
    preview.textContent = formatDatePreviewText(outgoing, format, options.locale);
    if (inputEl.dataset.lastEmitted === outgoing) {
      return;
    }
    inputEl.dataset.lastEmitted = outgoing;
    options.onValueChange(outgoing);
  };

  inputEl.addEventListener('input', handleDateChange);
  inputEl.addEventListener('change', handleDateChange);

  wrap.appendChild(inputEl);
  wrap.appendChild(preview);
  return wrap;
}

function getSelectableOptions(card: CardNode): OptionItem[] {
  return card.options.filter((opt) => !opt.disabled && opt.value !== '');
}

function applyTileSearchFilter(
  tiles: readonly HTMLButtonElement[],
  noResultsEl: HTMLElement,
  rawQuery: string,
): void {
  const query = rawQuery.trim().toLowerCase();
  let visibleCount = 0;
  for (const tile of tiles) {
    const labelText = (tile.textContent ?? '').toLowerCase();
    const valText = (tile.getAttribute('data-option-value') ?? '').toLowerCase();
    const matches = query === '' || labelText.includes(query) || valText.includes(query);
    setElementVisibility(tile, matches);
    if (matches) {
      visibleCount += 1;
    }
  }
  setElementVisibility(noResultsEl, visibleCount === 0);
}

function buildEmptyCascadeBox(doc: Document, options: CardShellOptions): HTMLDivElement {
  const copy = UI_COPY[options.locale];
  const emptyBox = doc.createElement('div');
  emptyBox.className = 'sahaj-empty-cascade';
  emptyBox.dataset.ref = 'empty-cascade';

  const prompt = doc.createElement('div');
  prompt.dataset.ref = 'empty-cascade-text';
  prompt.textContent = copy.emptyCascadePrompt;

  const backBtn = doc.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'sahaj-btn';
  backBtn.dataset.ref = 'go-prev-step-btn';
  backBtn.textContent = copy.goPreviousStep;
  if (options.cardIndex <= 0 && !options.onGoPrevious) {
    backBtn.disabled = true;
  }
  backBtn.addEventListener('click', () => {
    (options.onGoPrevious ?? options.onPrev)?.();
  });

  emptyBox.appendChild(prompt);
  emptyBox.appendChild(backBtn);
  return emptyBox;
}

function buildSelectWidget(
  doc: Document,
  card: CardNode,
  options: CardShellOptions,
): HTMLDivElement {
  const copy = UI_COPY[options.locale];
  const container = doc.createElement('div');
  const selectable = getSelectableOptions(card);

  if (selectable.length === 0) {
    container.appendChild(buildEmptyCascadeBox(doc, options));
    return container;
  }

  const grid = doc.createElement('div');
  grid.className = 'sahaj-tile-grid';
  grid.setAttribute('role', 'listbox');
  grid.dataset.ref = 'tile-grid';

  const currentVal = typeof card.value === 'string' ? card.value : '';
  const tiles: HTMLButtonElement[] = [];

  for (const opt of selectable) {
    const tile = doc.createElement('button');
    tile.type = 'button';
    tile.className = 'sahaj-tile';
    tile.setAttribute('data-option-value', opt.value);
    const isSelected = currentVal !== '' && opt.value === currentVal;
    tile.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
    if (isSelected) {
      tile.classList.add('is-selected');
    }
    tile.textContent = opt.label || opt.value;

    tile.addEventListener('click', () => {
      for (const candidate of tiles) {
        const selected = candidate === tile;
        candidate.classList.toggle('is-selected', selected);
        candidate.setAttribute('aria-pressed', selected ? 'true' : 'false');
      }
      options.onValueChange(opt.value);
    });

    tiles.push(tile);
    grid.appendChild(tile);
  }

  if (selectable.length <= 6) {
    container.appendChild(grid);
    return container;
  }

  const searchInput = doc.createElement('input');
  searchInput.type = 'search';
  searchInput.className = 'sahaj-search-input';
  searchInput.dataset.ref = 'tile-search';
  searchInput.placeholder = copy.searchPlaceholder;
  searchInput.setAttribute('aria-label', copy.searchPlaceholder);

  const noResults = doc.createElement('div');
  noResults.className = 'sahaj-card-hint';
  noResults.dataset.ref = 'tile-no-results';
  noResults.textContent = copy.noSearchResults;
  setElementVisibility(noResults, false);

  searchInput.addEventListener('input', () => {
    applyTileSearchFilter(tiles, noResults, searchInput.value);
  });

  container.appendChild(searchInput);
  container.appendChild(grid);
  container.appendChild(noResults);
  return container;
}

function toggleOptionCardSelection(
  btn: HTMLButtonElement,
  buttons: readonly HTMLButtonElement[],
  optValue: string,
  isMulti: boolean,
  onValueChange: (value: string | string[] | boolean) => void,
): void {
  if (!isMulti) {
    for (const item of buttons) {
      const selected = item === btn;
      item.classList.toggle('is-selected', selected);
      item.setAttribute('aria-checked', selected ? 'true' : 'false');
    }
    onValueChange(optValue);
    return;
  }

  const nextChecked = btn.getAttribute('aria-checked') !== 'true';
  btn.classList.toggle('is-selected', nextChecked);
  btn.setAttribute('aria-checked', nextChecked ? 'true' : 'false');
  const nextValues = buttons
    .filter((item) => item.getAttribute('aria-checked') === 'true')
    .map((item) => item.getAttribute('data-option-value') ?? '');
  onValueChange([...nextValues]);
}

function buildOptionCardList(
  doc: Document,
  card: CardNode,
  options: CardShellOptions,
): HTMLDivElement {
  const isMulti = card.controlKind === 'checkbox_group';
  const list = doc.createElement('div');
  list.className = 'sahaj-option-list';
  list.setAttribute('role', isMulti ? 'group' : 'radiogroup');
  list.dataset.ref = 'option-list';

  const selectable = getSelectableOptions(card);
  const selectedSet = new Set(
    isMulti && Array.isArray(card.value)
      ? card.value
      : typeof card.value === 'string' && card.value !== ''
        ? [card.value]
        : [],
  );

  const buttons: HTMLButtonElement[] = [];

  for (const opt of selectable) {
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'sahaj-option-card';
    btn.setAttribute('data-option-value', opt.value);
    btn.setAttribute('role', isMulti ? 'checkbox' : 'radio');

    const isSelected = selectedSet.has(opt.value);
    btn.setAttribute('aria-checked', isSelected ? 'true' : 'false');
    if (isSelected) {
      btn.classList.add('is-selected');
    }

    const labelSpan = doc.createElement('span');
    labelSpan.textContent = opt.label || opt.value;
    btn.appendChild(labelSpan);

    btn.addEventListener('click', () => {
      toggleOptionCardSelection(btn, buttons, opt.value, isMulti, options.onValueChange);
    });

    buttons.push(btn);
    list.appendChild(btn);
  }

  return list;
}

function buildYesNoWidget(
  doc: Document,
  card: CardNode,
  options: CardShellOptions,
): HTMLDivElement {
  const copy = UI_COPY[options.locale];
  const group = doc.createElement('div');
  group.className = 'sahaj-yesno-group';
  group.setAttribute('role', 'group');
  group.dataset.ref = 'yesno-group';

  const isChecked = card.value === true;

  const yesBtn = doc.createElement('button');
  yesBtn.type = 'button';
  yesBtn.className = 'sahaj-yesno-btn';
  yesBtn.setAttribute('data-yesno-value', 'true');
  yesBtn.textContent = copy.yesLabel;
  yesBtn.setAttribute('aria-pressed', isChecked ? 'true' : 'false');
  yesBtn.classList.toggle('is-selected', isChecked);

  const noBtn = doc.createElement('button');
  noBtn.type = 'button';
  noBtn.className = 'sahaj-yesno-btn';
  noBtn.setAttribute('data-yesno-value', 'false');
  noBtn.textContent = copy.noLabel;
  noBtn.setAttribute('aria-pressed', !isChecked ? 'true' : 'false');
  noBtn.classList.toggle('is-selected', !isChecked);

  const selectBoolean = (value: boolean): void => {
    yesBtn.classList.toggle('is-selected', value);
    yesBtn.setAttribute('aria-pressed', value ? 'true' : 'false');
    noBtn.classList.toggle('is-selected', !value);
    noBtn.setAttribute('aria-pressed', !value ? 'true' : 'false');
    options.onValueChange(value);
  };

  yesBtn.addEventListener('click', () => selectBoolean(true));
  noBtn.addEventListener('click', () => selectBoolean(false));

  group.appendChild(yesBtn);
  group.appendChild(noBtn);
  return group;
}

function buildTextOrNumericWidget(
  doc: Document,
  card: CardNode,
  options: CardShellOptions,
): HTMLInputElement | HTMLTextAreaElement {
  const currentStr = typeof card.value === 'string' ? card.value : '';

  if (card.controlKind === 'textarea') {
    const textarea = doc.createElement('textarea');
    textarea.className = 'sahaj-textarea';
    textarea.dataset.ref = 'card-input';
    textarea.rows = 4;
    textarea.value = currentStr;
    if (card.error?.[options.locale]) {
      textarea.setAttribute('aria-invalid', 'true');
    }
    textarea.addEventListener('input', () => {
      options.onValueChange(textarea.value);
    });
    return textarea;
  }

  const input = doc.createElement('input');
  const isNumericField =
    card.controlKind === 'number' ||
    (card.intentId !== null && NUMERIC_INTENT_IDS.has(card.intentId));

  input.type = card.intentId === 'email_address' ? 'email' : 'text';
  if (isNumericField) {
    input.setAttribute('inputmode', 'numeric');
  } else if (card.intentId === 'email_address') {
    input.setAttribute('inputmode', 'email');
  }
  input.autocomplete = 'off';
  input.className = 'sahaj-input';
  input.dataset.ref = 'card-input';
  input.value = currentStr;
  if (card.error?.[options.locale]) {
    input.setAttribute('aria-invalid', 'true');
  }

  input.addEventListener('input', () => {
    options.onValueChange(input.value);
  });
  return input;
}

function buildControlWidget(doc: Document, card: CardNode, options: CardShellOptions): HTMLElement {
  if (card.isSecurityHandoff || card.controlKind === 'security_handoff') {
    return buildSecurityHandoffWidget(doc, card, options);
  }
  if (card.controlKind === 'date') {
    return buildDateWidget(doc, card, options);
  }
  if (card.controlKind === 'select') {
    return buildSelectWidget(doc, card, options);
  }
  if (card.controlKind === 'radio' || card.controlKind === 'checkbox_group') {
    return buildOptionCardList(doc, card, options);
  }
  if (card.controlKind === 'checkbox') {
    return buildYesNoWidget(doc, card, options);
  }
  return buildTextOrNumericWidget(doc, card, options);
}

function isNextButtonPrimary(card: CardNode, cardIndex: number, totalCards: number): boolean {
  if (cardIndex >= totalCards - 1) {
    return false;
  }
  return card.completed || (!card.constraints.required && isValueEmpty(card.value));
}

function buildNavigationFooter(
  doc: Document,
  card: CardNode,
  options: CardShellOptions,
): HTMLDivElement {
  const copy = UI_COPY[options.locale];
  const nav = doc.createElement('div');
  nav.className = 'sahaj-card-nav';

  const prevBtn = doc.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'sahaj-btn';
  prevBtn.dataset.ref = 'prev-btn';
  prevBtn.textContent = copy.prevBtn;
  prevBtn.disabled = options.cardIndex <= 0;
  prevBtn.addEventListener('click', () => {
    options.onPrev?.();
  });

  const nextBtn = doc.createElement('button');
  nextBtn.type = 'button';
  nextBtn.dataset.ref = 'next-btn';
  nextBtn.textContent = copy.nextBtn;
  nextBtn.disabled = options.cardIndex >= options.totalCards - 1;
  nextBtn.className = isNextButtonPrimary(card, options.cardIndex, options.totalCards)
    ? 'sahaj-btn sahaj-btn--primary'
    : 'sahaj-btn';
  nextBtn.addEventListener('click', () => {
    options.onNext?.();
  });

  nav.appendChild(prevBtn);
  nav.appendChild(nextBtn);
  return nav;
}

export function renderCardShell(
  card: CardNode,
  options: CardShellOptions,
  doc: Document = document,
): HTMLDivElement {
  const cardEl = doc.createElement('div');
  cardEl.className = 'sahaj-card';
  cardEl.dataset.cardId = card.cardId;
  cardEl.dataset.fieldId = card.fieldId;
  cardEl.dataset.controlKind = card.controlKind;

  cardEl.appendChild(buildMetaRow(doc, card, options));
  cardEl.appendChild(buildHeaderRow(doc, card, options));

  const audioUnavailable = doc.createElement('div');
  audioUnavailable.className = 'sahaj-audio-unavailable';
  audioUnavailable.dataset.ref = 'audio-unavailable';
  audioUnavailable.setAttribute('role', 'status');
  setElementVisibility(audioUnavailable, false);
  cardEl.appendChild(audioUnavailable);

  if (!card.isSecurityHandoff) {
    const hintText = card.hint?.[options.locale];
    if (hintText && hintText.trim().length > 0) {
      const hintEl = doc.createElement('p');
      hintEl.className = 'sahaj-card-hint';
      hintEl.dataset.ref = 'card-hint';
      hintEl.textContent = hintText;
      cardEl.appendChild(hintEl);
    }
  }

  if (card.svgCueMarkup && card.svgCueMarkup.trim().startsWith('<svg')) {
    const svgCueEl = doc.createElement('div');
    svgCueEl.className = 'sahaj-svg-cue';
    svgCueEl.dataset.ref = 'svg-cue';
    // Only trusted static inline SVG strings sourced from SVG_DOCUMENT_CUES are mounted here.
    svgCueEl.innerHTML = card.svgCueMarkup;
    cardEl.appendChild(svgCueEl);
  }

  cardEl.appendChild(buildControlWidget(doc, card, options));

  const errorEl = doc.createElement('div');
  errorEl.className = 'sahaj-card-error';
  errorEl.dataset.ref = 'card-error';
  errorEl.setAttribute('role', 'alert');
  errorEl.setAttribute('aria-live', 'polite');
  const initialError = card.error?.[options.locale] ?? '';
  if (initialError.trim().length > 0) {
    errorEl.textContent = initialError;
    setElementVisibility(errorEl, true);
  } else {
    errorEl.textContent = '';
    setElementVisibility(errorEl, false);
  }
  cardEl.appendChild(errorEl);

  cardEl.appendChild(buildNavigationFooter(doc, card, options));
  return cardEl;
}

export function patchCardError(cardEl: HTMLElement, errorMessage: string | null): void {
  const errorEl = cardEl.querySelector<HTMLElement>('[data-ref="card-error"]');
  const inputEl = cardEl.querySelector<HTMLElement>('[data-ref="card-input"]');
  const trimmed = errorMessage?.trim() ?? '';

  if (errorEl) {
    if (trimmed.length > 0) {
      errorEl.textContent = trimmed;
      setElementVisibility(errorEl, true);
    } else {
      errorEl.textContent = '';
      setElementVisibility(errorEl, false);
    }
  }

  if (inputEl) {
    if (trimmed.length > 0) {
      inputEl.setAttribute('aria-invalid', 'true');
    } else {
      inputEl.removeAttribute('aria-invalid');
    }
  }
}

function patchSecurityHandoffValue(
  cardEl: HTMLElement,
  card: CardNode,
  newValue: string | string[] | boolean,
  locale: Locale,
): void {
  const statusPill = cardEl.querySelector<HTMLElement>('[data-ref="handoff-status"]');
  if (!statusPill) {
    return;
  }
  const completed = isCardCompleted(card, newValue);
  statusPill.className = completed
    ? 'sahaj-handoff-status is-complete'
    : 'sahaj-handoff-status is-pending';
  statusPill.textContent = completed
    ? UI_COPY[locale].handoffCompleted
    : UI_COPY[locale].handoffPending;
}

function patchDateCardValue(
  cardEl: HTMLElement,
  card: CardNode,
  newValue: string | string[] | boolean,
  locale: Locale,
): void {
  const dateInput = cardEl.querySelector<HTMLInputElement>('[data-ref="card-input"]');
  const preview = cardEl.querySelector<HTMLElement>('[data-ref="date-preview"]');
  const format = card.constraints.outputDateFormat ?? 'YYYY-MM-DD';
  const rawStr = typeof newValue === 'string' ? newValue : '';
  const isoValue = resolveIsoValueForDateInput(rawStr, format);

  if (dateInput) {
    dateInput.dataset.lastEmitted = rawStr;
    if (!(isElementFocused(cardEl, dateInput) && dateInput.value === isoValue)) {
      dateInput.value = isoValue;
    }
  }
  if (preview) {
    preview.textContent = formatDatePreviewText(rawStr, format, locale);
  }
}

function patchOptionCardValue(
  cardEl: HTMLElement,
  controlKind: CardNode['controlKind'],
  newValue: string | string[] | boolean,
): void {
  if (controlKind === 'select') {
    const strVal = typeof newValue === 'string' ? newValue : '';
    const tiles = cardEl.querySelectorAll<HTMLButtonElement>('[data-ref="tile-grid"] [data-option-value]');
    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i];
      const selected = strVal !== '' && tile.getAttribute('data-option-value') === strVal;
      tile.classList.toggle('is-selected', selected);
      tile.setAttribute('aria-pressed', selected ? 'true' : 'false');
    }
    return;
  }

  const selectedSet = new Set(
    controlKind === 'checkbox_group' && Array.isArray(newValue)
      ? newValue
      : typeof newValue === 'string' && newValue !== ''
        ? [newValue]
        : [],
  );
  const buttons = cardEl.querySelectorAll<HTMLButtonElement>(
    '[data-ref="option-list"] [data-option-value]',
  );
  for (let i = 0; i < buttons.length; i++) {
    const btn = buttons[i];
    const val = btn.getAttribute('data-option-value') ?? '';
    const selected = selectedSet.has(val);
    btn.classList.toggle('is-selected', selected);
    btn.setAttribute('aria-checked', selected ? 'true' : 'false');
  }
}

function patchYesNoCardValue(cardEl: HTMLElement, newValue: string | string[] | boolean): void {
  const checked = newValue === true;
  const yesBtn = cardEl.querySelector<HTMLButtonElement>('[data-yesno-value="true"]');
  const noBtn = cardEl.querySelector<HTMLButtonElement>('[data-yesno-value="false"]');
  if (yesBtn) {
    yesBtn.classList.toggle('is-selected', checked);
    yesBtn.setAttribute('aria-pressed', checked ? 'true' : 'false');
  }
  if (noBtn) {
    noBtn.classList.toggle('is-selected', !checked);
    noBtn.setAttribute('aria-pressed', !checked ? 'true' : 'false');
  }
}

export function patchCardValueFromLegacy(
  cardEl: HTMLElement,
  card: CardNode,
  newValue: string | string[] | boolean,
  locale: Locale,
): void {
  if (card.isSecurityHandoff || card.controlKind === 'security_handoff') {
    patchSecurityHandoffValue(cardEl, card, newValue, locale);
    return;
  }
  if (card.controlKind === 'date') {
    patchDateCardValue(cardEl, card, newValue, locale);
    return;
  }
  if (
    card.controlKind === 'select' ||
    card.controlKind === 'radio' ||
    card.controlKind === 'checkbox_group'
  ) {
    patchOptionCardValue(cardEl, card.controlKind, newValue);
    return;
  }
  if (card.controlKind === 'checkbox') {
    patchYesNoCardValue(cardEl, newValue);
    return;
  }

  const inputEl = cardEl.querySelector<HTMLInputElement | HTMLTextAreaElement>('[data-ref="card-input"]');
  if (!inputEl) {
    return;
  }
  const strVal = typeof newValue === 'string' ? newValue : '';
  if (isElementFocused(cardEl, inputEl) && inputEl.value === strVal) {
    return;
  }
  inputEl.value = strVal;
}

export function patchCardVoiceVisibility(
  cardEl: HTMLElement,
  card: CardNode,
  voiceOptIn: boolean,
  locale: Locale,
  isRecognizing = false,
): void {
  const micBtn = cardEl.querySelector<HTMLButtonElement>('[data-ref="mic-btn"]');
  if (!micBtn) {
    return;
  }
  const shouldShow = !card.isSecurityHandoff && voiceOptIn;
  setElementVisibility(micBtn, shouldShow);
  patchCardMicState(cardEl, shouldShow && isRecognizing, locale);
}

export function patchCardMicState(
  cardEl: HTMLElement,
  isRecognizing: boolean,
  locale: Locale,
): void {
  const micBtn = cardEl.querySelector<HTMLButtonElement>('[data-ref="mic-btn"]');
  if (!micBtn) {
    return;
  }
  micBtn.classList.toggle('is-listening', isRecognizing);
  micBtn.setAttribute('aria-pressed', isRecognizing ? 'true' : 'false');
  micBtn.setAttribute('aria-label', UI_COPY[locale].micLabel);
}

export function patchCardNavigationState(
  cardEl: HTMLElement,
  card: CardNode,
  cardIndex: number,
  totalCards: number,
): void {
  const prevBtn = cardEl.querySelector<HTMLButtonElement>('[data-ref="prev-btn"]');
  const nextBtn = cardEl.querySelector<HTMLButtonElement>('[data-ref="next-btn"]');
  if (prevBtn) {
    prevBtn.disabled = cardIndex <= 0;
  }
  if (nextBtn) {
    nextBtn.disabled = cardIndex >= totalCards - 1;
    nextBtn.className = isNextButtonPrimary(card, cardIndex, totalCards)
      ? 'sahaj-btn sahaj-btn--primary'
      : 'sahaj-btn';
  }
}

export function flashQuestionHighlight(
  cardEl: HTMLElement,
  unavailableMessage?: string,
  durationMs = 1200,
): void {
  const previousTimer = HIGHLIGHT_TIMERS.get(cardEl);
  if (previousTimer !== undefined) {
    globalThis.clearTimeout(previousTimer);
    HIGHLIGHT_TIMERS.delete(cardEl);
  }

  const unavailableEl = cardEl.querySelector<HTMLElement>('[data-ref="audio-unavailable"]');
  if (unavailableEl) {
    unavailableEl.textContent =
      unavailableMessage && unavailableMessage.trim().length > 0
        ? unavailableMessage
        : UI_COPY.en.audioUnavailable;
    setElementVisibility(unavailableEl, true);
  }

  const questionEl = cardEl.querySelector<HTMLElement>('[data-ref="card-question"]');
  if (!questionEl) {
    return;
  }

  questionEl.classList.remove('audio-fallback-highlight');
  questionEl.removeAttribute('data-audio-fallback-highlight');
  void questionEl.offsetWidth;
  questionEl.classList.add('audio-fallback-highlight');
  questionEl.setAttribute('data-audio-fallback-highlight', 'true');

  const timerId = globalThis.setTimeout(() => {
    HIGHLIGHT_TIMERS.delete(cardEl);
    questionEl.classList.remove('audio-fallback-highlight');
    questionEl.removeAttribute('data-audio-fallback-highlight');
  }, durationMs);

  HIGHLIGHT_TIMERS.set(cardEl, timerId);
}
