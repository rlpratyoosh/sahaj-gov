# Sahaj-Gov — System Architecture Reference (v1.0)

> **Purpose:** Architectural blueprint derived from `spec.md` (v1.4) + **Option A (`SahajPanel` + Scoped Slot Re-render)** for `src/ui/`. Use this document directly to sequence tasks, file dependencies, and verification gates in `plan.md`.
> **Hard Constraints:** 100% Vanilla TypeScript (`strict: true`), zero frameworks, zero backend, zero outbound network calls by default, zero persistent storage, Shadow DOM UI isolation, and strict separation between `tests/` (Test-Writing LLM) and `src/` (Developer LLM).

---

## 1. System Topology & Dependency Boundaries

Sahaj-Gov is organized into **five strictly layered subsystems** with one-way dependencies. No lower layer may import from a higher layer.

| Layer | Directory | Responsibility | Allowed Imports | Forbidden Imports |
| --- | --- | --- | --- | --- |
| **L0: Pure Core Engine** | `src/core/` | Deterministic GIGW auditing, DOM extraction, security classification, intent matching, AST compilation, validation, and bi-directional DOM sync. | Other `src/core/` modules following the acyclic DAG in Section 2.1. | `src/ui/`, `src/workbench/`, `src/extension/`, clone IDs, network/storage APIs. |
| **L1: Shared Shadow UI** | `src/ui/` | Unified `SahajPanel` orchestrator, scoped slot rendering, DBIM card widgets, audit gauge, fixed-viewport X-Ray overlay, and local/opt-in Web Speech controllers. | `src/core/index.ts` (types + `SahajEngine`), local `?inline` CSS. | `src/workbench/`, `src/extension/`, `chrome.*` APIs. |
| **L2: Host Shells** | `src/workbench/`, `src/extension/` | Thin environment adapters (~40–60 LOC each) managing either the split-screen `iframe` + `PerformanceObserver` badge OR the MV3 service worker + idempotent `420px` Shadow DOM slide-over drawer. | `src/core/index.ts`, `src/ui/panel.ts`, `chrome.*` (extension only). | Direct DOM parsing, duplicated card/audit rendering logic. |
| **L3: Local Portal Clones** | `public/portals/` | Self-contained HTML/CSS/JS legacy e-governance fixtures (`gujarat-income.html`, `gujarat-712.html`) served same-origin inside the Workbench `iframe`. | Inline CSS/JS only. | Any external URL, CDN font, external image, or network call. |
| **L4: Verification Gate** | `tests/` | Read-only Vitest + `jsdom` suite owned exclusively by the Test-Writing LLM. | `src/core/*`, `fs`/`path` (in `purity.test.ts`). | Never modified by the Developer LLM. |

---

## 2. Core Compiler Architecture (`src/core/`)

### 2.1 Topological Dependency Graph (Acyclic Build Order)
Modules in `src/core/` form a strict DAG. `plan.md` MUST schedule implementation in this exact bottom-up tier order so every module type-checks and passes unit tests as soon as it lands:

1. **Tier 0 (Contracts & Testability Seam):**
   * `src/core/types.ts` — All exported domain types (`Locale`, `AuditReport`, `ExtractedField`, `CardNode`, `FormAST`, `ValidationResult`, etc.).
   * `src/core/env.ts` — `DomEnv`, `RectLike`, `StyleLike`, and `createBrowserDomEnv(win)` wrapping `getBoundingClientRect()` and `win.getComputedStyle()`.
2. **Tier 1 (Stateless Primitives & Static Knowledge):**
   * `src/core/visibility.ts` *(depends on: `env`)* — `isElementVisible()` (pure visibility + non-rendered tag exclusions) and `isActionableControl()` (editable form-data controls). Also exports shared `hasDirectNonWhitespaceText(el)` helper.
   * `src/core/contrast.ts` *(depends on: `env`)* — `parseCssColor()`, `compositeOver()`, `resolveEffectiveBackground()`, and WCAG 2.1 `computeContrastRatio()`.
   * `src/core/registry.ts` *(depends on: `types`)* — Immutable `CIVIC_INTENT_REGISTRY` (22+ intents in `en`/`hi`/`gu`) and `SVG_DOCUMENT_CUES` (inline `<svg xmlns="http://www.w3.org/2000/svg">` document finders).
3. **Tier 2 (Extraction & Classification):**
   * `src/core/extractor.ts` *(depends on: `types`, `env`, `visibility`)* — `tokenizeAttribute()`, `resolveLabel()`, and `extractFields()`. Always preserves raw `tagType` (`RawControlKind`) and guards against `el.maxLength === -1`.
   * `src/core/security.ts` *(depends on: `types`, `env`, `visibility`)* — `classifySecurityControl()` with negative-guard pre-filter and flat-`<form>`-safe structural CAPTCHA rules.
   * `src/core/classifier.ts` *(depends on: `types`, `registry`)* — `matchCivicIntent()` using possessive/slash normalization, stop-word filtering, independent `rawLabel` vs. `attributeTokens` channel scoring, and `0.60` confidence threshold.
4. **Tier 3 (Audit & AST Compilation):**
   * `src/core/auditor.ts` *(depends on: `types`, `env`, `visibility`, `contrast`, `extractor`)* — `auditDocument()` scoped strictly to `doc.body`, running all 7 GIGW 3.0 heuristics, computing `totalInteractiveFields` via `extractFields(doc, env).length`, and applying capped penalties (`0..100`).
   * `src/core/compiler.ts` *(depends on: `types`, `env`, `extractor`, `security`, `registry`, `classifier`)* — `compileFormAST()`, `validateCardValue()`, `isValueEmpty()`, `isCardCompleted()`, `recomputeSectionProgress()`. Handles date promotion, Security Handoff promotion, anchored HTML5 patterns, and UTC Gregorian date validation.
5. **Tier 4 (Runtime Synchronization & Facade):**
   * `src/core/syncer.ts` *(depends on: `types`, `compiler`)* — `DomSyncer` class handling cross-frame prototype value injection, re-entrancy locking, direct-attached listeners, value-equality deduplication, spotlighting, and batched `MutationObserver` cascades.
   * `src/core/index.ts` *(depends on: all `src/core/*`)* — Barrel re-exports + `SahajEngine` stateful lifecycle controller.

### 2.2 Cross-Frame (`iframe`) DOM & Window Safety
In Workbench mode, the engine runs in the parent window while operating on `iframe.contentDocument`. Three architectural rules prevent cross-realm failures:
* **Owning-Window Resolution:** Always resolve `const win = doc.defaultView ?? window` when constructing default `DomEnv` and when calling `getComputedStyle`.
* **Native Prototype Setters:** In `DomSyncer.injectValue()`, resolve property descriptors from `el.ownerDocument.defaultView` (`HTMLInputElement.prototype`, `HTMLSelectElement.prototype`, `HTMLTextAreaElement.prototype`), falling back to `globalThis` if `defaultView` is null. Calling parent-window prototype setters on iframe elements throws `TypeError: Illegal invocation`.
* **Instance Checks:** Prefer `el.tagName` checks (`'INPUT'`, `'SELECT'`, `'TEXTAREA'`) over `el instanceof HTMLInputElement`, which returns `false` across `iframe` boundaries.

### 2.3 `SahajEngine` Lifecycle State Machine
`SahajEngine` (`src/core/index.ts`) owns a single target `Document` instance and transitions cleanly:

| State | Trigger | Internal Transitions |
| --- | --- | --- |
| `INITIALIZED` | `new SahajEngine(doc, env)` | Stores `doc` and resolved `env`. `auditReport = null`, `ast = null`, `syncer = null`. |
| `AUDITED` | `engine.audit()` | Runs `auditDocument(doc, env)`, caches and returns `AuditReport`. Does not alter `syncer`. |
| `COMPILED` | `engine.compile()` | Runs `compileFormAST(doc, env)`, caches and returns `FormAST`. |
| `ATTACHED` | `engine.attach(callbacks)` | If `ast === null`, lazily calls `compile()`. If a prior `syncer` exists, calls `syncer.destroy()` first. Instantiates and attaches a fresh `DomSyncer(doc, ast, callbacks)`. |
| `DESTROYED` | `engine.destroy()` | Calls `syncer?.destroy()`, clears `syncer = null`, `ast = null`, `auditReport = null`. Guaranteed zero dangling observers or timers. |

### 2.4 `DomSyncer` Concurrency, Re-Entrancy & Cascade Pipeline
To prevent infinite loops, missed non-bubbling events, and dropped multi-hop cascades:

1. **Element Map & Direct Listeners:** On `attach()` (idempotent guard via `this.attached`), populate a `WeakMap<HTMLElement, string>` mapping every DOM element in `ast.elementMap` (including every radio/checkbox member) to its `fieldId`. Bind `input` and `change` listeners directly to each element and store `[el, type, fn]` tuples for exact removal in `destroy()`.
2. **Card → Legacy Flow (`injectValue`):**
   * Reject immediately (`return false`) if `card.isSecurityHandoff === true` or `fieldId` is unknown.
   * Enter `this.isSyncing = true` inside `try { ... } finally { this.isSyncing = false; }`.
   * Write value via owning-window native prototype setter (or `.checked` for radio/checkbox/checkbox_group), dispatch `input`, `change`, `blur` (`{ bubbles: true, cancelable: true }`), update `card.value`, `card.completed`, and `recomputeSectionProgress(ast)`.
3. **Legacy → Card Flow (Native Edits & Security Handoff Readback):**
   * If `this.isSyncing === true`, return immediately.
   * Read current DOM value across all elements belonging to `fieldId` (`string` / `boolean` / `string[]`).
   * **Deduplication Guard:** Compare against `card.value` (strict equality for primitives; length + index-wise equality for `string[]`). Abort without firing `onFieldValueChanged` if identical.
   * Otherwise update `card.value`, `card.completed`, `recomputeSectionProgress(ast)`, and invoke `callbacks.onFieldValueChanged(fieldId, newValue)`.
4. **Batched Two-Hop `<select>` Cascade Flow:**
   * Observe each `<select>` in `ast.elementMap` via `MutationObserver({ childList: true, subtree: true })`.
   * On any child-list mutation, add `fieldId` to `pendingSelectIds: Set<string>` and reset a single debounce timer (`debounceMs`, default `150ms`).
   * On flush: snapshot & clear `pendingSelectIds`, sort/iterate in AST card order:
     * Re-read `OptionItem[]` from the `<select>` and set `card.options = newOptions`.
     * Determine whether prior non-empty `card.value` remains valid among enabled non-empty options.
     * **Stale branch:** Clear `card.value = ''`, `card.completed = false`, `recomputeSectionProgress(ast)`. Under `isSyncing = true`, set `select.value = ''` via native setter **and** dispatch `new Event('change', { bubbles: true, cancelable: true })` so downstream legacy cascade handlers (`Taluka → Village`) execute and mutate the next `<select>`. Emit `onOptionsMutated(fieldId, newOptions, true)`.
     * **Fresh/valid branch:** Emit `onOptionsMutated(fieldId, newOptions, false)`.

---

## 3. Shared UI Architecture (`src/ui/`) — Option A: Unified `SahajPanel` + Scoped Slot Re-render

Both the Workbench right pane and the MV3 Extension slide-over drawer instantiate the exact same `SahajPanel` controller. Zero UI code is duplicated across hosts.

### 3.1 Module Breakdown (`src/ui/`)
* **`src/ui/panel.ts` (`SahajPanel`):** Top-level Shadow DOM orchestrator owning UI state (`mode: 'xray' | 'sahaj'`, `locale: Locale`, `activeCardIndex: number`, `voiceOptIn: boolean`), persistent 4-slot Shadow DOM layout, `SahajEngine` coordination, and lifecycle teardown (`destroy()`).
* **`src/ui/card-shell.ts`:** Pure builders and imperative patchers for the active DBIM card (question header, inline SVG document cue, widget renderer, Security Handoff spotlight view, inline error banner, Prev/Next footer, audio/voice action buttons).
* **`src/ui/audit-panel.ts`:** Renders the Friction Score radial/bar gauge (`0–100`, color-coded `HIGH_FRICTION` / `MODERATE_FRICTION` / `ACCESSIBLE`), violation counts by `ViolationType`, and clickable violation list items that scroll/spotlight the offending legacy DOM node.
* **`src/ui/xray-overlay.ts` (`XRayOverlay`):** Standalone fixed-viewport Shadow DOM overlay mounted on the target `doc.body` with throttled `rAF` scroll/resize synchronization.
* **`src/ui/voice.ts` (`VoiceController`):** Encapsulates local `SpeechSynthesis` (locale fallback + immediate `.cancel()` on navigation/destroy) and explicit opt-in `SpeechRecognition` (disabled by default, hard-locked on Security Handoff cards, non-blocking error toast).
* **`src/ui/styles.css`:** High-contrast DBIM-inspired stylesheet (`>= 7:1` primary text contrast, `>= 48px` tap targets, local Gujarati/Devanagari font stacks) imported via `?inline` into Shadow DOM `<style>` tags.

### 3.2 Persistent 4-Slot Shadow DOM Topology
When `SahajPanel.mount(container, targetDoc, options)` runs, it attaches a Shadow DOM root to `container` and creates **four persistent structural slots** once:

1. **`[data-slot="header"]` (Persistent Chrome):**
   * Brand title (`Sahaj-Gov`), Mode Toggle (`GIGW X-Ray` / `Sahaj Mode`), Locale Switcher (`EN` / `हिन्दी` / `ગુજરાતી`), optional host-provided header badge slot (Workbench injects the `"0 B sent"` badge; Extension injects the collapse/close button), and the `"Browser Voice (Online)"` opt-in toggle + privacy warning pill when active.
2. **`[data-slot="section-pills"]` (Persistent Navigation Strip):**
   * Visible in `sahaj` mode. Renders one clickable jump pill per `SectionTab` showing `title` and `completedCount / totalCount` (with an active indicator on the section containing `activeCardIndex`). Clicking a pill jumps `activeCardIndex` to that section's first incomplete card (or first card if all complete).
3. **`[data-slot="main-slot"]` (Active Workspace):**
   * In `xray` mode: hosts `AuditPanel` content.
   * In `sahaj` mode: hosts the single active `CardNode` (`1-field-per-card` progressive disclosure) plus Prev/Next navigation.
4. **`[data-slot="status-bar"]` (Persistent Footer):**
   * Overall progress bar (`completedCards / totalCards`), transient non-blocking toast area (e.g., `"Audio unavailable on this OS"` or mic fallback messages), and privacy reminder (`"Local-Only RAM • Zero Storage"`).

### 3.3 Rendering Discipline: Structural Re-render vs. Imperative Patch Matrix
To eliminate Vanilla TS `<input>` focus/cursor loss and Gujarati/Hindi IME composition resets, `SahajPanel` strictly separates **structural updates** from **value-only updates**:

| Trigger Event | Re-render `main-slot`? | Imperative DOM Patches Performed | Side Effects |
| --- | --- | --- | --- |
| **Mode switch (`xray` ↔ `sahaj`)** | **Yes** | Toggle `section-pills` visibility; toggle active mode button styles. | Enable/disable `XRayOverlay`; `voice.cancelSpeech()`; spotlight active card if entering `sahaj`. |
| **Card navigation (`Prev` / `Next` / Section Pill click)** | **Yes** | Update active pill highlight; update overall progress bar. | `voice.cancelSpeech()`; call `syncer.spotlightElement(card.fieldId)` (persistent pulse if `isSecurityHandoff`). |
| **Locale switch (`en` / `hi` / `gu`)** | **Yes** | Update header locale button state and status-bar localized labels. | `voice.cancelSpeech()`. |
| **`onOptionsMutated(fieldId, newOpts, cleared)`** | **Only if `fieldId === activeCard.fieldId`** | Always patch `section-pills` completion badges & `status-bar` progress bar. | If visible card was cleared, show subtle localized notice that options updated after parent selection. |
| **User types / interacts inside active card** | **NEVER** | Validate via `validateCardValue()`; patch `[data-ref="card-error"]` text; patch `section-pills` badges & `status-bar` progress; toggle Next button state. | Call `syncer.injectValue(card.fieldId, val)` when valid (or live-sync text/select values while displaying inline validation feedback). |
| **`onFieldValueChanged(fieldId, newVal)` (Legacy → Card)** | **NEVER** | If `fieldId === activeCard.fieldId`, imperatively sync the active widget's `.value`/`.checked`/selected tile class (skipping `.value` rewrite if active text input already matches) and patch error/completion badge. Always patch `section-pills` & `status-bar`. | For Security Handoff cards (`CAPTCHA` / `LEGAL_CONSENT`), flips handoff status pill from `"Complete on original form"` to `"Completed ✓"`. |
| **Voice Opt-In toggle flipped** | **No** (patch mic button visibility only) | Toggle `"Online Browser Speech Active"` warning pill in `header`; show/hide mic button in `main-slot` (always hidden on Security Handoff cards). | Stop active recognition session if toggled OFF. |

### 3.4 Card Widget Mapping (`src/ui/card-shell.ts`)
Each `CardNode` maps deterministically to a high-accessibility DBIM widget:

| `CardNode` Condition | Rendered Control | Legacy Sync Behavior |
| --- | --- | --- |
| `isSecurityHandoff === true` | **Security Handoff Card:** Lock icon, localized explanation (`CAPTCHA` / `OTP` / `LEGAL_CONSENT`), `"Spotlight on Original Form"` button, live completion badge. Mic dictation button strictly hidden. | **Read-only from card.** Calls `syncer.spotlightElement()` persistently; listens to `onFieldValueChanged` to mark card completed once citizen finishes natively on the legacy DOM. |
| `controlKind === 'date'` | Clean visual `<input type="date">` selector (plus clear formatted preview). | Converts ISO `YYYY-MM-DD` to `DD/MM/YYYY` automatically when `constraints.outputDateFormat === 'DD/MM/YYYY'` before calling `syncer.injectValue()`. |
| `controlKind === 'select'` | **Searchable Large-Tile Grid:** Filter box (shown when `options.length > 6`) + large `>= 48px` tappable option tiles ignoring empty placeholder options (`value === ""`). | Clicking a tile injects `option.value` via `syncer.injectValue()` and highlights selected tile. |
| `controlKind === 'radio'` / `'checkbox_group'` | Large `>= 48px` pictorial option cards (single-select for `radio`, multi-select toggle pills for `checkbox_group`). | Injects `string` (`radio`) or `string[]` (`checkbox_group`). |
| `controlKind === 'checkbox'` | Large single Yes/No toggle card. | Injects `boolean`. |
| `controlKind === 'number'` or `mobile_no` / `pincode` / `aadhaar_id` | Large-font numeric input (`inputmode="numeric"`) + inline SVG document cue when `svgCueMarkup` is present. | Injects cleaned string value. |
| `controlKind === 'text'` / `'textarea'` | High-contrast input/textarea + inline SVG cue if present + `"Auto-Extracted"` subtle badge when `isGeneric === true`. | Injects string value. |

### 3.5 `XRayOverlay` Architecture (`src/ui/xray-overlay.ts`)
* **Host Isolation:** Appends `<div data-sahaj-xray-host="true">` to `targetDoc.body` with an open Shadow DOM containing a `position: fixed; inset: 0; pointer-events: none; z-index: 2147483646; overflow: hidden;` layer.
* **Geometry Sync Loop:** Stores `(violation, boxEl)` pairs. On `render()`, `scroll` (`{ capture: true, passive: true }` on `targetWin` and `targetDoc`), and `resize`, schedules a single coalesced `requestAnimationFrame` callback (`if (rafId !== null) return`).
* **Viewport Culling:** Inside the `rAF` pass, reads `violation.element.getBoundingClientRect()`. If `rect.width <= 0 || rect.height <= 0` or completely outside `[0..innerWidth, 0..innerHeight]`, sets `boxEl.style.display = 'none'`; otherwise applies `transform: translate3d(left, top, 0)` + `width`/`height` for smooth 60fps alignment.
* **Teardown:** `destroy()` cancels pending `rafId`, removes `scroll`/`resize` listeners from `targetWin` and `targetDoc`, and removes the `[data-sahaj-xray-host]` node.

---

## 4. Dual-Mode Host Shell Architecture

### 4.1 Expo Split-Screen Workbench (`index.html` + `src/workbench/main.ts`)
* **Layout:** Full-viewport CSS Grid split: left pane (`~55%`) holds a top bar (Portal Switcher: *Gujarat Income Certificate* vs. *AnyROR 7/12 Land Record*, plus Reset Portal button) above a same-origin `<iframe id="portal-frame" src="/portals/gujarat-income.html">`; right pane (`~45%`, min `420px`) hosts the `SahajPanel` Shadow DOM mount.
* **Portal Switch Lifecycle (Zero Leak Guarantee):**
  1. User selects a different portal or clicks Reset.
  2. Call `currentPanel?.destroy()` and `currentEngine?.destroy()` immediately (tearing down X-Ray overlays, `MutationObserver`s, listeners, and `SpeechSynthesis`).
  3. Set `iframe.src = nextPortalUrl`.
  4. On `iframe` `load` event, acquire `const doc = iframe.contentDocument`, construct a new `SahajEngine(doc)`, run `audit()` + `compile()`, and mount a fresh `SahajPanel` pointing at `doc`.
* **Zero-Network Proof Badge (`PerformanceObserver`):**
  * Instantiated once on Workbench boot watching `entryTypes: ['resource']`.
  * For every `PerformanceResourceTiming` entry, parse `const url = new URL(entry.name, window.location.href)`.
  * Count ONLY entries where `(url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== window.location.origin`.
  * Update the header badge slot: `0` external entries → green `"0 B sent (Local-Only)"`; any external entry (e.g., if user opts into online speech) displays exact external count/transfer bytes transparently.

### 4.2 Manifest V3 Extension (`public/manifest.json`, `src/extension/`)
* **Manifest Contract (`public/manifest.json`):**
  * `manifest_version: 3`
  * `action: {}` (no `default_popup` so `onClicked` fires)
  * `permissions: ["activeTab", "scripting"]` (strictly no `host_permissions`, `storage`, `tabs`, or `cookies`)
  * `background: { "service_worker": "background.js", "type": "module" }`
* **Service Worker (`src/extension/background.ts`):**
  * Listens to `chrome.action.onClicked.addListener((tab) => { ... })`.
  * Guards `tab.id !== undefined` and runs `chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] })`.
* **Idempotent Content Script (`src/extension/content.ts`):**
  * Defines `const TOGGLE_KEY = Symbol.for('sahaj.gov.toggle')`.
  * Reads `const winStore = window as unknown as Record<symbol, unknown>`.
  * **Already mounted path:** If `typeof winStore[TOGGLE_KEY] === 'function'`, invoke `(winStore[TOGGLE_KEY] as () => void)()` and `return` immediately.
  * **First mount path:** Create `<div data-sahaj-drawer-host="true">` appended to `document.body` (`position: fixed; top: 0; right: 0; height: 100vh; width: 420px; z-index: 2147483647`), instantiate `SahajEngine(document)` + `SahajPanel`, wire a collapse-to-pill toggle and full close/destroy button, and register the visibility toggle function on `winStore[TOGGLE_KEY]`. When collapsed, `width` shrinks to a compact edge pill (`~48px`) and X-Ray overlay hides automatically.

---

## 5. Local Portal Clone Architecture (`public/portals/`)

Both clones are static, offline, single-file HTML documents designed to stress-test every module deterministically without touching the network:

1. **`public/portals/gujarat-income.html`:**
   * Valid HTML5 nested tables (`<table><tr><td><table>...</table></td></tr></table>`, depth `>= 2`).
   * `25–28` visible actionable controls grouped under 4 `colspan` section header rows (*Applicant Personal Details*, *Residential Address*, *Ration Card & Family Income*, *Verification & Declaration*).
   * Intentional GIGW violations covering all 7 categories so `auditDocument()` naturally scores `<= 45`: missing `<label>` elements, `< 44px` controls, `#888888`/`#999999` text on `#E8EFF7`/`#F2F2F2`, `tabindex="5"`, clickable `<div onclick="...">` help box without `tabindex`, bureaucratic terms (`Ration Card BarCode No.`, `Taluka`, `Mamlatdar Office`, `C/O`, `Domicile Affidavit`, `Creamy Layer`, `Khata No.`).
   * Enabled cascading `<select>` controls (`District → Taluka → Village`) using `setTimeout(..., 80)` to clear and repopulate `<option>` nodes (always keeping `<option value="">-- Select --</option>` and never setting `disabled`).
   * Offline `<canvas id="captchaCanvas">` drawing 5 random alphanumeric characters + adjacent text input + 20-word legal declaration checkbox + native submit button (`event.preventDefault()` → inline green confirmation banner with reference ID, zero navigation).
2. **`public/portals/gujarat-712.html`:**
   * Rigid nested blue/grey table layout with low-contrast `11px` text, missing labels, micro controls, and `7/12` / `Mouje` / `Khata No.` jargon.
   * 4-level enabled async cascade (`setTimeout(..., 80)`): `District → Taluka → Village (Mouje) → Survey / Block No.`.
   * Offline `<canvas>` CAPTCHA + native `"Get Record Detail"` submit button (`event.preventDefault()` → inline green confirmation banner showing a formatted static 7/12 RoR summary table, zero reload).

---

## 6. Build, Bundling & Verification Pipeline

### 6.1 Vite Build Topology
Three explicit Vite configs prevent Rollup multi-entry IIFE errors and prevent `public/portals/` from leaking into the MV3 extension package:

| Command | Config File | Entry | Output | Critical Vite Flags |
| --- | --- | --- | --- | --- |
| `npm run build` | `vite.config.ts` | `index.html` | `dist/workbench/` | `publicDir: 'public'`, `build.outDir: 'dist/workbench'`, `emptyOutDir: true`. |
| `npm run build:ext` (Pass 1) | `vite.ext.content.config.ts` | `src/extension/content.ts` | `dist/extension/content.js` | `publicDir: false`, `build.emptyOutDir: true`, `lib.formats: ['iife']`, `rollupOptions.output.inlineDynamicImports: true`. |
| `npm run build:ext` (Pass 2) | `vite.ext.bg.config.ts` | `src/extension/background.ts` | `dist/extension/background.js` + `manifest.json` | `publicDir: false`, `build.emptyOutDir: false`, `lib.formats: ['es']`, custom `closeBundle` plugin copying **only** `public/manifest.json` → `dist/extension/manifest.json`. |
| `npm test` | `vitest.config.ts` (or `vite.config.ts`) | `tests/**/*.test.ts` | Console exit code | `test.environment: 'jsdom'`, `globals: false` (explicit imports from `'vitest'`). |

### 6.2 Dual-LLM Execution & Verification Gate
1. **Phase A (Test-Writing LLM):** Scaffolds `tests/helpers/mock-env.ts`, `tests/unit/*.test.ts`, `tests/integration/syncer-and-cascade.test.ts`, and `tests/purity.test.ts` strictly from `spec.md` v1.4.
2. **Phase B (Developer LLM):** Implements repository configs → `src/core/` (following Section 2.1 DAG) → `public/portals/` → `src/ui/` (Option A) → `src/workbench/` → `src/extension/`.
3. **Verification Gates (Must All Pass Green):**
   * `npx tsc --noEmit` exits `0`.
   * `npm test` exits `0` with zero modifications under `tests/` (including `tests/purity.test.ts`).
   * `npm run build` produces `dist/workbench/`.
   * `npm run build:ext` produces `dist/extension/` containing strictly `{ manifest.json, background.js, content.js }`.

---

## 7. Architectural Hazard & Mitigation Matrix

| Known Hazard | Architectural Layer | Enforced Mechanism |
| --- | --- | --- |
| Cross-iframe `Illegal invocation` on native `.value` setters | `src/core/syncer.ts` | Resolve prototype setters via `el.ownerDocument.defaultView` and check `el.tagName` instead of `instanceof`. |
| Input focus / IME loss while typing in Vanilla TS | `src/ui/panel.ts` + `card-shell.ts` | Scoped 4-slot Shadow DOM; `main-slot` never re-renders on keystrokes or `onFieldValueChanged`. |
| Infinite card ↔ legacy sync loops & duplicate `input`+`change` callbacks | `src/core/syncer.ts` | `isSyncing` lock in `try/finally` + element-level direct listeners + value-equality deduplication. |
| Stale downstream `<select>` values after parent cascade changes | `src/core/syncer.ts` | Batched `Set<string>` `MutationObserver` (150ms debounce) resets stale `<select>` and dispatches synthetic `change` while `isSyncing === true` so multi-hop cascades clear automatically. |
| Flat-`<form>` CAPTCHA false positives on sibling fields | `src/core/security.ts` | Scoped structural proximity (max-2-control `<tr>`, single-control non-`<form>` parent, or directional sibling check blocking preceding inputs when another input follows the CAPTCHA media). |
| DOM `el.maxLength === -1` breaking string validation | `src/core/extractor.ts` | Populate `minLength`/`maxLength` only when `hasAttribute()` is true and parsed integer `>= 0`. |
| `rgba(0,0,0,0)` read as black in WCAG contrast | `src/core/contrast.ts` | Ancestor opaque background walk defaulting to `#FFFFFF` + alpha compositing for both background layers and foreground text. |
| Rollup failing IIFE on multi-entry MV3 build or leaking `portals/` | `vite.ext.*.config.ts` | Two sequential single-entry builds with `publicDir: false`, Pass 2 `emptyOutDir: false`, and manifest-only copy hook. |
| Outbound network proof broken by portal iframe switches or `data:` URLs | `src/workbench/main.ts` | `PerformanceObserver` counts only `(http:|https:)` entries whose `origin !== window.location.origin`. |
