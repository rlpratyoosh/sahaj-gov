# Sahaj-Gov

> **A zero-backend, deterministic client-side accessibility compiler for India's legacy e-governance web.**

Instead of asking central and state departments to rewrite 15-year-old ASP.NET WebForms, JSP, and PHP portals, **Sahaj-Gov** drops a deterministic translation, auditing, and progressive-disclosure UX layer directly over the existing browser DOM—with **0 bytes sent over the network** and **zero persistent storage**.

---

## Key Features

* **GIGW 3.0 & WCAG 2.1 AA Friction X-Ray**
  * Traverses the live DOM and mounts a fixed-viewport Shadow DOM bounding-box overlay synchronized via `requestAnimationFrame`.
  * Audits 7 verifiable heuristics: **Orphaned Inputs**, **Micro Touch Targets (`< 44×44px`)**, **Table-Driven Layout Soup**, **WCAG Contrast Failures** (with ancestor opaque background walk), **Tab-Order Traps**, **Bureaucratic Jargon Density**, and **Cognitive Overload**.
  * Computes a live, deterministic **Citizen Friction Score (`0–100`)**.
* **Deterministic Semantic DOM-to-Card Compiler**
  * **3-Tier Label Resolution Cascade:** Explicit ARIA / `<label for>` → Spatial/structural table & sibling geometry → Two-phase ASP.NET/JSP attribute tokenization (`ctl00_ContentPlaceHolder1_txtAppNm` → *Applicant Name*).
  * **Canonical Civic Intent Registry:** Maps 22+ common Indian civic fields into plain-language **English, Hindi (`हिन्दी`), and Gujarati (`ગુજરાતી`)** cards with inline SVG document cues (Ration Card, Aadhaar, Land 7/12).
  * **Graceful Generic Fallback:** Unrecognized fields render cleanly with their original portal label—zero hallucination and zero awkward word-by-word translation.
* **Live Bi-Directional DOM Sync & Cascade Detection**
  * Injects values into legacy controls via owning-window native prototype setters and dispatches `input`, `change`, and `blur` events so legacy validators and scripts fire normally.
  * Batched `MutationObserver` (`150ms` debounce) automatically detects cascading `<select>` updates (`District → Taluka → Village → Survey No.`), refreshes tile choices in real time, and clears stale downstream selections.
* **Strict Privacy & Security Handoff**
  * **0 Bytes Outbound:** 100% offline client-side execution; no backend, no LLM API calls, no telemetry.
  * **Volatile RAM Only:** Zero `localStorage`, `sessionStorage`, `IndexedDB`, or cookies.
  * **Human-in-the-Loop Security Handoff:** Automatically detects `CAPTCHA`, `OTP`, and `LEGAL_CONSENT` controls, locks programmatic injection, and spotlights the native control on the original form for the citizen to complete directly.

---

## Dual-Mode Delivery Architecture

Both modes execute the exact same framework-free `src/core/` compiler engine and `src/ui/` Shadow DOM interface:

1. **Expo Split-Screen Workbench (`dist/workbench/`):** A local web app hosting two authentic, offline Gujarat e-governance clones on the left (same-origin `iframe`) and the Sahaj-Gov X-Ray / Vernacular Card flow on the right:
   * **Gujarat Income & Domicile Certificate** *(Digital Gujarat / e-Samaj Kalyan style — 25+ cramped fields, nested tables, cascading selects, canvas CAPTCHA, legal declaration)*
   * **AnyROR 7/12 Land Record Lookup** *(4-level async cascade: District → Taluka → Village → Survey/Block No. + canvas CAPTCHA)*
2. **Manifest V3 Browser Extension (`dist/extension/`):** Least-privilege (`activeTab` + `scripting` only) Chrome/Chromium extension that mounts an idempotent `420px` Shadow DOM slide-over drawer onto any live public form.

```text
[Legacy Portal DOM]
       │
       ├──► 1. GIGW 3.0 & WCAG Auditor ──► Fixed-Viewport X-Ray Overlay + Friction Score (0–100)
       │
       └──► 2. Semantic Field Extractor (3-Tier Cascade + Visibility Filter)
                     │
                     ▼
            3. Canonical Form AST + Security Handoff Classifier
                     │
                     ▼
            4. Vernacular Card Compiler (EN / HI / GU + Inline SVG Cues + Local TTS)
                     │
                     ▼
            5. Bi-Directional DomSyncer (Native Setters + Batched MutationObserver)
```

---

## Tech Stack

* **Core & UI:** 100% Vanilla TypeScript (`strict: true`), Shadow DOM CSS isolation (`?inline`), zero runtime frameworks.
* **Build:** Vite (Workbench bundle + two-pass MV3 Extension IIFE/ESM build).
* **Testing:** Vitest + `jsdom` with an automated static purity gate (`tests/purity.test.ts`).

---

## Quick Start

### Prerequisites
* Node.js 18+ and npm

### 1. Install Dependencies
```bash
npm install
```

### 2. Run the Split-Screen Workbench (Dev Mode)
```bash
npm run dev
```
Open the local URL shown in your terminal to test both Gujarat portal clones side-by-side with live X-Ray auditing, Gujarati/Hindi/English cards, and the built-in `"0 B sent"` network proof badge.

### 3. Run the Automated Test & Purity Suite
```bash
npm test
```
Runs unit tests (contrast math, GIGW auditor, 3-tier extractor, security classifier, intent matcher, AST validator), integration tests (bi-directional sync + two-hop `MutationObserver` cascades), and the static purity gate (verifying zero network APIs, zero storage APIs, zero clone coupling in `src/core/`, and least-privilege MV3 manifest).

### 4. Production Builds
```bash
# Build the Expo Split-Screen Workbench -> dist/workbench/
npm run build

# Build the Manifest V3 Extension -> dist/extension/
npm run build:ext
```

### 5. Load the Manifest V3 Extension in Chrome / Chromium
1. Run `npm run build:ext`.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the `dist/extension/` folder.
4. Open any multi-field web form (e.g., `pgportal.gov.in/Registration` or `electoralsearch.eci.gov.in`) and click the **Sahaj-Gov** toolbar icon to toggle the drawer.

---

## Project Structure

```text
sahaj-gov/
├── index.html                  # Split-screen Workbench entry
├── public/
│   ├── manifest.json           # Least-privilege MV3 manifest (activeTab + scripting)
│   └── portals/
│       ├── gujarat-income.html # Offline Income/Domicile Certificate clone
│       └── gujarat-712.html    # Offline AnyROR 7/12 Land Record clone
├── src/
│   ├── core/                   # Pure, zero-dependency compiler engine
│   ├── ui/                     # Shared 4-slot Shadow DOM panel, cards, X-Ray & voice
│   ├── workbench/              # Split-screen iframe host & PerformanceObserver badge
│   └── extension/              # MV3 background service worker & idempotent drawer
└── tests/                      # Vitest + jsdom unit, integration & purity suite
```

---

## Privacy & Security Guarantees

| Guarantee | Enforcement |
| --- | --- |
| **Zero Outbound Network** | Enforced statically by `tests/purity.test.ts` (zero `fetch`, `XHR`, `WebSocket`, external URLs) and verified live via DevTools Network tab (`0 B`). |
| **Zero Persistent Storage** | Zero `localStorage`, `sessionStorage`, `IndexedDB`, or `document.cookie` usage. All state lives in volatile RAM. |
| **Voice Privacy** | Audio guidance uses local `SpeechSynthesis`. Cloud `SpeechRecognition` is **OFF by default**, opt-in only with a visible warning pill, and strictly disabled on Security Handoff cards. |
| **No Security Bypass** | `DomSyncer.injectValue()` refuses programmatic writes on `CAPTCHA`, `OTP`, and `LEGAL_CONSENT` controls. |

---

## License

MIT