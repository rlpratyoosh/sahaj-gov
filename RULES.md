 # Sahaj-Gov — Coding Convention Rules (`RULES.md`)

> **Applies to:** All Developer LLM milestone sessions (`M0`–`M13`).
> **Priority:** If any rule here appears to conflict with `spec.md` or `architecture.md`, `spec.md` wins, then `architecture.md`, then `RULES.md`.

---

## 1. Execution & Scope Guardrails
* **Never touch `tests/`:** Do not create, edit, disable, or delete any file inside `tests/`.
* **Strict milestone scope:** Create or modify ONLY the files listed under your current milestone's **Deliverables**. Do not refactor completed milestones or scaffold future ones.
* **No unapproved dependencies:** Do not add runtime libraries, frameworks, or npm packages beyond what M0 specifies.
* **Zero purity violations:**
  * Never call `fetch(`, `XMLHttpRequest`, `WebSocket`, `EventSource`, or `navigator.sendBeacon`.
  * Never access `localStorage`, `sessionStorage`, `indexedDB`, or `document.cookie`.
  * Never embed external `http://` or `https://` URLs anywhere (only XML namespaces `http://www.w3.org/2000/svg` and `http://www.w3.org/1999/xhtml` are permitted).
  * Never write clone-specific IDs, filenames, or demo location names anywhere inside `src/core/` — **including inside comments or JSDoc**.

---

## 2. Minimal Comments & Self-Documenting Naming
* **Least comments:** Write code so clear that comments are unnecessary. Do NOT add narrating comments (`// loop over inputs`, `// return true if valid`).
* **When comments ARE allowed:** Only to explain a non-obvious **why** (e.g., cross-iframe prototype setter workaround, DOM `maxLength === -1` quirk, or `isSyncing` re-entrancy lock).
* **No dead code or TODOs:** Never leave commented-out code, `TODO`/`FIXME` markers, or placeholder stubs.
* **Expressive naming:**
  * Functions: `verbNoun` describing exact behavior (`resolveEffectiveBackground`, `isActionableControl`, `recomputeSectionProgress`).
  * Booleans: `is*`, `has*`, `can*`, `should*` (`isSecurityHandoff`, `hasRequiredMarker`).
  * Constants: `UPPER_SNAKE_CASE` for immutable module-level lookup tables and regexes (`STOP_WORDS`, `JARGON_PATTERNS`).
  * Files: `kebab-case.ts` matching `spec.md` §2 and `architecture.md` §3.1.
  * Avoid vague 1–2 letter variable names (`d`, `x`, `tmp`, `res`) except standard short lambdas/indices (`i`, `el`, `doc`, `win`, `r/g/b/a`).

---

## 3. TypeScript Strictness (`strict: true`)
* **Zero `any`:** Never use `any`. Use `unknown` with explicit type guards/narrowing.
* **Zero compiler suppressions:** Never use `@ts-ignore`, `@ts-expect-error`, or `@ts-nocheck`.
* **Explicit exported signatures:** Always annotate parameter types and return types on every exported function and public class method.
* **Type-only imports:** Use `import type { ... }` whenever importing only interfaces or types.
* **Safe narrowing over `!`:** Avoid non-null assertions (`!`). Check `if (!node) return ...` early. Narrow browser interop casts (`as unknown as ...`) ONLY where strictly required (e.g., `Symbol.for` window guard or owning-window prototype descriptor lookup).
* **Exact barrel exports:** Keep module exports strictly aligned with `spec.md` §3–§4 so external tests import directly without friction.

---

## 4. Control Flow, Purity & Determinism
* **Flat control flow:** Prefer early returns / guard clauses over deep `if/else` nesting (target max 3 levels of indentation).
* **Small focused units:** Keep functions single-purpose (ideally under ~45 lines). Extract cohesive private helpers instead of writing monolithic blocks.
* **Strict determinism in `src/core/`:**
  * Never use `Math.random()` or `Date.now()` inside `src/core/`. Generate stable IDs sequentially (`f_0`, `f_1`, `v_0`).
  * Validate dates exclusively with `Date.UTC(...)` round-trip checks so host timezone/DST never affects results.
* **Defensive immutability:** Shallow-copy arrays (`[...arr]`) when storing `string[]` values into `FormAST` or emitting them through callbacks so caller mutations cannot corrupt internal state.
* **Safe error handling:** Never swallow unexpected exceptions with empty `catch {}`. Use `try/catch` ONLY around untrusted external/portal boundaries (such as compiling an arbitrary HTML `pattern` regex or invoking browser `speechSynthesis` / `scrollIntoView`).

---

## 5. Cross-Frame DOM & Security Hygiene
* **No cross-realm `instanceof`:** In `src/core/`, check `el.tagName` (`'INPUT'`, `'SELECT'`, `'TEXTAREA'`) instead of `el instanceof HTMLInputElement` (which fails across `iframe` boundaries).
* **Owning-window APIs:** Resolve `getComputedStyle` and native value setters from `el.ownerDocument.defaultView` (falling back to `globalThis`), never assuming the parent `window`.
* **No `maxLength === -1` bugs:** Always guard `minlength`/`maxlength` with `el.hasAttribute(...)` and `parsed >= 0`.
* **XSS-safe DOM construction:** Never interpolate portal labels, option text, or citizen values into `innerHTML`. Build nodes via `document.createElement` and assign text strictly via `.textContent`. Only static trusted inline SVG strings from `SVG_DOCUMENT_CUES` may use `innerHTML`.
* **Clean teardown:** Every listener, `MutationObserver`, `PerformanceObserver`, `setTimeout`, `requestAnimationFrame`, and injected style/host element created by a class MUST be stored and cleanly removed in `destroy()`.
* **No console noise:** Leave zero `console.log` / `console.debug` statements in committed code.

---

## 6. Shadow DOM & Vanilla UI Discipline (`src/ui/`)
* **`?inline` CSS only:** Import stylesheets exclusively via `import styles from './styles.css?inline'` and inject into Shadow DOM `<style>` tags. Never use bare CSS imports anywhere in `src/ui/` or `src/extension/`.
* **Protect input focus:** Never replace or wipe `main-slot` on keystrokes or `onFieldValueChanged`. Patch only error text, completion badges, and progress indicators imperatively.
* **Single engine ownership:** `SahajPanel` consumes an injected `SahajEngine` and never constructs or destroys it.

---

## 7. Mandatory Pre-Handoff Checklist
Before concluding any milestone, verify:
1. Every exported name and signature matches `spec.md` / `architecture.md` verbatim.
2. Zero files under `tests/` were touched.
3. Zero `any`, zero `console.log`, zero dead comments, zero banned strings/APIs.
4. Every command in the milestone's **Reverification Gate** passes with exit code `0`.

