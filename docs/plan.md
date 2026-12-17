# Sahaj-Gov — Implementation Execution Plan (`plan.md` v1.1 — Locked)

> **Owner:** Developer LLM (and Human Operator for M14).
> **Context Isolation:** This plan covers **implementation only** (`src/`, `public/`, `index.html`, and build configs). Test authoring is managed separately via `tests-plan.md`; the `tests/` directory is treated as a **read-only black-box verification gate** that the Developer LLM MUST NEVER create, edit, disable, or delete.
> **Authoritative References:** `spec.md` (v1.4, §§1–6 & §8 only) and `architecture.md` (v1.1).

---

## Fresh-Context Session Protocol (Use for Every Milestone)

1. Open a **brand-new context window**.
2. Provide ONLY:
   * This milestone's block from `plan.md`
   * The exact sections of `spec.md` and `architecture.md` listed in **Read Scope**
   * Existing files listed in **Upstream Code Dependencies** (never dump the entire repo or `tests/`)
3. After implementation, run every command in **Reverification Gate** locally.
4. Confirm `git diff --name-only tests/` is empty (from M1 onward) and commit immediately on green (`git commit -m "feat(mX): ..."`).

---

## Milestone Progress Tracker

| ID | Phase | Scope | Primary Verification Gate | Status |
| --- | --- | --- | --- | --- |
| **M0** | Infra | Repo scaffold, Vite/Vitest configs, ambient types, MV3 manifest | `npm install` + `npx tsc --noEmit` | [ ] |
| — | *Pause* | *Populate & commit `tests/` externally via `tests-plan.md` before starting M1* | `tests/` locked read-only | [ ] |
| **M1** | Core T0 | `src/core/types.ts`, `src/core/env.ts` | `npx tsc --noEmit` | [ ] |
| **M2** | Core T1 | `src/core/visibility.ts`, `src/core/contrast.ts` | `npx vitest run tests/unit/contrast.test.ts` | [ ] |
| **M3** | Core T1/2 | `src/core/registry.ts`, `src/core/classifier.ts` | `npx tsc --noEmit` + 22-intent audit | [ ] |
| **M4** | Core T2 | `src/core/extractor.ts`, `src/core/security.ts` | `npx vitest run tests/unit/extractor-and-security.test.ts` | [ ] |
| **M5** | Core T3 | `src/core/auditor.ts` | `npx vitest run tests/unit/auditor.test.ts` | [ ] |
| **M6** | Core T3 | `src/core/compiler.ts` | `npx vitest run tests/unit/classifier-and-compiler.test.ts` | [ ] |
| **M7** | Core T4 | `src/core/syncer.ts`, `src/core/index.ts` (`SahajEngine`) | `npx vitest run tests/unit/ tests/integration/` | [ ] |
| **M8** | Portals | `public/portals/gujarat-income.html`, `public/portals/gujarat-712.html` | `npx vitest run tests/purity.test.ts` | [ ] |
| **M9** | UI Base | `src/ui/styles.css`, `src/ui/xray-overlay.ts`, `src/ui/voice.ts` | `npx tsc --noEmit` + `purity.test.ts` | [ ] |
| **M10** | UI Views | `src/ui/audit-panel.ts`, `src/ui/card-shell.ts` | `npx tsc --noEmit` + `purity.test.ts` | [ ] |
| **M11** | UI Shell | `src/ui/panel.ts` (`SahajPanel` 4-slot Shadow DOM) | `npx tsc --noEmit` + `purity.test.ts` | [ ] |
| **M12** | Workbench | `index.html`, `src/workbench/main.ts` | `npm run build` → `dist/workbench/` | [ ] |
| **M13** | Extension | `src/extension/background.ts`, `src/extension/content.ts` | `npm run build:ext` → exact 3 files | [ ] |
| **M14** | Release | Full automated gate + 90-second Expo booth rehearsal | 100% green + 0 B Network proof | [ ] |

---

## Phase 0 — Workspace & Build Infrastructure

### M0: Repository Scaffold, Tooling, Ambient Types & MV3 Manifest
* **Read Scope:** `spec.md` §1.1, §1.2, §2, §6; `architecture.md` §1, §4.2, §6.1.
* **Upstream Code Dependencies:** None (greenfield repo).
* **Deliverables (Create):**
  * `package.json` — mandatory devDependencies: `typescript`, `vite`, `vitest`, `jsdom`, `@types/node`; scripts:
    * `"dev": "vite"`
    * `"build": "tsc --noEmit && vite build"`
    * `"build:ext": "vite build --config vite.ext.content.config.ts && vite build --config vite.ext.bg.config.ts"`
    * `"test": "vitest run"`
  * `tsconfig.json` — `"strict": true`, `"target": "ES2022"`, `"module": "ESNext"`, `"moduleResolution": "Bundler"`, `"lib": ["ES2022", "DOM", "DOM.Iterable"]`, `"noEmit": true`, `"include": ["src", "vite*.ts"]`, `"exclude": ["tests", "dist"]` (critical so `npx tsc --noEmit` never fails on locked `tests/` during M1–M6 or if `tests/` uses Vitest globals).
  * `vite.config.ts` — imports `defineConfig` from `'vitest/config'`; `publicDir: 'public'`, `build: { outDir: 'dist/workbench', emptyOutDir: true }`, `test: { environment: 'jsdom', globals: true }`.
  * `vite.ext.content.config.ts` — single entry `src/extension/content.ts`, `publicDir: false`, `build: { outDir: 'dist/extension', emptyOutDir: true, lib: { entry: 'src/extension/content.ts', name: 'SahajGovContent', formats: ['iife'], fileName: () => 'content.js' }, rollupOptions: { output: { inlineDynamicImports: true } } }`.
  * `vite.ext.bg.config.ts` — single entry `src/extension/background.ts`, `publicDir: false`, `build: { outDir: 'dist/extension', emptyOutDir: false, lib: { entry: 'src/extension/background.ts', formats: ['es'], fileName: () => 'background.js' } }` + `closeBundle` plugin copying **only** `public/manifest.json` → `dist/extension/manifest.json`.
  * `src/vite-env.d.ts` — `/// <reference types="vite/client" />`.
  * `src/extension/chrome.d.ts` — minimal ambient declarations for `chrome.action.onClicked` and `chrome.scripting.executeScript`.
  * `public/manifest.json` — valid MV3 manifest with required Chrome metadata AND least-privilege permissions:
    * `"manifest_version": 3`
    * `"name": "Sahaj-Gov"`
    * `"version": "1.0.0"`
    * `"description": "Zero-backend client-side accessibility compiler for legacy Indian e-governance portals"`
    * `"action": {}` (strictly NO `default_popup`)
    * `"permissions": ["activeTab", "scripting"]` (strictly NO `host_permissions`)
    * `"background": { "service_worker": "background.js", "type": "module" }`
  * `index.html` — minimal valid offline HTML stub (`<script type="module" src="/src/workbench/main.ts"></script>`, zero external URLs).
* **Out of Scope:** Do NOT create any files in `src/core/`, `src/ui/`, `public/portals/`, or `tests/`.
* **Reverification Gate:**
  1. `npm install` exits `0`.
  2. `npx tsc --noEmit` exits `0`.
  3. Confirm `public/manifest.json` parses as valid JSON with `manifest_version === 3`, non-empty `name` and `version`, `action` present without `default_popup`, `background.type === "module"`, `permissions` strictly `["activeTab", "scripting"]`, and no `host_permissions`.

> **Handoff Point:** Pause here, execute `tests-plan.md` in an isolated context to generate and commit `tests/`, then resume below with `tests/` strictly read-only.

---

## Phase 1 — Core Compiler Engine (`src/core/` Bottom-Up DAG)

### M1: Core Tier 0 — Domain Contracts (`types.ts`) & `DomEnv` Seam (`env.ts`)
* **Read Scope:** `spec.md` §3; `architecture.md` §2.1 (Tier 0), §2.2.
* **Upstream Code Dependencies:** `tsconfig.json`, `src/vite-env.d.ts`.
* **Deliverables (Create):**
  * `src/core/types.ts` — Exact exported type/interface definitions from `spec.md` §3 (`Locale`, `ViolationType`, `AuditReport`, `RawControlKind`, `ControlKind`, `SecurityKind`, `OptionItem`, `FieldConstraints`, `ExtractedField`, `CivicIntentEntry`, `CardNode`, `SectionTab`, `FormAST`, `ValidationResult`).
  * `src/core/env.ts` — `RectLike`, `StyleLike`, `DomEnv`, and `createBrowserDomEnv(win: Window): DomEnv` (using owning `win.getComputedStyle` safely across frames).
* **Out of Scope:** No logic modules yet; do not touch `tests/`.
* **Reverification Gate:**
  1. `npx tsc --noEmit` exits `0`.
  2. Cross-check every exported interface and field name against `spec.md` §3.

### M2: Core Tier 1 — Visibility Predicates (`visibility.ts`) & WCAG Contrast (`contrast.ts`)
* **Read Scope:** `spec.md` §4.1, §4.2 (Contrast Math); `architecture.md` §2.1 (Tier 1), §2.2.
* **Upstream Code Dependencies:** `src/core/types.ts`, `src/core/env.ts`.
* **Deliverables (Create):**
  * `src/core/visibility.ts` — `isElementVisible(el, env?)` (excludes `type="hidden"`, `hidden`, `aria-hidden="true"`, non-rendered/option tags `HEAD/TITLE/META/LINK/SCRIPT/STYLE/NOSCRIPT/TEMPLATE/OPTION/OPTGROUP/DATALIST`, `display:none`, `visibility:hidden`, `opacity:0`, `0×0` rects), `isActionableControl(el, env?)` (excludes `submit/button/reset/image/file`, `disabled`, `readonly`), and `hasDirectNonWhitespaceText(el)`.
  * `src/core/contrast.ts` — `RgbaColor`, `parseCssColor()` (`transparent`, `#RGB/#RGBA/#RRGGBB/#RRGGBBAA`, `rgb()`, `rgba()`, CSS Color 4 space syntax, basic named colors), `compositeOver()`, `resolveEffectiveBackground()` (ancestor opaque walk defaulting to `#FFFFFF`), and `computeContrastRatio()`.
* **Out of Scope:** Do not implement `auditor.ts`; do not touch `tests/`.
* **Reverification Gate:**
  1. `npx tsc --noEmit` exits `0`.
  2. `npx vitest run tests/unit/contrast.test.ts` exits `0`.

### M3: Core Tier 1/2 — Canonical Civic Intent Registry (`registry.ts`) & Intent Classifier (`classifier.ts`)
* **Read Scope:** `spec.md` §4.3 B.3, §6 (#1–#3); `architecture.md` §2.1 (Tier 1–2).
* **Upstream Code Dependencies:** `src/core/types.ts`.
* **Deliverables (Create):**
  * `src/core/registry.ts` — `CIVIC_INTENT_REGISTRY` containing all **22 required canonical intents** with natural `en`, `hi`, and `gu` questions + hints, `validationRegex`, `expectedControl`, `maxLengthHint`, `svgCueId` (wired for `aadhaar_id`, `ration_card_no`, `survey_block_no`, `khata_no`), `recommendedWidget` (`date_picker`, `tile_grid`, `numeric_keypad`, `text`, `yes_no`), and `SVG_DOCUMENT_CUES` (crisp inline `<svg xmlns="http://www.w3.org/2000/svg">` graphics for Ration Card, redacted `XXXX XXXX XXXX` Aadhaar outline, Electricity Bill, and 7/12 Survey/Khata extract). **Hard rules:** Do NOT include bare `"name"` in `applicant_name.keywords`; do NOT mention any banned clone tokens (`txtAppNm`, `txtFthNm`, `ddlDist`, `waghodia`, `limda`, etc.) even in JSDoc comments.
  * `src/core/classifier.ts` — `matchCivicIntent(field)` implementing:
    * Deduplicated stop-word set
    * `normalizeText`: lowercase → strip possessives `/'s\b/` → replace `/` with space except protected `s/o`, `d/o`, `w/o`, `c/o`, `7/12` → punctuation cleanup
    * Independent channel scoring (`Math.max(labelScore, attrScore * 0.9)`)
    * Exact bare `"name"` special case for `applicant_name` only
    * Whole-phrase boundary scoring (`0.80 + min(0.15, wordCount * 0.05)`) + stop-word-filtered token overlap (`* 0.75`) + constraint bonuses (`+0.05` each when `baseScore > 0`) + specificity tie-breaking + `0.60` threshold.
* **Out of Scope:** Do not implement `compiler.ts`; zero clone IDs or Vadodara demo strings anywhere in `src/core/` (including comments); do not touch `tests/`.
* **Reverification Gate:**
  1. `npx tsc --noEmit` exits `0`.
  2. Verify all 22 intent IDs from `spec.md` §4.3 B.3 exist with non-empty `en`/`hi`/`gu` strings, valid `svgCueId` keys matching `SVG_DOCUMENT_CUES`, and zero bare `"name"` keyword.

### M4: Core Tier 2 — DOM Extractor (`extractor.ts`) & Structural Security Classifier (`security.ts`)
* **Read Scope:** `spec.md` §4.3 B.1, §4.3 B.2, §6 (#1); `architecture.md` §2.1 (Tier 2), §2.2.
* **Upstream Code Dependencies:** `src/core/types.ts`, `src/core/env.ts`, `src/core/visibility.ts`.
* **Deliverables (Create):**
  * `src/core/extractor.ts` — `tokenizeAttribute()`, `resolveLabel()` (returning `{ text, tier, hasRequiredMarker }`), and `extractFields(doc, env?)` scoped to `doc.body`:
    * Maps `email/tel/url/search/password` → `'text'`; ALWAYS preserves `RawControlKind` (never emits `'security_handoff'`).
    * Guards `minLength`/`maxLength` against DOM `-1` (`hasAttribute` + `>= 0`).
    * Groups radios & 2+ same-name checkboxes with group-level label resolution (`<fieldset><legend>` → `radiogroup` ARIA → preceding `<td>` → container text → Tier 3 `name`).
    * Tier 1 (`aria-labelledby`, `aria-label`, `label[for]` loop safe for `$`/`:`, enclosing `<label>`); Tier 2 (following sibling text & following non-control `<td>` + right-side rect for `radio`/`checkbox`; preceding `<td>`, preceding inline, left/above rect for others); Tier 3 two-phase tokenization (delimiter split + container regex `/^(ctl\d+|contentplaceholder\d*|main|form\d*)$/i` strip **before** camelCase split + Hungarian strip + abbreviation expansion).
    * **Hard rule:** Do NOT write banned clone ID examples (`txtAppNm`, `txtFthNm`, `ddlDist`, etc.) anywhere in `extractor.ts` or `security.ts`, including JSDoc comments.
  * `src/core/security.ts` — `classifySecurityControl(field, doc, env?)`:
    * Negative guards checked FIRST (`security deposit`, `social security`, `security guard`, `verification officer`, `confirm email/mobile/phone/account`, ID number inputs).
    * Scoped structural CAPTCHA rules (max-2-control `<tr>`, single-control non-`<form>`/`<body>` parent, directional sibling distance `<= 2` blocking preceding inputs when another `text`/`number` input follows the media sibling) + lexical CAPTCHA + OTP (`maxLength <= 8`) + `LEGAL_CONSENT` (`>= 15` words or declaration regex on standalone `checkbox`).
* **Out of Scope:** Do not touch `tests/`.
* **Reverification Gate:**
  1. `npx tsc --noEmit` exits `0`.
  2. `npx vitest run tests/unit/extractor-and-security.test.ts` exits `0`.

### M5: Core Tier 3 — GIGW 3.0 & WCAG Friction Auditor (`auditor.ts`)
* **Read Scope:** `spec.md` §4.2, §6 (#4); `architecture.md` §2.1 (Tier 3).
* **Upstream Code Dependencies:** `src/core/types.ts`, `src/core/env.ts`, `src/core/visibility.ts`, `src/core/contrast.ts`, `src/core/extractor.ts`.
* **Deliverables (Create):**
  * `src/core/auditor.ts` — `auditDocument(doc, env?)` scoped strictly to `doc.body` (empty `doc.body` returns `frictionScore: 100`, `'ACCESSIBLE'`):
    * Implements all 7 `ViolationType` heuristics per `spec.md` §4.2 (valid `aria-labelledby` resolution, `width < 44 || height < 44`, `<table>` flagged once, direct-text contrast with bold/large-text parsing, positive `tabindex` & clickable non-focusables, UI allowlist + date-guarded `(?<![\d/])7\/12(?![\d/])` jargon, `COGNITIVE_OVERLOAD` using `extractFields(doc, env).length >= 20`).
    * Exact capped deduction formula (`-25, -20, -15, -15, -10, -8, -7`) and rating bands (`0..45 HIGH_FRICTION`, `46..74 MODERATE_FRICTION`, `75..100 ACCESSIBLE`).
* **Out of Scope:** Do not touch `tests/`.
* **Reverification Gate:**
  1. `npx tsc --noEmit` exits `0`.
  2. `npx vitest run tests/unit/auditor.test.ts` exits `0`.

### M6: Core Tier 3 — Canonical Form AST Compiler & Validator (`compiler.ts`)
* **Read Scope:** `spec.md` §4.3 B.4; `architecture.md` §2.1 (Tier 3).
* **Upstream Code Dependencies:** `src/core/types.ts`, `src/core/env.ts`, `src/core/extractor.ts`, `src/core/security.ts`, `src/core/registry.ts`, `src/core/classifier.ts`.
* **Deliverables (Create):**
  * `src/core/compiler.ts` — `isValueEmpty()`, `isCardCompleted()`, `recomputeSectionProgress()`, `compileFormAST(doc, env?)`, `validateCardValue(card, value)`:
    * `formId`: `doc.querySelector('form')?.id || 'sahaj-form-0'`.
    * 1-field-per-card compilation, first-seen `SectionTab[]` merge, Date promotion (`DD/MM/YYYY` vs `YYYY-MM-DD`), intent `validationRegex` copy, and `card.svgCueMarkup` hydration from `SVG_DOCUMENT_CUES[intent.svgCueId]` when matched.
    * Security Handoff promotion (`isSecurityHandoff: true`, `isGeneric: false`, `controlKind: 'security_handoff'`, `intentId: null`) with dedicated localized `en`/`hi`/`gu` `question` and `hint` strings for each `SecurityKind` (`CAPTCHA`, `OTP`, `LEGAL_CONSENT`).
    * Generic card fallback (`confidence < 0.60`): `question.en = question.hi = question.gu = field.rawLabel || 'Portal Input'` (zero token stitching).
    * Full validation: `REQUIRED` (including boolean `false`), `INVALID_DATE` (strict fixed-width + `Date.UTC` round-trip), `INVALID_OPTION` (`select`, `radio`, `checkbox_group`), `number` finiteness (`PATTERN_MISMATCH`) & `min`/`max` (`OUT_OF_RANGE`), space-stripping for `aadhaar_id`/`mobile_no`, `MIN_LENGTH`/`MAX_LENGTH`, full-string anchored HTML5 `pattern` in `try/catch`, localized `en`/`hi`/`gu` error messages.
* **Out of Scope:** Do not touch `tests/`.
* **Reverification Gate:**
  1. `npx tsc --noEmit` exits `0`.
  2. `npx vitest run tests/unit/classifier-and-compiler.test.ts` exits `0`.

### M7: Core Tier 4 — Bi-Directional `DomSyncer` (`syncer.ts`) & `SahajEngine` Facade (`index.ts`)
* **Read Scope:** `spec.md` §3, §4.4, §6 (#5); `architecture.md` §2.1 (Tier 4), §2.2, §2.3, §2.4.
* **Upstream Code Dependencies:** All `src/core/*.ts` files.
* **Deliverables (Create):**
  * `src/core/syncer.ts` — `SyncCallbacks`, `DomSyncer`:
    * `WeakMap<HTMLElement, string>` + idempotent direct element `input`/`change` listeners (captures non-bubbling events).
    * `isSyncing` `try/finally` re-entrancy lock; owning-window native prototype setters; `tagName` checks (no cross-frame `instanceof`); Security Handoff immutability (`injectValue` returns `false`); shallow-copied `[...arr]` for `checkbox_group`.
    * Element-aware legacy readback (explicitly reading `.checked` for `LEGAL_CONSENT` / checkbox inputs) + value-equality deduplication.
    * Tracked `activeSpotlight` with `spotlightElement()` (guarded `scrollIntoView`, persistent for Security Handoff) and `clearSpotlight()`.
    * Batched `Set<string>` `MutationObserver` (`debounceMs = 150`) resetting stale `<select>` via native setter + synthetic `change` under `isSyncing = true` so multi-hop cascades clear cleanly; emits `onOptionsMutated` for both `clearedValue: true` and `false`.
    * Full cleanup in `destroy()`.
  * `src/core/index.ts` — Barrel re-exports of all `src/core/*` modules + `SahajEngine` class implementing the lifecycle state machine in `architecture.md` §2.3 (`audit()`, `compile()`, lazy `attach()`, getters, `destroy()`).
* **Out of Scope:** Do not touch `tests/`.
* **Reverification Gate:**
  1. `npx tsc --noEmit` exits `0`.
  2. `npx vitest run tests/unit/ tests/integration/` exits `0`.

---

## Phase 2 — Offline Legacy Portal Clones (`public/portals/`)

### M8: Self-Contained Legacy Portal Clones (`gujarat-income.html` & `gujarat-712.html`)
* **Read Scope:** `spec.md` §5, §6 (#2); `architecture.md` §5.
* **Upstream Code Dependencies:** None (standalone offline HTML/CSS/JS).
* **Deliverables (Create):**
  * `public/portals/gujarat-income.html` — Single offline HTML file (zero external URLs/fonts/images):
    * Valid HTML5 nested grey tables (`<table><tr><td><table>...</table></td></tr></table>`, depth `>= 2`), `#E8EFF7`/`#F2F2F2` cells with low-contrast `#888888`/`#999999` 11px text.
    * **25–28 visible inputs** across 4 `colspan` section header rows (*Applicant Personal Details*, *Residential Address*, *Ration Card & Family Income*, *Verification & Declaration*) with ASP.NET IDs (`ctl00_ContentPlaceHolder1_txtAppNm`, `ctl00_ContentPlaceHolder1_txtFthNm`, `ctl00_ContentPlaceHolder1_ddlDist`, etc.), omitted `<label>`s, preceding `<td>` labels + `<font color="red">*</font>`, micro `<44px` controls, `tabindex="5"`, clickable `<div onclick="...">` without `tabindex`, and bureaucratic jargon (`Ration Card BarCode No.`, `Taluka`, `Mamlatdar Office`, `C/O`, `Domicile Affidavit`, `Creamy Layer`, `Khata No.`).
    * Enabled async cascade (`setTimeout(..., 80)`): `District` (`Vadodara`, `Ahmedabad`, `Surat`) → `Taluka` (Vadodara: `Waghodia`, `Vadodara Rural`, `Savli`, `Padra`, `Karjan`) → `Village` (Waghodia: `Limda`, `Pipaliya`, `Amodar`, `Madodhar`). **Empty-value cascade reset requirement:** When a parent `<select>` changes to `.value === ""`, its `change` listener MUST reset its child `<select>` back to `[<option value="">-- Select --</option>]` (never short-circuit) so `DomSyncer`'s synthetic `change` clears downstream selects. Keep all `<select>` elements **enabled**.
    * Offline `<canvas id="captchaCanvas">` (5 random alphanumeric chars + refresh button) + adjacent text input + 20-word legal declaration checkbox + native submit button (`event.preventDefault()` → validates required fields/CAPTCHA/consent → renders inline green confirmation banner with reference ID, zero navigation).
  * `public/portals/gujarat-712.html` — Single offline HTML file (zero external URLs):
    * Rigid nested blue/grey table layout, 11px low-contrast text, missing labels, micro controls, `7/12` / `Mouje` / `Khata No.` / `Survey/Block No.` jargon.
    * 4-level enabled async cascade (`setTimeout(..., 80)`): `District` (`Vadodara`, `Anand`, `Bharuch`) → `Taluka` (Vadodara: `Waghodia`, `Savli`, `Padra`) → `Village (Mouje)` (Waghodia: `Limda`, `Pipaliya`, `Amodar`, `Madodhar`) → `Survey / Block No.` (`102/A`, `145`, `218/2`). Apply the same **empty-value cascade reset requirement** at every level (`District`, `Taluka`, `Village`).
    * Offline `<canvas>` CAPTCHA + adjacent input + `"Get Record Detail"` submit button (`event.preventDefault()` → inline green confirmation banner showing formatted static 7/12 RoR summary: `Khata No.`, `Survey No.`, `Mouje`, `Hectare-Are-Sq.m`, zero reload).
* **Out of Scope:** Do not touch `src/` or `tests/`.
* **Reverification Gate:**
  1. `npx vitest run tests/purity.test.ts` exits `0`.
  2. Open both HTML files locally and verify zero console errors, working `80ms` cascades (including clearing child options when parent resets to `""`), and inline submit banners.

---

## Phase 3 — Shared Shadow DOM UI (`src/ui/` — Scoped 4-Slot Architecture)

### M9: DBIM Stylesheet (`styles.css`), `XRayOverlay` (`xray-overlay.ts`) & `VoiceController` (`voice.ts`)
* **Read Scope:** `spec.md` §1.1, §1.3, §4.5; `architecture.md` §3.1, §3.5.
* **Upstream Code Dependencies:** `src/core/types.ts`, `src/vite-env.d.ts`.
* **Deliverables (Create):**
  * `src/ui/styles.css` — High-contrast DBIM-inspired stylesheet (`>= 7:1` primary text, `>= 48px` tap targets, local `"Noto Sans Gujarati", "Noto Sans Devanagari", "Noto Sans", system-ui, sans-serif` stack, card/tile/pill/badge/toast/error styles, and `.audio-fallback-highlight` pulse animation). Imported strictly via `?inline`.
  * `src/ui/xray-overlay.ts` — `XRayOverlay` class mounting `<div data-sahaj-xray-host="true">` with Shadow DOM on `targetDoc.body`, fixed full-viewport `pointer-events: none` container (`z-index: 2147483646`), severity color boxes (`#DC2626` red, `#D97706` amber, `#2563EB` blue) + compact labels, coalesced `requestAnimationFrame` on `scroll` (`{ capture: true, passive: true }`) + `resize`, viewport culling, `show()`/`hide()`/`destroy()`, AND `focusElement(el: Element)` helper (scrolls any arbitrary audited `Element` like `<table>`, `<span>`, or `<div onclick>` into view and flashes its bounding box cleanly without needing `ast.elementMap`).
  * `src/ui/voice.ts` — `VoiceController`:
    * Declare minimal local TypeScript interfaces (`SpeechRecognitionLike`, `SpeechRecognitionEventLike`, `SpeechRecognitionErrorEventLike`) inside `voice.ts` (zero `any`) so `npx tsc --noEmit` passes under `strict: true`.
    * `speak(text, locale, onUnavailable)`: local `window.speechSynthesis` only (`gu-IN`→`gu`, `hi-IN`→`hi`, `en-IN`→`en`); cancels prior utterance; invokes `onUnavailable()` gracefully if unsupported or no matching voice exists.
    * `cancelSpeech()`: immediate `speechSynthesis.cancel()`.
    * `startRecognition(locale, onResult, onError)` / `stopRecognition()`: strictly lazy instantiation ONLY when called after user opt-in; surfaces `network`/`not-allowed`/`no-speech`/`aborted` via `onError` callback.
* **Out of Scope:** Zero non-`?inline` CSS imports; do not touch `tests/`.
* **Reverification Gate:**
  1. `npx tsc --noEmit` exits `0`.
  2. `npx vitest run tests/purity.test.ts` exits `0`.

### M10: Shared UI Views — `AuditPanel` (`audit-panel.ts`) & `CardShell` Widgets (`card-shell.ts`)
* **Read Scope:** `spec.md` §1.3, §4.3 B.3–B.4; `architecture.md` §3.1, §3.3, §3.4.
* **Upstream Code Dependencies:** `src/core/types.ts`, `src/core/compiler.ts`.
* **Deliverables (Create):**
  * `src/ui/audit-panel.ts` — Renders Friction Score gauge (`0–100`, rating badge `HIGH_FRICTION` / `MODERATE_FRICTION` / `ACCESSIBLE`), violation breakdown counts by `ViolationType`, and clickable violation rows invoking `onFocusViolation(el: Element)` (accepts any arbitrary DOM `Element`, including `<table>`, `<span>`, `<div onclick>`).
  * `src/ui/card-shell.ts` — Active card DOM builder + imperative patchers:
    * Question header (`[data-ref="card-question"]`), speaker button, opt-in mic button (strictly hidden when `card.isSecurityHandoff === true` or `!voiceOptIn`), `"Auto-Extracted"` badge when `card.isGeneric === true`, localized hint, and inline SVG cue container (`card.svgCueMarkup`).
    * Bi-directional date helpers (`isoToDmy` and `dmyToIso`) applied on both `onValueChange` and card hydration / `patchCardValueFromLegacy` so `<input type="date">` never clears to `""`.
    * Searchable large-tile grid (`select`) with empty-cascade prompt (`en`/`hi`/`gu`) + `"Go to Previous Step"` callback when zero selectable options exist.
    * Pictorial option cards (`radio`, `checkbox_group`), Yes/No toggle (`checkbox`), numeric input (`number` / `mobile_no` / `pincode` / `aadhaar_id`), text/textarea inputs.
    * Security Handoff card view (`CAPTCHA` / `OTP` / `LEGAL_CONSENT`) with lock icon, localized instructions, `"Spotlight on Original Form"` button, and live completion pill (`[data-ref="handoff-status"]`).
    * Imperative patch helpers (`patchCardError`, `patchCardValueFromLegacy`, `flashQuestionHighlight`) that **never** replace the active `<input>` element.
* **Out of Scope:** Do not build `panel.ts` or host shells yet; do not touch `tests/`.
* **Reverification Gate:**
  1. `npx tsc --noEmit` exits `0`.
  2. `npx vitest run tests/purity.test.ts` exits `0`.

### M11: Shared UI Orchestrator — Unified `SahajPanel` (`panel.ts`)
* **Read Scope:** `spec.md` §1.2, §1.3; `architecture.md` §2.3 (Single-Owner Rule), §3.1, §3.2, §3.3.
* **Upstream Code Dependencies:** `src/core/index.ts`, `src/ui/styles.css`, `src/ui/xray-overlay.ts`, `src/ui/voice.ts`, `src/ui/audit-panel.ts`, `src/ui/card-shell.ts`.
* **Deliverables (Create):**
  * `src/ui/panel.ts` — Export `SahajPanelOptions` and `SahajPanel`:
    * **Pinned Host Interface (`SahajPanelOptions`):**
      `{ showNetworkBadge?: boolean; initialNetworkBadgeText?: string; onCollapse?: () => void; onClose?: () => void }`
      plus public method `updateNetworkBadge(text: string, isExternal?: boolean): void` so M12 (`workbench/main.ts`) and M13 (`extension/content.ts`) never reach into Shadow DOM internals.
    * `mount(container: HTMLElement, engine: SahajEngine, options?: SahajPanelOptions): void` — consumes injected `engine` (NEVER constructs or destroys `engine`), ensures `audit()`/`compile()` exist, attaches `engine.attach(callbacks)`, mounts open Shadow DOM with `styles.css?inline` and the 4 persistent slots (`header`, `section-pills`, `main-slot`, `status-bar`).
    * Routes `AuditPanel`'s `onFocusViolation(el)` directly to `xrayOverlay.focusElement(el)` (never via `syncer.spotlightElement(fieldId)`).
    * Strict rendering discipline per `architecture.md` §3.3:
      * Structural `main-slot` re-render ONLY on mode switch, card navigation, locale switch, or `onOptionsMutated` for the currently active card.
      * Value-only imperative patches on user edits (always live-syncing non-security values via `syncer.injectValue()` even when invalid, while showing `validateCardValue()` inline errors and updating section pill counts & progress bar) and on `onFieldValueChanged` (Legacy → Card).
    * Handles `voiceOptIn` toggle (`"Online Browser Speech Active"` warning pill, mic button visibility, hard lockout on Security Handoff cards).
    * Exposes `onHidden()` (cancels `SpeechSynthesis`, stops `SpeechRecognition`, calls `syncer.clearSpotlight()`, hides `XRayOverlay`) and `destroy()` (calls `onHidden()`, destroys `XRayOverlay`, clears Shadow DOM — leaves `engine.destroy()` to the host shell).
* **Out of Scope:** Do not touch `src/workbench/`, `src/extension/`, or `tests/`.
* **Reverification Gate:**
  1. `npx tsc --noEmit` exits `0`.
  2. `npx vitest run tests/purity.test.ts` exits `0`.

---

## Phase 4 — Dual-Mode Host Shells (`src/workbench/` & `src/extension/`)

### M12: Expo Split-Screen Workbench (`index.html` & `src/workbench/main.ts`)
* **Read Scope:** `spec.md` §1.2 (#1), §1.3 (Zero-Network Badge), §8; `architecture.md` §4.1, §6.1.
* **Upstream Code Dependencies:** `src/core/index.ts`, `src/ui/panel.ts`, `public/portals/*.html`.
* **Deliverables (Update/Create):**
  * `index.html` — Split-screen grid shell (55% left pane with Portal Switcher buttons for *Gujarat Income Certificate* and *AnyROR 7/12 Land Record*, Reset Portal button, and `<iframe id="portal-frame" src="/portals/gujarat-income.html">`; 45% right pane `min-width: 420px` host container `#sahaj-panel-root`). Inline workbench layout CSS only (zero external URLs/fonts).
  * `src/workbench/main.ts` — Thin host controller (~55–75 LOC):
    * Initializes `PerformanceObserver` (`entryTypes: ['resource']`) filtering strictly to `(url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== window.location.origin`, calling `currentPanel?.updateNetworkBadge(...)` (`"0 B sent (Local-Only)"`).
    * On `iframe` `load`: tears down any prior `currentPanel?.destroy()` then `currentEngine?.destroy()`, constructs `new SahajEngine(doc)`, runs `audit()` + `compile()`, and mounts `SahajPanel` with `{ showNetworkBadge: true }`.
    * **Initial `iframe` Load Race Guard:** Immediately after binding the `load` listener, check if `iframe.contentDocument?.readyState === 'complete' && iframe.contentDocument.body?.childElementCount > 0 && iframe.contentWindow?.location.href !== 'about:blank'` and invoke the mount handler immediately so deferred module execution never misses an already-loaded local iframe.
    * Handles Portal Switcher & Reset buttons cleanly without leaking listeners or observers.
* **Out of Scope:** Do not touch `src/extension/` or `tests/`.
* **Reverification Gate:**
  1. `npx tsc --noEmit` exits `0`.
  2. `npm run build` exits `0` and produces `dist/workbench/` with `index.html` and `portals/`.
  3. `npx vitest run tests/purity.test.ts` exits `0`.

### M13: Manifest V3 Chrome Extension (`background.ts` & `content.ts`)
* **Read Scope:** `spec.md` §1.2 (#2), §8; `architecture.md` §4.2, §6.1.
* **Upstream Code Dependencies:** `src/core/index.ts`, `src/ui/panel.ts`, `src/extension/chrome.d.ts`, `public/manifest.json`, `vite.ext.*.config.ts`.
* **Deliverables (Create):**
  * `src/extension/background.ts` — `chrome.action.onClicked` listener calling `chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] })`.
  * `src/extension/content.ts` — Idempotent `420px` Shadow DOM drawer host:
    * Guards via `(window as unknown as Record<symbol, unknown>)[Symbol.for('sahaj.gov.toggle')]`.
    * First click mounts `<div data-sahaj-drawer-host="true">` (`position: fixed; top: 0; right: 0; height: 100vh; width: 420px; z-index: 2147483647`), constructs `SahajEngine(document)`, runs `audit()` + `compile()`, and mounts `SahajPanel` passing `{ onCollapse, onClose }`.
    * Collapse-to-Pill shrinks to `~48px` edge pill and calls `panel.onHidden()`; re-clicking pill or extension icon restores `420px`.
    * Full-Close calls `panel.destroy()`, calls `engine.destroy()`, removes `[data-sahaj-drawer-host]`, and executes `delete winStore[TOGGLE_KEY]` so future icon clicks remount cleanly.
* **Out of Scope:** Zero non-`?inline` CSS imports anywhere in extension import graph; do not touch `tests/`.
* **Reverification Gate:**
  1. `npx tsc --noEmit` exits `0`.
  2. `npm run build:ext` exits `0`.
  3. Inspect `dist/extension/` — MUST contain **strictly** `{ manifest.json, background.js, content.js }` (no `style.css`, no `portals/`, no `.iife.js` or `.mjs` filenames).
  4. `npm test` exits `0`.

---

## Phase 5 — Final Verification & Expo Rehearsal

### M14: End-to-End Automated Gate & 90-Second Expo Smoke Test
* **Owner:** Human Operator (invoke Dev LLM only if fixing regressions inside `src/` or `public/`).
* **Read Scope:** `spec.md` §8; `architecture.md` §6.2, §7.
* **Automated Gate Commands (All MUST Exit `0`):**
  1. `git diff --name-only <tests-lock-commit>..HEAD -- tests/` → **empty output**.
  2. `npx tsc --noEmit` → exits `0`.
  3. `npm test` → exits `0`.
  4. `npm run build` → exits `0` (`dist/workbench/`).
  5. `npm run build:ext` → exits `0` (`dist/extension/` contains strictly `manifest.json`, `background.js`, `content.js`).
* **Manual 90-Second Expo Smoke Checklist (`npm run dev`):**
  1. Open Workbench in Chromium → open DevTools **Network** tab → clear log.
  2. **Income Certificate Clone:** Click **GIGW X-Ray** → verify red/amber/blue boxes align cleanly on scroll, clicking a `<table>` or jargon violation highlights it, and score is `<= 45` (`HIGH_FRICTION`).
  3. Switch to **Sahaj Mode** → toggle **Gujarati (`ગુજરાતી`)** → click speaker button (verify local TTS or graceful highlight fallback) → type into a field (verify zero cursor/focus loss and live glowing highlight on left iframe).
  4. Select `District = Vadodara` → jump to `Taluka` (`Waghodia`) → `Village` (`Limda`) → go back to `District` and switch to `Surat` → verify `Taluka` & `Village` clear and refresh live.
  5. Navigate to CAPTCHA & Legal Declaration Security Handoff cards → verify mic button is hidden, legacy field stays spotlighted, native completion updates card status to completed, and clicking native Submit renders the green inline confirmation banner.
  6. Switch to **AnyROR 7/12** clone → repeat X-Ray + 4-level cascade (`Vadodara → Waghodia → Limda → 102/A`) + native CAPTCHA + Submit banner.
  7. Inspect DevTools **Network** tab → **0 external requests / 0 B** and Workbench header badge reads `"0 B sent (Local-Only)"`.
  8. Inspect DevTools **Application** tab → Local Storage, Session Storage, IndexedDB, and Cookies are all completely empty.
  9. Load `dist/extension/` unpacked in `chrome://extensions` (zero warnings) → open any multi-field HTML form → click extension icon (mounts 420px drawer) → click again (collapses cleanly) → click Full Close → click extension icon again (cleanly remounts without bricking or duplicating Shadow DOM roots)..
