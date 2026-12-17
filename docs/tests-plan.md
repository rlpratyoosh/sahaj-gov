# Sahaj-Gov — Blind Verification Suite Plan (`tests-plan.md` v1.1 — Locked)

> **Owner:** Test-Writing LLM ONLY.
> **Strict Context Isolation:** Author all tests strictly from **`spec.md` (v1.4)** alone. NEVER read `architecture.md`, `plan.md`, or `src/` implementation files, and NEVER create or modify any file outside `tests/`.
> **Execution Order:** Run after M0 (repo scaffold) and commit `tests/` as read-only before implementation begins. Because `src/core/` does not exist yet during T1–T4, tests are expected to be in the red TDD state until `src/core/` is built.

---

## Fresh-Context Session Protocol (Use for Every Milestone)

1. Open a **brand-new context window** for the Test-Writing LLM.
2. Provide ONLY:
   * This milestone's block from `tests-plan.md`
   * The exact sections of `spec.md` (v1.4) listed in **Read Scope**
   * `tests/helpers/mock-env.ts` (for T2–T4 only)
3. Verify each deliverable against the **Contract Audit Checklist** before committing.

---

## Test Milestone Tracker

| ID | Deliverables | Read Scope (`spec.md` only) | Status |
| --- | --- | --- | --- |
| **T1** | `tests/helpers/mock-env.ts`, `tests/unit/contrast.test.ts`, `tests/unit/auditor.test.ts` | §2, §3, §4.1, §4.2, §7.0, §7.1 (A, B) | [ ] |
| **T2** | `tests/unit/extractor-and-security.test.ts` | §2, §3, §4.1, §4.3 (B.1–B.2), §7.0, §7.1 (C) | [ ] |
| **T3** | `tests/unit/classifier-and-compiler.test.ts` | §2, §3, §4.3 (B.3–B.4), §7.0, §7.1 (D) | [ ] |
| **T4** | `tests/integration/syncer-and-cascade.test.ts`, `tests/purity.test.ts` (**Lock `tests/`**) | §1.2, §2, §3, §4.4, §6, §7.0, §7.1 (E, F) | [ ] |

---

### T1: `jsdom` Layout Helper, WCAG Contrast & GIGW Auditor Tests
* **Read Scope:** `spec.md` §2, §3, §4.1, §4.2, §7.0, §7.1 (A, B).
* **Upstream Dependencies:** None.
* **Deliverables (Create):**
  * `tests/helpers/mock-env.ts` — `createTestDomEnv(overrides?)` implementing `DomEnv` with non-zero default rects (`160×48` for controls, `120×20` for labels), visible default computed styles, per-element `Map<Element, Partial<RectLike>>` and `Map<Element, Partial<StyleLike>>` overrides, and strict logical-OR fallback (`override || el.style.prop || defaultVal`, NEVER `??`).
  * `tests/unit/contrast.test.ts` — tests `parseCssColor` (`#RGB`, `#RRGGBB`, `#RGBA`, `rgb()`, `rgba()`, `transparent`, named colors), `computeContrastRatio` (`#000`/`#FFF` ≈ `21.0`, `#777`/`#FFF` ≈ `4.48`, `#595959`/`#FFF` ≈ `7.0`, translucent foreground compositing), and `resolveEffectiveBackground` (transparent child inside colored `<td>` resolves to `<td>` color, fully transparent chain falls back to `#FFFFFF`).
  * `tests/unit/auditor.test.ts` — uses `createTestDomEnv()` to test all 7 `ViolationType` heuristics individually (`ORPHANED_INPUT` incl. missing vs. valid `aria-labelledby`, `MICRO_TOUCH_TARGET` `20×20` vs. `48×48`, `TABLE_LAYOUT_SOUP` using valid HTML5 `<table><tr><td><table><tr><td><input></td></tr></table></td></tr></table>` plus `<th>`/`role="presentation"` exemptions, `CONTRAST_FAILURE` incl. bold `19px` large-text `3.0` threshold, `TAB_ORDER_TRAP`, `BUREAUCRATIC_JARGON` single-count on `<td><span>` + `"7/12/2025"` guard + `<title>`/`<option>` exclusion, `COGNITIVE_OVERLOAD` 22 grouped fields vs. 10 grouped radios) and clean `>= 85` (`ACCESSIBLE`) vs. broken `<= 45` (`HIGH_FRICTION`) score bounds.
* **Out of Scope:** Do NOT create or modify any file outside `tests/`.
* **Contract Audit Checklist:**
  1. Pin direct module imports ONLY: `../../src/core/env`, `../../src/core/contrast`, `../../src/core/auditor` — **NEVER** `../../src/core/index`.
  2. `mock-env.ts` uses `||` (not `??`) for `el.style.*` reads.
  3. Nested table HTML in `auditor.test.ts` uses valid `<tr><td>` wrappers so HTML5 parsing yields depth `2`.

### T2: DOM Extractor & Structural Security Classifier Tests
* **Read Scope:** `spec.md` §2, §3, §4.1, §4.3 (B.1–B.2), §7.0, §7.1 (C).
* **Upstream Dependencies:** `tests/helpers/mock-env.ts`.
* **Deliverables (Create):**
  * `tests/unit/extractor-and-security.test.ts` — uses `createTestDomEnv()` on unseen synthetic HTML to verify:
    * Visibility vs. actionable filtering (`hidden`, `submit`, `disabled`, `readonly`, `aria-hidden`, `display:none`, `visibility:hidden`, `opacity:0`, `0×0` rect).
    * `email`/`tel` → `'text'`, unconstrained `<input>` `maxLength`/`minLength === undefined` (`-1` guard), and raw `tagType` preservation (never `'security_handoff'` from `extractFields`).
    * Tier 1 (`label[for]` incl. `$`/`:` IDs, wrapping `<label>`, `aria-label`, `aria-labelledby`), Tier 2 (preceding `<td>` with `<font color="red">*</font>`, following sibling text & following `<td>` for radio/checkbox, geometric left/above & right fallbacks), and Tier 3 (`id="ctl00_ContentPlaceHolder1_txtApplicantFatherNm"` → `"Applicant Father Name"`).
    * Radio and `checkbox_group` grouping with group-level `rawLabel` (`<fieldset><legend>` → `'Gender'`, NOT `'Male'`).
    * Security Handoff precision: flat `<form>` CAPTCHA isolation in BOTH sibling orders (`<input><img id="imgCaptcha"><input>` AND `<input><input><img id="imgCaptcha">`), `<canvas class="seccode">`, `OTP` (`maxlength="6"`), `LEGAL_CONSENT` (both inline sibling and following `<td>`), and all 4 negative guards (`"Security Deposit"`, `"Verification Officer"`, `"Confirm Mobile"`, `"Aadhaar Number"`).
* **Out of Scope:** Do NOT create or modify any file outside `tests/`.
* **Contract Audit Checklist:**
  1. Pin direct module imports ONLY: `../../src/core/extractor`, `../../src/core/security` (and `../../src/core/visibility` if called directly) — **NEVER** `../../src/core/index`.
  2. Every test calls `extractFields(doc, env)` / `classifySecurityControl(field, doc, env)` with `createTestDomEnv()`.
  3. Both flat-`<form>` sibling-order CAPTCHA cases assert `#applicantName` returns `undefined` and `#code` returns `'CAPTCHA'`.

### T3: Intent Classifier, AST Compiler & Validation Tests
* **Read Scope:** `spec.md` §2, §3, §4.3 (B.3–B.4), §7.0, §7.1 (D).
* **Upstream Dependencies:** `tests/helpers/mock-env.ts`.
* **Deliverables (Create):**
  * `tests/unit/classifier-and-compiler.test.ts` — uses `createTestDomEnv()` to verify:
    * Specificity, possessives, slashes & stop-words: `"Father's Name"` and `"Father/Husband Name"` → `father_husband_name` (NOT `applicant_name`); `"Survey/Block No"` → `survey_block_no`; `"Company Name"` and `"Sub-Registrar Docket Number"` → generic card (`intentId: null`, `confidence < 0.6`, `isGeneric: true`, `question.gu === question.hi === question.en === rawLabel` with zero token stitching); high-confidence civic fields paired with noisy ASP.NET IDs still pass `>= 0.6` with `en`/`hi`/`gu` questions.
    * Date promotion (`DD/MM/YYYY` text input vs. `<input type="date">` `YYYY-MM-DD`) and full-string anchored HTML5 `pattern="[0-9]{6}"` rejecting `"123456abc"`.
    * `validateCardValue`: empty optional (`valid: true`), empty required incl. `LEGAL_CONSENT` `false` (`REQUIRED`), non-numeric `"abc"` on `number` (`PATTERN_MISMATCH`), `OUT_OF_RANGE`, invalid mobile/PIN, invalid dates (`31/02/2025`, `29/02/2025`, `1/2/2025`), valid leap date (`29/02/2024`), invalid `checkbox_group` option, and localized `en`/`hi`/`gu` error messages.
    * `compileFormAST`: 1-card-per-field order, default `formId: 'sahaj-form-0'`, and first-seen `SectionTab[]` coverage of all card indices.
* **Out of Scope:** Do NOT create or modify any file outside `tests/`.
* **Contract Audit Checklist:**
  1. Pin direct module imports ONLY: `../../src/core/classifier`, `../../src/core/compiler` (and `../../src/core/registry` / `../../src/core/extractor` if needed) — **NEVER** `../../src/core/index`.
  2. No clone-specific fixtures or `src/ui/` imports.

### T4: Bi-Directional Syncer, Two-Hop Cascade & Static Purity Tests (Final Lock)
* **Read Scope:** `spec.md` §1.2, §2, §3, §4.4, §6, §7.0, §7.1 (E, F).
* **Upstream Dependencies:** `tests/helpers/mock-env.ts`.
* **Deliverables (Create):**
  * `tests/integration/syncer-and-cascade.test.ts` — uses `createTestDomEnv()` and `vi.useFakeTimers()` with **`await vi.advanceTimersByTimeAsync(...)`**:
    * `injectValue()` across `<input>`, `<select>`, `radio`, `checkbox`, and `checkbox_group` (`string[]`) firing `input`/`change`/`blur` and updating `card.completed` & `SectionTab.completedCount`.
    * Idempotent `attach()` and re-entrancy safety (`injectValue` does not trigger `onFieldValueChanged`).
    * Legacy → Card readback on normal fields (incl. non-bubbling `new Event('input')` and radio/`checkbox_group` members), duplicate-fire suppression (`input` + `change` with same value fires once), and Security Handoff readback (`CAPTCHA` + `LEGAL_CONSENT`).
    * Security Handoff immutability (`injectValue()` returns `false` without mutating DOM).
    * Single-hop cascade (`await vi.advanceTimersByTimeAsync(250)` → `onOptionsMutated(talukaId, opts, false)`) and two-hop `District → Taluka → Village` cascade (`await vi.advanceTimersByTimeAsync(600)` → both `Taluka` and `Village` emit `clearedValue: true`).
    * Clean teardown after `destroy()`.
  * `tests/purity.test.ts` — static source gate scanning `src/**/*.ts`, `public/portals/*.html`, and `index.html`:
    * **Dynamic Directory Walk:** Recursively discover existing `.ts` files under `src/` and `.html` files under `public/portals/` (handling non-existent directories gracefully with `fs.existsSync`) — NEVER hardcode future `src/ui/` or `src/extension/` filenames so `purity.test.ts` runs cleanly at early milestones.
    * Safe comment stripping `.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(?<!:)\/\/.*$/gm, '')`.
    * Zero network APIs, zero storage APIs, zero external `https?://` URLs outside `http://www.w3.org/2000/svg` and `http://www.w3.org/1999/xhtml`.
    * Zero clone coupling in `src/core/` (`txtAppNm`, `txtFthNm`, `ddlDist`, `gujarat-income`, `gujarat-712`, `anyror`, `esamaj`, `waghodia`, `limda`, `parul`).
    * `public/manifest.json` assertions (`manifest_version === 3`, `action` present with `default_popup === undefined`, `background.type === 'module'`, permissions subset of `["activeTab", "scripting"]`, `host_permissions === undefined`).
* **Out of Scope:** Do NOT create or modify any file outside `tests/`.
* **Contract Audit Checklist:**
  1. Pin direct module imports in `syncer-and-cascade.test.ts`: `../../src/core/compiler`, `../../src/core/syncer` (import `../../src/core/index` ONLY if explicitly testing `SahajEngine`).
  2. `purity.test.ts` uses `fs.existsSync` + recursive walk rather than hardcoded file lists.
  3. Verify all 7 files exist under `tests/` and zero files were touched outside `tests/`.
  4. Commit immediately (`git commit -m "test: lock blind verification suite"`) and record the commit SHA for the M14 immutability check.
