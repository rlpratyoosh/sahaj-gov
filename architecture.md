# Sahaj-Gov — System Architecture Reference (v1.1 — Locked)

> **Purpose:** Architectural blueprint derived from `spec.md` (v1.4) + **Option A (`SahajPanel` + Scoped Slot Re-render)** for `src/ui/`. Use this document directly to sequence tasks, file dependencies, and verification gates in `plan.md`.
> **Hard Constraints:** 100% Vanilla TypeScript (`strict: true`), zero frameworks, zero backend, zero outbound network calls by default, zero persistent storage, Shadow DOM UI isolation, and strict separation between `tests/` (Test-Writing LLM) and `src/` (Developer LLM).

---

## 1. System Topology & Dependency Boundaries

Sahaj-Gov is organized into **five strictly layered subsystems** with one-way dependencies. No lower layer may import from a higher layer.

| Layer | Directory / Files | Responsibility | Allowed Imports | Forbidden Imports |
| --- | --- | --- | --- | --- |
| **Ambient Types** | `src/vite-env.d.ts`, `src/extension/chrome.d.ts` (or `@types/chrome`) | Vite `?inline` asset declarations (`/// <reference types="vite/client" />`) and MV3 `chrome.action` / `chrome.scripting` types so `tsc --noEmit` passes under `strict: true`. | N/A (type-only) | Runtime code. |
| **L0: Pure Core Engine** | `src/core/` | Deterministic GIGW auditing, DOM extraction, security classification, intent matching, AST compilation, validation, and bi-directional DOM sync. | Other `src/core/` modules following the acyclic DAG in §2.1. | `src/ui/`, `src/workbench/`, `src/extension/`, clone IDs, network/storage APIs. |
| **L1: Shared Shadow UI** | `src/ui/` | Unified `SahajPanel` orchestrator, scoped slot rendering, DBIM card widgets, audit gauge, fixed-viewport X-Ray overlay, and local/opt-in Web Speech controllers. *(Note: `panel.ts` and `voice.ts` extend `spec.md` §2 safely because `tests/` imports only `src/core/*`.)* | `src/core/index.ts` (types + `SahajEngine`), local `?inline` CSS ONLY. | `src/workbench/`, `src/extension/`, `chrome.*` APIs, non-`?inline` CSS imports. |
| **L2: Host Shells** | `src/workbench/`, `src/extension/` | Thin environment adapters (~40–60 LOC each) owning `SahajEngine` instantiation/teardown and managing either the split-screen `iframe` + `PerformanceObserver` badge OR the MV3 service worker + idempotent `420px` Shadow DOM slide-over drawer. | `src/core/index.ts`, `src/ui/panel.ts`, `chrome.*` (extension only). | Direct DOM parsing, duplicated card/audit rendering logic, non-`?inline` CSS in `src/extension/`. |
| **L3: Local Portal Clones** | `public/portals/` | Self-contained HTML/CSS/JS legacy e-governance fixtures (`gujarat-income.html`, `gujarat-712.html`) served same-origin inside the Workbench `iframe`. | Inline CSS/JS only. | Any external URL, CDN font, external image, or network call. |
| **L4: Verification Gate** | `tests/` | Read-only Vitest + `jsdom` suite owned exclusively by the Test-Writing LLM. | `src/core/*`, `fs`/`path` (in `purity.test.ts`). | Never modified by the Developer LLM. |

---

## 2. Core Compiler Architecture (`src/core/`)

### 2.1 Topological Dependency Graph (Acyclic Build Order)
Modules in `src/core/` form a strict DAG. `plan.md` MUST schedule implementation in this exact bottom-up tier order so every module type-checks and passes unit tests as soon as it lands:

1. **Tier 0 (Contracts & Testability Seam):**
   * `src/vite-env.d.ts` — `/// <reference types="vite/client" />`.
   * `src/core/types.ts` — All exported domain types (`Locale`, `AuditReport`, `ExtractedField`, `CardNode`, `FormAST`, `ValidationResult`, etc.).
   * `src/core/env.ts` — `DomEnv`, `RectLike`, `StyleLike`, and `createBrowserDomEnv(win)` wrapping `getBoundingClientRect()` and `win.getComputedStyle()`.
2. **Tier 1 (Stateless Primitives & Static Knowledge):**
   * `src/core/visibility.ts` *(depends on: `env`)* — `isElementVisible()` (pure visibility + non-rendered/option tag exclusions) and `isActionableControl()` (editable form-data controls). Also exports shared `hasDirectNonWhitespaceText(el)` helper.
   * `src/core/contrast.ts` *(depends on: `env`)* — `parseCssColor()`, `compositeOver()`, `resolveEffectiveBackground()`, and WCAG 2.1 `computeContrastRatio()`.
   * `src/core/registry.ts` *(depends on: `types`)* — Immutable `CIVIC_INTENT_REGISTRY` (22+ intents in `en`/`hi`/`gu`) and `SVG_DOCUMENT_CUES` (inline `<svg xmlns="http://www.w3.org/2000/svg">` document finders).
3. **Tier 2 (Extraction & Classification):**
   * `src/core/extractor.ts` *(depends on: `types`, `env`, `visibility`)* — `tokenizeAttribute()`, `resolveLabel()`, and `extractFields()`. Always preserves raw `tagType` (`RawControlKind`), guards against `el.maxLength === -1`, and resolves following sibling text/`<td>` for `radio`/`checkbox`.
   * `src/core/security.ts` *(depends on: `types`, `env`, `visibility`)* — `classifySecurityControl()` with negative-guard pre-filter and flat-`<form>`-safe directional structural CAPTCHA rules.
   * `src/core/classifier.ts` *(depends on: `types`, `registry`)* — `matchCivicIntent()` using possessive/slash normalization, stop-word filtering, independent `rawLabel` vs. `attributeTokens` channel scoring, and `0.60` confidence threshold.
4. **Tier 3 (Audit & AST Compilation):**
   * `src/core/auditor.ts` *(depends on: `types`, `env`, `visibility`, `contrast`, `extractor`)* — `auditDocument()` scoped strictly to `doc.body`, running all 7 GIGW 3.0 heuristics, computing `totalInteractiveFields` via `extractFields(doc, env).length`, and applying capped penalties (`0..100`).
   * `src/core/compiler.ts` *(depends on: `types`, `env`, `extractor`, `security`, `registry`, `classifier`)* — `compileFormAST()`, `validateCardValue()`, `isValueEmpty()`, `isCardCompleted()`, `recomputeSectionProgress()`. Handles date promotion, Security Handoff promotion, anchored HTML5 patterns, and UTC Gregorian date validation.
5. **Tier 4 (Runtime Synchronization & Facade):**
   * `src/core/syncer.ts` *(depends on: `types`, `compiler`)* — `DomSyncer` class handling cross-frame prototype value injection, re-entrancy locking, direct-attached listeners, value-equality deduplication, tracked spotlight cleanup, and batched `MutationObserver` cascades.
   * `src/core/index.ts` *(depends on: all `src/core/*`)* — Barrel re-exports + `SahajEngine` stateful lifecycle controller.

### 2.2 Cross-Frame (`iframe`) DOM & Window Safety
In Workbench mode, the engine runs in the parent window while operating on `iframe.contentDocument`. Three architectural rules prevent cross-realm failures:
* **Owning-Window Resolution:** Always resolve `const win = doc.defaultView ?? window` when constructing default `DomEnv` and when calling `getComputedStyle`.
* **Native Prototype Setters:** In `DomSyncer.injectValue()`, resolve property descriptors from `el.ownerDocument.defaultView` (`HTMLInputElement.prototype`, `HTMLSelectElement.prototype`, `HTMLTextAreaElement.prototype`), falling back to `globalThis` if `defaultView` is null. Calling parent-window prototype setters on iframe elements throws `TypeError: Illegal invocation`.
* **Instance Checks:** Prefer `el.tagName` checks (`'INPUT'`, `'SELECT'`, `'TEXTAREA'`) over `el instanceof HTMLInputElement`, which returns `false` across `iframe` boundaries.

### 2.3 `SahajEngine` Ownership & Lifecycle State Machine
**Single-Owner Rule:** The **host shell** (`src/workbench/main.ts` or `src/extension/content.ts`) exclusively owns `SahajEngine` creation and `engine.destroy()`. `SahajPanel` receives an injected `engine: SahajEngine` instance, never constructs its own engine, and never calls `engine.destroy()`. On teardown, the host always executes `panel.destroy()` followed by `engine.destroy()`.

| State | Trigger | Internal Transitions |
| --- | --- | --- |
| `INITIALIZED` | `new SahajEngine(doc, env)` | Stores `doc` and resolved `env`. `auditReport = null`, `ast = null`, `syncer = null`. |
| `AUDITED` | `engine.audit()` | Runs `auditDocument(doc, env)`, caches and returns `AuditReport`. Does not alter `syncer`. |
| `COMPILED` | `engine.compile()` | Runs `compileFormAST(doc, env)`, caches and returns `FormAST`. |
| `ATTACHED` | `engine.attach(callbacks)` | If `ast === null`, lazily calls `compile()`. If a prior `syncer` exists, calls `syncer.destroy()` first. Instantiates and attaches a fresh `DomSyncer(doc, ast, callbacks)`. |
| `DESTROYED` | `engine.destroy()` | Calls `syncer?.destroy()`, clears `syncer = null`, `ast = null`, `auditReport = null`. Guaranteed zero dangling observers, spotlight halos, or timers. |

### 2.4 `DomSyncer` Concurrency, Readback, Spotlight & Cascade Pipeline
To prevent infinite loops, missed non-bubbling events, stale spotlights, and dropped multi-hop cascades:

1. **Element Map & Direct Listeners:** On `attach()` (idempotent guard via `this.attached`), populate a `WeakMap<HTMLElement, string>` mapping every DOM element in `ast.elementMap` (including every radio/checkbox member) to its `fieldId`. Bind `input` and `change` listeners directly to each element and store `[el, type, fn]` tuples for exact removal in `destroy()`.
2. **Card → Legacy Flow (`injectValue`):**
   * Reject immediately (`return false`) if `card.isSecurityHandoff === true` or `fieldId` is unknown.
   * Enter `this.isSyncing = true` inside `try { ... } finally { this.isSyncing = false; }`.
   * Write value via owning-window native prototype setter (or `.checked` for radio/checkbox/checkbox_group), dispatch `input`, `change`, `blur` (`{ bubbles: true, cancelable: true }`).
   * **Array Immutability Guard:** When storing `string[]` values (`checkbox_group`) onto `card.value`, ALWAYS store a shallow copy (`[...value]`) so external caller mutations cannot corrupt `card.value` or defeat value-equality deduplication.
   * Update `card.completed = isCardCompleted(card, card.value)` and call `recomputeSectionProgress(ast)`.
3. **Legacy → Card Flow (Native Edits & `LEGAL_CONSENT` Readback):**
   * If `this.isSyncing === true`, return immediately.
   * **Element-Aware Readback (Critical for Security Handoff):** Because `compileFormAST()` promotes `controlKind` to `'security_handoff'`, NEVER rely solely on `card.controlKind` to decide `.checked` vs. `.value`. Read live values as:
     * `card.controlKind === 'checkbox_group'` → new array `elements.filter(e => (e as HTMLInputElement).checked).map(e => (e as HTMLInputElement).value)` (fresh copy).
     * `card.controlKind === 'checkbox'` OR `card.securityKind === 'LEGAL_CONSENT'` OR `(elements.length === 1 && elements[0].tagName === 'INPUT' && (elements[0] as HTMLInputElement).type.toLowerCase() === 'checkbox')` → `Boolean((elements[0] as HTMLInputElement).checked)`.
     * `card.controlKind === 'radio'` → checked radio's `.value` or `''`.
     * All other controls (`text`, `number`, `date`, `select`, `textarea`, `CAPTCHA`, `OTP`) → `(elements[0] as HTMLInputElement).value`.
   * **Deduplication Guard:** Compare `newValue` against `card.value` (strict `===` for primitives; length + ordered index-wise equality for `string[]`). Abort without firing `onFieldValueChanged` if identical.
   * Otherwise store `card.value = Array.isArray(newValue) ? [...newValue] : newValue`, update `card.completed = isCardCompleted(card, card.value)`, call `recomputeSectionProgress(ast)`, and invoke `callbacks.onFieldValueChanged(fieldId, Array.isArray(newValue) ? [...newValue] : newValue)`.
4. **Tracked Spotlight Lifecycle (`spotlightElement` & `clearSpotlight`):**
   * Track `private activeSpotlight: { el: HTMLElement; prevOutline: string; prevOutlineOffset: string; prevBoxShadow: string; timerId: ReturnType<typeof setTimeout> | null } | null = null`.
   * Expose `clearSpotlight(): void`: cancels `activeSpotlight.timerId` if set, restores `el.style.outline`, `el.style.outlineOffset`, and `el.style.boxShadow` to saved values, and sets `activeSpotlight = null`.
   * `spotlightElement(fieldId, opts)`: calls `this.clearSpotlight()` first, performs guarded `scrollIntoView({ behavior: 'smooth', block: 'center' })`, saves inline styles, applies high-visibility halo, and schedules auto-clear after `pulseMs` (default `1200ms`) ONLY when `!card.isSecurityHandoff` (Security Handoff spotlights stay persistent until `clearSpotlight()` is invoked on navigation, mode switch, drawer hide, or `destroy()`).
5. **Batched Two-Hop `<select>` Cascade Flow:**
   * Observe each `<select>` in `ast.elementMap` via `MutationObserver({ childList: true, subtree: true })`.
   * On any child-list mutation, add `fieldId` to `pendingSelectIds: Set<string>` and reset a single debounce timer (`debounceMs`, default `150ms`).
   * On flush: snapshot & clear `pendingSelectIds`, iterate in AST card order:
     * Re-read `OptionItem[]` from the `<select>` and set `card.options = newOptions`.
     * Determine whether prior non-empty `card.value` remains valid among enabled non-empty options.
     * **Stale branch:** Clear `card.value = ''`, `card.completed = false`, `recomputeSectionProgress(ast)`. Under `isSyncing = true`, set `select.value = ''` via native setter **and** dispatch `new Event('change', { bubbles: true, cancelable: true })` so downstream legacy cascade handlers (`Taluka → Village`) execute and mutate the next `<select>`. Emit `onOptionsMutated(fieldId, newOptions, true)`.
     * **Fresh/valid branch:** Emit `onOptionsMutated(fieldId, newOptions, false)`.
6. **Clean Teardown (`destroy()`):** Calls `clearSpotlight()`, disconnects all `MutationObserver`s, cancels debounce timer, removes all directly attached listeners, and sets `this.attached = false`.

---

## 3. Shared UI Architecture (`src/ui/`) — Option A: Unified `SahajPanel` + Scoped Slot Re-render

Both the Workbench right pane and the MV3 Extension slide-over drawer instantiate the exact same `SahajPanel` controller with an injected `SahajEngine`. Zero UI code is duplicated across hosts.

### 3.1 Module Breakdown (`src/ui/`)
* **`src/ui/panel.ts` (`SahajPanel`):** Top-level Shadow DOM orchestrator. Entry signature: `mount(container: HTMLElement, engine: SahajEngine, options?: SahajPanelOptions): void`. Owns UI state (`mode: 'xray' | 'sahaj'`, `locale: Locale`, `activeCardIndex: number`, `voiceOptIn: boolean`), persistent 4-slot Shadow DOM layout, `XRayOverlay`, and `VoiceController`.
* **`src/ui/card-shell.ts`:** Pure builders and imperative patchers for the active DBIM card (question header, inline SVG document cue, widget renderer, bi-directional date format helpers, empty-cascade prompt, Security Handoff spotlight view, inline error banner, Prev/Next footer, audio/voice controls).
* **`src/ui/audit-panel.ts`:** Renders the Friction Score gauge (`0–100`, color-coded `HIGH_FRICTION` / `MODERATE_FRICTION` / `ACCESSIBLE`), violation counts by `ViolationType`, and clickable violation list items that scroll/spotlight the offending legacy DOM node.
* **`src/ui/xray-overlay.ts` (`XRayOverlay`):** Standalone fixed-viewport Shadow DOM overlay mounted on the target `doc.body` with throttled `rAF` scroll/resize synchronization.
* **`src/ui/voice.ts` (`VoiceController`):** Encapsulates local `SpeechSynthesis` (locale fallback, immediate `.cancel()` on navigation/hide/destroy, and missing-voice callback to trigger the brief question-text highlight) and explicit opt-in `SpeechRecognition` (disabled by default, hard-locked on Security Handoff cards, non-blocking error toast).
* **`src/ui/styles.css`:** High-contrast DBIM-inspired stylesheet (`>= 7:1` primary text contrast, `>= 48px` tap targets, local Gujarati/Devanagari font stacks) imported strictly via `?inline` into Shadow DOM `<style>` tags.

### 3.2 Persistent 4-Slot Shadow DOM Topology
When `SahajPanel.mount(container, engine, options)` runs, it ensures `engine.getAuditReport()` and `engine.getAST()` exist (calling `audit()`/`compile()` if null), attaches `engine.attach(callbacks)`, creates a Shadow DOM root on `container`, and builds **four persistent structural slots** once:

1. **`[data-slot="header"]` (Persistent Chrome):**
   * Brand title (`Sahaj-Gov`), Mode Toggle (`GIGW X-Ray` / `Sahaj Mode`), Locale Switcher (`EN` / `हिन्दी` / `ગુજરાતી`), optional host-injected header controls (Workbench mounts the `"0 B sent"` badge; Extension mounts collapse-to-pill + full-close buttons), and the `"Browser Voice (Online)"` opt-in toggle + `"Online Browser Speech Active"` warning pill when active.
2. **`[data-slot="section-pills"]` (Persistent Navigation Strip):**
   * Visible in `sahaj` mode. Renders one clickable jump pill per `SectionTab` showing `title` and `completedCount / totalCount`. Clicking a pill jumps `activeCardIndex` to that section's first incomplete card (or first card if all complete).
3. **`[data-slot="main-slot"]` (Active Workspace):**
   * In `xray` mode: hosts `AuditPanel` content.
   * In `sahaj` mode: hosts the single active `CardNode` (`1-field-per-card` progressive disclosure) plus Prev/Next navigation.
4. **`[data-slot="status-bar"]` (Persistent Footer):**
   * Overall progress bar (`completedCards / totalCards`), transient non-blocking toast area (`"Audio unavailable on this OS"`, mic error toasts), and privacy indicator (`"Local-Only RAM • Zero Storage"`).

### 3.3 Rendering Discipline: Structural Re-render vs. Imperative Patch Matrix
To eliminate Vanilla TS `<input>` focus/cursor loss and Gujarati/Hindi IME composition resets, `SahajPanel` strictly separates **structural updates** from **value-only updates**:

| Trigger Event | Re-render `main-slot`? | Imperative DOM Patches Performed | Side Effects |
| --- | --- | --- | --- |
| **Mode switch (`xray` ↔ `sahaj`)** | **Yes** | Toggle `section-pills` visibility; toggle active mode button styles. | `syncer.clearSpotlight()`; enable/disable `XRayOverlay`; `voice.cancelSpeech()`; spotlight active card if entering `sahaj`. |
| **Card navigation (`Prev` / `Next` / Section Pill click)** | **Yes** | Update active pill highlight; update overall progress bar. | `voice.cancelSpeech()`; `syncer.clearSpotlight()` then `syncer.spotlightElement(card.fieldId)` (persistent if `isSecurityHandoff`). |
| **Locale switch (`en` / `hi` / `gu`)** | **Yes** | Update header locale button state and status-bar localized labels. | `voice.cancelSpeech()`. |
| **`onOptionsMutated(fieldId, newOpts, cleared)`** | **Only if `fieldId === activeCard.fieldId`** | Always patch `section-pills` completion badges & `status-bar` progress bar. | If visible card was cleared, show localized toast noting choices refreshed after parent change. |
| **User types / interacts inside active card (non-security)** | **NEVER** | Run `validateCardValue(card, val)`; patch `[data-ref="card-error"]`; patch `section-pills` badges & `status-bar` progress; update Next button styling. | **Always live-sync** via `syncer.injectValue(card.fieldId, val)` even when invalid—ensuring clearing or breaking a previously valid field immediately sets `card.completed = false` and decrements `SectionTab.completedCount`. |
| **`onFieldValueChanged(fieldId, newVal)` (Legacy → Card)** | **NEVER** | If `fieldId === activeCard.fieldId`, imperatively sync widget state (converting `DD/MM/YYYY` → `YYYY-MM-DD` for native `<input type="date">`, skipping `.value` rewrite if focused text input already matches) and patch error/completion badge. Always patch `section-pills` & `status-bar`. | For Security Handoff cards (`CAPTCHA` / `LEGAL_CONSENT`), flips status pill from `"Complete on original form"` to `"Completed ✓"`. |
| **Audio button clicked & OS voice missing** | **NEVER** | Add brief CSS highlight class (`data-audio-fallback-highlight`, ~1200ms) onto `[data-ref="card-question"]` and show inline `"Audio unavailable on this OS"` indicator/toast. | Zero uncaught exceptions. |
| **Voice Opt-In toggle flipped** | **NEVER** | Toggle `"Online Browser Speech Active"` warning pill in `header`; show/hide mic button in `main-slot` (always hidden on Security Handoff cards). | Stop active `SpeechRecognition` session if toggled OFF. |
| **Drawer hidden / collapsed (Extension)** | **NEVER** | N/A (host shrinks/hides drawer). | `voice.cancelSpeech()`; `voice.stopRecognition()`; `syncer.clearSpotlight()`; hide `XRayOverlay`. |

### 3.4 Card Widget Mapping & Date/Cascade Edge Cases (`src/ui/card-shell.ts`)

| `CardNode` Condition | Rendered Control | Legacy Sync & Edge-Case Behavior |
| --- | --- | --- |
| `isSecurityHandoff === true` | **Security Handoff Card:** Lock icon, localized explanation (`CAPTCHA` / `OTP` / `LEGAL_CONSENT`), `"Spotlight on Original Form"` button, live completion badge. Mic button strictly hidden. | **Read-only from card.** Calls `syncer.spotlightElement()` persistently; listens to `onFieldValueChanged` to mark card completed once citizen finishes natively on the legacy DOM. |
| `controlKind === 'date'` | Clean visual `<input type="date">` selector + formatted preview. | **Bi-Directional Date Conversion:** On Card → Legacy (`injectValue`), convert ISO `YYYY-MM-DD` → `DD/MM/YYYY` when `outputDateFormat === 'DD/MM/YYYY'`. On initial card hydration AND Legacy → Card (`onFieldValueChanged`), run the **inverse conversion** (`DD/MM/YYYY` → `YYYY-MM-DD`, validating format before assignment) so `<input type="date">` never silently clears to `""`. |
| `controlKind === 'select'` | **Searchable Large-Tile Grid:** Filter box (when selectable options `> 6`) + `>= 48px` tappable tiles (filtering out disabled or `value === ""` placeholders). | **Empty Cascading Fallback:** If zero non-empty enabled options exist (e.g., citizen jumped via Section Pills to `Taluka` or `Village` before selecting `District`), render a clear localized prompt (`en`: *"Select the previous parent option first (e.g., District)"*, `hi`: *"कृपया पहले पिछला विकल्प चुनें (जैसे ज़िला)"*, `gu`: *"કૃપા કરીને પહેલા આગળનો વિકલ્પ પસંદ કરો (જેમ કે જિલ્લો)"*) with a quick `"Go to Previous Step"` button. |
| `controlKind === 'radio'` / `'checkbox_group'` | Large `>= 48px` pictorial option cards (single-select for `radio`, multi-select toggle pills for `checkbox_group`). | Injects `string` (`radio`) or fresh `string[]` copy (`checkbox_group`). |
| `controlKind === 'checkbox'` | Large single Yes/No toggle card. | Injects `boolean`. |
| `controlKind === 'number'` or `mobile_no` / `pincode` / `aadhaar_id` | Large-font numeric input (`inputmode="numeric"`) + inline SVG document cue when `svgCueMarkup` is present. | Always live-syncs cleaned string via `injectValue()`. |
| `controlKind === 'text'` / `'textarea'` | High-contrast input/textarea + inline SVG cue if present + `"Auto-Extracted"` badge when `isGeneric === true`. | Always live-syncs string via `injectValue()`. |

### 3.5 `XRayOverlay` Architecture (`src/ui/xray-overlay.ts`)
* **Host Isolation:** Appends `<div data-sahaj-xray-host="true">` to `targetDoc.body` with an open Shadow DOM containing a `position: fixed; inset: 0; pointer-events: none; z-index: 2147483646; overflow: hidden;` layer.
* **Geometry Sync Loop:** Stores `(violation, boxEl)` pairs. On `render()`, `scroll` (`{ capture: true, passive: true }` on `targetWin` and `targetDoc`), and `resize`, schedules a single coalesced `requestAnimationFrame` callback (`if (rafId !== null) return`).
* **Viewport Culling:** Inside the `rAF` pass, reads `violation.element.getBoundingClientRect()`. If `rect.width <= 0 || rect.height <= 0` or completely outside `[0..innerWidth, 0..innerHeight]`, sets `boxEl.style.display = 'none'`; otherwise applies `transform: translate3d(left, top, 0)` + `width`/`height` for 60fps alignment.
* **Teardown:** `destroy()` cancels pending `rafId`, removes `scroll`/`resize` listeners from `targetWin` and `targetDoc`, and removes `[data-sahaj-xray-host]`.

---

## 4. Dual-Mode Host Shell Architecture

### 4.1 Expo Split-Screen Workbench (`index.html` + `src/workbench/main.ts`)
* **Layout:** Full-viewport CSS Grid split: left pane (`~55%`) holds a top bar (Portal Switcher: *Gujarat Income Certificate* vs. *AnyROR 7/12 Land Record*, plus Reset Portal button) above a same-origin `<iframe id="portal-frame" src="/portals/gujarat-income.html">`; right pane (`~45%`, min `420px`) hosts the `SahajPanel` Shadow DOM mount.
* **Portal Switch Lifecycle (Strict Host Ownership):**
  1. User selects a different portal or clicks Reset.
  2. Host calls `currentPanel?.destroy()` followed by `currentEngine?.destroy()` (tearing down UI, X-Ray overlay, `MutationObserver`s, spotlight halos, listeners, and `SpeechSynthesis`).
  3. Set `iframe.src = nextPortalUrl`.
  4. On `iframe` `load` event, acquire `const doc = iframe.contentDocument`, construct `currentEngine = new SahajEngine(doc)`, run `currentEngine.audit()` and `currentEngine.compile()`, and call `currentPanel.mount(rightPaneHost, currentEngine, workbenchPanelOptions)`.
* **Zero-Network Proof Badge (`PerformanceObserver`):**
  * Instantiated once on Workbench boot watching `entryTypes: ['resource']`.
  * For every `PerformanceResourceTiming` entry, parse `const url = new URL(entry.name, window.location.href)` and count ONLY entries where `(url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== window.location.origin`.
  * Displays green `"0 B sent (Local-Only)"` when external count is `0`.
  * *Disclosure Accuracy Note:* Chromium's `SpeechRecognition` routes audio through internal browser services rather than `PerformanceResourceTiming`; therefore the explicit `"Online Browser Speech Active"` warning pill inside `SahajPanel` is the authoritative privacy disclosure when voice dictation is toggled ON, while `PerformanceObserver` proves zero outbound script/DOM network exfiltration.

### 4.2 Manifest V3 Extension (`public/manifest.json`, `src/extension/`)
* **Manifest Contract (`public/manifest.json`):**
  * `manifest_version: 3`
  * `"action": {}` (no `default_popup` so `chrome.action.onClicked` fires)
  * `"permissions": ["activeTab", "scripting"]` (strictly no `host_permissions`, `storage`, `tabs`, or `cookies`)
  * `"background": { "service_worker": "background.js", "type": "module" }`
* **Service Worker (`src/extension/background.ts`):**
  * Listens to `chrome.action.onClicked.addListener((tab) => { ... })`.
  * Guards `tab.id !== undefined` and runs `chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] })`.
* **Idempotent Content Script (`src/extension/content.ts`):**
  * Defines `const TOGGLE_KEY = Symbol.for('sahaj.gov.toggle')`.
  * Reads `const winStore = window as unknown as Record<symbol, unknown>`.
  * **Already mounted path:** If `typeof winStore[TOGGLE_KEY] === 'function'`, invoke `(winStore[TOGGLE_KEY] as () => void)()` and `return` immediately.
  * **First mount path:**
    1. Create `<div data-sahaj-drawer-host="true">` appended to `document.body` (`position: fixed; top: 0; right: 0; height: 100vh; width: 420px; z-index: 2147483647`).
    2. Construct `const engine = new SahajEngine(document)`, run `engine.audit()` + `engine.compile()`, and mount `SahajPanel` with collapse and full-close callbacks.
    3. **Collapse/Hide Handler:** Shrinks host to a compact edge pill (`~48px`), calls `panel.onHidden()` (which cancels `SpeechSynthesis`, stops `SpeechRecognition`, calls `syncer.clearSpotlight()`, and hides `XRayOverlay`). Clicking the pill or extension icon restores full `420px` width.
    4. **Full Close / Destroy Handler (No Bricking):** Calls `panel.destroy()`, calls `engine.destroy()`, removes `[data-sahaj-drawer-host]`, and **deletes `delete winStore[TOGGLE_KEY]`** so subsequent clicks on the browser extension icon cleanly remount from scratch.

---

## 5. Local Portal Clone Architecture (`public/portals/`)

Both clones are static, offline, single-file HTML documents with zero external URLs/fonts/images designed to exercise every audit heuristic and compiler path deterministically:

### 5.1 `public/portals/gujarat-income.html` (Gujarat Income & Domicile Certificate)
* **Layout & Friction (triggers all 7 GIGW categories, natural score `<= 45`):**
  * Valid HTML5 nested grey tables (`<table><tr><td><table>...</table></td></tr></table>`, depth `>= 2`).
  * Classic `#E8EFF7` / `#F2F2F2` table backgrounds with low-contrast `#888888` / `#999999` `11px` text (`contrast < 4.5:1`).
  * **25–28 cramped visible inputs** across 4 `colspan` section header rows (*Applicant Personal Details*, *Residential Address*, *Ration Card & Family Income*, *Verification & Declaration*) triggering `COGNITIVE_OVERLOAD`.
  * Authentic ASP.NET WebForms IDs (`ctl00_ContentPlaceHolder1_txtAppNm`, `ctl00_ContentPlaceHolder1_txtFthNm`, `ctl00_ContentPlaceHolder1_ddlDist`, `ctl00_ContentPlaceHolder1_ddlTaluka`, `ctl00_ContentPlaceHolder1_ddlVillage`, etc.) with `<label>` deliberately omitted on most inputs and plain text + `<font color="red">*</font>` required markers placed in the preceding `<td>`.
  * Micro controls (`< 44×44px`), positive `tabindex="5"` traps, and a clickable `<div onclick="...">` help trigger lacking `tabindex`.
  * Bureaucratic jargon (`Ration Card BarCode No.`, `Taluka`, `Mamlatdar Office`, `C/O`, `Domicile Affidavit`, `Creamy Layer`, `Khata No.`).
* **Enabled Async Cascade (`setTimeout(..., 80)`):**
  * `District` (`Vadodara`, `Ahmedabad`, `Surat`) → repopulates `Taluka` (Vadodara: `Waghodia`, `Vadodara Rural`, `Savli`, `Padra`, `Karjan`) → repopulates `Village` (Waghodia: `Limda`, `Pipaliya`, `Amodar`, `Madodhar`). All cascading `<select>` controls stay **enabled** at all times with an initial `<option value="">-- Select --</option>`.
* **Security Handoff & v1 Submit:**
  * Offline `<canvas id="captchaCanvas">` drawing 5 random alphanumeric characters + adjacent text input + 20-word legal declaration checkbox + native submit button (`event.preventDefault()` → validates required fields, CAPTCHA, and consent → renders an inline green confirmation banner with reference ID without navigating or reloading).

### 5.2 `public/portals/gujarat-712.html` (AnyROR 7/12 Land Record Lookup)
* Rigid nested blue/grey table layout, `11px` low-contrast text, missing `<label for>`, micro controls, and `7/12` / `Mouje` / `Khata No.` / `Survey/Block No.` jargon.
* **4-Level Enabled Async Cascade (`setTimeout(..., 80)`):**
  1. `District`: `Vadodara`, `Anand`, `Bharuch`
  2. `Taluka`: Vadodara → `Waghodia`, `Savli`, `Padra`
  3. `Village (Mouje)`: Waghodia → `Limda`, `Pipaliya`, `Amodar`, `Madodhar`
  4. `Survey / Block No.`: dynamically populated options (`102/A`, `145`, `218/2`)
* Offline `<canvas>` CAPTCHA + adjacent text input + native `"Get Record Detail"` submit button (`event.preventDefault()` → validates cascade + CAPTCHA → renders an inline green confirmation banner displaying a formatted static mock 7/12 RoR summary containing `Khata No.`, `Survey No.`, `Mouje`, and `Hectare-Are-Sq.m` without reloading).

---

## 6. Build, Bundling & Verification Pipeline

### 6.1 Vite & Vitest Build Topology
Three explicit Vite configs prevent Rollup multi-entry IIFE errors, pin exact MV3 filenames, prevent stray `style.css` emission, and keep `public/portals/` out of `dist/extension/`:

| Command | Config File | Entry | Exact Output | Critical Flags |
| --- | --- | --- | --- | --- |
| `npm run build` | `vite.config.ts` *(imports `defineConfig` from `'vitest/config'`)* | `index.html` | `dist/workbench/` | `publicDir: 'public'`, `build.outDir: 'dist/workbench'`, `emptyOutDir: true`. |
| `npm run build:ext` (Pass 1) | `vite.ext.content.config.ts` | `src/extension/content.ts` | `dist/extension/content.js` | `publicDir: false`, `build.emptyOutDir: true`, `lib: { entry, name: 'SahajGovContent', formats: ['iife'], fileName: () => 'content.js' }`, `rollupOptions.output.inlineDynamicImports: true`. **Zero non-`?inline` CSS imports** so no `style.css` is emitted. |
| `npm run build:ext` (Pass 2) | `vite.ext.bg.config.ts` | `src/extension/background.ts` | `dist/extension/background.js` + `dist/extension/manifest.json` | `publicDir: false`, `build.emptyOutDir: false`, `lib: { entry, formats: ['es'], fileName: () => 'background.js' }`, custom `closeBundle` plugin copying **only** `public/manifest.json` → `dist/extension/manifest.json`. |
| `npm test` | `vite.config.ts` (`test` block) | `tests/**/*.test.ts` | Console exit code | `test: { environment: 'jsdom', globals: true }` (compatible whether the blind Test-Writing LLM uses explicit `vitest` imports or globals). |

### 6.2 Dual-LLM Execution & Verification Gate
1. **Phase A (Test-Writing LLM):** Scaffolds `tests/helpers/mock-env.ts`, `tests/unit/*.test.ts`, `tests/integration/syncer-and-cascade.test.ts`, and `tests/purity.test.ts` strictly from `spec.md` v1.4.
2. **Phase B (Developer LLM):** Implements ambient type declarations & configs → `src/core/` (following §2.1 DAG) → `public/portals/` → `src/ui/` (Option A) → `src/workbench/` → `src/extension/`.
3. **Verification Gates (Must All Pass Green):**
   * `npx tsc --noEmit` exits `0`.
   * `npm test` exits `0` with zero modifications under `tests/` (including `tests/purity.test.ts`).
   * `npm run build` produces `dist/workbench/`.
   * `npm run build:ext` produces `dist/extension/` containing **strictly** `{ manifest.json, background.js, content.js }` (no `style.css`, no `portals/`, no `.iife.js` / `.mjs` suffixes).

---

## 7. Architectural Hazard & Mitigation Matrix

| Known Hazard | Architectural Layer | Enforced Mechanism |
| --- | --- | --- |
| Missing `?inline` CSS or `chrome.*` types breaking `tsc --noEmit` | `src/vite-env.d.ts`, `src/extension/chrome.d.ts` | Explicit Vite client reference and Chrome MV3 ambient types in Tier 0. |
| Blind Test LLM omitting explicit `vitest` imports | `vite.config.ts` | Set `test: { environment: 'jsdom', globals: true }`. |
| Vite library mode emitting `content.iife.js`, `background.mjs`, or stray `style.css` | `vite.ext.*.config.ts` | Pin `fileName: () => 'content.js'` / `'background.js'`, enforce `?inline` CSS everywhere, `publicDir: false`. |
| Double engine instantiation or dangling listeners across Workbench/Extension | `src/ui/panel.ts` + host shells | Host exclusively owns `SahajEngine` creation & `engine.destroy()`; injects `engine` into `SahajPanel.mount()`. |
| Cross-iframe `Illegal invocation` on native `.value` setters | `src/core/syncer.ts` | Resolve prototype setters via `el.ownerDocument.defaultView` and check `el.tagName` instead of `instanceof`. |
| `LEGAL_CONSENT` readback reading `.value` instead of `.checked`, or mutated `string[]` breaking dedup | `src/core/syncer.ts` | Check `card.securityKind === 'LEGAL_CONSENT'` / checkbox `type` explicitly on readback; store/emit shallow copies `[...arr]`. |
| `<input type="date">` clearing to `""` on `DD/MM/YYYY` hydration | `src/ui/card-shell.ts` | Bi-directional converter (`YYYY-MM-DD` ↔ `DD/MM/YYYY`) applied on both `injectValue` and card hydration / `onFieldValueChanged`. |
| Stale highlight halo left on legacy DOM after card navigation or drawer close | `src/core/syncer.ts` | Track `activeSpotlight` (saved inline styles + timer) and invoke `clearSpotlight()` on nav, mode switch, hide, and `destroy()`. |
| Clearing/breaking a valid field leaving `card.completed === true` | `src/ui/panel.ts` | Always live-sync non-security edits via `injectValue()` while displaying inline `validateCardValue()` errors. |
| Extension icon bricked after user clicks full-close | `src/extension/content.ts` | Delete `winStore[TOGGLE_KEY]` on full close/destroy so next icon click cleanly remounts. |
| Infinite sync loops & dropped two-hop `<select>` cascades | `src/core/syncer.ts` | `isSyncing` `try/finally` lock + direct element listeners + value-equality dedup + batched `Set<string>` `MutationObserver` dispatching synthetic `change` on stale reset. |
