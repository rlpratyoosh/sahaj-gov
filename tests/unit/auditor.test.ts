import { describe, it, expect } from 'vitest';
import { auditDocument } from '../../src/core/auditor';
import { createTestDomEnv } from '../helpers/mock-env';

function parseHtmlDocument(bodyHtml: string, headHtml = ''): Document {
  return new DOMParser().parseFromString(
    `<!DOCTYPE html><html><head>${headHtml}</head><body>${bodyHtml}</body></html>`,
    'text/html'
  );
}

function requireElement(doc: Document, id: string): Element {
  const el = doc.getElementById(id);
  if (!el) {
    throw new Error(`Expected element #${id}`);
  }
  return el;
}

describe('auditDocument', () => {
  it('returns empty ACCESSIBLE report with score 100 when document.body is missing', () => {
    const docWithoutBody = document.implementation.createDocument(null, 'html', null);
    const env = createTestDomEnv();

    const report = auditDocument(docWithoutBody, env);
    expect(report.frictionScore).toBe(100);
    expect(report.rating).toBe('ACCESSIBLE');
    expect(report.totalInteractiveFields).toBe(0);
    expect(report.violations).toEqual([]);
  });

  it('flags ORPHANED_INPUT on unlabelled controls and missing aria-labelledby while allowing valid labels', () => {
    const doc = parseHtmlDocument(`
      <form>
        <input id="bare" type="text">
        <input id="missingRef" type="text" aria-labelledby="non-existent-id">
        <span id="blankRef">   </span>
        <input id="blankLabelRef" type="text" aria-labelledby="blankRef">

        <label for="byFor">Applicant Name</label>
        <input id="byFor" type="text">

        <label>Father Name <input id="wrapped" type="text"></label>
        <input id="byAriaLabel" type="text" aria-label="Age">

        <span id="validRef">District</span>
        <input id="byValidRef" type="text" aria-labelledby="validRef">
        <input id="byMultiValidRef" type="text" aria-labelledby="missingPart validRef">

        <input type="hidden" name="secret" value="1">
        <input type="submit" value="Save">
        <input id="disabledInput" type="text" disabled>
        <input id="readonlyInput" type="text" readonly>
        <input id="hiddenStyleInput" type="text" style="display: none">
      </form>
    `);
    const env = createTestDomEnv();
    const report = auditDocument(doc, env);
    const orphanViolations = report.violations.filter((v) => v.type === 'ORPHANED_INPUT');

    expect(report.countsByType.ORPHANED_INPUT).toBe(3);
    expect(orphanViolations).toHaveLength(3);
    expect(orphanViolations.every((v) => v.severity === 'critical')).toBe(true);

    const flaggedElements = orphanViolations.map((v) => v.element);
    expect(flaggedElements).toContain(doc.getElementById('bare'));
    expect(flaggedElements).toContain(doc.getElementById('missingRef'));
    expect(flaggedElements).toContain(doc.getElementById('blankLabelRef'));
    expect(flaggedElements).not.toContain(doc.getElementById('byFor'));
    expect(flaggedElements).not.toContain(doc.getElementById('wrapped'));
    expect(flaggedElements).not.toContain(doc.getElementById('byAriaLabel'));
    expect(flaggedElements).not.toContain(doc.getElementById('byValidRef'));
    expect(flaggedElements).not.toContain(doc.getElementById('byMultiValidRef'));
    expect(flaggedElements).not.toContain(doc.getElementById('disabledInput'));
    expect(flaggedElements).not.toContain(doc.getElementById('readonlyInput'));
  });

  it('flags MICRO_TOUCH_TARGET under 44x44 and allows 44x44 and 48x48 visible controls', () => {
    const doc = parseHtmlDocument(`
      <form>
        <button id="smallBtn" type="button">Go</button>
        <input id="shortInput" type="text" aria-label="Code">
        <a id="smallLink" href="#info">Info</a>
        <button id="goodBtn" type="button">Submit</button>
        <input id="exactBoundaryInput" type="text" aria-label="PIN">
        <input id="hiddenToken" type="hidden" value="abc">
        <button id="invisibleBtn" type="button" style="display: none">Hidden</button>
      </form>
    `);
    const env = createTestDomEnv();
    const smallBtn = requireElement(doc, 'smallBtn');
    const shortInput = requireElement(doc, 'shortInput');
    const smallLink = requireElement(doc, 'smallLink');
    const goodBtn = requireElement(doc, 'goodBtn');
    const exactBoundaryInput = requireElement(doc, 'exactBoundaryInput');
    const hiddenToken = requireElement(doc, 'hiddenToken');
    const invisibleBtn = requireElement(doc, 'invisibleBtn');

    env.rects.set(smallBtn, { width: 20, height: 20 });
    env.rects.set(shortInput, { width: 140, height: 32 });
    env.rects.set(smallLink, { width: 30, height: 48 });
    env.rects.set(goodBtn, { width: 48, height: 48 });
    env.rects.set(exactBoundaryInput, { width: 44, height: 44 });
    env.rects.set(hiddenToken, { width: 10, height: 10 });
    env.rects.set(invisibleBtn, { width: 10, height: 10 });

    const report = auditDocument(doc, env);
    const microViolations = report.violations.filter((v) => v.type === 'MICRO_TOUCH_TARGET');

    expect(report.countsByType.MICRO_TOUCH_TARGET).toBe(3);
    expect(microViolations).toHaveLength(3);
    expect(microViolations.every((v) => v.severity === 'major')).toBe(true);

    const flagged = microViolations.map((v) => v.element);
    expect(flagged).toContain(smallBtn);
    expect(flagged).toContain(shortInput);
    expect(flagged).toContain(smallLink);
    expect(flagged).not.toContain(goodBtn);
    expect(flagged).not.toContain(exactBoundaryInput);
    expect(flagged).not.toContain(hiddenToken);
    expect(flagged).not.toContain(invisibleBtn);
  });

  it('flags TABLE_LAYOUT_SOUP once on nested table and exempts tables with th or role="presentation"', () => {
    const nestedDoc = parseHtmlDocument(`
      <table id="outerTable">
        <tr>
          <td>
            <table id="innerTable">
              <tr>
                <td><input type="text" aria-label="Full Name"></td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    `);
    const nestedReport = auditDocument(nestedDoc, createTestDomEnv());
    const nestedSoup = nestedReport.violations.filter((v) => v.type === 'TABLE_LAYOUT_SOUP');

    expect(nestedReport.countsByType.TABLE_LAYOUT_SOUP).toBe(1);
    expect(nestedSoup).toHaveLength(1);
    expect(nestedSoup[0].severity).toBe('major');
    expect(nestedSoup[0].element).toBe(nestedDoc.getElementById('innerTable'));

    const flatAndExemptDoc = parseHtmlDocument(`
      <table id="layoutTable">
        <tr><td><input type="text" aria-label="Field 1"></td></tr>
        <tr><td><input type="text" aria-label="Field 2"></td></tr>
        <tr><td><input type="text" aria-label="Field 3"></td></tr>
      </table>
      <table id="dataTable">
        <tr><th>Column</th></tr>
        <tr><td><input type="text" aria-label="Data 1"></td></tr>
        <tr><td><input type="text" aria-label="Data 2"></td></tr>
        <tr><td><input type="text" aria-label="Data 3"></td></tr>
      </table>
      <table id="presentationTable" role="presentation">
        <tr><td><input type="text" aria-label="Pres 1"></td></tr>
        <tr><td><input type="text" aria-label="Pres 2"></td></tr>
        <tr><td><input type="text" aria-label="Pres 3"></td></tr>
      </table>
    `);
    const exemptReport = auditDocument(flatAndExemptDoc, createTestDomEnv());
    const exemptSoup = exemptReport.violations.filter((v) => v.type === 'TABLE_LAYOUT_SOUP');

    expect(exemptReport.countsByType.TABLE_LAYOUT_SOUP).toBe(1);
    expect(exemptSoup[0].element).toBe(flatAndExemptDoc.getElementById('layoutTable'));
  });

  it('flags CONTRAST_FAILURE using normal 4.5 and bold 19px large-text 3.0 thresholds', () => {
    const doc = parseHtmlDocument(`
      <div id="greyBox" style="background-color: #eeeeee">
        <span id="lowContrast" style="color: #999999">Low contrast note</span>
      </div>
      <div id="whiteBox" style="background-color: #ffffff">
        <span id="normalMidGray">Normal mid-gray</span>
        <span id="largeBoldMidGray">Large bold mid-gray</span>
        <span id="large24MidGray">Large 24px mid-gray</span>
        <span id="largeBoldTooLight">Large bold too light</span>
      </div>
    `);
    const env = createTestDomEnv();
    const normalMidGray = requireElement(doc, 'normalMidGray');
    const largeBoldMidGray = requireElement(doc, 'largeBoldMidGray');
    const large24MidGray = requireElement(doc, 'large24MidGray');
    const largeBoldTooLight = requireElement(doc, 'largeBoldTooLight');

    env.styles.set(normalMidGray, { color: '#888888', fontSize: '16px', fontWeight: '400' });
    env.styles.set(largeBoldMidGray, { color: '#888888', fontSize: '19px', fontWeight: 'bold' });
    env.styles.set(large24MidGray, { color: '#888888', fontSize: '24px', fontWeight: '400' });
    env.styles.set(largeBoldTooLight, { color: '#aaaaaa', fontSize: '19px', fontWeight: 'bold' });

    const report = auditDocument(doc, env);
    const contrastViolations = report.violations.filter((v) => v.type === 'CONTRAST_FAILURE');

    expect(report.countsByType.CONTRAST_FAILURE).toBe(3);
    expect(contrastViolations.every((v) => v.severity === 'major')).toBe(true);

    const flagged = contrastViolations.map((v) => v.element);
    expect(flagged).toContain(doc.getElementById('lowContrast'));
    expect(flagged).toContain(normalMidGray);
    expect(flagged).toContain(largeBoldTooLight);
    expect(flagged).not.toContain(largeBoldMidGray);
    expect(flagged).not.toContain(large24MidGray);
    expect(flagged).not.toContain(doc.getElementById('greyBox'));
  });

  it('flags TAB_ORDER_TRAP for positive tabindex and unfocusable clickable wrappers while allowing tabindex="0"', () => {
    const doc = parseHtmlDocument(`
      <form>
        <input id="positiveTab" type="text" aria-label="First" tabindex="3">
        <div id="clickableDiv" onclick="openHelp()">Help</div>
        <span id="roleBtnSpan" role="button">Action</span>
        <img id="clickableImg" alt="Reload" onclick="reloadCode()">
        <input id="zeroTab" type="text" aria-label="Second" tabindex="0">
        <div id="accessibleRoleDiv" role="button" tabindex="0">Accessible Action</div>
      </form>
    `);
    const report = auditDocument(doc, createTestDomEnv());
    const tabTraps = report.violations.filter((v) => v.type === 'TAB_ORDER_TRAP');

    expect(report.countsByType.TAB_ORDER_TRAP).toBe(4);
    expect(tabTraps.every((v) => v.severity === 'critical')).toBe(true);

    const flagged = tabTraps.map((v) => v.element);
    expect(flagged).toContain(doc.getElementById('positiveTab'));
    expect(flagged).toContain(doc.getElementById('clickableDiv'));
    expect(flagged).toContain(doc.getElementById('roleBtnSpan'));
    expect(flagged).toContain(doc.getElementById('clickableImg'));
    expect(flagged).not.toContain(doc.getElementById('zeroTab'));
    expect(flagged).not.toContain(doc.getElementById('accessibleRoleDiv'));
  });

  it('flags BUREAUCRATIC_JARGON once per leaf element, ignores dates like 7/12/2025, and excludes head/option', () => {
    const doc = parseHtmlDocument(
      `
        <table>
          <tbody>
            <tr>
              <td id="wrapperCell"><span id="jargonSpan">Khata No.</span></td>
            </tr>
          </tbody>
        </table>
        <p id="dateText">Date: 7/12/2025</p>
        <p id="landExtractText">7/12 Extract</p>
        <select aria-label="Area">
          <option value="1">Vadodara Taluka</option>
        </select>
      `,
      '<title>Gujarat Domicile Portal</title>'
    );

    const report = auditDocument(doc, createTestDomEnv());
    const jargonViolations = report.violations.filter((v) => v.type === 'BUREAUCRATIC_JARGON');

    expect(report.countsByType.BUREAUCRATIC_JARGON).toBe(2);
    expect(jargonViolations.every((v) => v.severity === 'minor')).toBe(true);

    const flagged = jargonViolations.map((v) => v.element);
    expect(flagged).toContain(doc.getElementById('jargonSpan'));
    expect(flagged).toContain(doc.getElementById('landExtractText'));
    expect(flagged).not.toContain(doc.getElementById('wrapperCell'));
    expect(flagged).not.toContain(doc.getElementById('dateText'));
  });

  it('flags COGNITIVE_OVERLOAD at 20+ grouped fields and skips 5 fields or 10 grouped radios', () => {
    const manyInputs = Array.from(
      { length: 22 },
      (_, idx) =>
        `<label for="f_${idx}">Field ${idx}</label><input id="f_${idx}" type="text">`
    ).join('');
    const overloadedDoc = parseHtmlDocument(`<form id="denseForm">${manyInputs}</form>`);
    const overloadedReport = auditDocument(overloadedDoc, createTestDomEnv());
    const overloadViolations = overloadedReport.violations.filter(
      (v) => v.type === 'COGNITIVE_OVERLOAD'
    );

    expect(overloadedReport.totalInteractiveFields).toBe(22);
    expect(overloadedReport.countsByType.COGNITIVE_OVERLOAD).toBe(1);
    expect(overloadViolations[0].severity).toBe('critical');
    expect(overloadViolations[0].element).toBe(overloadedDoc.getElementById('denseForm'));

    const fiveInputs = Array.from(
      { length: 5 },
      (_, idx) =>
        `<label for="s_${idx}">Field ${idx}</label><input id="s_${idx}" type="text">`
    ).join('');
    const smallDoc = parseHtmlDocument(`<form>${fiveInputs}</form>`);
    const smallReport = auditDocument(smallDoc, createTestDomEnv());

    expect(smallReport.totalInteractiveFields).toBe(5);
    expect(smallReport.countsByType.COGNITIVE_OVERLOAD).toBe(0);

    const tenRadios = Array.from(
      { length: 10 },
      (_, idx) =>
        `<label><input type="radio" name="choiceGroup" value="v_${idx}"> Choice ${idx}</label>`
    ).join('');
    const radioDoc = parseHtmlDocument(
      `<form><fieldset><legend>Choices</legend>${tenRadios}</fieldset></form>`
    );
    const radioReport = auditDocument(radioDoc, createTestDomEnv());

    expect(radioReport.totalInteractiveFields).toBe(1);
    expect(radioReport.countsByType.COGNITIVE_OVERLOAD).toBe(0);
  });

  it('scores clean accessible forms >= 85, broken table-soup forms <= 45, and respects category caps', () => {
    const cleanDoc = parseHtmlDocument(`
      <form>
        <fieldset>
          <legend>Applicant Information</legend>
          <label for="fullName">Full Name</label>
          <input id="fullName" type="text">
          <label for="birthDate">Date of Birth</label>
          <input id="birthDate" type="date">
          <label for="email">Email Address</label>
          <input id="email" type="email">
          <label for="phone">Phone Number</label>
          <input id="phone" type="tel">
          <button type="submit">Continue</button>
        </fieldset>
      </form>
    `);
    const cleanReport = auditDocument(cleanDoc, createTestDomEnv());
    expect(cleanReport.frictionScore).toBeGreaterThanOrEqual(85);
    expect(cleanReport.rating).toBe('ACCESSIBLE');

    const cappedOrphanInputs = Array.from(
      { length: 6 },
      (_, idx) => `<input id="orphan_${idx}" type="text">`
    ).join('');
    const cappedOrphanDoc = parseHtmlDocument(`<form>${cappedOrphanInputs}</form>`);
    const cappedOrphanReport = auditDocument(cappedOrphanDoc, createTestDomEnv());
    expect(cappedOrphanReport.countsByType.ORPHANED_INPUT).toBe(6);
    expect(cappedOrphanReport.frictionScore).toBe(75);
    expect(cappedOrphanReport.rating).toBe('ACCESSIBLE');

    const brokenRows = Array.from(
      { length: 22 },
      (_, idx) =>
        `<tr><td><span class="lbl">Taluka Field ${idx}</span></td><td><input class="micro" type="text"></td></tr>`
    ).join('');
    const brokenDoc = parseHtmlDocument(`
      <form>
        <div onclick="showHelp()" tabindex="4">Mamlatdar Domicile Help</div>
        <span class="lbl">Khata No.</span>
        <span class="lbl">Caste Validity Affidavit</span>
        <span class="lbl">Creamy Layer</span>
        <table id="outer">
          <tr>
            <td>
              <table id="inner" style="background-color: #eeeeee">
                <tbody>
                  ${brokenRows}
                </tbody>
              </table>
            </td>
          </tr>
        </table>
      </form>
    `);
    const brokenEnv = createTestDomEnv();
    for (const input of brokenDoc.querySelectorAll('input.micro')) {
      brokenEnv.rects.set(input, { width: 20, height: 20 });
    }
    for (const lbl of brokenDoc.querySelectorAll('span.lbl')) {
      brokenEnv.styles.set(lbl, { color: '#999999', backgroundColor: '#eeeeee' });
    }

    const brokenReport = auditDocument(brokenDoc, brokenEnv);
    expect(brokenReport.countsByType.ORPHANED_INPUT).toBeGreaterThanOrEqual(1);
    expect(brokenReport.countsByType.MICRO_TOUCH_TARGET).toBeGreaterThanOrEqual(1);
    expect(brokenReport.countsByType.TABLE_LAYOUT_SOUP).toBeGreaterThanOrEqual(1);
    expect(brokenReport.countsByType.CONTRAST_FAILURE).toBeGreaterThanOrEqual(1);
    expect(brokenReport.countsByType.TAB_ORDER_TRAP).toBeGreaterThanOrEqual(1);
    expect(brokenReport.countsByType.BUREAUCRATIC_JARGON).toBeGreaterThanOrEqual(1);
    expect(brokenReport.countsByType.COGNITIVE_OVERLOAD).toBe(1);
    expect(brokenReport.frictionScore).toBeLessThanOrEqual(45);
    expect(brokenReport.rating).toBe('HIGH_FRICTION');
  });
});
