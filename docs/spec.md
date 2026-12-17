# Sahaj-Gov — Technical Specification (v1.4 - Final Lock)

> **Project Identity:** **Sahaj-Gov** — A zero-backend, deterministic **client-side accessibility compiler** for India's legacy e-governance portals (ASP.NET WebForms, JSP, PHP).
> **Delivery Target:** Single-day production build for live expo booth + Manifest V3 Chrome/Chromium extension proof.
> **Execution Model:** Blind dual-LLM workflow. The **Test-Writing LLM** authors all tests strictly under `tests/` from this specification alone. The **Developer LLM** implements `src/`, `public/`, `index.html`, and build configs, **MUST NOT** modify any file in `tests/`, and runs `npm test` to verify 100% pass.

---

## 1. Architectural Invariants & Scope Boundaries

### 1.1 Tech Stack (Strict)
* **Language:** TypeScript (`strict: true`, ES2022 target).
* **Type Declarations:** Include `src/vite-env.d.ts` with `/// <reference types="vite/client" />` (required for Vite `?inline` CSS imports under `strict: true`) and install `@types/chrome` (or provide minimal ambient declarations in `src/extension/chrome.d.ts`) so `tsc --noEmit` and Vite builds exit cleanly.
* **Frameworks:** **NONE.** 100% Vanilla TypeScript + Vite. No React, Vue, Svelte, Tailwind runtime, or external UI component libraries.
* **CSS Isolation:** All Sahaj-Gov UI (Workbench right pane, MV3 Extension drawer, and X-Ray overlay) MUST render inside **Shadow DOM** roots using Vite `?inline` CSS imports so legacy portal stylesheets cannot break Sahaj-Gov and Sahaj-Gov CSS cannot mutate legacy layout geometry.
* **Fonts:** Strictly zero external CDN links (no `fonts.googleapis.com`). Use local font stacks (`"Noto Sans Gujarati", "Noto Sans Devanagari", "Noto Sans", system-ui, sans-serif`) with optional relative local `@font-face` files under `public/fonts/`.

### 1.2 Dual-Mode Delivery Architecture
Both modes execute the **exact same** `src/core/` compiler engine and `src/ui/` Shadow DOM card/X-Ray renderer:

1. **Expo Split-Screen Workbench (`dist/workbench/`):**
   * Left pane: Sandboxed **same-origin** `<iframe>` hosting two locally served legacy portal clones (`public/portals/gujarat-income.html` and `public/portals/gujarat-712.html`).
   * Right pane: Sahaj-Gov Shadow DOM shell (Mode switcher: *GIGW X-Ray* / *Sahaj Mode*, Language selector: `en` / `hi` / `gu`, Section Jump Pills, 1-Field-per-Card stack, Zero-Network Status Badge, Browser Voice Opt-In toggle).
   * Switching between portals MUST call `engine.destroy()` on the previous instance before attaching to the newly loaded `iframe.contentDocument`.
2. **Manifest V3 Extension (`dist/extension/`):**
   * `manifest_version: 3`.
   * **Action Declaration (Mandatory):** `"action": {}` with **NO** `default_popup` (required so `chrome.action.onClicked` fires in MV3).
   * **Permissions (Strict Least Privilege):** `["activeTab", "scripting"]` ONLY. **Forbidden:** `<all_urls>`, `host_permissions`, `storage`, `cookies`, `tabs`, `webRequest`.
   * Background service worker declared as `"background": { "service_worker": "background.js", "type": "module" }`. It listens to `chrome.action.onClicked` and executes `chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] })`.
   * **Two-Pass MV3 Build (`npm run build:ext`):** Because Rollup disallows `format: 'iife'` on multi-entry code-splitting builds, run two sequential Vite configs into `dist/extension/`:
     1. `vite.ext.content.config.ts`: single entry `src/extension/content.ts` → `dist/extension/content.js` (`format: 'iife'`, `inlineDynamicImports: true`, `build.emptyOutDir: true`, `publicDir: false`).
     2. `vite.ext.bg.config.ts`: single entry `src/extension/background.ts` → `dist/extension/background.js` (`format: 'es'`, `build.emptyOutDir: false`, `publicDir: false`), plus a lightweight `closeBundle` plugin (or post-build copy command in `build:ext`) that copies **ONLY** `public/manifest.json` → `dist/extension/manifest.json` (never `public/portals/`).
   * **Idempotent Re-Click Toggle (`src/extension/content.ts`):** Store a toggle callback on `(window as unknown as Record<symbol, unknown>)[Symbol.for('sahaj.gov.toggle')]`. On first execution, mount the collapsible `420px`-wide right-hand **Shadow DOM slide-over drawer** (`position: fixed; top: 0; right: 0; height: 100vh; width: 420px; z-index: 2147483647`) with a minimize/expand pill and X-Ray toggle. On subsequent icon clicks (when `executeScript` re-runs `content.js`), detect the existing symbol, invoke the toggle function to show/hide the drawer, and return immediately without mounting a second Shadow DOM root or duplicating listeners.

### 1.3 Network, Privacy & Voice Policy (Zero-Network Default)
* **Default State (Strict 0 Bytes Outbound):** After initial page/bundle load, auditing, compiling, translating, audio guidance (`SpeechSynthesis`), and syncing MUST send **0 bytes** over external networks.
* **Zero Persistence:** The Form AST, audit results, and citizen inputs live strictly in volatile RAM and vanish on tab close, portal switch, or `destroy()`.
* **Audio Guidance (`SpeechSynthesis`):**
  * Local browser `window.speechSynthesis` only.
  * Voice selection priority: exact locale (`gu-IN` / `hi-IN` / `en-IN`) → language prefix (`gu` / `hi` / `en`) → default local voice.
  * **Missing-Voice Fallback:** If `speechSynthesis` is unsupported or no voice matches the target language, do NOT throw or stall; display a subtle inline `"Audio unavailable on this OS"` indicator and briefly highlight the question text.
  * Navigating cards, changing languages, or calling `destroy()` MUST immediately invoke `window.speechSynthesis.cancel()`.
* **Voice Input (`SpeechRecognition`) — Explicit Opt-In Only:**
  * **OFF by default.** Never instantiate `SpeechRecognition` / `webkitSpeechRecognition` unless the user explicitly flips the **"Browser Voice (Online)"** opt-in toggle.
  * When toggled ON, display a clear privacy warning pill: `"Online Browser Speech Active"`.
  * **Security Handoff Lockout:** The voice dictation button MUST be disabled/hidden on any card where `isSecurityHandoff === true` (never dictate OTPs or CAPTCHAs to a cloud speech API).
  * Handle `network`, `not-allowed`, `no-speech`, and `aborted` errors silently with a non-blocking toast; never block manual input or pictorial tiles.
* **Zero-Network Proof Badge (Workbench Header):**
  * Uses a `PerformanceObserver` (`entryTypes: ['resource']`) counting external network requests initiated after Workbench boot.
  * **Protocol & Same-Origin Filter:** Parse each entry's URL via `new URL(entry.name, window.location.href)` and count ONLY entries where `(url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== window.location.origin`. This prevents `data:`, `blob:`, and same-origin portal iframe loads (`gujarat-income.html`, `gujarat-712.html`) from triggering false positives. Otherwise display `"0 B sent"`.

### 1.4 Hard Cut List (DO NOT BUILD)
* No backend server, REST API, GraphQL, or database.
* No user accounts, login, session persistence, or telemetry.
* No LLM calls, Bhashini API calls, or cloud translation stubs.
* No PDF/image OCR scanning.
* No cross-origin iframe scraping of live `.gov.in` websites inside the Workbench.
* No conversational chatbot UI.
* No multi-page navigation or separate receipt pages on form submit for v1 (use inline confirmation banners inside the clone DOM).

---

## 2. Repository Structure & Module Boundaries

The Developer LLM MUST adhere to this exact directory and export layout so the Test-Writing LLM's imports resolve cleanly:

```text
sahaj-gov/
├── index.html                        # Workbench entry
├── package.json                      # Scripts: dev, build, build:ext, test
├── tsconfig.json
├── vite.config.ts                    # Workbench build -> dist/workbench
├── vite.ext.content.config.ts        # MV3 content.js IIFE build (emptyOutDir: true, publicDir: false)
├── vite.ext.bg.config.ts             # MV3 background.js ESM build (emptyOutDir: false, publicDir: false, copy manifest.json only)
├── public/
│   ├── manifest.json                 # MV3 manifest (includes "action": {})
│   └── portals/
│       ├── gujarat-income.html       # Clone 1: 25+ field Income/Domicile portal
│       └── gujarat-712.html          # Clone 2: AnyROR 7/12 cascading lookup
├── src/
│   ├── vite-env.d.ts                 # /// <reference types="vite/client" />
│   ├── core/                         # PURE COMPILER ENGINE (Zero clone IDs, zero network, zero storage)
│   │   ├── index.ts                  # Barrel exports + SahajEngine controller class
│   │   ├── types.ts                  # All shared TypeScript interfaces & types
│   │   ├── env.ts                    # DomEnv abstraction (rect/style hooks for jsdom testability)
│   │   ├── visibility.ts             # Strict visibility & actionable control predicates
│   │   ├── contrast.ts               # WCAG 2.1 luminance, color parsing & ancestor background walk
│   │   ├── auditor.ts                # Module A: GIGW 3.0 & WCAG Friction Auditor + Scorer
│   │   ├── extractor.ts              # Module B.1-B.2: DOM harvesting, grouping & 3-tier label cascade
│   │   ├── security.ts               # Structural-first CAPTCHA / OTP / Consent classifier
│   │   ├── registry.ts               # Canonical Civic Intent Registry (EN/HI/GU + inline SVG cues)
│   │   ├── classifier.ts             # Stop-word filtered, specificity-weighted intent matcher
│   │   ├── compiler.ts               # Module B.3-B.4: Canonical Form AST & Card validation
│   │   └── syncer.ts                 # Module C: Bi-directional DOM syncer + MutationObserver cascade
│   ├── ui/                           # Shared Shadow DOM UI (Workbench right pane + MV3 drawer)
│   │   ├── styles.css                # DBIM-inspired high-contrast styles (imported via ?inline)
│   │   ├── xray-overlay.ts           # Fixed viewport Shadow DOM overlay + rAF scroll sync
│   │   ├── card-shell.ts             # Language bar, section jump pills, 1-card view, validation, voice
│   │   └── audit-panel.ts            # Friction score gauge & violation breakdown list
│   ├── workbench/
│   │   └── main.ts                   # Split-screen Workbench bootstrap & portal switcher
│   └── extension/
│       ├── chrome.d.ts               # Minimal ambient MV3 types (if @types/chrome not installed)
│       ├── background.ts             # MV3 action click -> executeScript injector
│       └── content.ts                # Idempotent Shadow DOM 420px drawer toggle
└── tests/                            # OWNED EXCLUSIVELY BY TEST-WRITING LLM (READ-ONLY FOR DEV LLM)
    ├── helpers/
    │   └── mock-env.ts               # Shared jsdom DomEnv factory
    ├── unit/
    ├── integration/
    └── purity.test.ts
```

---

## 3. Core Data Contracts (`src/core/types.ts`, `src/core/env.ts`, `src/core/index.ts`)

All `src/core/` functions MUST accept an optional `env?: DomEnv` parameter so browser execution defaults to `createBrowserDomEnv(doc.defaultView ?? window)` while Vitest/`jsdom` tests inject deterministic layout geometry and computed styles.

```ts
// src/core/env.ts
export interface RectLike {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface StyleLike {
  display: string;
  visibility: string;
  opacity: string;
  color: string;
  backgroundColor: string;
  fontSize: string;
  fontWeight: string;
}

export interface DomEnv {
  getRect(el: Element): RectLike;
  getStyle(el: Element): StyleLike;
  getViewport(): { width: number; height: number };
}

export function createBrowserDomEnv(win: Window): DomEnv;
```

```ts
// src/core/types.ts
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
  element: Element;               // Live DOM reference (not CSS selector)
  message: string;
  metric?: string;                // e.g. "2.4:1", "18x18px", "depth=2", "27 fields"
}

export interface AuditReport {
  frictionScore: number;          // Integer 0..100 (0..45 HIGH_FRICTION, 46..74 MODERATE_FRICTION, 75..100 ACCESSIBLE)
  rating: 'HIGH_FRICTION' | 'MODERATE_FRICTION' | 'ACCESSIBLE';
  totalInteractiveFields: number; // Strictly equals extractFields(doc, env).length (grouped fields)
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
  minLength?: number;             // Undefined unless attribute exists and parsed int >= 0
  maxLength?: number;             // Undefined unless attribute exists and parsed int >= 0
  pattern?: string;
  min?: string;
  max?: string;
  outputDateFormat?: 'DD/MM/YYYY' | 'YYYY-MM-DD';
}

export interface ExtractedField {
  fieldId: string;                     // Stable per-compile ID (e.g. "f_0", "f_1")
  elements: HTMLElement[];             // 1 element for input/select/textarea; N elements for radio/checkbox_group
  tagType: RawControlKind;             // ALWAYS raw control kind; NEVER 'security_handoff'
  sectionTitle: string;                // Derived from <fieldset><legend>, header row, heading, or "General Details"
  rawLabel: string;                    // Cleaned extracted text
  labelTier: LabelTier;
  attributeTokens: string[];           // Tokenized id/name/placeholder words
  options: OptionItem[];               // Populated for select, radio, checkbox_group
  constraints: FieldConstraints;
  value: string | string[] | boolean;  // Current live value read from DOM
  securityKind?: SecurityKind;         // Left undefined by extractFields(); resolved by classifySecurityControl()
}

export interface CivicIntentEntry {
  intentId: string;
  keywords: string[];                  // Lowercase matching phrases/tokens
  expectedControl?: ControlKind[];
  maxLengthHint?: number;
  validationRegex?: string;
  questions: Record<Locale, string>;
  hints: Record<Locale, string>;
  svgCueId?: string;                   // Key into inline SVG document cue map
  recommendedWidget?: 'date_picker' | 'tile_grid' | 'numeric_keypad' | 'text' | 'yes_no';
}

export interface CardNode {
  cardId: string;                      // 1-to-1 with fieldId in 1-field-per-card mode
  fieldId: string;
  sectionId: string;
  sectionTitle: string;
  intentId: string | null;             // null when confidence < 0.6 or Security Handoff
  confidence: number;                  // 0.0 .. 1.0
  isGeneric: boolean;                  // true when intentId === null && !isSecurityHandoff
  isSecurityHandoff: boolean;
  securityKind?: SecurityKind;
  controlKind: ControlKind;
  rawLabel: string;
  question: Record<Locale, string>;    // If isGeneric === true, ALL locales equal rawLabel (NO token stitching)
  hint?: Record<Locale, string>;
  svgCueMarkup?: string;               // Crisp inline <svg> string when matched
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
  formId: string;                      // doc.querySelector('form')?.id || 'sahaj-form-0'
  cards: CardNode[];
  sections: SectionTab[];
  elementMap: Map<string, HTMLElement[]>; // fieldId -> live DOM node(s)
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
```

```ts
// src/core/index.ts
export * from './types';
export * from './env';
export * from './visibility';
export * from './contrast';
export * from './auditor';
export * from './extractor';
export * from './security';
export * from './registry';
export * from './classifier';
export * from './compiler';
export * from './syncer';

export class SahajEngine {
  constructor(doc: Document, env?: DomEnv);
  audit(): AuditReport;
  compile(): FormAST;
  /** Lazily calls compile() if ast is null; destroys any prior DomSyncer before creating & attaching a new one. */
  attach(callbacks?: SyncCallbacks): DomSyncer;
  getAuditReport(): AuditReport | null;
  getAST(): FormAST | null;
  getSyncer(): DomSyncer | null;
  destroy(): void;
}
```

---

## 4. Detailed Module Specifications & Algorithms

### 4.1 Strict Visibility & Actionable Control Predicates (`src/core/visibility.ts`)
Exports:
* `isElementVisible(el: Element, env?: DomEnv): boolean`
* `isActionableControl(el: Element, env?: DomEnv): boolean`

**Clean Predicate Separation:**
1. **`isElementVisible(el, env)` (Pure visibility check — used by Auditor and Extractor):**
   Returns `false` if ANY of the following hold:
   * `el` is an `<input>` with `type === 'hidden'`.
   * `el` or any ancestor has attribute `hidden`, `aria-hidden="true"`, or tag name in `['HEAD', 'TITLE', 'META', 'LINK', 'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'OPTION', 'OPTGROUP', 'DATALIST']`.
   * `env.getStyle(node)` on `el` or any ancestor has `display === 'none'`, `visibility === 'hidden'`, or `parseFloat(opacity) === 0`.
   * `env.getRect(el)` has `width <= 0` or `height <= 0`.
2. **`isActionableControl(el, env)` (Form-data control check — used by Extractor and Orphaned-Input checks):**
   Returns `true` ONLY IF:
   * `isElementVisible(el, env)` is `true`, AND
   * `el` is `<select>`, `<textarea>`, OR `<input>` whose lowercased `type` is NOT in `['hidden', 'submit', 'button', 'reset', 'image', 'file']`, AND
   * `el` does NOT have `disabled` or `readonly` (neither property nor attribute).
   * *v1 Scope Boundary:* Disabled controls are excluded from `FormAST`. Demo clones MUST keep cascading `<select>` elements enabled at all times (initialized with a single placeholder `<option value="">`).

---

### 4.2 Module A: GIGW 3.0 & WCAG Friction Auditor (`src/core/auditor.ts` & `src/core/contrast.ts`)

Exports:
* `RgbaColor`: `{ r: number; g: number; b: number; a: number }`
* `parseCssColor(raw: string): RgbaColor | null`
* `compositeOver(fg: RgbaColor, bg: { r: number; g: number; b: number }): { r: number; g: number; b: number }`
* `computeContrastRatio(fg: { r: number; g: number; b: number }, bg: { r: number; g: number; b: number }): number`
* `resolveEffectiveBackground(el: Element, env?: DomEnv): { r: number; g: number; b: number }`
* `auditDocument(doc: Document, env?: DomEnv): AuditReport`

**DOM Scope:** `auditDocument(doc, env)` MUST scope all queries to `doc.body` (never `doc.head`). If `!doc.body`, return an empty `ACCESSIBLE` report with `frictionScore: 100`.

#### Color Parsing & WCAG 2.1 Contrast Math (`src/core/contrast.ts`)
1. **`parseCssColor(raw)`:** MUST accurately parse:
   * `transparent` → `{ r: 0, g: 0, b: 0, a: 0 }`.
   * Hex: `#RGB`, `#RGBA`, `#RRGGBB`, `#RRGGBBAA` (case-insensitive).
   * Functional: `rgb(r, g, b)`, `rgba(r, g, b, a)`, and CSS Color 4 space syntax `rgb(r g b / a)`.
   * Basic CSS named colors (case-insensitive): `black`, `white`, `red`, `green`, `blue`, `gray`, `grey`, `silver`, `yellow`, `navy`, `maroon`, `purple`, `teal`, `orange`.
2. **Ancestor Opaque Background Walk (`resolveEffectiveBackground`):**
   * Walk from `el` up through `parentElement` to `document.documentElement`.
   * Collect translucent layers (`a > 0` and `a < 1`) until encountering an opaque ancestor (`a === 1`) or exhausting ancestors (base defaults to `#FFFFFF` = `rgb(255, 255, 255)`).
   * Alpha-composite collected layers bottom-up over the base. **Never** treat `rgba(0, 0, 0, 0)` or `transparent` as black.
3. **Foreground Alpha-Compositing:** Before calculating luminance, composite parsed foreground `color` over the resolved opaque background via `compositeOver(fg, bg)`.
4. **Relative Luminance & Ratio:**
   * Normalize each 8-bit channel `s = c / 255`; linearize `s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)`.
   * `L = 0.2126 * R + 0.7152 * G + 0.0722 * B`.
   * `ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)`.
5. **Font Size & Weight Parsing:**
   * Parse `fontWeight`: `'bold'` → `700`, `'bolder'` → `700`, `'normal'` → `400`, `'lighter'` → `300`, otherwise `parseInt(fontWeight, 10) || 400`.
   * Large text threshold: `fontSizePx >= 24`, OR (`fontSizePx >= 18.66` AND `numericWeight >= 700`).
   * Flag `CONTRAST_FAILURE` when `ratio < 4.5` for normal text, or `ratio < 3.0` for large text.

#### Seven Verifiable GIGW 3.0 / WCAG Heuristics (`src/core/auditor.ts`)
Helper `hasDirectNonWhitespaceText(el)`: returns `true` only if `el` has at least one direct child `Node.TEXT_NODE` whose `textContent.trim().length > 0`.

| Violation Type | Severity | Exact Detection Rule |
|---|---|---|
| `ORPHANED_INPUT` | `critical` | Any element in `doc.body` passing `isActionableControl(el, env)` that lacks ALL of: (a) `<label for="id">` matching its non-empty `id`, (b) wrapping `<label>`, (c) non-empty trimmed `aria-label`, AND (d) valid `aria-labelledby` (at least one whitespace-separated ID in `aria-labelledby` resolves via `doc.getElementById(id)` to an element with non-empty trimmed `textContent`). |
| `MICRO_TOUCH_TARGET` | `major` | Any element in `doc.body` passing `isElementVisible(el, env)` matching `input, select, textarea, button, a[href]` (excluding `input[type="hidden"]`) whose `env.getRect(el)` has `width < 44` or `height < 44`. |
| `TABLE_LAYOUT_SOUP` | `major` | Flag each visible `<table>` in `doc.body` **once** if it contains at least 1 element passing `isActionableControl` AND either: (a) it is nested inside another ancestor `<table>` (nesting depth at least 2), OR (b) it contains at least 3 actionable controls while lacking `role="presentation"` and lacking any `<th>` descendant. |
| `CONTRAST_FAILURE` | `major` | Any visible element in `doc.body` matching `label, td, th, span, p, font, button, a, div, legend, h1, h2, h3, h4` that passes `hasDirectNonWhitespaceText(el)` and fails WCAG 2.1 AA contrast. |
| `TAB_ORDER_TRAP` | `critical` | Any visible element in `doc.body` with parsed integer `tabindex > 0`, OR any visible `<div>`, `<span>`, or `<img>` carrying an `onclick` attribute or `role="button"` without a `tabindex` attribute with integer value `>= 0`. |
| `BUREAUCRATIC_JARGON` | `minor` | Any visible element in `doc.body` matching the UI text-element allowlist `label, td, th, span, p, font, button, a, div, legend, h1, h2, h3, h4, li, dt, dd` that passes `hasDirectNonWhitespaceText(el)` and whose direct text matches the bureaucratic jargon lexicon (case-insensitive): word-boundary phrases `khata no`, `domicile`, `affidavit`, `tehsil`, `taluka`, `mamlatdar`, `caste validity`, `c/o`, `s/o`, `d/o`, `w/o`, `survey no`, `hissa`, `barcode`, `creamy layer`, `8a`, `khasra`, `mouje`, `ror`, `parishisht`, plus date-guarded `(?<![\d/])7\/12(?![\d/])` (so dates like `"7/12/2025"` do NOT false-positive). Deduplicated once per element (never double-counts ancestor wrappers and never scans `<title>` or `<option>`). |
| `COGNITIVE_OVERLOAD` | `critical` | Compute `totalInteractiveFields = extractFields(doc, env).length` (grouped fields). Trigger **once** on the primary `<form>` inside `doc.body` (or `doc.body`) when `totalInteractiveFields >= 20`. |

#### Deterministic Citizen Friction Score Formula (0–100)
`100` = frictionless, `0` = unusable. Deduct capped penalties per category:
* `ORPHANED_INPUT`: `-5` each (cap `-25`)
* `MICRO_TOUCH_TARGET`: `-2` each (cap `-20`)
* `TABLE_LAYOUT_SOUP`: `-4` each (cap `-15`)
* `CONTRAST_FAILURE`: `-3` each (cap `-15`)
* `TAB_ORDER_TRAP`: `-5` each (cap `-10`)
* `BUREAUCRATIC_JARGON`: `-2` each (cap `-8`)
* `COGNITIVE_OVERLOAD`: `-7` if triggered (cap `-7`)
* `frictionScore = Math.max(0, Math.min(100, Math.round(100 - totalDeductions)))`
* **Rating Bands (Strict Single Source of Truth):**
  * `0..45` → `'HIGH_FRICTION'`
  * `46..74` → `'MODERATE_FRICTION'`
  * `75..100` → `'ACCESSIBLE'`

---

### 4.3 Module B: Deterministic Extractor, Security Classifier & Compiler

#### B.1 DOM Harvesting, Grouping & 3-Tier Label Cascade (`src/core/extractor.ts`)
Exports:
* `tokenizeAttribute(raw: string): string[]`
* `resolveLabel(el: HTMLElement, doc: Document, env?: DomEnv): { text: string; tier: LabelTier; hasRequiredMarker?: boolean }`
* `extractFields(doc: Document, env?: DomEnv): ExtractedField[]`

**DOM Scope:** `extractFields(doc, env)` MUST scope traversal to `doc.body` (returning `[]` if `!doc.body`).

**Rules:**
1. **Control Kind Mapping (`tagType: RawControlKind`):**
   * `<select>` → `'select'`
   * `<textarea>` → `'textarea'`
   * `<input type="number">` → `'number'`
   * `<input type="date">` → `'date'`
   * `<input type="radio">` → `'radio'`
   * `<input type="checkbox">` → `'checkbox'` (or `'checkbox_group'` when 2+ visible checkboxes share a non-empty `name`)
   * All text-like `<input>` types (`text`, `email`, `tel`, `url`, `search`, `password`, or omitted/unknown `type`) → `'text'`.
   * **Strict Purity Rule:** `extractFields()` MUST preserve the raw control `tagType` and MUST NEVER set `tagType` to `'security_handoff'` (and leaves `securityKind` `undefined`). Only `compileFormAST()` invokes `classifySecurityControl()` and promotes `card.controlKind` to `'security_handoff'`.
2. **Constraint Extraction (`FieldConstraints`):**
   * `required`: `true` if `el.required`, `aria-required="true"`, or `hasRequiredMarker === true` (`*` in resolved label).
   * `minLength` / `maxLength`: **DOM `-1` Trap Guard** — ONLY populate when `el.hasAttribute('minlength')` / `el.hasAttribute('maxlength')` AND the parsed integer is `>= 0`. Otherwise leave `undefined` (NEVER copy `el.maxLength === -1`).
   * `pattern`, `min`, `max`: copy from corresponding HTML attributes only when present and non-empty.
3. **Harvesting & Grouping:**
   * Walk `doc.body` in document order for elements passing `isActionableControl(el, env)`.
   * **Radio Groups:** Group visible `input[type="radio"]` sharing the same non-empty `name` into **one** `ExtractedField` (`tagType: 'radio'`), preserving each individual radio's label (via `resolveLabel(radio, doc, env)`) as its `OptionItem.label`.
   * **Checkbox Groups:** Group visible `input[type="checkbox"]` sharing the same non-empty `name` (when count is at least 2) into **one** `ExtractedField` (`tagType: 'checkbox_group'`), preserving each individual checkbox's label as its `OptionItem.label`. A standalone checkbox stays `tagType: 'checkbox'`.
   * **Group-Level `rawLabel` Resolution (for `radio` and `checkbox_group` ONLY):**
     1. Nearest enclosing `<fieldset>`'s `<legend>` text (`tier: 1`).
     2. Nearest enclosing `[role="radiogroup"]` or `[role="group"]` `aria-labelledby` or `aria-label` (`tier: 1`).
     3. If the group's first input is inside a `<td>`, the immediately preceding sibling `<td>` in the same `<tr>` (`tier: 2`).
     4. Nearest preceding non-option leaf text element within the same container (`tier: 2`).
     5. Tier 3 attribute tokenization of the shared `name` attribute (`tier: 3`).
   * **Section Resolution (`sectionTitle`):** Nearest enclosing `<fieldset>` with `<legend>`, else nearest preceding table header row (`<tr class*="header|sec|title">` or `<td colspan>` with `colspan >= 2` containing heading/bold text), else nearest preceding `<h1>`–`<h4>`, else `"General Details"`.
4. **Individual Control Label Resolution Cascade (`resolveLabel` — strictly in order):**
   * **Tier 1 (Explicit Semantics):**
     1. `aria-labelledby` (join trimmed text of all referenced IDs resolving via `doc.getElementById`).
     2. `aria-label` (non-empty trimmed).
     3. `<label for="...">` matching `el.id` (iterate `doc.querySelectorAll('label[for]')` comparing `lbl.htmlFor === el.id` so ASP.NET IDs containing `$` or `:` never throw selector syntax errors).
     4. Enclosing `<label>` (extract text excluding any nested `<select>` / `<option>` / `<textarea>` text).
   * **Tier 2 (Spatial / Structural Proximity):**
     * *For `radio` and `checkbox` inputs (where legacy HTML places text AFTER the control):*
       1. Immediately **following** non-empty sibling text nodes and inline elements (`<span>`, `<font>`, `<b>`, `<strong>`, `<label>`) within the same parent up to the next block/control sibling (`<input>`, `<br>`, `<div>`, `<td>`).
       2. If inside a `<td>` and nothing followed inside that cell, check the immediately **following** sibling `<td>` in the same `<tr>` (ONLY if that `<td>` contains zero actionable controls and has non-empty text).
       3. If still not found and inside a `<td>`, check the immediately **preceding** sibling `<td>` in the same `<tr>`.
       4. Geometric fallback (`env.getRect`) checks nearest candidate directly to the **right** (`candRect.top < elRect.bottom` AND `candRect.bottom > elRect.top` AND `candRect.left >= elRect.right - 8` AND `candRect.left - elRect.right <= 250`) before falling back to left/above.
     * *For all other inputs (`text`, `number`, `date`, `select`, `textarea`):*
       1. If inside a `<td>`, inspect the immediately preceding sibling `<td>` in the same `<tr>`.
       2. Immediately preceding non-empty text node or inline sibling (`<span>`, `<font>`, `<b>`, `<strong>`) within the same parent element.
       3. **Geometric Fallback (`env.getRect`):** Scan visible non-control leaf/direct-text candidate elements in `doc.body` (`label, span, td, th, p, b, strong, font, dt`, or `div` passing `hasDirectNonWhitespaceText` with zero descendant `input, select, textarea, button`).
          * Prefer nearest candidate directly to the **left** in the same vertical band: `candRect.top < elRect.bottom` AND `candRect.bottom > elRect.top` AND `candRect.right <= elRect.left + 8` AND `elRect.left - candRect.right <= 250`.
          * Else prefer nearest candidate directly **above** with horizontal overlap: `candRect.left < elRect.right` AND `candRect.right > elRect.left` AND `candRect.bottom <= elRect.top + 8` AND `elRect.top - candRect.bottom <= 60`.
   * **Tier 3 (Two-Phase Attribute Tokenization — Last Resort):**
     * Inspect `name`, `id`, and `placeholder`.
     * **Phase 1 (Delimiter Split & Container Strip — BEFORE camelCase split):** Split raw string on `_`, `-`, `$`, and whitespace. Filter out whole framework container segments matching `/^(ctl\d+|contentplaceholder\d*|main|form\d*)$/i` (so `ContentPlaceHolder1` is stripped cleanly before camelCase splitting).
     * **Phase 2 (CamelCase Split, Hungarian Strip & Expansion):** Split each remaining segment on camelCase boundaries (`([a-z])([A-Z])` and `([A-Z]+)([A-Z][a-z])`). Filter out leading/standalone Hungarian noise tokens matching `/^(txt|ddl|cmb|chk|rdo|btn|lbl|hdn|fld|inp|sel)$/i`. Expand standard civic abbreviations: `nm` → `Name`, `dob` → `Date of Birth`, `dt` → `Date`, `no` → `Number`, `mob` → `Mobile`, `addr` → `Address`, `pin` → `Pincode`, `dist` → `District`, `tal` → `Taluka`, `vil` → `Village`, `inc` → `Income`, `app` → `Applicant`, `fth` → `Father`, `mth` → `Mother`, `cat` → `Category`, `occ` → `Occupation`.
   * **Cleanup & Required Marker Seam:** Detect if raw label text contains `*` (`hasRequiredMarker = true`), then strip decorative `*` and trailing `:` and collapse whitespace before returning `{ text, tier, hasRequiredMarker }`.

#### B.2 Structural-First Security Handoff Classifier (`src/core/security.ts`)
Export: `classifySecurityControl(field: ExtractedField, doc: Document, env?: DomEnv): SecurityKind | undefined`.

**Explicit Negative Guards (Checked FIRST — NEVER classify as Security Handoff):**
* Combined lowercase text (`rawLabel + ' ' + attributeTokens.join(' ')`) matches:
  `/\b(security\s*deposit|social\s*security|security\s*guard|verification\s*officer|confirm\s*(email|mobile|phone|account))\b/i`
* Plain `text`/`number` inputs for citizen ID numbers (e.g., `aadhaar number`, `ration card number`) MUST NOT trigger `LEGAL_CONSENT`, `OTP`, or `CAPTCHA`.

**Positive Detection Rules:**
1. **`CAPTCHA`** (applies ONLY when `field.tagType` is `'text'` or `'number'`):
   Let `captchaMediaSelector` match any `<canvas>` or `<img>` whose `id`, `className`, `alt`, or `src` matches `/captcha|seccode|verify.?img|chkcode|security.?code/i`.
   * *Structural (Scoped to prevent flat-`<form>` blast radius):* `el` (`field.elements[0]`) satisfies ANY of:
     1. Enclosed in a `<tr>` that contains at most **2** actionable controls AND contains a matching `<canvas>`/`<img>`.
     2. Immediate `el.parentElement` is NOT `<form>` and NOT `<body>`, contains **only 1** actionable control (`el` itself), AND contains a matching `<canvas>`/`<img>`.
     3. A **preceding** sibling within sibling index distance `<= 2` contains a matching `<canvas>`/`<img>` (either directly or inside a wrapper sibling) with **NO intervening actionable control** between that sibling and `el`; **OR** a **following** sibling within sibling index distance `<= 2` contains a matching `<canvas>`/`<img>` (either directly or inside a wrapper sibling) with **NO intervening actionable control** between `el` and that sibling **AND** no actionable `text`/`number` input follows that media sibling within sibling index distance `<= 2`.
   * **OR** *Lexical:* `rawLabel` matches `/\b(captcha|security\s*code|verification\s*code|enter\s*(the\s*)?(characters|code|text)\s*(shown|above|below))\b/i`.
2. **`OTP`** (applies ONLY when `field.tagType` is `'text'` or `'number'`):
   * Combined text matches `/\b(otp|one[\s-]?time[\s-]?pass(word|code)?)\b/i` AND (`constraints.maxLength === undefined` OR `constraints.maxLength <= 8`).
3. **`LEGAL_CONSENT`** (applies ONLY when `field.tagType` is `'checkbox'`):
   * Associated label/cell text contains at least `15` words, **OR** matches `/\b(hereby\s*declare|solemnly|undertake|e[\s-]?kyc|aadhaar\s*consent|legal\s*declaration|self[\s-]?declaration|true\s*to\s*the\s*best\s*of\s*my\s*knowledge)\b/i`.

#### B.3 Canonical Civic Intent Registry & Confidence Matcher (`src/core/registry.ts`, `src/core/classifier.ts`)
Exports:
* `CIVIC_INTENT_REGISTRY: readonly CivicIntentEntry[]`
* `SVG_DOCUMENT_CUES: Record<string, string>` (crisp inline `<svg xmlns="http://www.w3.org/2000/svg">` graphics showing where to locate Ration Card BarCode No., Aadhaar outline with redacted `XXXX XXXX XXXX` placeholder, Electricity Bill consumer no., and Land 7/12 Survey/Khata No.)
* `matchCivicIntent(field: ExtractedField): { intent: CivicIntentEntry | null; confidence: number }`

**Minimum Required Canonical Intents (22 intents, all with complete `en`, `hi`, `gu` questions and hints):**
1. `applicant_name` (Full Name — specific phrases ONLY: `["applicant name", "full name", "candidate name", "beneficiary name", "citizen name"]`; **DO NOT** include bare `"name"` in `keywords`)
2. `father_husband_name` (Father's / Husband's Name — e.g. `["father name", "husband name", "father husband name", "guardian name", "s/o", "d/o", "w/o"]`)
3. `mother_name` (Mother's Name)
4. `gender` (Gender)
5. `date_of_birth` (Date of Birth)
6. `mobile_no` (10-digit Mobile Number — `^[6-9]\d{9}$`)
7. `email_address` (Email Address — `^[^\s@]+@[^\s@]+\.[^\s@]+$`)
8. `aadhaar_id` (12-digit Aadhaar Number — `^\d{12}$`, inline SVG cue)
9. `ration_card_no` (Ration Card / BarCode Number — inline SVG cue)
10. `district_select` (District)
11. `taluka_select` (Taluka / Tehsil)
12. `village_select` (Village / Town / Mouje)
13. `pincode` (6-digit PIN Code — `^\d{6}$`)
14. `street_address` (House No. / Street / Locality)
15. `annual_income` (Annual Family Income in INR)
16. `occupation` (Occupation / Profession)
17. `caste_category` (Category: General / SC / ST / SEBC)
18. `family_members_count` (Total Family Members)
19. `survey_block_no` (Survey / Block Number — inline SVG cue)
20. `khata_no` (Khata Number — inline SVG cue)
21. `bpl_status` (BPL Card Holder status)
22. `certificate_purpose` (Purpose of Certificate)

**Deterministic Confidence Scoring & Specificity Rules (`matchCivicIntent`):**
* **Stop-Words (deduplicated, excluded from token overlap numerator and denominator):**
  `{'enter', 'select', 'choose', 'please', 'your', 'the', 'of', 'in', 'for', 'and', 'or', 'no', 'num', 'number', 'code', 'id', 'card', 'details', 'detail', 'info', 'information', 'field', 'input', 'type'}`
* **Text Normalization (`normalizeText`):**
  1. Lowercase string.
  2. Strip English possessives FIRST: `.replace(/['’]s\b/g, '')` (so `"Father's Name"` → `"father name"`).
  3. Replace `/` with a space **except** inside protected civic idioms `(?<=\b[sdwc])\/(?=o\b)` (`s/o`, `d/o`, `w/o`, `c/o`) and `(?<=\b7)\/(?=12\b)` (`7/12`) — so `"Father/Husband Name"` → `"father husband name"` and `"Survey/Block No"` → `"survey block no"`, while `"s/o"` and `"7/12"` remain intact.
  4. Replace all remaining non-alphanumeric punctuation (except preserved `/` in protected idioms) with spaces and collapse whitespace.
* **Independent Channel Scoring (Prevents Attribute-Token Dilution):**
  * Compute `scoreText(normalizedText, intent)` independently for:
    * `labelResult = scoreText(normalizeText(field.rawLabel), intent)`
    * `attrResult = scoreText(normalizeText(field.attributeTokens.join(' ')), intent)`
  * Winning channel `baseScore = Math.max(labelResult.score, attrResult.score * 0.9)`.
  * Inside `scoreText(text, intent)`:
    1. **Exact Bare `"name"` Special Case (ONLY for `applicant_name`):** If the entire stop-word-stripped `text` equals `"name"`, return `score = 0.80, matchedWords = 1` (prevents `"Company Name"` or `"Bank Name"` from ever matching `applicant_name`).
    2. **Whole-Phrase Boundary Match:** For each `kw` in `intent.keywords`, test word-boundary match against `text`. Score = `0.80 + Math.min(0.15, wordCount(kw) * 0.05)` (so 2-word `"father name"` = `0.90` strictly beats 1-word phrases). Keep best match.
    3. **Stop-Word Filtered Token Overlap (when no phrase matched):** Strip stop-words from `text` tokens and `kw` tokens. If either meaningful set is empty, score `0`. Otherwise `score = (matchedMeaningfulCount / Math.max(queryMeaningful.length, kwMeaningful.length)) * 0.75`.
* **Constraint Bonus (ONLY applied when `baseScore > 0`):**
  * `+0.05` if `expectedControl` includes `field.tagType`.
  * `+0.05` if `maxLengthHint !== undefined && maxLengthHint === field.constraints.maxLength`.
* Cap final `confidence` at `1.0`.
* **Tie-Breaking:** Highest `confidence` → longest matched phrase word count → earliest registry order.
* **Threshold = `0.60`:**
  * `confidence >= 0.60` → Hydrate vernacular `question` (`en`/`hi`/`gu`), `hint`, `svgCueMarkup`, and `intentId`.
  * `confidence < 0.60` → **Graceful Generic Card** (`intentId: null`, `isGeneric: true`). `question.en = question.hi = question.gu = field.rawLabel || 'Portal Input'`. **STRICTLY NO word-by-word token-stitched translation.**

#### B.4 AST Compiler & Validation (`src/core/compiler.ts`)
Exports:
* `isValueEmpty(value: string | string[] | boolean): boolean`
* `isCardCompleted(card: CardNode, value?: string | string[] | boolean): boolean`
* `recomputeSectionProgress(ast: FormAST): void`
* `compileFormAST(doc: Document, env?: DomEnv): FormAST`
* `validateCardValue(card: CardNode, value: string | string[] | boolean): ValidationResult`

**Compilation Rules:**
* **`formId` Resolution:** `doc.querySelector('form')?.id || 'sahaj-form-0'`.
* **1-Field-per-Card Mode:** Each `ExtractedField` compiles to exactly **one** `CardNode` preserving DOM order.
* **Section Grouping (`SectionTab[]`):** Merge cards by exact `sectionTitle` in **first-seen order**, preserving each card's index in `cardIndices`. Every card index `0 .. cards.length - 1` MUST appear in exactly one `SectionTab`.
* **Security Handoff Promotion:** Call `classifySecurityControl(field, doc, env)`. If a `SecurityKind` is returned, compile with `isSecurityHandoff: true`, `isGeneric: false`, `controlKind: 'security_handoff'`, `securityKind`, and `intentId: null`.
* **Date Card Promotion & `outputDateFormat` (non-security fields):**
  * Native `<input type="date">` → `controlKind: 'date'`, `constraints.outputDateFormat = 'YYYY-MM-DD'`.
  * `<input type="text">` matched to `date_of_birth` OR whose placeholder/label contains `DD/MM/YYYY` or `DD-MM-YYYY` → promoted to `controlKind: 'date'`, `constraints.outputDateFormat = 'DD/MM/YYYY'`.
* **Intent Validation Pattern Copy:** When an intent matches with `validationRegex` and the HTML element did not define a `pattern`, copy `intent.validationRegex` into `card.constraints.pattern`.
* **Completion Semantics (`isValueEmpty` & `isCardCompleted`):**
  * `isValueEmpty(value)`: returns `true` if `(typeof value === 'string' && value.trim() === '')` OR `(Array.isArray(value) && value.length === 0)` OR `(typeof value === 'boolean' && value === false)`.
  * `isCardCompleted(card, val = card.value)`: returns `!isValueEmpty(val) && (card.isSecurityHandoff || validateCardValue(card, val).valid)`.
  * `compileFormAST` computes initial `card.completed` via `isCardCompleted(card)` and calls `recomputeSectionProgress(ast)`.

**Validation Rules (`validateCardValue`):**
1. **Empty Check:**
   * If `isValueEmpty(value) && card.constraints.required` → return `{ valid: false, errorCode: 'REQUIRED', messages }`.
   * If `isValueEmpty(value) && !card.constraints.required` → immediately return `{ valid: true }`.
2. **Date Validation (`card.controlKind === 'date'`):**
   * Require strict fixed-width format matching `card.constraints.outputDateFormat ?? 'YYYY-MM-DD'`:
     * `'DD/MM/YYYY'` → `/^(\d{2})\/(\d{2})\/(\d{4})$/`
     * `'YYYY-MM-DD'` → `/^(\d{4})-(\d{2})-(\d{2})$/`
   * Verify real Gregorian calendar date timezone-safely using `const d = new Date(Date.UTC(year, month - 1, day))` and asserting `d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day` (rejects `31/02/2025`, `29/02/2025`, `13/13/2025`; accepts `29/02/2024`). Return `{ valid: false, errorCode: 'INVALID_DATE', messages }` on failure.
3. **Option Validation (`select`, `radio`, `checkbox_group`):**
   * Allowed set = `card.options.filter(o => !o.disabled && o.value !== '').map(o => o.value)`.
   * For `select`/`radio`: string value must exist in allowed set.
   * For `checkbox_group`: every string in `value[]` must exist in allowed set.
   * Return `{ valid: false, errorCode: 'INVALID_OPTION', messages }` on failure.
4. **Numeric Validation (`card.controlKind === 'number'`):**
   * Trim string value; if `!Number.isFinite(Number(trimmed))` → return `{ valid: false, errorCode: 'PATTERN_MISMATCH', messages }`.
   * If `constraints.min` is defined and finite numeric and `Number(trimmed) < Number(constraints.min)` → return `{ valid: false, errorCode: 'OUT_OF_RANGE', messages }`.
   * If `constraints.max` is defined and finite numeric and `Number(trimmed) > Number(constraints.max)` → return `{ valid: false, errorCode: 'OUT_OF_RANGE', messages }`.
5. **Length & Pattern Validation (strings):**
   * For `aadhaar_id` and `mobile_no`, strip internal spaces before checking `minLength`, `maxLength`, and `pattern`.
   * Check `minLength` (`!== undefined && str.length < minLength`) → `'MIN_LENGTH'`.
   * Check `maxLength` (`!== undefined && str.length > maxLength`) → `'MAX_LENGTH'`.
   * **Anchored HTML5 Pattern Matching:** Compile `card.constraints.pattern` (falling back to `CIVIC_INTENT_REGISTRY` regex for `card.intentId`) wrapped as `new RegExp(\`^(?:${pattern})$\`)` inside a `try/catch` (malformed portal regexes MUST NOT throw). Return `'PATTERN_MISMATCH'` on mismatch.
6. All error responses MUST return non-empty localized `messages` for `'en'`, `'hi'`, and `'gu'`.

---

### 4.4 Module C: Live Bi-Directional Syncer & Cascade Observer (`src/core/syncer.ts`)

Exports:
```ts
export interface SyncCallbacks {
  onFieldValueChanged?: (fieldId: string, newValue: string | string[] | boolean) => void;
  onOptionsMutated?: (
    fieldId: string,
    newOptions: OptionItem[],
    clearedValue: boolean
  ) => void;
}

export class DomSyncer {
  constructor(
    doc: Document,
    ast: FormAST,
    callbacks?: SyncCallbacks,
    options?: { debounceMs?: number } // default: 150
  );
  attach(): void; // Idempotent: calling multiple times never duplicates listeners or observers
  injectValue(fieldId: string, value: string | string[] | boolean): boolean;
  spotlightElement(fieldId: string, opts?: { scroll?: boolean; pulseMs?: number }): void;
  destroy(): void;
}
```

**Mandatory Mechanics:**
1. **Element Lookup (`WeakMap<HTMLElement, string>`) & Direct Listener Attachment:**
   * Map **every** element in `ast.elementMap.get(fieldId)` (including all individual radios and checkboxes in a group) to its `fieldId`.
   * Attach `input` and `change` listeners **directly to each tracked element** in `ast.elementMap` (rather than bubble-only listeners on `doc`) so non-bubbling synthetic events like `input.dispatchEvent(new Event('input'))` are reliably captured.
2. **Idempotent `attach()` & Re-Entrancy Lock (`isSyncing`):**
   * `attach()` MUST be idempotent (no-op if already attached).
   * `injectValue()` MUST set `this.isSyncing = true` inside a `try { ... } finally { this.isSyncing = false; }` block.
   * Element `input`/`change` listeners MUST immediately return if `this.isSyncing === true` (zero infinite loops).
3. **Native Prototype Setter & Event Dispatch (`injectValue`):**
   * **Security Immutability:** Return `false` without touching the DOM if target card has `isSecurityHandoff === true` or `fieldId` is unknown.
   * For `<input>` / `<textarea>` / `<select>`: invoke the native value setter from the element's **owning window** (`el.ownerDocument.defaultView?.HTMLInputElement.prototype` etc.) for cross-frame `iframe` compatibility.
   * For `radio`: set `radio.checked = (radio.value === String(value))` on each member; dispatch events on the newly checked radio (or first radio if cleared).
   * For `checkbox`: set `cb.checked = Boolean(value)`.
   * For `checkbox_group`: expect `string[]`; set `cb.checked = valueArr.includes(cb.value)` on every member and dispatch events on changed members (or the first member).
   * Always dispatch `{ bubbles: true, cancelable: true }` events in order: `input` → `change` → `blur`.
   * Update `card.value = value`, `card.completed = isCardCompleted(card, value)`, call `recomputeSectionProgress(ast)`, and return `true`.
4. **Legacy → Card Readback & Duplicate-Fire Suppression (Including Security Handoff Progress):**
   * When a user edits any tracked control directly on the legacy page (including typing into a `CAPTCHA`/`OTP` box or checking a `LEGAL_CONSENT` checkbox), read the live value (`string` for text/select/radio, `boolean` for standalone checkbox / `LEGAL_CONSENT`, `string[]` of checked values for `checkbox_group`).
   * **Value-Equality Deduplication:** Compare `newValue` against `card.value` (strict `===` for primitives; same length and ordered element-wise equality for `string[]`). If unchanged (e.g., `input` immediately followed by `change` for the same value), **do NOT re-fire `callbacks.onFieldValueChanged`**.
   * When changed: update `card.value = newValue`, `card.completed = isCardCompleted(card, newValue)`, call `recomputeSectionProgress(ast)`, and invoke `callbacks.onFieldValueChanged(fieldId, newValue)`.
5. **Visible Live Spotlight (`spotlightElement`):**
   * Guarded `scrollIntoView({ behavior: 'smooth', block: 'center' })` (safe in `jsdom` where `scrollIntoView` may be undefined).
   * Flash animated highlight halo for `pulseMs` (default `1200ms`); for Security Handoff cards, keep spotlight persistent until cleared or navigating away.
6. **Cascading `<select>` `MutationObserver` (Batched `Set<string>` + 150ms Debounce):**
   * Observe every `<select>` element in `ast.elementMap` with `{ childList: true, subtree: true }`.
   * Record mutated `fieldId`s into a `Set<string>` (`pendingSelectIds`) and schedule a single debounce timer (`debounceMs`, default `150ms`) so simultaneous mutations to `Taluka` and `Village` NEVER drop each other.
   * When the timer flushes, snapshot and clear `pendingSelectIds`, then iterate in AST order:
     * Re-read current `OptionItem[]` from the `<select>`.
     * Update `card.options = newOptions`.
     * Check whether the previous non-empty `card.value` still exists among enabled non-empty options:
       * **Stale value detected:** Set `card.value = ''`, `card.completed = false`, call `recomputeSectionProgress(ast)`, and under `isSyncing = true` reset `select.value = ''` via the native setter **AND dispatch a synthetic `new Event('change', { bubbles: true, cancelable: true })`** so downstream portal cascade listeners (e.g., `Taluka → Village`) fire cleanly! Then call `callbacks.onOptionsMutated(fieldId, newOptions, true)`.
       * **No stale value (was empty or still valid):** Call `callbacks.onOptionsMutated(fieldId, newOptions, false)` so the UI refreshes its tile options immediately.
7. **Clean Teardown (`destroy()`):** Disconnect all `MutationObserver`s, cancel pending debounce/spotlight timers, and remove all attached element event listeners so zero callbacks fire afterward.

---

### 4.5 Fixed Viewport X-Ray Overlay (`src/ui/xray-overlay.ts`)
* Mount inside target `doc.body` as `<div data-sahaj-xray-host="true">` with a **Shadow DOM** root.
* Inside Shadow DOM: fixed full-viewport container (`position: fixed; inset: 0; pointer-events: none; z-index: 2147483646; overflow: hidden`).
* Draw color-coded bounding boxes (`critical` = `#DC2626` red, `major` = `#D97706` amber, `minor` = `#2563EB` blue) with compact top-left pill labels (`ORPHAN`, `18×18px`, `2.1:1`, `JARGON`).
* Attach `scroll` (`{ capture: true, passive: true }`) and `resize` listeners scheduling a single throttled `requestAnimationFrame` geometry sync pass.
* Hide boxes completely outside viewport bounds.
* `destroy()` MUST cancel pending `rAF`, remove all listeners, and remove `[data-sahaj-xray-host]`.

---

## 5. Target Demo Portal Clones (`public/portals/`)

Both clones MUST be 100% self-contained single HTML files with inline CSS/JS, **zero external links/fonts/images**, and authentic legacy Indian e-governance friction.

### 5.1 Clone 1: `public/portals/gujarat-income.html` (Gujarat Income & Domicile Certificate)
* **Authentic Legacy Friction (must trigger all 7 GIGW categories and score `<= 45`):**
  * Validly nested grey `<table><tr><td><table>...</table></td></tr></table>` layout (`depth >= 2`), classic `#E8EFF7` / `#F2F2F2` backgrounds with low-contrast `#888888` / `#999999` 11px text (`contrast < 4.5:1`).
  * **25–28 cramped visible inputs** across 4 header rows (*Applicant Personal Details*, *Residential Address*, *Ration Card & Family Income*, *Verification & Declaration*) triggering `COGNITIVE_OVERLOAD`.
  * ASP.NET-style IDs (`ctl00_ContentPlaceHolder1_txtAppNm`, `ctl00_ContentPlaceHolder1_txtFthNm`, `ctl00_ContentPlaceHolder1_ddlDist`, etc.) with `<label>` omitted on most inputs (plain text in preceding `<td>` with `<font color="red">*</font>`).
  * Micro controls (`< 44×44px`), positive `tabindex="5"` traps, and clickable `<div onclick="...">` help trigger without `tabindex`.
  * Bureaucratic jargon (`Ration Card BarCode No.`, `Taluka`, `Mamlatdar Office`, `C/O`, `Domicile Affidavit`, `Creamy Layer`, `Khata No.`).
  * Live simulated async cascade (`setTimeout(..., 80)`): `District` (`Vadodara`, `Ahmedabad`, `Surat`) repopulates enabled `Taluka` (`Waghodia`, `Vadodara Rural`, `Savli`, `Padra`, `Karjan`, etc.), which repopulates enabled `Village`. All cascading `<select>` controls remain **enabled** with an initial `<option value="">-- Select --</option>`.
  * Inline `<canvas>` CAPTCHA (5 random alphanumeric characters drawn offline) + adjacent text input + 20-word Legal Declaration checkbox + Native Submit button.
  * **Submit Behavior (v1):** `event.preventDefault()`; validates required fields + CAPTCHA + declaration checkbox; renders an inline green confirmation banner inside the portal DOM without navigating or reloading.

### 5.2 Clone 2: `public/portals/gujarat-712.html` (AnyROR 7/12 Land Record Lookup)
* Rigid blue/grey nested table layout, 11px low-contrast text, missing `<label for>`, micro controls.
* 4-level enabled async cascading dropdowns (`setTimeout(..., 80)`):
  1. **District** (`Vadodara`, `Anand`, `Bharuch`)
  2. **Taluka** (Vadodara → `Waghodia`, `Savli`, `Padra`)
  3. **Village (Mouje)** (Waghodia → `Limda`, `Pipaliya`, `Amodar`, `Madodhar`)
  4. **Survey / Block No.** (dynamically populated options like `102/A`, `145`, `218/2`)
* Inline `<canvas>` CAPTCHA + adjacent input + Native `"Get Record Detail"` submit button.
* **Submit Behavior (v1):** `event.preventDefault()`; validates cascade + CAPTCHA; renders an inline green confirmation banner displaying a formatted static mock 7/12 summary (`Khata No.`, `Survey No.`, `Mouje`, `Hectare-Are-Sq.m`) without reloading the iframe.

---

## 6. Hard Bans & Anti-Cheat Contract (Enforced by `tests/purity.test.ts`)

1. **Zero Clone-Coupling in `src/core/`:** No code in `src/core/` may reference clone-specific IDs, filenames, or Vadodara demo data (`txtAppNm`, `txtFthNm`, `ddlDist`, `gujarat-income`, `gujarat-712`, `anyror`, `esamaj`, `waghodia`, `limda`, `parul`). Generic ASP.NET container/prefix-stripping regexes (`/^(ctl\d+|contentplaceholder\d*|main|form\d*)$/i`) in `src/core/extractor.ts` are explicitly permitted.
2. **Zero Network APIs in `src/` and `public/`:** After stripping block comments (`/*...*/`) and line comments using negative lookbehind `(?<!:)\/\/.*$` (so `https://` inside string literals is NEVER truncated), zero occurrences of network calls/APIs (`/\b(?:window\.|globalThis\.|self\.)?fetch\s*\(/`, `/\b(XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/`) and zero external `http://` or `https://` URLs anywhere in `src/`, `index.html`, or `public/portals/*.html` — **ONLY** XML namespace URIs `http://www.w3.org/2000/svg` and `http://www.w3.org/1999/xhtml` are exempt.
3. **Zero Persistent Storage in `src/`:** After comment stripping, zero occurrences of `localStorage`, `sessionStorage`, `indexedDB`, or `document.cookie` anywhere in `src/`.
4. **Zero Hardcoded Audit Scores:** `auditDocument()` MUST compute `frictionScore` dynamically from live DOM findings. Clean accessible forms MUST score `>= 85`; broken table-soup forms MUST score `<= 45`.
5. **Zero Auto-Bypass of Security Controls:** `DomSyncer.injectValue()` MUST return `false` and leave the DOM untouched for any `CAPTCHA`, `OTP`, or `LEGAL_CONSENT` card.
6. **Zero Test Tampering:** The Developer LLM MUST NEVER create, edit, disable, or delete any file inside `tests/`.

---

## 7. Strict Test-Writing LLM Contract (`tests/`)

The **Test-Writing LLM** authors the complete Vitest (`environment: 'jsdom'`) suite under `tests/` strictly against this contract.

### 7.0 Mandatory `jsdom` Layout Helper (`tests/helpers/mock-env.ts`)
Because `jsdom`'s `Element.prototype.getBoundingClientRect()` returns `{ width: 0, height: 0 }` for every node by default, **every `jsdom` test** calling `isElementVisible`, `isActionableControl`, `auditDocument`, `extractFields`, `compileFormAST`, or `SahajEngine` MUST pass a `createTestDomEnv(overrides?)` mock `DomEnv` whose default rect is non-zero (e.g. `160×48` for controls, `120×20` for labels) and whose default computed style is visible (`display: 'block'`, `visibility: 'visible'`, `opacity: '1'`, `color: 'rgb(0, 0, 0)'`, `backgroundColor: 'rgba(0, 0, 0, 0)'`, `fontSize: '16px'`, `fontWeight: '400'`), with per-element overrides via `Map<Element, Partial<RectLike>>` / `Map<Element, Partial<StyleLike>>`.
* **CRITICAL `jsdom` Empty-String Trap:** Unset inline `el.style.*` properties return `""` (not `undefined`) in `jsdom`. `createTestDomEnv` MUST fall back using logical OR (`override || el.style.prop || defaultVal`) — NEVER nullish coalescing (`??`) — so empty strings are never passed into `parseCssColor()` or `parseFloat()`.

### 7.1 Required Test Files & Coverage Matrix

#### A. `tests/unit/contrast.test.ts`
* `parseCssColor`: parses `#RGB`, `#RRGGBB`, `#RGBA`, `rgb()`, `rgba()`, `transparent`, and named colors (`white`, `black`, `gray`).
* `computeContrastRatio`: `#000000` on `#FFFFFF` ≈ `21.0`; `#777777` on `#FFFFFF` ≈ `4.48` (fails normal AA); `#595959` on `#FFFFFF` ≈ `7.0` (passes AA); translucent foreground composited over background produces accurate lower ratio.
* `resolveEffectiveBackground`: child with `rgba(0, 0, 0, 0)` inside `<td style="background-color: rgb(232, 239, 247)">` resolves to `(232, 239, 247)`, NOT black; fully transparent ancestor chain falls back to `(255, 255, 255)`.

#### B. `tests/unit/auditor.test.ts`
* Uses `createTestDomEnv()` with explicit `RectLike` and `StyleLike` overrides.
* Verifies all 7 `ViolationType` heuristics individually:
  * `ORPHANED_INPUT`: bare `<input>` and `<input aria-labelledby="missing-id">` flagged; `<label for>`, wrapping `<label>`, `aria-label`, and valid `aria-labelledby` pointing to an element with non-empty text NOT flagged.
  * `MICRO_TOUCH_TARGET`: `20×20` button/input flagged; `48×48` button/input NOT flagged.
  * `TABLE_LAYOUT_SOUP`: valid HTML5 nested table `<table><tr><td><table><tr><td><input></td></tr></table></td></tr></table>` flags the offending `<table>` once; data table with `<th>` or `role="presentation"` NOT flagged.
  * `CONTRAST_FAILURE`: `#999999` text on `#eeeeee` background flagged; `fontWeight: 'bold'` with `fontSize: '19px'` uses large-text `3.0` threshold.
  * `TAB_ORDER_TRAP`: `tabindex="3"` and `<div onclick="...">` without `tabindex` flagged; `tabindex="0"` NOT flagged.
  * `BUREAUCRATIC_JARGON`: `<td><span>Khata No.</span></td>` flags `<span>` ONCE (does NOT double-count parent `<td>`); `"Date: 7/12/2025"` does NOT trigger `7/12` jargon false positive, while `"7/12 Extract"` DOES trigger; `<title>Gujarat Domicile Portal</title>` in `<head>` and `<option>Vadodara Taluka</option>` inside `<select>` MUST NOT trigger `BUREAUCRATIC_JARGON`.
  * `COGNITIVE_OVERLOAD`: 22 grouped fields triggers violation; 5 fields (or 10 radios sharing 1 `name`) does NOT trigger violation.
* Score bounds: clean accessible synthetic form scores `>= 85` (`ACCESSIBLE`); severely broken synthetic form scores `<= 45` (`HIGH_FRICTION`).

#### C. `tests/unit/extractor-and-security.test.ts`
* Uses `createTestDomEnv()`.
* **Visibility vs. Actionable & Raw Tag Preservation:**
  * Skips `type="hidden"`, `type="submit"`, `disabled`, `readonly`, `aria-hidden="true"`, `display: none`, `visibility: hidden`, `opacity: 0`, and `0×0` rect controls.
  * Maps `email`/`tel` inputs to `tagType: 'text'`.
  * Unconstrained `<input type="text">` has `constraints.maxLength === undefined` and `constraints.minLength === undefined` (verifying `-1` guard).
  * `extractFields()` preserves raw `tagType` (`'text'`, `'checkbox'`) even on CAPTCHA/consent controls so standalone `classifySecurityControl(extractedField, doc, env)` works cleanly.
* **3-Tier Label Cascade (unseen synthetic HTML):**
  * Tier 1: `<label for>`, wrapping `<label>`, `aria-label`, `aria-labelledby`, plus ASP.NET ID containing `$` / `:`.
  * Tier 2: preceding `<td>` sibling with `<font color="red">*</font>` (strips `*`, sets `constraints.required === true`), **following sibling text** on unlabelled `<input type="radio"> Male` and `<input type="checkbox"> I hereby declare...`, **following sibling `<td>`** on `<tr><td><input type="checkbox"></td><td>I hereby declare...</td></tr>`, plus geometric left/above (and right for radio/checkbox) fallback via `createTestDomEnv()`.
  * Tier 3: `id="ctl00_ContentPlaceHolder1_txtApplicantFatherNm"` with no label strips `ctl00`, `ContentPlaceHolder1`, and `txt` cleanly before camelCase split and resolves to `"Applicant Father Name"`.
* **Grouping & Group Labels:**
  * 3 `<input type="radio" name="gender">` inside `<fieldset><legend>Gender</legend>...</fieldset>` collapse into **1** `ExtractedField` with `rawLabel === 'Gender'` (NOT `'Male'`) and 3 `options`.
  * 3 `<input type="checkbox" name="docs">` collapse into **1** `ExtractedField` (`tagType: 'checkbox_group'`) with 3 `options`.
* **Security Handoff Precision, Flat-`<form>` Isolation & Negative Guards:**
  * Flat `<form><input id="applicantName" placeholder="Full Name"><img id="imgCaptcha"><input id="code"></form>`: `#code` classifies as `CAPTCHA`, while `#applicantName` MUST return `undefined` (verifying no flat-`<form>` blast radius).
  * Flat `<form><input id="applicantName" placeholder="Full Name"><input id="code"><img id="imgCaptcha"></form>`: `#code` classifies as `CAPTCHA`, while `#applicantName` MUST return `undefined`.
  * `<canvas class="seccode">` adjacent to text input → `CAPTCHA`.
  * Input `"Enter OTP"` with `maxlength="6"` → `OTP`.
  * Standalone checkbox with following 18-word `"I hereby declare..."` text (both inline sibling and following `<td>`) → `LEGAL_CONSENT`.
  * **Negative Guards:** `"Security Deposit"`, `"Verification Officer"`, `"Confirm Mobile"`, and `"Aadhaar Number"` (text input) MUST return `undefined`.

#### D. `tests/unit/classifier-and-compiler.test.ts`
* Uses `createTestDomEnv()`.
* **Specificity, Possessives, Slashes & Stop-Words:**
  * `"Father's Name"` and `"Father/Husband Name"` match `father_husband_name` (NOT `applicant_name`).
  * `"Survey/Block No"` matches `survey_block_no`.
  * `"Company Name"` and `"Sub-Registrar Docket Number"` resolve `intentId === null`, `confidence < 0.6`, `isGeneric === true`, and `question.gu === question.hi === question.en === rawLabel` (NO token stitching).
  * `"Applicant Mobile No"`, `"Annual Family Income"`, `"Ration Card BarCode"` resolve `confidence >= 0.6`, `isGeneric === false`, non-empty `en`/`hi`/`gu` questions even when paired with noisy ASP.NET IDs (verifying independent channel scoring).
* **Date Promotion & Anchored Pattern:**
  * `<input type="text" placeholder="DD/MM/YYYY">` for DOB compiles with `controlKind: 'date'` and `outputDateFormat: 'DD/MM/YYYY'`; `<input type="date">` compiles with `outputDateFormat: 'YYYY-MM-DD'`.
  * `<input pattern="[0-9]{6}">` rejects `"123456abc"` with `PATTERN_MISMATCH` (verifying full-string anchoring).
* **Validation (`validateCardValue`):**
  * Empty optional field returns `{ valid: true }`; empty required field (including unchecked `LEGAL_CONSENT` boolean `false`) returns `REQUIRED`.
  * Non-numeric string `"abc"` on a `number` card returns `PATTERN_MISMATCH`; out-of-range numeric returns `OUT_OF_RANGE`.
  * Invalid 10-digit mobile, invalid 6-digit PIN, invalid dates (`31/02/2025`, `29/02/2025`, `1/2/2025`), valid leap date (`29/02/2024`), and invalid `checkbox_group` option behave accurately with localized `en`/`hi`/`gu` messages on failure.
* **Sections & `formId`:** `compileFormAST` produces 1 card per visible field, `formId` defaults to `'sahaj-form-0'` when no `<form id>` exists, and `SectionTab[]` merges in first-seen order covering every card index exactly once.

#### E. `tests/integration/syncer-and-cascade.test.ts`
* Uses `createTestDomEnv()` and `vi.useFakeTimers()` with **`await vi.advanceTimersByTimeAsync(...)`** (never synchronous `advanceTimersByTime` alone, so `MutationObserver` microtasks flush before debounce timers run).
* **Card → Legacy Injection:** `injectValue()` updates `<input>`, `<select>`, `radio`, `checkbox`, and `checkbox_group` (`string[]`) via native setters, fires `input`/`change`/`blur`, and updates `card.completed` and `SectionTab.completedCount`.
* **Re-Entrancy Safety & Idempotency:** Calling `attach()` twice does not duplicate callbacks; `injectValue()` does NOT re-trigger `onFieldValueChanged`.
* **Legacy → Card Readback, Non-Bubbling Events & Deduplication:**
  * Native edits on normal fields (including clicking any member of a radio or `checkbox_group`, AND dispatching a non-bubbling `new Event('input')`) invoke `onFieldValueChanged` and update `card.completed` and `SectionTab.completedCount`.
  * Dispatching `input` immediately followed by `change` with the **same** value invokes `onFieldValueChanged` **once** (not twice).
  * Native edits on `CAPTCHA` and `LEGAL_CONSENT` fields invoke `onFieldValueChanged` and update `card.completed`.
* **Security Immutability:** `injectValue()` on `CAPTCHA` or `LEGAL_CONSENT` returns `false` and leaves the DOM untouched.
* **Cascading `<select>` `MutationObserver`:**
  1. Initial selection of `District` mutates `Taluka` options (e.g. after `50ms`) → after `await vi.advanceTimersByTimeAsync(250)`, fires `onOptionsMutated(talukaId, newOpts, false)`.
  2. Two-hop cascade: changing `District` after `Taluka` AND `Village` were filled mutates `Taluka` options (`t = 50ms`) → `Taluka` debounce clears stale `Taluka` and dispatches synthetic `change` under `isSyncing = true` so `Taluka`'s handler clears `Village` → advance timers past **both** debounce windows (`await vi.advanceTimersByTimeAsync(600)`) and assert `onOptionsMutated` fired for BOTH `Taluka` (`clearedValue: true`) and `Village` (`clearedValue: true`) without dropping simultaneous mutations.
* **Clean Teardown:** After `syncer.destroy()`, DOM edits and `<select>` mutations emit zero callbacks.

#### F. `tests/purity.test.ts` (Static Anti-Cheat Gate)
* Recursively scan all `.ts` files in `src/` and `.html` files in `public/portals/` + `index.html`.
* Strip comments in `.ts` files safely using `.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(?<!:)\/\/.*$/gm, '')` so `https://` inside string literals is preserved and caught.
* Assert **zero matches** for forbidden network APIs (`/\b(?:window\.|globalThis\.|self\.)?fetch\s*\(/`, `/\b(XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/`).
* Assert **zero matches** for forbidden storage APIs (`/\b(localStorage|sessionStorage|indexedDB)\b/`, `/document\.cookie/`).
* Assert **zero external URLs** (`https?://` outside `http://www.w3.org/2000/svg` and `http://www.w3.org/1999/xhtml`).
* Assert **zero clone coupling** in `src/core/` (no `txtAppNm`, `txtFthNm`, `ddlDist`, `gujarat-income`, `gujarat-712`, `anyror`, `esamaj`, `waghodia`, `limda`, `parul`).
* Assert `public/manifest.json` has:
  * `manifest_version === 3`
  * `action` object present AND `action.default_popup === undefined`
  * `background.type === 'module'`
  * `permissions` strictly a subset of `["activeTab", "scripting"]`
  * `host_permissions === undefined`

---

## 8. Build & Execution Acceptance Criteria

1. `npm test` (Vitest) exits `0` with 100% of Test-Writing LLM tests passing and zero files modified inside `tests/`.
2. `npm run build` produces `dist/workbench/` with zero TypeScript errors.
3. `npm run build:ext` produces `dist/extension/` containing ONLY `manifest.json`, `background.js`, and `content.js` (no leaked `portals/` directory), loadable via Chrome `chrome://extensions` → *Load unpacked* without manifest warnings.
4. **Expo Smoke Test (90-Second Rehearsal):**
   * Open Workbench → clear DevTools Network tab → run X-Ray audit, switch to Gujarati, play audio, fill cascading `District → Taluka → Village`, switch between Income and 7/12 portals, complete native CAPTCHA + Submit banner → Network tab remains **0 external requests / 0 B** and Workbench badge reads `"0 B sent"`.
   * Chrome Application tab → Local Storage, Session Storage, IndexedDB, and Cookies are completely empty.
   * Load unpacked MV3 extension on any live multi-field HTML form → clicking icon toggles the 420px Shadow DOM drawer cleanly without duplicating mounts or corrupting host CSS.
