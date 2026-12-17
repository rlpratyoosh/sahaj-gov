import { describe, it, expect } from 'vitest';
import { isElementVisible, isActionableControl } from '../../src/core/visibility';
import { tokenizeAttribute, resolveLabel, extractFields } from '../../src/core/extractor';
import { classifySecurityControl } from '../../src/core/security';
import { createTestDomEnv } from '../helpers/mock-env';

function parseHtmlDocument(bodyHtml: string, headHtml = ''): Document {
  return new DOMParser().parseFromString(
    `<!DOCTYPE html><html><head>${headHtml}</head><body>${bodyHtml}</body></html>`,
    'text/html'
  );
}

function requireElement<T extends Element = HTMLElement>(doc: Document, id: string): T {
  const element = doc.getElementById(id);
  if (!element) {
    throw new Error(`Expected element #${id}`);
  }
  return element as T;
}

function requireFieldForElement(fields: ReturnType<typeof extractFields>, element: Element) {
  const matchedField = fields.find((field) => field.elements.includes(element as HTMLElement));
  if (!matchedField) {
    const label = element.getAttribute('id') || element.tagName;
    throw new Error(`Expected extracted field containing ${label}`);
  }
  return matchedField;
}

describe('visibility predicates and extractFields filtering', () => {
  it('returns empty array when document.body is missing', () => {
    const docWithoutBody = document.implementation.createDocument(null, 'html', null);
    const env = createTestDomEnv();

    expect(extractFields(docWithoutBody, env)).toEqual([]);
  });

  it('distinguishes element visibility from actionable control filtering', () => {
    const doc = parseHtmlDocument(`
      <form>
        <input id="hiddenType" type="hidden" value="token">
        <input id="submitControl" type="submit" value="Submit">
        <input id="buttonControl" type="button" value="Help">
        <input id="resetControl" type="reset" value="Reset">
        <input id="imageControl" type="image" src="go.png" alt="Go">
        <input id="fileControl" type="file">
        <input id="disabledText" type="text" disabled>
        <input id="readonlyText" type="text" readonly>
        <select id="disabledSelect" disabled><option value="1">One</option></select>
        <textarea id="readonlyTextarea" readonly></textarea>
        <input id="ariaHiddenSelf" type="text" aria-hidden="true">
        <div aria-hidden="true"><input id="ariaHiddenAncestor" type="text"></div>
        <div hidden><input id="hiddenAttrAncestor" type="text"></div>
        <input id="displayNoneSelf" type="text" style="display: none">
        <div style="display: none"><input id="displayNoneAncestor" type="text"></div>
        <input id="visibilityHiddenSelf" type="text">
        <div id="zeroOpacityAncestor"><input id="zeroOpacityChild" type="text"></div>
        <input id="zeroRectSelf" type="text">
        <input id="zeroWidthSelf" type="text">
        <datalist id="suggestions"><input id="insideDatalist" type="text"></datalist>
        <label for="activeInput">Active Name</label>
        <input id="activeInput" type="text">
        <label for="activeSelect">Active Choice</label>
        <select id="activeSelect"><option value="a">Option A</option></select>
        <label for="activeTextarea">Active Notes</label>
        <textarea id="activeTextarea"></textarea>
      </form>
    `);

    const env = createTestDomEnv();
    const hiddenType = requireElement(doc, 'hiddenType');
    const submitControl = requireElement(doc, 'submitControl');
    const buttonControl = requireElement(doc, 'buttonControl');
    const resetControl = requireElement(doc, 'resetControl');
    const imageControl = requireElement(doc, 'imageControl');
    const fileControl = requireElement(doc, 'fileControl');
    const disabledText = requireElement(doc, 'disabledText');
    const readonlyText = requireElement(doc, 'readonlyText');
    const disabledSelect = requireElement(doc, 'disabledSelect');
    const readonlyTextarea = requireElement(doc, 'readonlyTextarea');
    const ariaHiddenSelf = requireElement(doc, 'ariaHiddenSelf');
    const ariaHiddenAncestor = requireElement(doc, 'ariaHiddenAncestor');
    const hiddenAttrAncestor = requireElement(doc, 'hiddenAttrAncestor');
    const displayNoneSelf = requireElement(doc, 'displayNoneSelf');
    const displayNoneAncestor = requireElement(doc, 'displayNoneAncestor');
    const visibilityHiddenSelf = requireElement(doc, 'visibilityHiddenSelf');
    const zeroOpacityAncestor = requireElement(doc, 'zeroOpacityAncestor');
    const zeroOpacityChild = requireElement(doc, 'zeroOpacityChild');
    const zeroRectSelf = requireElement(doc, 'zeroRectSelf');
    const zeroWidthSelf = requireElement(doc, 'zeroWidthSelf');
    const insideDatalist = requireElement(doc, 'insideDatalist');
    const activeInput = requireElement(doc, 'activeInput');
    const activeSelect = requireElement(doc, 'activeSelect');
    const activeTextarea = requireElement(doc, 'activeTextarea');

    env.styles.set(visibilityHiddenSelf, { visibility: 'hidden' });
    env.styles.set(zeroOpacityAncestor, { opacity: '0' });
    env.rects.set(zeroRectSelf, { width: 0, height: 0 });
    env.rects.set(zeroWidthSelf, { width: 0, height: 48 });

    expect(isElementVisible(hiddenType, env)).toBe(false);
    expect(isElementVisible(ariaHiddenSelf, env)).toBe(false);
    expect(isElementVisible(ariaHiddenAncestor, env)).toBe(false);
    expect(isElementVisible(hiddenAttrAncestor, env)).toBe(false);
    expect(isElementVisible(displayNoneSelf, env)).toBe(false);
    expect(isElementVisible(displayNoneAncestor, env)).toBe(false);
    expect(isElementVisible(visibilityHiddenSelf, env)).toBe(false);
    expect(isElementVisible(zeroOpacityChild, env)).toBe(false);
    expect(isElementVisible(zeroRectSelf, env)).toBe(false);
    expect(isElementVisible(zeroWidthSelf, env)).toBe(false);
    expect(isElementVisible(insideDatalist, env)).toBe(false);

    expect(isElementVisible(submitControl, env)).toBe(true);
    expect(isElementVisible(disabledText, env)).toBe(true);
    expect(isElementVisible(readonlyText, env)).toBe(true);
    expect(isElementVisible(activeInput, env)).toBe(true);

    expect(isActionableControl(hiddenType, env)).toBe(false);
    expect(isActionableControl(submitControl, env)).toBe(false);
    expect(isActionableControl(buttonControl, env)).toBe(false);
    expect(isActionableControl(resetControl, env)).toBe(false);
    expect(isActionableControl(imageControl, env)).toBe(false);
    expect(isActionableControl(fileControl, env)).toBe(false);
    expect(isActionableControl(disabledText, env)).toBe(false);
    expect(isActionableControl(readonlyText, env)).toBe(false);
    expect(isActionableControl(disabledSelect, env)).toBe(false);
    expect(isActionableControl(readonlyTextarea, env)).toBe(false);
    expect(isActionableControl(ariaHiddenSelf, env)).toBe(false);
    expect(isActionableControl(ariaHiddenAncestor, env)).toBe(false);
    expect(isActionableControl(hiddenAttrAncestor, env)).toBe(false);
    expect(isActionableControl(displayNoneSelf, env)).toBe(false);
    expect(isActionableControl(displayNoneAncestor, env)).toBe(false);
    expect(isActionableControl(visibilityHiddenSelf, env)).toBe(false);
    expect(isActionableControl(zeroOpacityChild, env)).toBe(false);
    expect(isActionableControl(zeroRectSelf, env)).toBe(false);
    expect(isActionableControl(zeroWidthSelf, env)).toBe(false);
    expect(isActionableControl(insideDatalist, env)).toBe(false);

    expect(isActionableControl(activeInput, env)).toBe(true);
    expect(isActionableControl(activeSelect, env)).toBe(true);
    expect(isActionableControl(activeTextarea, env)).toBe(true);

    const extracted = extractFields(doc, env);
    expect(extracted).toHaveLength(3);
    expect(extracted.map((field) => field.elements[0])).toEqual([
      activeInput,
      activeSelect,
      activeTextarea,
    ]);
  });
});

describe('extractFields control mapping, constraints, and raw tagType preservation', () => {
  it('maps text-like inputs to text, guards unconstrained -1 length bounds, and extracts constraints', () => {
    const doc = parseHtmlDocument(`
      <form>
        <label for="plainText">Plain</label>
        <input id="plainText" type="text">
        <label for="omittedType">Omitted</label>
        <input id="omittedType">
        <label for="emailInput">Email</label>
        <input id="emailInput" type="email" value="citizen@example.org">
        <label for="telInput">Phone</label>
        <input id="telInput" type="tel">
        <label for="urlInput">Website</label>
        <input id="urlInput" type="url">
        <label for="searchInput">Query</label>
        <input id="searchInput" type="search">
        <label for="passwordInput">Passphrase</label>
        <input id="passwordInput" type="password">
        <label for="ageInput">Age</label>
        <input id="ageInput" type="number" min="18" max="99" aria-required="true" value="25">
        <label for="dobInput">Birth Date</label>
        <input id="dobInput" type="date" value="1995-04-12">
        <label for="codeInput">Postal Code</label>
        <input id="codeInput" type="text" minlength="4" maxlength="6" pattern="[0-9]{6}" required>
        <label for="notesArea">Remarks</label>
        <textarea id="notesArea">Ready</textarea>
        <label for="stateSelect">State</label>
        <select id="stateSelect">
          <option value="">-- Select --</option>
          <option value="gj" selected>Gujarat</option>
          <option value="mh" disabled>Maharashtra</option>
        </select>
      </form>
    `);

    const env = createTestDomEnv();
    const fields = extractFields(doc, env);

    expect(fields).toHaveLength(12);
    expect(new Set(fields.map((field) => field.fieldId)).size).toBe(12);
    expect(fields.every((field) => field.fieldId.length > 0)).toBe(true);

    const plainField = requireFieldForElement(fields, requireElement(doc, 'plainText'));
    expect(plainField.tagType).toBe('text');
    expect(plainField.constraints.required).toBe(false);
    expect(plainField.constraints.minLength).toBeUndefined();
    expect(plainField.constraints.maxLength).toBeUndefined();
    expect(plainField.constraints.pattern).toBeUndefined();
    expect(plainField.constraints.min).toBeUndefined();
    expect(plainField.constraints.max).toBeUndefined();

    expect(requireFieldForElement(fields, requireElement(doc, 'omittedType')).tagType).toBe('text');
    const emailField = requireFieldForElement(fields, requireElement(doc, 'emailInput'));
    expect(emailField.tagType).toBe('text');
    expect(emailField.value).toBe('citizen@example.org');
    expect(requireFieldForElement(fields, requireElement(doc, 'telInput')).tagType).toBe('text');
    expect(requireFieldForElement(fields, requireElement(doc, 'urlInput')).tagType).toBe('text');
    expect(requireFieldForElement(fields, requireElement(doc, 'searchInput')).tagType).toBe('text');
    expect(requireFieldForElement(fields, requireElement(doc, 'passwordInput')).tagType).toBe('text');

    const ageField = requireFieldForElement(fields, requireElement(doc, 'ageInput'));
    expect(ageField.tagType).toBe('number');
    expect(ageField.constraints.required).toBe(true);
    expect(ageField.constraints.min).toBe('18');
    expect(ageField.constraints.max).toBe('99');
    expect(ageField.value).toBe('25');

    const dobField = requireFieldForElement(fields, requireElement(doc, 'dobInput'));
    expect(dobField.tagType).toBe('date');
    expect(dobField.value).toBe('1995-04-12');

    const codeField = requireFieldForElement(fields, requireElement(doc, 'codeInput'));
    expect(codeField.constraints).toMatchObject({
      required: true,
      minLength: 4,
      maxLength: 6,
      pattern: '[0-9]{6}',
    });

    const notesField = requireFieldForElement(fields, requireElement(doc, 'notesArea'));
    expect(notesField.tagType).toBe('textarea');
    expect(notesField.value).toBe('Ready');

    const stateField = requireFieldForElement(fields, requireElement(doc, 'stateSelect'));
    expect(stateField.tagType).toBe('select');
    expect(stateField.value).toBe('gj');
    expect(stateField.options.map((option) => ({ value: option.value, label: option.label }))).toEqual([
      { value: '', label: '-- Select --' },
      { value: 'gj', label: 'Gujarat' },
      { value: 'mh', label: 'Maharashtra' },
    ]);
    expect(stateField.options[2].disabled).toBe(true);
  });

  it('preserves raw tagType and leaves securityKind undefined on security controls', () => {
    const doc = parseHtmlDocument(`
      <form>
        <div class="captcha-box">
          <img id="imgCaptcha" src="captcha.png" alt="Captcha">
          <input id="captchaInput" type="text">
        </div>
        <label for="otpInput">Enter OTP</label>
        <input id="otpInput" type="text" maxlength="6">
        <div class="consent-box">
          <input id="consentBox" type="checkbox"> I hereby declare that all particulars furnished in this online application form are completely true, valid, and accurate.
        </div>
      </form>
    `);

    const env = createTestDomEnv();
    const fields = extractFields(doc, env);

    const captchaField = requireFieldForElement(fields, requireElement(doc, 'captchaInput'));
    const otpField = requireFieldForElement(fields, requireElement(doc, 'otpInput'));
    const consentField = requireFieldForElement(fields, requireElement(doc, 'consentBox'));

    expect(captchaField.tagType).toBe('text');
    expect(captchaField.securityKind).toBeUndefined();
    expect(otpField.tagType).toBe('text');
    expect(otpField.securityKind).toBeUndefined();
    expect(consentField.tagType).toBe('checkbox');
    expect(consentField.securityKind).toBeUndefined();
  });
});

describe('3-tier label resolution cascade, sections, and grouping', () => {
  it('resolves Tier 1 labels including aria-labelledby, aria-label, ASP.NET IDs, and enclosing labels', () => {
    const doc = parseHtmlDocument(`
      <form>
        <span id="partOne">Applicant</span>
        <span id="partTwo">Surname</span>
        <input id="byLabelledBy" type="text" aria-labelledby="partOne missingPart partTwo">
        <input id="byAriaLabel" type="text" aria-label="  Passport Number  ">
        <label for="ctl00$SectionA$txtContact:1">Contact Email</label>
        <input id="ctl00$SectionA$txtContact:1" type="email">
        <label>Father Occupation <input id="wrappedInput" type="text"></label>
        <label>Sub District <select id="wrappedSelect"><option value="">Choose</option><option value="1">Alpha</option></select></label>
        <label>Additional Remarks <textarea id="wrappedTextarea">Initial note</textarea></label>
      </form>
    `);

    const env = createTestDomEnv();
    const fields = extractFields(doc, env);

    const byLabelledBy = requireFieldForElement(fields, requireElement(doc, 'byLabelledBy'));
    expect(byLabelledBy.rawLabel).toBe('Applicant Surname');
    expect(byLabelledBy.labelTier).toBe(1);

    const byAriaLabel = requireFieldForElement(fields, requireElement(doc, 'byAriaLabel'));
    expect(byAriaLabel.rawLabel).toBe('Passport Number');
    expect(byAriaLabel.labelTier).toBe(1);

    const byAspNetFor = requireFieldForElement(
      fields,
      requireElement(doc, 'ctl00$SectionA$txtContact:1')
    );
    expect(byAspNetFor.rawLabel).toBe('Contact Email');
    expect(byAspNetFor.labelTier).toBe(1);

    const wrappedInput = requireFieldForElement(fields, requireElement(doc, 'wrappedInput'));
    expect(wrappedInput.rawLabel).toBe('Father Occupation');
    expect(wrappedInput.labelTier).toBe(1);

    const wrappedSelect = requireFieldForElement(fields, requireElement(doc, 'wrappedSelect'));
    expect(wrappedSelect.rawLabel).toBe('Sub District');
    expect(wrappedSelect.labelTier).toBe(1);

    const wrappedTextarea = requireFieldForElement(fields, requireElement(doc, 'wrappedTextarea'));
    expect(wrappedTextarea.rawLabel).toBe('Additional Remarks');
    expect(wrappedTextarea.labelTier).toBe(1);
  });

  it('resolves Tier 2 table cell, inline sibling, required marker, and following checkbox/radio labels', () => {
    const doc = parseHtmlDocument(`
      <form>
        <table>
          <tr>
            <td>Applicant Birth Place <font color="red">*</font>:</td>
            <td><input id="cellTextInput" type="text"></td>
          </tr>
          <tr>
            <td><input id="followingTdCheckbox" type="checkbox"></td>
            <td>I hereby declare that all attached records are genuine and verified by me</td>
          </tr>
          <tr>
            <td>SMS Updates *</td>
            <td><input id="precedingTdCheckbox" type="checkbox"></td>
          </tr>
        </table>
        <div><span>Postal Pin Code :</span> <input id="inlinePrevTextInput" type="text"></div>
        <div>Landmark: <input id="inlinePrevTextNodeInput" type="text"></div>
        <div><input id="inlineFollowingRadio" type="radio" name="residentType" value="urban"> Urban Area</div>
        <div><input id="inlineFollowingCheckbox" type="checkbox"> <span>I hereby declare that every statement made above is completely true and valid</span></div>
      </form>
    `);

    const env = createTestDomEnv();
    const fields = extractFields(doc, env);

    const cellTextField = requireFieldForElement(fields, requireElement(doc, 'cellTextInput'));
    expect(cellTextField.rawLabel).toBe('Applicant Birth Place');
    expect(cellTextField.labelTier).toBe(2);
    expect(cellTextField.constraints.required).toBe(true);

    const inlinePrevField = requireFieldForElement(
      fields,
      requireElement(doc, 'inlinePrevTextInput')
    );
    expect(inlinePrevField.rawLabel).toBe('Postal Pin Code');
    expect(inlinePrevField.labelTier).toBe(2);

    const inlinePrevTextNodeField = requireFieldForElement(
      fields,
      requireElement(doc, 'inlinePrevTextNodeInput')
    );
    expect(inlinePrevTextNodeField.rawLabel).toBe('Landmark');
    expect(inlinePrevTextNodeField.labelTier).toBe(2);

    const inlineFollowingRadioEl = requireElement<HTMLElement>(doc, 'inlineFollowingRadio');
    const radioLabel = resolveLabel(inlineFollowingRadioEl, doc, env);
    expect(radioLabel.text).toBe('Urban Area');
    expect(radioLabel.tier).toBe(2);
    expect(requireFieldForElement(fields, inlineFollowingRadioEl).options[0].label).toBe(
      'Urban Area'
    );

    const inlineCheckField = requireFieldForElement(
      fields,
      requireElement(doc, 'inlineFollowingCheckbox')
    );
    expect(inlineCheckField.rawLabel).toBe(
      'I hereby declare that every statement made above is completely true and valid'
    );
    expect(inlineCheckField.labelTier).toBe(2);

    const followingTdField = requireFieldForElement(
      fields,
      requireElement(doc, 'followingTdCheckbox')
    );
    expect(followingTdField.rawLabel).toBe(
      'I hereby declare that all attached records are genuine and verified by me'
    );
    expect(followingTdField.labelTier).toBe(2);

    const precedingTdField = requireFieldForElement(
      fields,
      requireElement(doc, 'precedingTdCheckbox')
    );
    expect(precedingTdField.rawLabel).toBe('SMS Updates');
    expect(precedingTdField.labelTier).toBe(2);
    expect(precedingTdField.constraints.required).toBe(true);
  });

  it('resolves Tier 2 geometric left, above, and checkbox right fallbacks', () => {
    const leftDoc = parseHtmlDocument(`
      <div><span id="leftTextLabel">Ward Number</span></div>
      <div><input id="leftTextInput" type="text"></div>
    `);
    const leftEnv = createTestDomEnv();
    leftEnv.rects.set(requireElement(leftDoc, 'leftTextLabel'), {
      top: 100,
      left: 20,
      width: 100,
      height: 24,
    });
    leftEnv.rects.set(requireElement(leftDoc, 'leftTextInput'), {
      top: 96,
      left: 160,
      width: 180,
      height: 48,
    });
    const leftFields = extractFields(leftDoc, leftEnv);
    const leftField = requireFieldForElement(leftFields, requireElement(leftDoc, 'leftTextInput'));
    expect(leftField.rawLabel).toBe('Ward Number');
    expect(leftField.labelTier).toBe(2);

    const aboveDoc = parseHtmlDocument(`
      <div><span id="aboveTextLabel">Locality Name</span></div>
      <div><input id="aboveTextInput" type="text"></div>
    `);
    const aboveEnv = createTestDomEnv();
    aboveEnv.rects.set(requireElement(aboveDoc, 'aboveTextLabel'), {
      top: 40,
      left: 120,
      width: 120,
      height: 20,
    });
    aboveEnv.rects.set(requireElement(aboveDoc, 'aboveTextInput'), {
      top: 84,
      left: 120,
      width: 180,
      height: 48,
    });
    const aboveFields = extractFields(aboveDoc, aboveEnv);
    const aboveField = requireFieldForElement(
      aboveFields,
      requireElement(aboveDoc, 'aboveTextInput')
    );
    expect(aboveField.rawLabel).toBe('Locality Name');
    expect(aboveField.labelTier).toBe(2);

    const rightDoc = parseHtmlDocument(`
      <div><input id="rightGeoCheckbox" type="checkbox"></div>
      <div><span id="rightCheckboxLabel">Confirm Delivery</span></div>
    `);
    const rightEnv = createTestDomEnv();
    rightEnv.rects.set(requireElement(rightDoc, 'rightGeoCheckbox'), {
      top: 60,
      left: 20,
      width: 24,
      height: 24,
    });
    rightEnv.rects.set(requireElement(rightDoc, 'rightCheckboxLabel'), {
      top: 62,
      left: 60,
      width: 140,
      height: 20,
    });
    const rightFields = extractFields(rightDoc, rightEnv);
    const rightField = requireFieldForElement(
      rightFields,
      requireElement(rightDoc, 'rightGeoCheckbox')
    );
    expect(rightField.rawLabel).toBe('Confirm Delivery');
    expect(rightField.labelTier).toBe(2);
  });

  it('resolves Tier 3 two-phase attribute tokenization stripping container segments and Hungarian prefixes', () => {
    expect(tokenizeAttribute('ctl00_ContentPlaceHolder1_txtApplicantFatherNm')).toEqual([
      'Applicant',
      'Father',
      'Name',
    ]);
    expect(tokenizeAttribute('ctl00$Main$ddlAppDistNo').join(' ')).toBe('Applicant District Number');
    expect(tokenizeAttribute('form1_txtMthDob').join(' ').toLowerCase()).toBe(
      'mother date of birth'
    );

    const doc = parseHtmlDocument(`
      <form>
        <input id="ctl00_ContentPlaceHolder1_txtApplicantFatherNm" type="text">
        <input name="form1$chk_vil_pin_addr" type="text">
        <input type="text" placeholder="Passport Verification Number">
      </form>
    `);

    const env = createTestDomEnv();
    const fields = extractFields(doc, env);

    const aspNetField = requireFieldForElement(
      fields,
      requireElement(doc, 'ctl00_ContentPlaceHolder1_txtApplicantFatherNm')
    );
    expect(aspNetField.rawLabel).toBe('Applicant Father Name');
    expect(aspNetField.labelTier).toBe(3);

    const namedInput = doc.querySelector('input[name="form1$chk_vil_pin_addr"]');
    if (!namedInput) throw new Error('Expected named input');
    const namedField = requireFieldForElement(fields, namedInput);
    expect(namedField.rawLabel).toBe('Village Pincode Address');
    expect(namedField.labelTier).toBe(3);

    const placeholderInput = doc.querySelector('input[placeholder="Passport Verification Number"]');
    if (!placeholderInput) throw new Error('Expected placeholder input');
    const placeholderField = requireFieldForElement(fields, placeholderInput);
    expect(placeholderField.rawLabel).toBe('Passport Verification Number');
    expect(placeholderField.labelTier).toBe(3);
  });

  it('resolves sectionTitle from fieldset legend, colspan table header, heading, and General Details fallback', () => {
    const defaultDoc = parseHtmlDocument(`
      <form>
        <label for="plainField">Notes</label>
        <input id="plainField" type="text">
      </form>
    `);
    const defaultFields = extractFields(defaultDoc, createTestDomEnv());
    expect(defaultFields[0].sectionTitle).toBe('General Details');

    const fieldsetAndTableDoc = parseHtmlDocument(`
      <form>
        <fieldset>
          <legend>Identity Info</legend>
          <label for="identityField">ID Number</label>
          <input id="identityField" type="text">
        </fieldset>
        <table>
          <tr class="section-header"><td colspan="2"><b>Postal Details</b></td></tr>
          <tr><td>Pin Code</td><td><input id="postalField" type="text"></td></tr>
        </table>
      </form>
    `);
    const fieldsetAndTableFields = extractFields(fieldsetAndTableDoc, createTestDomEnv());
    expect(
      requireFieldForElement(
        fieldsetAndTableFields,
        requireElement(fieldsetAndTableDoc, 'identityField')
      ).sectionTitle
    ).toBe('Identity Info');
    expect(
      requireFieldForElement(
        fieldsetAndTableFields,
        requireElement(fieldsetAndTableDoc, 'postalField')
      ).sectionTitle
    ).toBe('Postal Details');

    const headingDoc = parseHtmlDocument(`
      <form>
        <h3>Family Income</h3>
        <label for="incomeField">Annual Income</label>
        <input id="incomeField" type="number">
      </form>
    `);
    const headingFields = extractFields(headingDoc, createTestDomEnv());
    expect(
      requireFieldForElement(headingFields, requireElement(headingDoc, 'incomeField')).sectionTitle
    ).toBe('Family Income');
  });

  it('groups radios by shared name with fieldset legend as group rawLabel instead of first option', () => {
    const doc = parseHtmlDocument(`
      <form>
        <fieldset>
          <legend>Gender</legend>
          <label><input type="radio" name="gender" value="M"> Male</label>
          <label><input type="radio" name="gender" value="F" checked> Female</label>
          <label><input type="radio" name="gender" value="O"> Other</label>
        </fieldset>
      </form>
    `);

    const fields = extractFields(doc, createTestDomEnv());
    expect(fields).toHaveLength(1);
    expect(fields[0].tagType).toBe('radio');
    expect(fields[0].rawLabel).toBe('Gender');
    expect(fields[0].labelTier).toBe(1);
    expect(fields[0].sectionTitle).toBe('Gender');
    expect(fields[0].elements).toHaveLength(3);
    expect(fields[0].value).toBe('F');
    expect(fields[0].options.map((option) => ({ value: option.value, label: option.label }))).toEqual([
      { value: 'M', label: 'Male' },
      { value: 'F', label: 'Female' },
      { value: 'O', label: 'Other' },
    ]);
  });

  it('groups multi-checkboxes by shared name into checkbox_group and keeps standalone checkboxes separate', () => {
    const doc = parseHtmlDocument(`
      <form>
        <div role="group" aria-label="Supporting Documents">
          <input id="docA" type="checkbox" name="docs" value="id_proof" checked> ID Proof
          <input id="docB" type="checkbox" name="docs" value="addr_proof"> Address Proof
          <input id="docC" type="checkbox" name="docs" value="income_proof" checked> Income Proof
        </div>
        <div><input id="singleAnon" type="checkbox"> Receive Alerts</div>
        <div><input id="singleNamed" type="checkbox" name="uniqueOpt" value="yes"> Paperless Copy</div>
      </form>
    `);

    const fields = extractFields(doc, createTestDomEnv());
    expect(fields).toHaveLength(3);

    const groupField = requireFieldForElement(fields, requireElement(doc, 'docA'));
    expect(groupField.tagType).toBe('checkbox_group');
    expect(groupField.rawLabel).toBe('Supporting Documents');
    expect(groupField.labelTier).toBe(1);
    expect(groupField.elements).toHaveLength(3);
    expect(groupField.value).toEqual(['id_proof', 'income_proof']);
    expect(groupField.options.map((option) => ({ value: option.value, label: option.label }))).toEqual([
      { value: 'id_proof', label: 'ID Proof' },
      { value: 'addr_proof', label: 'Address Proof' },
      { value: 'income_proof', label: 'Income Proof' },
    ]);

    const singleAnonField = requireFieldForElement(fields, requireElement(doc, 'singleAnon'));
    expect(singleAnonField.tagType).toBe('checkbox');
    expect(singleAnonField.rawLabel).toBe('Receive Alerts');
    expect(singleAnonField.value).toBe(false);

    const singleNamedField = requireFieldForElement(fields, requireElement(doc, 'singleNamed'));
    expect(singleNamedField.tagType).toBe('checkbox');
    expect(singleNamedField.rawLabel).toBe('Paperless Copy');
    expect(singleNamedField.value).toBe(false);
  });

  it('resolves group-level rawLabel from role=radiogroup, preceding table cell, and Tier 3 shared name', () => {
    const roleAndTableDoc = parseHtmlDocument(`
      <form>
        <div role="radiogroup" aria-labelledby="maritalLbl">
          <span id="maritalLbl">Marital Status</span>
          <label><input id="mSingle" type="radio" name="marital" value="s"> Single</label>
          <label><input id="mMarried" type="radio" name="marital" value="m"> Married</label>
        </div>
        <table>
          <tr>
            <td>Preferred Language</td>
            <td>
              <label><input id="langEn" type="radio" name="prefLang" value="en"> English</label>
              <label><input id="langGu" type="radio" name="prefLang" value="gu"> Gujarati</label>
            </td>
          </tr>
        </table>
      </form>
    `);

    const env = createTestDomEnv();
    const roleAndTableFields = extractFields(roleAndTableDoc, env);

    const maritalField = requireFieldForElement(
      roleAndTableFields,
      requireElement(roleAndTableDoc, 'mSingle')
    );
    expect(maritalField.rawLabel).toBe('Marital Status');
    expect(maritalField.labelTier).toBe(1);

    const langField = requireFieldForElement(
      roleAndTableFields,
      requireElement(roleAndTableDoc, 'langEn')
    );
    expect(langField.rawLabel).toBe('Preferred Language');
    expect(langField.labelTier).toBe(2);

    const tier3GroupDoc = parseHtmlDocument(`
      <form>
        <div>
          <input type="radio" name="rdo_app_cat" value="gen"> General
          <input type="radio" name="rdo_app_cat" value="res"> Reserved
        </div>
      </form>
    `);
    const tier3Fields = extractFields(tier3GroupDoc, createTestDomEnv());
    expect(tier3Fields).toHaveLength(1);
    expect(tier3Fields[0].rawLabel).toBe('Applicant Category');
    expect(tier3Fields[0].labelTier).toBe(3);
  });
});

describe('classifySecurityControl structural-first precision and negative guards', () => {
  it('isolates CAPTCHA in flat form when media sits between normal input and code input', () => {
    const doc = parseHtmlDocument(`
      <form>
        <input id="applicantName" type="text" placeholder="Full Name">
        <img id="imgCaptcha" src="captcha.png" alt="Security Code">
        <input id="code" type="text">
      </form>
    `);

    const env = createTestDomEnv();
    const fields = extractFields(doc, env);
    const applicantField = requireFieldForElement(fields, requireElement(doc, 'applicantName'));
    const codeField = requireFieldForElement(fields, requireElement(doc, 'code'));

    expect(classifySecurityControl(applicantField, doc, env)).toBeUndefined();
    expect(classifySecurityControl(codeField, doc, env)).toBe('CAPTCHA');
  });

  it('isolates CAPTCHA in flat form when code input sits between normal input and media', () => {
    const doc = parseHtmlDocument(`
      <form>
        <input id="applicantName" type="text" placeholder="Full Name">
        <input id="code" type="text">
        <img id="imgCaptcha" src="captcha.png" alt="Security Code">
      </form>
    `);

    const env = createTestDomEnv();
    const fields = extractFields(doc, env);
    const applicantField = requireFieldForElement(fields, requireElement(doc, 'applicantName'));
    const codeField = requireFieldForElement(fields, requireElement(doc, 'code'));

    expect(classifySecurityControl(applicantField, doc, env)).toBeUndefined();
    expect(classifySecurityControl(codeField, doc, env)).toBe('CAPTCHA');
  });

  it('detects canvas seccode, table-row media, wrapped media sibling, and lexical CAPTCHA while ignoring non-text controls', () => {
    const doc = parseHtmlDocument(`
      <div class="captcha-wrapper">
        <canvas class="seccode" width="120" height="40"></canvas>
        <input id="canvasCode" type="text">
      </div>
      <table>
        <tr>
          <td><img class="verify-img" src="v.png" alt="Code"></td>
          <td><input id="tableCaptcha" type="text"></td>
        </tr>
      </table>
      <form>
        <input id="otherField" type="text" placeholder="City">
        <span class="img-wrap"><img id="chkCodeImg" src="chk.png" alt="Verify"></span>
        <input id="afterWrappedMedia" type="text">
      </form>
      <div>
        <label for="lexicalCode">Enter the characters shown above</label>
        <input id="lexicalCode" type="text">
      </div>
      <div class="non-text-captcha">
        <img id="imgCaptchaNonText" src="c.png" alt="Captcha">
        <select id="selectNearCaptcha"><option value="1">One</option></select>
      </div>
    `);

    const env = createTestDomEnv();
    const fields = extractFields(doc, env);

    expect(
      classifySecurityControl(
        requireFieldForElement(fields, requireElement(doc, 'canvasCode')),
        doc,
        env
      )
    ).toBe('CAPTCHA');
    expect(
      classifySecurityControl(
        requireFieldForElement(fields, requireElement(doc, 'tableCaptcha')),
        doc,
        env
      )
    ).toBe('CAPTCHA');
    expect(
      classifySecurityControl(
        requireFieldForElement(fields, requireElement(doc, 'otherField')),
        doc,
        env
      )
    ).toBeUndefined();
    expect(
      classifySecurityControl(
        requireFieldForElement(fields, requireElement(doc, 'afterWrappedMedia')),
        doc,
        env
      )
    ).toBe('CAPTCHA');
    expect(
      classifySecurityControl(
        requireFieldForElement(fields, requireElement(doc, 'lexicalCode')),
        doc,
        env
      )
    ).toBe('CAPTCHA');
    expect(
      classifySecurityControl(
        requireFieldForElement(fields, requireElement(doc, 'selectNearCaptcha')),
        doc,
        env
      )
    ).toBeUndefined();
  });

  it('classifies short or unbounded OTP text/number inputs and ignores overlong or checkbox controls', () => {
    const doc = parseHtmlDocument(`
      <form>
        <label for="smsOtp">Enter OTP</label>
        <input id="smsOtp" type="text" maxlength="6">
        <label for="numOtp">One-Time Password</label>
        <input id="numOtp" type="number">
        <label for="longOtpNote">OTP Reference Remarks</label>
        <input id="longOtpNote" type="text" maxlength="20">
        <input id="otpCheckbox" type="checkbox"> Receive OTP on phone
      </form>
    `);

    const env = createTestDomEnv();
    const fields = extractFields(doc, env);

    expect(
      classifySecurityControl(requireFieldForElement(fields, requireElement(doc, 'smsOtp')), doc, env)
    ).toBe('OTP');
    expect(
      classifySecurityControl(requireFieldForElement(fields, requireElement(doc, 'numOtp')), doc, env)
    ).toBe('OTP');
    expect(
      classifySecurityControl(
        requireFieldForElement(fields, requireElement(doc, 'longOtpNote')),
        doc,
        env
      )
    ).toBeUndefined();
    expect(
      classifySecurityControl(
        requireFieldForElement(fields, requireElement(doc, 'otpCheckbox')),
        doc,
        env
      )
    ).toBeUndefined();
  });

  it('classifies LEGAL_CONSENT checkboxes for inline sibling, following table cell, and 15+ word statements', () => {
    const doc = parseHtmlDocument(`
      <div class="decl">
        <input id="inlineConsent" type="checkbox"> I hereby declare that all particulars furnished in this online application form are completely true, valid, and accurate.
      </div>
      <table>
        <tr>
          <td><input id="tdConsent" type="checkbox"></td>
          <td>I hereby declare that all particulars furnished in this online application form are completely true, valid, and accurate.</td>
        </tr>
      </table>
      <div class="long-consent">
        <input id="longWordConsent" type="checkbox"> I confirm that every document uploaded along with this official submission belongs to me and remains valid today.
      </div>
      <div class="short-opt">
        <input id="shortCheckbox" type="checkbox"> Send email copy
      </div>
      <label for="textConsent">I hereby declare reference number</label>
      <input id="textConsent" type="text">
    `);

    const env = createTestDomEnv();
    const fields = extractFields(doc, env);

    expect(
      classifySecurityControl(
        requireFieldForElement(fields, requireElement(doc, 'inlineConsent')),
        doc,
        env
      )
    ).toBe('LEGAL_CONSENT');
    expect(
      classifySecurityControl(
        requireFieldForElement(fields, requireElement(doc, 'tdConsent')),
        doc,
        env
      )
    ).toBe('LEGAL_CONSENT');
    expect(
      classifySecurityControl(
        requireFieldForElement(fields, requireElement(doc, 'longWordConsent')),
        doc,
        env
      )
    ).toBe('LEGAL_CONSENT');
    expect(
      classifySecurityControl(
        requireFieldForElement(fields, requireElement(doc, 'shortCheckbox')),
        doc,
        env
      )
    ).toBeUndefined();
    expect(
      classifySecurityControl(
        requireFieldForElement(fields, requireElement(doc, 'textConsent')),
        doc,
        env
      )
    ).toBeUndefined();
  });

  it('never classifies Security Deposit, Verification Officer, Confirm Mobile, or Aadhaar Number as security handoffs', () => {
    const doc = parseHtmlDocument(`
      <form>
        <label for="secDeposit">Security Deposit</label>
        <input id="secDeposit" type="text">
        <label for="verOfficer">Verification Officer</label>
        <input id="verOfficer" type="text">
        <label for="confirmMobile">Confirm Mobile</label>
        <input id="confirmMobile" type="tel">
        <label for="aadhaarNo">Aadhaar Number</label>
        <input id="aadhaarNo" type="text" maxlength="12">
        <div class="guarded-wrap">
          <img id="secCodeGuardImg" src="c.png" alt="Security Code">
          <input id="guardedSecDeposit" type="text" aria-label="Security Deposit">
        </div>
      </form>
    `);

    const env = createTestDomEnv();
    const fields = extractFields(doc, env);

    expect(
      classifySecurityControl(
        requireFieldForElement(fields, requireElement(doc, 'secDeposit')),
        doc,
        env
      )
    ).toBeUndefined();
    expect(
      classifySecurityControl(
        requireFieldForElement(fields, requireElement(doc, 'verOfficer')),
        doc,
        env
      )
    ).toBeUndefined();
    expect(
      classifySecurityControl(
        requireFieldForElement(fields, requireElement(doc, 'confirmMobile')),
        doc,
        env
      )
    ).toBeUndefined();
    expect(
      classifySecurityControl(
        requireFieldForElement(fields, requireElement(doc, 'aadhaarNo')),
        doc,
        env
      )
    ).toBeUndefined();
    expect(
      classifySecurityControl(
        requireFieldForElement(fields, requireElement(doc, 'guardedSecDeposit')),
        doc,
        env
      )
    ).toBeUndefined();
  });
});
