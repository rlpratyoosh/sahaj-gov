import styles from './styles.css?inline';
import { renderAuditPanel } from './audit-panel';
import {
  dmyToIso,
  flashQuestionHighlight,
  isoToDmy,
  patchCardError,
  patchCardMicState,
  patchCardNavigationState,
  patchCardValueFromLegacy,
  patchCardVoiceVisibility,
  renderCardShell,
} from './card-shell';
import { VoiceController } from './voice';
import { XRayOverlay } from './xray-overlay';
import { validateCardValue } from '../core/index';
import type {
  AuditReport,
  CardNode,
  FormAST,
  Locale,
  OptionItem,
  SahajEngine,
  SectionTab,
} from '../core/index';

export interface SahajPanelOptions {
  showNetworkBadge?: boolean;
  initialNetworkBadgeText?: string;
  onCollapse?: () => void;
  onClose?: () => void;
}

type PanelMode = 'xray' | 'sahaj';

interface SectionPillEntry {
  section: SectionTab;
  btnEl: HTMLButtonElement;
  countEl: HTMLSpanElement;
}

interface PanelLocaleCopy {
  xrayTab: string;
  sahajTab: string;
  voiceOptInLabel: string;
  voiceWarningPill: string;
  collapseBtn: string;
  collapseAriaLabel: string;
  closeBtn: string;
  closeAriaLabel: string;
  audioUnavailable: string;
  cascadeClearedToast: string;
  emptyAstTitle: string;
  emptyAstHint: string;
  privacyNote: string;
  dictationNoMatch: string;
  dictationDatePrompt: string;
  dictationErrors: Readonly<Record<string, string>>;
}

const DEFAULT_NETWORK_BADGE_TEXT = '0 B sent (Local-Only)';
const DEFAULT_TOAST_DURATION_MS = 3800;

const NUMERIC_SPACE_STRIP_INTENTS: ReadonlySet<string> = new Set([
  'mobile_no',
  'pincode',
  'aadhaar_id',
]);

const AFFIRMATIVE_WORDS: ReadonlySet<string> = new Set([
  'yes',
  'yeah',
  'yep',
  'true',
  'ok',
  'okay',
  'haan',
  'han',
  'ha',
  'हाँ',
  'हां',
  'હા',
]);

const NEGATIVE_WORDS: ReadonlySet<string> = new Set([
  'no',
  'nope',
  'false',
  'nahi',
  'nahin',
  'na',
  'नहीं',
  'ना',
  'ના',
]);

const PANEL_COPY: Readonly<Record<Locale, PanelLocaleCopy>> = {
  en: {
    xrayTab: 'GIGW X-Ray',
    sahajTab: 'Sahaj Mode',
    voiceOptInLabel: 'Browser Voice (Online)',
    voiceWarningPill: 'Online Browser Speech Active',
    collapseBtn: 'Minimize',
    collapseAriaLabel: 'Minimize Sahaj-Gov drawer',
    closeBtn: 'Close',
    closeAriaLabel: 'Close Sahaj-Gov drawer',
    audioUnavailable: 'Audio unavailable on this OS',
    cascadeClearedToast: 'Dependent choices refreshed after parent selection changed.',
    emptyAstTitle: 'No interactive form fields detected',
    emptyAstHint: 'Open a page with an interactive form or switch to GIGW X-Ray to inspect page elements.',
    privacyNote: 'Local-Only RAM • Zero Storage',
    dictationNoMatch: 'Could not match spoken words to an option. Please tap a choice.',
    dictationDatePrompt: 'Please pick the date using the calendar input.',
    dictationErrors: {
      network: 'Browser speech service unreachable. Please type or tap your answer.',
      'not-allowed': 'Microphone permission denied. Please type or tap your answer.',
      'no-speech': 'No speech detected. Please try again or type your answer.',
      aborted: 'Voice input stopped.',
      'not-supported': 'Browser voice dictation is unavailable on this browser.',
    },
  },
  hi: {
    xrayTab: 'GIGW X-Ray',
    sahajTab: 'Sahaj Mode',
    voiceOptInLabel: 'Browser Voice (Online)',
    voiceWarningPill: 'Online Browser Speech Active',
    collapseBtn: 'छोटा करें',
    collapseAriaLabel: 'Sahaj-Gov पैनल छोटा करें',
    closeBtn: 'बंद करें',
    closeAriaLabel: 'Sahaj-Gov पैनल बंद करें',
    audioUnavailable: 'इस डिवाइस पर ऑडियो उपलब्ध नहीं है',
    cascadeClearedToast: 'पिछले विकल्प में बदलाव के बाद आगे के विकल्प अपडेट किए गए।',
    emptyAstTitle: 'कोई संवादात्मक फ़ॉर्म फ़ील्ड नहीं मिला',
    emptyAstHint: 'कृपया फ़ॉर्म वाले पेज पर जाएं या तत्व देखने के लिए GIGW X-Ray पर स्विच करें।',
    privacyNote: 'केवल स्थानीय RAM • कोई स्टोरेज नहीं',
    dictationNoMatch: 'बोला गया उत्तर किसी विकल्प से मेल नहीं खाया। कृपया विकल्प चुनें।',
    dictationDatePrompt: 'कृपया तारीख चुनने के लिए कैलेंडर बॉक्स का उपयोग करें।',
    dictationErrors: {
      network: 'ब्राउज़र वॉइस सेवा उपलब्ध नहीं है। कृपया टाइप करें या विकल्प चुनें।',
      'not-allowed': 'माइक्रोफ़ोन की अनुमति नहीं मिली। कृपया टाइप करें या विकल्प चुनें।',
      'no-speech': 'कोई आवाज़ नहीं सुनी गई। कृपया दोबारा कोशिश करें या टाइप करें।',
      aborted: 'आवाज़ इनपुट रोका गया।',
      'not-supported': 'इस ब्राउज़र में वॉइस डिक्टेशन उपलब्ध नहीं है।',
    },
  },
  gu: {
    xrayTab: 'GIGW X-Ray',
    sahajTab: 'Sahaj Mode',
    voiceOptInLabel: 'Browser Voice (Online)',
    voiceWarningPill: 'Online Browser Speech Active',
    collapseBtn: 'નાનું કરો',
    collapseAriaLabel: 'Sahaj-Gov પેનલ નાની કરો',
    closeBtn: 'બંધ કરો',
    closeAriaLabel: 'Sahaj-Gov પેનલ બંધ કરો',
    audioUnavailable: 'આ ઉપકરણ પર ઓડિયો ઉપલબ્ધ નથી',
    cascadeClearedToast: 'અગાઉની પસંદગી બદલાતા આગળના વિકલ્પો અપડેટ થયા છે.',
    emptyAstTitle: 'કોઈ ફોર્મ ફીલ્ડ મળ્યું નથી',
    emptyAstHint: 'કૃપા કરીને ફોર્મ ધરાવતું પેજ ખોલો અથવા તપાસવા માટે GIGW X-Ray પર જાઓ.',
    privacyNote: 'ફક્ત સ્થાનિક RAM • કોઈ સ્ટોરેજ નહીં',
    dictationNoMatch: 'બોલેલો જવાબ કોઈ વિકલ્પ સાથે મેળ ખાતો નથી. કૃપા કરીને વિકલ્પ પસંદ કરો.',
    dictationDatePrompt: 'કૃપા કરીને તારીખ પસંદ કરવા કેલેન્ડર બોક્સનો ઉપયોગ કરો.',
    dictationErrors: {
      network: 'બ્રાઉઝર વોઇસ સેવા ઉપલબ્ધ નથી. કૃપા કરીને ટાઇપ કરો અથવા વિકલ્પ પસંદ કરો.',
      'not-allowed': 'માઇક્રોફોનની પરવાનગી નથી. કૃપા કરીને ટાઇપ કરો અથવા વિકલ્પ પસંદ કરો.',
      'no-speech': 'કોઈ અવાજ સંભળાયો નથી. ફરી પ્રયાસ કરો અથવા ટાઇપ કરો.',
      aborted: 'વોઇસ ઇનપુટ બંધ થયું.',
      'not-supported': 'આ બ્રાઉઝરમાં વોઇસ ડિક્ટેશન ઉપલબ્ધ નથી.',
    },
  },
};

function setElementVisibility(el: HTMLElement, visible: boolean): void {
  el.hidden = !visible;
  // Override explicit CSS display values (e.g. flex / inline-flex) that beat the UA [hidden] rule.
  el.style.display = visible ? '' : 'none';
}

function resolveTargetDocument(report: AuditReport, ast: FormAST): Document | null {
  for (const violation of report.violations) {
    if (violation.element.ownerDocument) {
      return violation.element.ownerDocument;
    }
  }
  for (const elements of ast.elementMap.values()) {
    if (elements.length > 0 && elements[0].ownerDocument) {
      return elements[0].ownerDocument;
    }
  }
  return null;
}

function countCompletedCards(ast: FormAST): number {
  let completed = 0;
  for (const card of ast.cards) {
    if (card.completed) {
      completed += 1;
    }
  }
  return completed;
}

function findJumpCardIndex(section: SectionTab, ast: FormAST): number {
  for (const cardIndex of section.cardIndices) {
    const card = ast.cards[cardIndex];
    if (card && !card.completed) {
      return cardIndex;
    }
  }
  return section.cardIndices[0] ?? 0;
}

function formatProgressLabel(completed: number, total: number, locale: Locale): string {
  if (locale === 'hi') {
    return `${completed} / ${total} पूर्ण`;
  }
  if (locale === 'gu') {
    return `${completed} / ${total} પૂર્ણ`;
  }
  return `${completed} / ${total} completed`;
}

function formatSpeechErrorMessage(errorCode: string, locale: Locale): string {
  const copy = PANEL_COPY[locale];
  return copy.dictationErrors[errorCode] ?? copy.dictationErrors.network;
}

function normalizeSpokenMatchText(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ');
}

function resolveDictatedOptionValue(
  options: readonly OptionItem[],
  transcript: string,
): string | null {
  const needle = normalizeSpokenMatchText(transcript);
  if (needle.length === 0) {
    return null;
  }

  const selectable = options.filter((opt) => !opt.disabled && opt.value !== '');
  for (const opt of selectable) {
    const labelNorm = normalizeSpokenMatchText(opt.label);
    const valNorm = normalizeSpokenMatchText(opt.value);
    if (labelNorm === needle || valNorm === needle) {
      return opt.value;
    }
  }

  for (const opt of selectable) {
    const labelNorm = normalizeSpokenMatchText(opt.label);
    if (labelNorm.length > 0 && (needle.includes(labelNorm) || labelNorm.includes(needle))) {
      return opt.value;
    }
  }

  return null;
}

function resolveDictatedCheckboxValues(
  options: readonly OptionItem[],
  currentValue: unknown,
  transcript: string,
): string[] | null {
  const needle = normalizeSpokenMatchText(transcript);
  if (needle.length === 0) {
    return null;
  }

  const selectable = options.filter((opt) => !opt.disabled && opt.value !== '');
  const matchedValues: string[] = [];
  for (const opt of selectable) {
    const labelNorm = normalizeSpokenMatchText(opt.label);
    const valNorm = normalizeSpokenMatchText(opt.value);
    if (
      (labelNorm.length > 0 && needle.includes(labelNorm)) ||
      (valNorm.length > 0 && needle.includes(valNorm))
    ) {
      matchedValues.push(opt.value);
    }
  }

  if (matchedValues.length === 0) {
    return null;
  }

  const nextSet = new Set(Array.isArray(currentValue) ? currentValue : []);
  for (const val of matchedValues) {
    nextSet.add(val);
  }
  return [...nextSet];
}

function resolveDictatedBoolean(transcript: string): boolean | null {
  const tokens = normalizeSpokenMatchText(transcript).split(' ');
  for (const token of tokens) {
    if (AFFIRMATIVE_WORDS.has(token)) {
      return true;
    }
    if (NEGATIVE_WORDS.has(token)) {
      return false;
    }
  }
  return null;
}

function resolveDictatedDateValue(
  transcript: string,
  format: 'DD/MM/YYYY' | 'YYYY-MM-DD',
): string | null {
  const trimmed = transcript.trim();
  const isoFromDmy = dmyToIso(trimmed);
  if (isoFromDmy !== '') {
    return format === 'DD/MM/YYYY' ? trimmed : isoFromDmy;
  }
  const dmyFromIso = isoToDmy(trimmed);
  if (dmyFromIso !== '') {
    return format === 'DD/MM/YYYY' ? dmyFromIso : trimmed;
  }
  return null;
}

export class SahajPanel {
  private container: HTMLElement | null = null;
  private shadowRoot: ShadowRoot | null = null;
  private engine: SahajEngine | null = null;
  private options: SahajPanelOptions = {};
  private auditReport: AuditReport | null = null;
  private ast: FormAST | null = null;
  private cardIndexByFieldId = new Map<string, number>();
  private xrayOverlay: XRayOverlay | null = null;
  private voice: VoiceController | null = null;

  private mode: PanelMode = 'xray';
  private locale: Locale = 'en';
  private activeCardIndex = 0;
  private voiceOptIn = false;
  private networkBadgeText = DEFAULT_NETWORK_BADGE_TEXT;
  private networkBadgeExternal = false;
  private mounted = false;
  private destroyed = false;

  private networkBadgeEl: HTMLSpanElement | null = null;
  private collapseBtnEl: HTMLButtonElement | null = null;
  private closeBtnEl: HTMLButtonElement | null = null;
  private modeButtons = new Map<PanelMode, HTMLButtonElement>();
  private localeButtons = new Map<Locale, HTMLButtonElement>();
  private voiceToggleBtnEl: HTMLButtonElement | null = null;
  private voiceWarningPillEl: HTMLSpanElement | null = null;
  private sectionPillsSlotEl: HTMLElement | null = null;
  private sectionPillEntries: SectionPillEntry[] = [];
  private mainSlotEl: HTMLElement | null = null;
  private activeCardEl: HTMLElement | null = null;
  private progressTrackEl: HTMLDivElement | null = null;
  private progressFillEl: HTMLDivElement | null = null;
  private progressTextEl: HTMLSpanElement | null = null;
  private toastEl: HTMLDivElement | null = null;
  private privacyNoteEl: HTMLDivElement | null = null;
  private toastTimerId: ReturnType<typeof setTimeout> | null = null;

  public mount(
    container: HTMLElement,
    engine: SahajEngine,
    options: SahajPanelOptions = {},
  ): void {
    if (this.mounted) {
      this.destroy();
    }

    this.initMountState(container, engine, options);
    const { auditReport, ast } = this.attachEngine(engine);
    this.initControllers(container.ownerDocument, auditReport, ast);

    // Reuse existing open ShadowRoot so portal switches on the same container never throw.
    const shadow = container.shadowRoot ?? container.attachShadow({ mode: 'open' });
    shadow.textContent = '';
    this.shadowRoot = shadow;

    this.buildShellLayout(container.ownerDocument, shadow);
    this.patchHeaderState();
    this.patchSectionPills();
    this.patchStatusBar();
    this.renderMainSlot();
  }

  private initMountState(
    container: HTMLElement,
    engine: SahajEngine,
    options: SahajPanelOptions,
  ): void {
    this.destroyed = false;
    this.mounted = true;
    this.container = container;
    this.engine = engine;
    this.options = options;
    this.mode = 'xray';
    this.locale = 'en';
    this.activeCardIndex = 0;
    this.voiceOptIn = false;
    this.networkBadgeText = options.initialNetworkBadgeText ?? DEFAULT_NETWORK_BADGE_TEXT;
    this.networkBadgeExternal = false;
  }

  private attachEngine(engine: SahajEngine): { auditReport: AuditReport; ast: FormAST } {
    const auditReport = engine.getAuditReport() ?? engine.audit();
    const ast = engine.getAST() ?? engine.compile();
    this.auditReport = auditReport;
    this.ast = ast;
    this.rebuildFieldIndexMap(ast);

    engine.attach({
      onFieldValueChanged: (fieldId, newValue) => {
        this.handleLegacyFieldValueChanged(fieldId, newValue);
      },
      onOptionsMutated: (fieldId, _newOptions, clearedValue) => {
        this.handleLegacyOptionsMutated(fieldId, clearedValue);
      },
    });

    return { auditReport, ast };
  }

  private initControllers(uiDoc: Document, auditReport: AuditReport, ast: FormAST): void {
    const uiWin = uiDoc.defaultView ?? (typeof window !== 'undefined' ? window : undefined);
    this.voice = new VoiceController(uiWin);

    const targetDoc = resolveTargetDocument(auditReport, ast);
    if (targetDoc) {
      this.xrayOverlay = new XRayOverlay(targetDoc);
      this.xrayOverlay.render(auditReport.violations);
    }
  }

  public updateNetworkBadge(text: string, isExternal = false): void {
    this.networkBadgeText = text;
    this.networkBadgeExternal = isExternal;
    if (!this.networkBadgeEl) {
      return;
    }
    this.networkBadgeEl.textContent = text;
    this.networkBadgeEl.classList.toggle('sahaj-network-badge--external', isExternal);
  }

  public onHidden(): void {
    this.voice?.cancelSpeech();
    this.voice?.stopRecognition();
    if (this.activeCardEl) {
      patchCardMicState(this.activeCardEl, false, this.locale);
    }
    this.engine?.getSyncer()?.clearSpotlight();
    this.xrayOverlay?.hide();
  }

  public onShown(): void {
    if (this.destroyed) {
      return;
    }
    if (this.mode === 'xray') {
      this.xrayOverlay?.show();
      return;
    }
    const activeCard = this.ast?.cards[this.activeCardIndex];
    if (activeCard) {
      this.engine?.getSyncer()?.spotlightElement(activeCard.fieldId);
    }
  }

  public destroy(): void {
    if (!this.mounted && this.destroyed) {
      return;
    }
    this.onHidden();
    this.destroyed = true;
    this.mounted = false;
    this.clearToastTimer();

    this.xrayOverlay?.destroy();
    this.xrayOverlay = null;
    this.voice?.destroy();
    this.voice = null;

    if (this.shadowRoot) {
      this.shadowRoot.textContent = '';
      this.shadowRoot = null;
    }

    this.resetDomReferences();
    this.cardIndexByFieldId.clear();
    this.container = null;
    this.engine = null;
    this.auditReport = null;
    this.ast = null;
  }

  private resetDomReferences(): void {
    this.networkBadgeEl = null;
    this.collapseBtnEl = null;
    this.closeBtnEl = null;
    this.modeButtons.clear();
    this.localeButtons.clear();
    this.voiceToggleBtnEl = null;
    this.voiceWarningPillEl = null;
    this.sectionPillsSlotEl = null;
    this.sectionPillEntries = [];
    this.mainSlotEl = null;
    this.activeCardEl = null;
    this.progressTrackEl = null;
    this.progressFillEl = null;
    this.progressTextEl = null;
    this.toastEl = null;
    this.privacyNoteEl = null;
  }

  private rebuildFieldIndexMap(ast: FormAST): void {
    this.cardIndexByFieldId.clear();
    for (let i = 0; i < ast.cards.length; i++) {
      this.cardIndexByFieldId.set(ast.cards[i].fieldId, i);
    }
  }

  private buildShellLayout(doc: Document, shadow: ShadowRoot): void {
    const styleEl = doc.createElement('style');
    styleEl.textContent = styles;

    const shell = doc.createElement('div');
    shell.className = 'sahaj-shell';

    shell.appendChild(this.buildHeaderSlot(doc));
    shell.appendChild(this.buildSectionPillsSlot(doc));

    const mainSlot = doc.createElement('main');
    mainSlot.className = 'sahaj-main';
    mainSlot.dataset.slot = 'main-slot';
    this.mainSlotEl = mainSlot;
    shell.appendChild(mainSlot);

    shell.appendChild(this.buildStatusBarSlot(doc));

    shadow.appendChild(styleEl);
    shadow.appendChild(shell);
  }

  private buildHeaderSlot(doc: Document): HTMLElement {
    const header = doc.createElement('header');
    header.className = 'sahaj-header';
    header.dataset.slot = 'header';

    header.appendChild(this.buildHeaderTopRow(doc));
    header.appendChild(this.buildHeaderControlsRow(doc));
    header.appendChild(this.buildVoiceRow(doc));
    return header;
  }

  private buildHeaderTopRow(doc: Document): HTMLElement {
    const row = doc.createElement('div');
    row.className = 'sahaj-header-top';

    const brand = doc.createElement('div');
    brand.className = 'sahaj-brand';

    const mark = doc.createElement('span');
    mark.className = 'sahaj-brand-mark';
    mark.setAttribute('aria-hidden', 'true');
    mark.textContent = 'S';

    const title = doc.createElement('h1');
    title.className = 'sahaj-brand-title';
    title.textContent = 'Sahaj-Gov';

    brand.appendChild(mark);
    brand.appendChild(title);
    row.appendChild(brand);

    const hostControls = this.buildHostControls(doc);
    if (hostControls.childElementCount > 0) {
      row.appendChild(hostControls);
    }
    return row;
  }

  private buildHostControls(doc: Document): HTMLElement {
    const hostControls = doc.createElement('div');
    hostControls.className = 'sahaj-host-controls';

    if (this.options.showNetworkBadge) {
      const badge = doc.createElement('span');
      badge.className = 'sahaj-network-badge';
      badge.dataset.ref = 'network-badge';
      badge.setAttribute('role', 'status');
      badge.textContent = this.networkBadgeText;
      badge.classList.toggle('sahaj-network-badge--external', this.networkBadgeExternal);
      this.networkBadgeEl = badge;
      hostControls.appendChild(badge);
    }

    if (this.options.onCollapse) {
      const collapseBtn = this.createHostActionButton(doc, 'collapse-btn', () => {
        this.options.onCollapse?.();
      });
      this.collapseBtnEl = collapseBtn;
      hostControls.appendChild(collapseBtn);
    }

    if (this.options.onClose) {
      const closeBtn = this.createHostActionButton(doc, 'close-btn', () => {
        this.options.onClose?.();
      });
      this.closeBtnEl = closeBtn;
      hostControls.appendChild(closeBtn);
    }

    return hostControls;
  }

  private createHostActionButton(
    doc: Document,
    ref: string,
    onClick: () => void,
  ): HTMLButtonElement {
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'sahaj-host-btn';
    btn.dataset.ref = ref;
    btn.addEventListener('click', onClick);
    return btn;
  }

  private buildSegmentedGroup<T extends string>(
    doc: Document,
    ariaLabel: string,
    items: ReadonlyArray<{ key: T; label: string }>,
    dataAttr: 'mode' | 'locale',
    targetMap: Map<T, HTMLButtonElement>,
    onSelect: (key: T) => void,
  ): HTMLDivElement {
    const group = doc.createElement('div');
    group.className = 'sahaj-segmented';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', ariaLabel);

    for (const item of items) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'sahaj-seg-btn';
      btn.dataset[dataAttr] = item.key;
      btn.textContent = item.label;
      btn.addEventListener('click', () => {
        onSelect(item.key);
      });
      targetMap.set(item.key, btn);
      group.appendChild(btn);
    }

    return group;
  }

  private buildHeaderControlsRow(doc: Document): HTMLElement {
    const row = doc.createElement('div');
    row.className = 'sahaj-header-controls';

    const modeGroup = this.buildSegmentedGroup<PanelMode>(
      doc,
      'Workspace mode',
      [
        { key: 'xray', label: PANEL_COPY.en.xrayTab },
        { key: 'sahaj', label: PANEL_COPY.en.sahajTab },
      ],
      'mode',
      this.modeButtons,
      (mode) => this.setMode(mode),
    );

    const localeGroup = this.buildSegmentedGroup<Locale>(
      doc,
      'Language',
      [
        { key: 'en', label: 'EN' },
        { key: 'hi', label: 'हिन्दी' },
        { key: 'gu', label: 'ગુજરાતી' },
      ],
      'locale',
      this.localeButtons,
      (locale) => this.setLocale(locale),
    );

    row.appendChild(modeGroup);
    row.appendChild(localeGroup);
    return row;
  }

  private buildVoiceRow(doc: Document): HTMLElement {
    const row = doc.createElement('div');
    row.className = 'sahaj-voice-row';

    const toggleBtn = doc.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'sahaj-voice-toggle';
    toggleBtn.dataset.ref = 'voice-optin-btn';
    toggleBtn.textContent = PANEL_COPY.en.voiceOptInLabel;
    toggleBtn.addEventListener('click', () => {
      this.toggleVoiceOptIn();
    });
    this.voiceToggleBtnEl = toggleBtn;

    const warningPill = doc.createElement('span');
    warningPill.className = 'sahaj-voice-warning';
    warningPill.dataset.ref = 'voice-warning-pill';
    warningPill.setAttribute('role', 'status');
    warningPill.textContent = PANEL_COPY.en.voiceWarningPill;
    setElementVisibility(warningPill, false);
    this.voiceWarningPillEl = warningPill;

    row.appendChild(toggleBtn);
    row.appendChild(warningPill);
    return row;
  }

  private buildSectionPillsSlot(doc: Document): HTMLElement {
    const strip = doc.createElement('nav');
    strip.className = 'sahaj-section-pills';
    strip.dataset.slot = 'section-pills';
    strip.setAttribute('aria-label', 'Form sections');
    this.sectionPillsSlotEl = strip;
    this.sectionPillEntries = [];

    if (!this.ast) {
      return strip;
    }

    for (const section of this.ast.sections) {
      const pill = doc.createElement('button');
      pill.type = 'button';
      pill.className = 'sahaj-section-pill';
      pill.dataset.ref = 'section-pill';
      pill.dataset.sectionId = section.sectionId;

      const titleSpan = doc.createElement('span');
      titleSpan.textContent = section.title;

      const countSpan = doc.createElement('span');
      countSpan.className = 'sahaj-section-count';
      countSpan.dataset.ref = 'section-count';

      pill.appendChild(titleSpan);
      pill.appendChild(countSpan);
      pill.addEventListener('click', () => {
        if (!this.ast) {
          return;
        }
        this.navigateToCard(findJumpCardIndex(section, this.ast));
      });

      this.sectionPillEntries.push({ section, btnEl: pill, countEl: countSpan });
      strip.appendChild(pill);
    }

    return strip;
  }

  private buildStatusBarSlot(doc: Document): HTMLElement {
    const statusBar = doc.createElement('footer');
    statusBar.className = 'sahaj-status-bar';
    statusBar.dataset.slot = 'status-bar';

    const progressRow = doc.createElement('div');
    progressRow.className = 'sahaj-progress-row';

    const track = doc.createElement('div');
    track.className = 'sahaj-progress-track';
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-label', 'Form completion progress');
    this.progressTrackEl = track;

    const fill = doc.createElement('div');
    fill.className = 'sahaj-progress-fill';
    fill.dataset.ref = 'progress-fill';
    this.progressFillEl = fill;
    track.appendChild(fill);

    const progressText = doc.createElement('span');
    progressText.className = 'sahaj-progress-text';
    progressText.dataset.ref = 'progress-text';
    this.progressTextEl = progressText;

    progressRow.appendChild(track);
    progressRow.appendChild(progressText);

    const toast = doc.createElement('div');
    toast.className = 'sahaj-toast';
    toast.dataset.ref = 'status-toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    setElementVisibility(toast, false);
    this.toastEl = toast;

    const privacyNote = doc.createElement('div');
    privacyNote.className = 'sahaj-privacy-note';
    privacyNote.dataset.ref = 'privacy-note';
    this.privacyNoteEl = privacyNote;

    statusBar.appendChild(progressRow);
    statusBar.appendChild(toast);
    statusBar.appendChild(privacyNote);
    return statusBar;
  }

  private patchHeaderState(): void {
    const copy = PANEL_COPY[this.locale];

    for (const [modeKey, btn] of this.modeButtons.entries()) {
      const isActive = modeKey === this.mode;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    }

    for (const [localeKey, btn] of this.localeButtons.entries()) {
      const isActive = localeKey === this.locale;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    }

    if (this.voiceToggleBtnEl) {
      this.voiceToggleBtnEl.setAttribute('aria-pressed', this.voiceOptIn ? 'true' : 'false');
    }
    if (this.voiceWarningPillEl) {
      setElementVisibility(this.voiceWarningPillEl, this.voiceOptIn);
    }

    if (this.collapseBtnEl) {
      this.collapseBtnEl.textContent = copy.collapseBtn;
      this.collapseBtnEl.setAttribute('aria-label', copy.collapseAriaLabel);
    }
    if (this.closeBtnEl) {
      this.closeBtnEl.textContent = copy.closeBtn;
      this.closeBtnEl.setAttribute('aria-label', copy.closeAriaLabel);
    }
  }

  private patchSectionPills(): void {
    if (!this.sectionPillsSlotEl || !this.ast) {
      return;
    }

    const shouldShowStrip = this.mode === 'sahaj' && this.sectionPillEntries.length > 0;
    setElementVisibility(this.sectionPillsSlotEl, shouldShowStrip);

    const activeSectionId = this.ast.cards[this.activeCardIndex]?.sectionId ?? null;
    for (const entry of this.sectionPillEntries) {
      const wasActive = entry.btnEl.classList.contains('is-active');
      const isActive = this.mode === 'sahaj' && entry.section.sectionId === activeSectionId;
      const isComplete =
        entry.section.totalCount > 0 && entry.section.completedCount === entry.section.totalCount;

      entry.btnEl.classList.toggle('is-active', isActive);
      entry.btnEl.classList.toggle('is-complete', isComplete);
      entry.btnEl.setAttribute('aria-current', isActive ? 'step' : 'false');
      entry.countEl.textContent = `${entry.section.completedCount}/${entry.section.totalCount}`;

      if (isActive && !wasActive && typeof entry.btnEl.scrollIntoView === 'function') {
        try {
          entry.btnEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        } catch {
          // Guarded against mock DOMs where scrollIntoView options are unsupported.
        }
      }
    }
  }

  private patchStatusBar(): void {
    const ast = this.ast;
    const total = ast ? ast.cards.length : 0;
    const completed = ast ? countCompletedCards(ast) : 0;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;

    if (this.progressTrackEl) {
      this.progressTrackEl.setAttribute('aria-valuemax', String(total));
      this.progressTrackEl.setAttribute('aria-valuenow', String(completed));
    }
    if (this.progressFillEl) {
      this.progressFillEl.style.width = `${pct}%`;
    }
    if (this.progressTextEl) {
      this.progressTextEl.textContent = formatProgressLabel(completed, total, this.locale);
    }
    if (this.privacyNoteEl) {
      this.privacyNoteEl.textContent = PANEL_COPY[this.locale].privacyNote;
    }
  }

  private renderMainSlot(): void {
    if (!this.mainSlotEl || !this.container) {
      return;
    }

    const doc = this.container.ownerDocument;
    this.mainSlotEl.textContent = '';
    this.activeCardEl = null;

    if (this.mode === 'xray') {
      if (this.auditReport) {
        const auditView = renderAuditPanel(
          this.auditReport,
          {
            locale: this.locale,
            onFocusViolation: (el: Element) => {
              this.xrayOverlay?.focusElement(el);
            },
          },
          doc,
        );
        this.mainSlotEl.appendChild(auditView);
      }
      return;
    }

    this.renderActiveCard(doc);
  }

  private renderActiveCard(doc: Document): void {
    if (!this.mainSlotEl || !this.ast) {
      return;
    }

    if (this.ast.cards.length === 0) {
      this.mainSlotEl.appendChild(this.renderEmptyAstNotice(doc));
      return;
    }

    if (this.activeCardIndex < 0 || this.activeCardIndex >= this.ast.cards.length) {
      this.activeCardIndex = 0;
    }

    const card = this.ast.cards[this.activeCardIndex];
    const cardEl = renderCardShell(
      card,
      {
        locale: this.locale,
        cardIndex: this.activeCardIndex,
        totalCards: this.ast.cards.length,
        voiceOptIn: this.voiceOptIn,
        isRecognizing: this.voice?.isRecognizing() ?? false,
        onValueChange: (value) => {
          this.handleCardValueInput(card, value);
        },
        onPrev: () => {
          this.navigateToCard(this.activeCardIndex - 1);
        },
        onNext: () => {
          this.navigateToCard(this.activeCardIndex + 1);
        },
        onSpeak: () => {
          this.handleSpeakActiveCard(card);
        },
        onDictate: () => {
          this.handleDictateActiveCard(card);
        },
        onSpotlightField: (fieldId) => {
          this.engine?.getSyncer()?.spotlightElement(fieldId);
        },
        onGoPrevious:
          this.activeCardIndex > 0
            ? () => {
                this.navigateToCard(this.activeCardIndex - 1);
              }
            : undefined,
      },
      doc,
    );

    this.activeCardEl = cardEl;
    this.mainSlotEl.appendChild(cardEl);
  }

  private renderEmptyAstNotice(doc: Document): HTMLElement {
    const copy = PANEL_COPY[this.locale];
    const box = doc.createElement('div');
    box.className = 'sahaj-card';

    const title = doc.createElement('h2');
    title.className = 'sahaj-card-question';
    title.textContent = copy.emptyAstTitle;

    const hint = doc.createElement('p');
    hint.className = 'sahaj-card-hint';
    hint.textContent = copy.emptyAstHint;

    box.appendChild(title);
    box.appendChild(hint);
    return box;
  }

  private setMode(nextMode: PanelMode): void {
    if (this.destroyed || this.mode === nextMode) {
      return;
    }

    this.voice?.cancelSpeech();
    this.voice?.stopRecognition();
    this.engine?.getSyncer()?.clearSpotlight();
    this.mode = nextMode;

    if (nextMode === 'xray') {
      this.xrayOverlay?.show();
    } else {
      this.xrayOverlay?.hide();
    }

    this.patchHeaderState();
    this.patchSectionPills();
    this.renderMainSlot();

    if (nextMode === 'sahaj' && this.ast && this.ast.cards.length > 0) {
      const activeCard = this.ast.cards[this.activeCardIndex];
      if (activeCard) {
        this.engine?.getSyncer()?.spotlightElement(activeCard.fieldId);
      }
    }
  }

  private setLocale(nextLocale: Locale): void {
    if (this.destroyed || this.locale === nextLocale) {
      return;
    }

    this.voice?.cancelSpeech();
    this.voice?.stopRecognition();
    this.locale = nextLocale;

    this.patchHeaderState();
    this.patchStatusBar();
    this.renderMainSlot();
  }

  private toggleVoiceOptIn(): void {
    if (this.destroyed) {
      return;
    }
    this.voiceOptIn = !this.voiceOptIn;
    if (!this.voiceOptIn) {
      this.voice?.stopRecognition();
    }

    this.patchHeaderState();
    if (this.mode === 'sahaj' && this.activeCardEl && this.ast) {
      const activeCard = this.ast.cards[this.activeCardIndex];
      if (activeCard) {
        patchCardVoiceVisibility(
          this.activeCardEl,
          activeCard,
          this.voiceOptIn,
          this.locale,
          this.voice?.isRecognizing() ?? false,
        );
      }
    }
  }

  private navigateToCard(nextIndex: number): void {
    if (this.destroyed || !this.ast) {
      return;
    }
    if (nextIndex < 0 || nextIndex >= this.ast.cards.length) {
      return;
    }

    this.voice?.cancelSpeech();
    this.voice?.stopRecognition();
    this.engine?.getSyncer()?.clearSpotlight();

    this.activeCardIndex = nextIndex;
    this.renderMainSlot();
    this.patchSectionPills();
    this.patchStatusBar();

    const targetCard = this.ast.cards[this.activeCardIndex];
    if (targetCard) {
      this.engine?.getSyncer()?.spotlightElement(targetCard.fieldId);
    }
  }

  private handleCardValueInput(card: CardNode, nextValue: string | string[] | boolean): void {
    if (this.destroyed || !this.ast || card.isSecurityHandoff) {
      return;
    }

    const validation = validateCardValue(card, nextValue);
    card.error = validation.valid ? null : (validation.messages ?? null);

    // Always live-sync even invalid or cleared inputs so legacy state and completion counts stay exact.
    this.engine?.getSyncer()?.injectValue(card.fieldId, nextValue);

    const activeCard = this.ast.cards[this.activeCardIndex];
    if (this.mode === 'sahaj' && this.activeCardEl && activeCard?.fieldId === card.fieldId) {
      patchCardError(
        this.activeCardEl,
        validation.valid ? null : (validation.messages?.[this.locale] ?? null),
      );
      patchCardNavigationState(
        this.activeCardEl,
        card,
        this.activeCardIndex,
        this.ast.cards.length,
      );
    }

    this.patchSectionPills();
    this.patchStatusBar();
  }

  private handleLegacyFieldValueChanged(
    fieldId: string,
    newValue: string | string[] | boolean,
  ): void {
    if (this.destroyed || !this.ast) {
      return;
    }

    const cardIndex = this.cardIndexByFieldId.get(fieldId);
    if (cardIndex === undefined) {
      return;
    }
    const card = this.ast.cards[cardIndex];
    if (!card) {
      return;
    }

    if (!card.isSecurityHandoff) {
      const validation = validateCardValue(card, newValue);
      card.error = validation.valid ? null : (validation.messages ?? null);
    }

    if (this.mode === 'sahaj' && this.activeCardEl && this.activeCardIndex === cardIndex) {
      patchCardValueFromLegacy(this.activeCardEl, card, newValue, this.locale);
      patchCardError(this.activeCardEl, card.error?.[this.locale] ?? null);
      patchCardNavigationState(
        this.activeCardEl,
        card,
        this.activeCardIndex,
        this.ast.cards.length,
      );
    }

    this.patchSectionPills();
    this.patchStatusBar();
  }

  private handleLegacyOptionsMutated(fieldId: string, clearedValue: boolean): void {
    if (this.destroyed || !this.ast) {
      return;
    }

    const cardIndex = this.cardIndexByFieldId.get(fieldId);
    if (clearedValue && cardIndex !== undefined) {
      const mutatedCard = this.ast.cards[cardIndex];
      if (mutatedCard) {
        mutatedCard.error = null;
      }
    }

    this.patchSectionPills();
    this.patchStatusBar();

    if (this.mode === 'sahaj' && this.activeCardIndex === cardIndex) {
      this.renderMainSlot();
    }

    if (clearedValue) {
      this.showToast(PANEL_COPY[this.locale].cascadeClearedToast, true);
    }
  }

  private handleSpeakActiveCard(card: CardNode): void {
    if (this.destroyed || !this.voice) {
      return;
    }
    const spokenText = card.question[this.locale] || card.rawLabel;
    this.voice.speak(spokenText, this.locale, () => {
      if (this.destroyed || this.mode !== 'sahaj' || !this.activeCardEl) {
        return;
      }
      const message = PANEL_COPY[this.locale].audioUnavailable;
      flashQuestionHighlight(this.activeCardEl, message, 1200);
      this.showToast(message, true);
    });
  }

  private handleDictateActiveCard(card: CardNode): void {
    if (
      this.destroyed ||
      !this.voiceOptIn ||
      card.isSecurityHandoff ||
      !this.voice ||
      !this.activeCardEl
    ) {
      return;
    }

    if (this.voice.isRecognizing()) {
      this.voice.stopRecognition();
      patchCardMicState(this.activeCardEl, false, this.locale);
      return;
    }

    patchCardMicState(this.activeCardEl, true, this.locale);

    this.voice.startRecognition(
      this.locale,
      (transcript) => {
        if (this.destroyed || this.mode !== 'sahaj' || !this.ast) {
          return;
        }
        if (this.ast.cards[this.activeCardIndex]?.fieldId !== card.fieldId) {
          return;
        }
        this.applyDictatedTranscript(card, transcript);
      },
      (errorCode) => {
        if (this.destroyed) {
          return;
        }
        if (this.activeCardEl) {
          patchCardMicState(this.activeCardEl, false, this.locale);
        }
        this.showToast(formatSpeechErrorMessage(errorCode, this.locale), true);
      },
      () => {
        if (this.destroyed) {
          return;
        }
        if (this.activeCardEl) {
          patchCardMicState(this.activeCardEl, false, this.locale);
        }
      },
    );
  }

  private resolveDictatedCardValue(
    card: CardNode,
    transcript: string,
  ): { value: string | string[] | boolean | null; toastMessage?: string } {
    const copy = PANEL_COPY[this.locale];

    if (card.controlKind === 'select' || card.controlKind === 'radio') {
      const matched = resolveDictatedOptionValue(card.options, transcript);
      return matched !== null
        ? { value: matched }
        : { value: null, toastMessage: copy.dictationNoMatch };
    }
    if (card.controlKind === 'checkbox_group') {
      const matched = resolveDictatedCheckboxValues(card.options, card.value, transcript);
      return matched !== null
        ? { value: matched }
        : { value: null, toastMessage: copy.dictationNoMatch };
    }
    if (card.controlKind === 'checkbox') {
      const matched = resolveDictatedBoolean(transcript);
      return matched !== null
        ? { value: matched }
        : { value: null, toastMessage: copy.dictationNoMatch };
    }
    if (card.controlKind === 'date') {
      const matched = resolveDictatedDateValue(
        transcript,
        card.constraints.outputDateFormat ?? 'YYYY-MM-DD',
      );
      return matched !== null
        ? { value: matched }
        : { value: null, toastMessage: copy.dictationDatePrompt };
    }

    const shouldStripSpaces =
      card.controlKind === 'number' ||
      (card.intentId !== null && NUMERIC_SPACE_STRIP_INTENTS.has(card.intentId));
    return { value: shouldStripSpaces ? transcript.replace(/\s+/g, '') : transcript.trim() };
  }

  private applyDictatedTranscript(card: CardNode, transcript: string): void {
    const resolved = this.resolveDictatedCardValue(card, transcript);
    if (resolved.value === null) {
      if (resolved.toastMessage) {
        this.showToast(resolved.toastMessage, true);
      }
      return;
    }

    this.handleCardValueInput(card, resolved.value);
    if (this.activeCardEl) {
      patchCardValueFromLegacy(this.activeCardEl, card, resolved.value, this.locale);
    }
  }

  private showToast(
    message: string,
    isWarning = false,
    durationMs = DEFAULT_TOAST_DURATION_MS,
  ): void {
    if (this.destroyed || !this.toastEl) {
      return;
    }
    this.clearToastTimer();
    this.toastEl.textContent = message;
    this.toastEl.classList.toggle('sahaj-toast--warn', isWarning);
    setElementVisibility(this.toastEl, true);

    this.toastTimerId = globalThis.setTimeout(() => {
      this.toastTimerId = null;
      if (this.toastEl) {
        setElementVisibility(this.toastEl, false);
      }
    }, durationMs);
  }

  private clearToastTimer(): void {
    if (this.toastTimerId !== null) {
      globalThis.clearTimeout(this.toastTimerId);
      this.toastTimerId = null;
    }
  }
}
