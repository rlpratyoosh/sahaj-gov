import { describe, it, expect } from 'vitest';
import { CIVIC_INTENT_REGISTRY, SVG_DOCUMENT_CUES } from '../../src/core/registry';
import { matchCivicIntent } from '../../src/core/classifier';
import {
  compileFormAST,
  validateCardValue,
  isValueEmpty,
  isCardCompleted,
  recomputeSectionProgress,
} from '../../src/core/compiler';
import type { ExtractedField, CardNode, Locale } from '../../src/core/types';
import { createTestDomEnv } from '../helpers/mock-env';

const REQUIRED_CANONICAL_INTENT_IDS = [
  'applicant_name',
  'father_husband_name',
  'mother_name',
  'gender',
  'date_of_birth',
  'mobile_no',
  'email_address',
  'aadhaar_id',
  'ration_card_no',
  'district_select',
  'taluka_select',
  'village_select',
  'pincode',
  'street_address',
  'annual_income',
  'occupation',
  'caste_category',
  'family_members_count',
  'survey_block_no',
  'khata_no',
  'bpl_status',
  'certificate_purpose',
] as const;

const LOCALES: readonly Locale[] = ['en', 'hi', 'gu'];

function parseHtmlDocument(bodyHtml: string): Document {
  return new DOMParser().parseFromString(
    `<!DOCTYPE html><html><head></head><body>${bodyHtml}</body></html>`,
    'text/html'
  );
}

function buildSyntheticField(overrides: Partial<ExtractedField>): ExtractedField {
  const fallbackInput = document.createElement('input');
  return {
    fieldId: 'f_0',
    elements: [fallbackInput],
    tagType: 'text',
    sectionTitle: 'General Details',
    rawLabel: '',
    labelTier: 1,
    attributeTokens: [],
    options: [],
    constraints: { required: false },
    value: '',
    ...overrides,
  };
}

function requireCardByLabel(cards: CardNode[], expectedLabel: string): CardNode {
  const matchedCard = cards.find((card) => card.rawLabel === expectedLabel);
  if (!matchedCard) {
    throw new Error(`Expected compiled card with rawLabel "${expectedLabel}"`);
  }
  return matchedCard;
}

function requireCardByElementId(
  cards: CardNode[],
  elementMap: Map<string, HTMLElement[]>,
  elementId: string
): CardNode {
  const matchedCard = cards.find((card) =>
    (elementMap.get(card.fieldId) ?? []).some((el) => el.id === elementId)
  );
  if (!matchedCard) {
    throw new Error(`Expected compiled card mapped to element #${elementId}`);
  }
  return matchedCard;
}

function expectLocalizedNonEmptyMessages(
  messages: Record<Locale, string> | undefined
): void {
  expect(messages).toBeDefined();
  if (!messages) {
    return;
  }
  for (const locale of LOCALES) {
    expect(typeof messages[locale]).toBe('string');
    expect(messages[locale].trim().length).toBeGreaterThan(0);
  }
}

describe('CIVIC_INTENT_REGISTRY and SVG_DOCUMENT_CUES', () => {
  it('defines at least 22 required canonical intents with complete en/hi/gu copy and valid SVG cues', () => {
    expect(CIVIC_INTENT_REGISTRY.length).toBeGreaterThanOrEqual(22);

    const registeredIntentIds = new Set(CIVIC_INTENT_REGISTRY.map((entry) => entry.intentId));
    for (const requiredId of REQUIRED_CANONICAL_INTENT_IDS) {
      expect(registeredIntentIds.has(requiredId)).toBe(true);
    }

    const applicantNameIntent = CIVIC_INTENT_REGISTRY.find(
      (entry) => entry.intentId === 'applicant_name'
    );
    expect(applicantNameIntent).toBeDefined();
    expect(applicantNameIntent?.keywords).not.toContain('name');

    for (const entry of CIVIC_INTENT_REGISTRY) {
      expect(entry.keywords.length).toBeGreaterThan(0);
      for (const locale of LOCALES) {
        expect(entry.questions[locale].trim().length).toBeGreaterThan(0);
        expect(entry.hints[locale].trim().length).toBeGreaterThan(0);
      }
      if (entry.svgCueId !== undefined) {
        const cueMarkup = SVG_DOCUMENT_CUES[entry.svgCueId];
        expect(cueMarkup).toBeDefined();
        expect(cueMarkup).toContain('<svg');
        expect(cueMarkup).toContain('http://www.w3.org/2000/svg');
      }
    }

    const cueEntries = Object.values(SVG_DOCUMENT_CUES);
    expect(cueEntries.length).toBeGreaterThanOrEqual(4);
    for (const cueMarkup of cueEntries) {
      expect(cueMarkup).toContain('<svg');
      expect(cueMarkup).toContain('http://www.w3.org/2000/svg');
    }
  });
});

describe('matchCivicIntent specificity, normalization, stop-words, and independent channels', () => {
  it('matches possessives and slashes to specific civic intents instead of applicant_name', () => {
    const fathersNameMatch = matchCivicIntent(
      buildSyntheticField({ rawLabel: "Father's Name" })
    );
    expect(fathersNameMatch.intent?.intentId).toBe('father_husband_name');
    expect(fathersNameMatch.confidence).toBeGreaterThanOrEqual(0.6);

    const fatherHusbandMatch = matchCivicIntent(
      buildSyntheticField({ rawLabel: 'Father/Husband Name' })
    );
    expect(fatherHusbandMatch.intent?.intentId).toBe('father_husband_name');
    expect(fatherHusbandMatch.confidence).toBeGreaterThanOrEqual(0.6);

    const mothersNameMatch = matchCivicIntent(
      buildSyntheticField({ rawLabel: "Mother's Name" })
    );
    expect(mothersNameMatch.intent?.intentId).toBe('mother_name');
    expect(mothersNameMatch.confidence).toBeGreaterThanOrEqual(0.6);

    const surveyBlockMatch = matchCivicIntent(
      buildSyntheticField({ rawLabel: 'Survey/Block No' })
    );
    expect(surveyBlockMatch.intent?.intentId).toBe('survey_block_no');
    expect(surveyBlockMatch.confidence).toBeGreaterThanOrEqual(0.6);

    const khataMatch = matchCivicIntent(buildSyntheticField({ rawLabel: 'Khata No.' }));
    expect(khataMatch.intent?.intentId).toBe('khata_no');
    expect(khataMatch.confidence).toBeGreaterThanOrEqual(0.6);
  });

  it('matches bare Name and Enter Your Name to applicant_name while rejecting non-applicant names', () => {
    const bareNameMatch = matchCivicIntent(buildSyntheticField({ rawLabel: 'Name' }));
    expect(bareNameMatch.intent?.intentId).toBe('applicant_name');
    expect(bareNameMatch.confidence).toBeGreaterThanOrEqual(0.6);

    const stopWordNameMatch = matchCivicIntent(
      buildSyntheticField({ rawLabel: 'Enter Your Name' })
    );
    expect(stopWordNameMatch.intent?.intentId).toBe('applicant_name');
    expect(stopWordNameMatch.confidence).toBeGreaterThanOrEqual(0.6);

    const fullNameMatch = matchCivicIntent(buildSyntheticField({ rawLabel: 'Full Name' }));
    expect(fullNameMatch.intent?.intentId).toBe('applicant_name');
    expect(fullNameMatch.confidence).toBeGreaterThanOrEqual(0.6);

    const companyNameMatch = matchCivicIntent(buildSyntheticField({ rawLabel: 'Company Name' }));
    expect(companyNameMatch.confidence).toBeLessThan(0.6);

    const bankNameMatch = matchCivicIntent(buildSyntheticField({ rawLabel: 'Bank Name' }));
    expect(bankNameMatch.confidence).toBeLessThan(0.6);

    const docketMatch = matchCivicIntent(
      buildSyntheticField({ rawLabel: 'Sub-Registrar Docket Number' })
    );
    expect(docketMatch.confidence).toBeLessThan(0.6);
  });

  it('scores rawLabel and attributeTokens independently so noisy tokens do not dilute high-confidence labels', () => {
    const noisyAttributeTokens = [
      'Section',
      'Panel',
      'Wrapper',
      'Legacy',
      'Aux',
      'Misc',
      'Alpha',
      'Beta',
      'Gamma',
      'Delta',
    ];

    const mobileMatch = matchCivicIntent(
      buildSyntheticField({
        rawLabel: 'Applicant Mobile No',
        attributeTokens: noisyAttributeTokens,
      })
    );
    expect(mobileMatch.intent?.intentId).toBe('mobile_no');
    expect(mobileMatch.confidence).toBeGreaterThanOrEqual(0.6);

    const incomeMatch = matchCivicIntent(
      buildSyntheticField({
        rawLabel: 'Annual Family Income',
        attributeTokens: noisyAttributeTokens,
      })
    );
    expect(incomeMatch.intent?.intentId).toBe('annual_income');
    expect(incomeMatch.confidence).toBeGreaterThanOrEqual(0.6);

    const rationMatch = matchCivicIntent(
      buildSyntheticField({
        rawLabel: 'Ration Card BarCode',
        attributeTokens: noisyAttributeTokens,
      })
    );
    expect(rationMatch.intent?.intentId).toBe('ration_card_no');
    expect(rationMatch.confidence).toBeGreaterThanOrEqual(0.6);

    const attributeOnlyMatch = matchCivicIntent(
      buildSyntheticField({
        rawLabel: '',
        attributeTokens: ['Pincode'],
        constraints: { required: false, maxLength: 6 },
      })
    );
    expect(attributeOnlyMatch.intent?.intentId).toBe('pincode');
    expect(attributeOnlyMatch.confidence).toBeGreaterThanOrEqual(0.6);
    expect(attributeOnlyMatch.confidence).toBeLessThanOrEqual(1.0);
  });
});

describe('compileFormAST compilation, sections, generic fallback, date promotion, and security handoff', () => {
  it('compiles 1 card per field in DOM order, defaults formId, and merges SectionTabs in first-seen order', () => {
    const defaultFormDoc = parseHtmlDocument(`
      <form>
        <fieldset>
          <legend>Applicant Basics</legend>
          <label for="citizenFullName">Full Name</label>
          <input id="citizenFullName" type="text" value="Asha Patel">
          <label for="citizenDob">Date of Birth</label>
          <input id="citizenDob" type="date">
        </fieldset>
        <table>
          <tr class="section-header"><td colspan="2"><b>Postal Location</b></td></tr>
          <tr>
            <td>PIN Code</td>
            <td><input id="postalPin" type="text"></td>
          </tr>
        </table>
        <fieldset>
          <legend>Applicant Basics</legend>
          <label for="motherFullName">Mother's Name</label>
          <input id="motherFullName" type="text">
        </fieldset>
        <h3>Office Reference</h3>
        <label for="docketRef">Sub-Registrar Docket Number</label>
        <input id="docketRef" type="text">
      </form>
    `);

    const env = createTestDomEnv();
    const ast = compileFormAST(defaultFormDoc, env);

    expect(ast.formId).toBe('sahaj-form-0');
    expect(ast.cards).toHaveLength(5);
    expect(new Set(ast.cards.map((card) => card.cardId)).size).toBe(5);
    expect(ast.cards.map((card) => card.rawLabel)).toEqual([
      'Full Name',
      'Date of Birth',
      'PIN Code',
      "Mother's Name",
      'Sub-Registrar Docket Number',
    ]);

    for (const card of ast.cards) {
      expect(ast.elementMap.get(card.fieldId)?.length).toBeGreaterThan(0);
    }

    expect(ast.sections.map((section) => section.title)).toEqual([
      'Applicant Basics',
      'Postal Location',
      'Office Reference',
    ]);
    expect(ast.sections[0].cardIndices).toEqual([0, 1, 3]);
    expect(ast.sections[0].totalCount).toBe(3);
    expect(ast.sections[0].completedCount).toBe(1);
    expect(ast.sections[1].cardIndices).toEqual([2]);
    expect(ast.sections[1].totalCount).toBe(1);
    expect(ast.sections[1].completedCount).toBe(0);
    expect(ast.sections[2].cardIndices).toEqual([4]);
    expect(ast.sections[2].totalCount).toBe(1);

    const seenIndices = ast.sections.flatMap((section) => section.cardIndices).sort((a, b) => a - b);
    expect(seenIndices).toEqual([0, 1, 2, 3, 4]);

    const namedFormDoc = parseHtmlDocument(`
      <form id="civicSubmissionForm">
        <label for="onlyInput">Full Name</label>
        <input id="onlyInput" type="text">
      </form>
    `);
    const namedAst = compileFormAST(namedFormDoc, env);
    expect(namedAst.formId).toBe('civicSubmissionForm');

    const emptyDoc = parseHtmlDocument('<form></form>');
    const emptyAst = compileFormAST(emptyDoc, env);
    expect(emptyAst.cards).toEqual([]);
    expect(emptyAst.sections).toEqual([]);
    expect(emptyAst.elementMap.size).toBe(0);
  });

  it('produces generic cards with identical en/hi/gu labels and zero token stitching for unrecognized fields', () => {
    const doc = parseHtmlDocument(`
      <form>
        <label for="companyFld">Company Name</label>
        <input id="companyFld" type="text">
        <label for="docketFld">Sub-Registrar Docket Number</label>
        <input id="docketFld" type="text">
        <input type="text">
      </form>
    `);

    const ast = compileFormAST(doc, createTestDomEnv());
    expect(ast.cards).toHaveLength(3);

    const companyCard = requireCardByLabel(ast.cards, 'Company Name');
    expect(companyCard.intentId).toBeNull();
    expect(companyCard.confidence).toBeLessThan(0.6);
    expect(companyCard.isGeneric).toBe(true);
    expect(companyCard.isSecurityHandoff).toBe(false);
    expect(companyCard.question).toEqual({
      en: 'Company Name',
      hi: 'Company Name',
      gu: 'Company Name',
    });

    const docketCard = requireCardByLabel(ast.cards, 'Sub-Registrar Docket Number');
    expect(docketCard.intentId).toBeNull();
    expect(docketCard.confidence).toBeLessThan(0.6);
    expect(docketCard.isGeneric).toBe(true);
    expect(docketCard.question).toEqual({
      en: 'Sub-Registrar Docket Number',
      hi: 'Sub-Registrar Docket Number',
      gu: 'Sub-Registrar Docket Number',
    });

    const blankCard = ast.cards[2];
    expect(blankCard.intentId).toBeNull();
    expect(blankCard.isGeneric).toBe(true);
    expect(blankCard.question).toEqual({
      en: 'Portal Input',
      hi: 'Portal Input',
      gu: 'Portal Input',
    });
  });

  it('hydrates localized questions, inline SVG document cues, and intent patterns without overwriting explicit HTML patterns', () => {
    const doc = parseHtmlDocument(`
      <form>
        <label for="ctl00$PanelA$txtNoisyFieldOne">Applicant Mobile No</label>
        <input id="ctl00$PanelA$txtNoisyFieldOne" type="text">

        <label for="ctl00$PanelA$txtNoisyFieldTwo">Annual Family Income</label>
        <input id="ctl00$PanelA$txtNoisyFieldTwo" type="number">

        <label for="ctl00$PanelA$txtNoisyFieldThree">Ration Card BarCode</label>
        <input id="ctl00$PanelA$txtNoisyFieldThree" type="text">

        <label for="ctl00$PanelA$txtNoisyFieldFour">Aadhaar Number</label>
        <input id="ctl00$PanelA$txtNoisyFieldFour" type="text" maxlength="12">

        <label for="ctl00$PanelA$txtNoisyFieldFive">Survey/Block No</label>
        <input id="ctl00$PanelA$txtNoisyFieldFive" type="text">

        <label for="ctl00$PanelA$txtNoisyFieldSix">Khata No.</label>
        <input id="ctl00$PanelA$txtNoisyFieldSix" type="text">

        <label for="pinExplicit">PIN Code</label>
        <input id="pinExplicit" type="text" pattern="[0-9]{6}">
      </form>
    `);

    const ast = compileFormAST(doc, createTestDomEnv());

    const mobileCard = requireCardByLabel(ast.cards, 'Applicant Mobile No');
    expect(mobileCard.intentId).toBe('mobile_no');
    expect(mobileCard.confidence).toBeGreaterThanOrEqual(0.6);
    expect(mobileCard.isGeneric).toBe(false);
    expectLocalizedNonEmptyMessages(mobileCard.question);
    expect(mobileCard.question.hi).not.toBe(mobileCard.rawLabel);
    expect(mobileCard.question.gu).not.toBe(mobileCard.rawLabel);
    expect(mobileCard.constraints.pattern).toBeTruthy();

    const incomeCard = requireCardByLabel(ast.cards, 'Annual Family Income');
    expect(incomeCard.intentId).toBe('annual_income');
    expect(incomeCard.confidence).toBeGreaterThanOrEqual(0.6);
    expect(incomeCard.isGeneric).toBe(false);
    expectLocalizedNonEmptyMessages(incomeCard.question);

    for (const cueLabel of ['Ration Card BarCode', 'Aadhaar Number', 'Survey/Block No', 'Khata No.']) {
      const cueCard = requireCardByLabel(ast.cards, cueLabel);
      expect(cueCard.confidence).toBeGreaterThanOrEqual(0.6);
      expect(cueCard.isGeneric).toBe(false);
      expectLocalizedNonEmptyMessages(cueCard.question);
      expect(cueCard.svgCueMarkup).toBeDefined();
      expect(cueCard.svgCueMarkup).toContain('<svg');
      expect(cueCard.svgCueMarkup).toContain('http://www.w3.org/2000/svg');
    }

    const pinCard = requireCardByElementId(ast.cards, ast.elementMap, 'pinExplicit');
    expect(pinCard.intentId).toBe('pincode');
    expect(pinCard.constraints.pattern).toBe('[0-9]{6}');
  });

  it('promotes DD/MM/YYYY text inputs and date_of_birth fields to date controls and keeps YYYY-MM-DD for native date inputs', () => {
    const doc = parseHtmlDocument(`
      <form>
        <label for="nativeDate">Date of Birth</label>
        <input id="nativeDate" type="date">
        <label for="textDob">Date of Birth</label>
        <input id="textDob" type="text" placeholder="DD/MM/YYYY">
        <label for="textDobPlain">Date of Birth</label>
        <input id="textDobPlain" type="text">
        <label for="issueDate">Certificate Issue Date</label>
        <input id="issueDate" type="text" placeholder="DD-MM-YYYY">
      </form>
    `);

    const ast = compileFormAST(doc, createTestDomEnv());

    const nativeDateCard = requireCardByElementId(ast.cards, ast.elementMap, 'nativeDate');
    expect(nativeDateCard.controlKind).toBe('date');
    expect(nativeDateCard.constraints.outputDateFormat).toBe('YYYY-MM-DD');

    const textDobCard = requireCardByElementId(ast.cards, ast.elementMap, 'textDob');
    expect(textDobCard.controlKind).toBe('date');
    expect(textDobCard.constraints.outputDateFormat).toBe('DD/MM/YYYY');

    const textDobPlainCard = requireCardByElementId(ast.cards, ast.elementMap, 'textDobPlain');
    expect(textDobPlainCard.controlKind).toBe('date');
    expect(textDobPlainCard.constraints.outputDateFormat).toBe('DD/MM/YYYY');

    const issueDateCard = requireCardByElementId(ast.cards, ast.elementMap, 'issueDate');
    expect(issueDateCard.controlKind).toBe('date');
    expect(issueDateCard.constraints.outputDateFormat).toBe('DD/MM/YYYY');
  });

  it('promotes CAPTCHA, OTP, and LEGAL_CONSENT controls to security_handoff cards', () => {
    const doc = parseHtmlDocument(`
      <form>
        <div class="captcha-row">
          <img id="secImg" src="captcha.png" alt="Security Code">
          <input id="captchaBox" type="text" required>
        </div>
        <label for="otpBox">Enter OTP</label>
        <input id="otpBox" type="text" maxlength="6" required>
        <div class="consent-row">
          <input id="consentBox" type="checkbox" required> I hereby declare that all details provided in this civic application form are true and accurate.
        </div>
      </form>
    `);

    const ast = compileFormAST(doc, createTestDomEnv());

    const captchaCard = requireCardByElementId(ast.cards, ast.elementMap, 'captchaBox');
    expect(captchaCard.isSecurityHandoff).toBe(true);
    expect(captchaCard.isGeneric).toBe(false);
    expect(captchaCard.controlKind).toBe('security_handoff');
    expect(captchaCard.securityKind).toBe('CAPTCHA');
    expect(captchaCard.intentId).toBeNull();
    expect(captchaCard.completed).toBe(false);

    const otpCard = requireCardByElementId(ast.cards, ast.elementMap, 'otpBox');
    expect(otpCard.isSecurityHandoff).toBe(true);
    expect(otpCard.isGeneric).toBe(false);
    expect(otpCard.controlKind).toBe('security_handoff');
    expect(otpCard.securityKind).toBe('OTP');
    expect(otpCard.intentId).toBeNull();

    const consentCard = requireCardByElementId(ast.cards, ast.elementMap, 'consentBox');
    expect(consentCard.isSecurityHandoff).toBe(true);
    expect(consentCard.isGeneric).toBe(false);
    expect(consentCard.controlKind).toBe('security_handoff');
    expect(consentCard.securityKind).toBe('LEGAL_CONSENT');
    expect(consentCard.intentId).toBeNull();
    expect(consentCard.completed).toBe(false);
  });
});

describe('validateCardValue, isValueEmpty, isCardCompleted, and recomputeSectionProgress', () => {
  it('evaluates isValueEmpty across strings, arrays, and booleans', () => {
    expect(isValueEmpty('')).toBe(true);
    expect(isValueEmpty('   ')).toBe(true);
    expect(isValueEmpty([])).toBe(true);
    expect(isValueEmpty(false)).toBe(true);
    expect(isValueEmpty('A')).toBe(false);
    expect(isValueEmpty(['opt'])).toBe(false);
    expect(isValueEmpty(true)).toBe(false);
  });

  it('validates empty optional vs required fields including unchecked LEGAL_CONSENT', () => {
    const doc = parseHtmlDocument(`
      <form>
        <label for="optNotes">Remarks</label>
        <input id="optNotes" type="text">
        <label for="reqNotes">Mandatory Remarks</label>
        <input id="reqNotes" type="text" required>
        <div class="consent-row">
          <input id="reqConsent" type="checkbox" required> I hereby declare that every statement given in this application is completely true and accurate.
        </div>
      </form>
    `);

    const ast = compileFormAST(doc, createTestDomEnv());
    const optionalCard = requireCardByElementId(ast.cards, ast.elementMap, 'optNotes');
    const requiredCard = requireCardByElementId(ast.cards, ast.elementMap, 'reqNotes');
    const consentCard = requireCardByElementId(ast.cards, ast.elementMap, 'reqConsent');

    expect(validateCardValue(optionalCard, '')).toEqual({ valid: true });
    expect(validateCardValue(optionalCard, '   ')).toEqual({ valid: true });

    const reqTextResult = validateCardValue(requiredCard, '   ');
    expect(reqTextResult.valid).toBe(false);
    expect(reqTextResult.errorCode).toBe('REQUIRED');
    expectLocalizedNonEmptyMessages(reqTextResult.messages);

    const reqConsentResult = validateCardValue(consentCard, false);
    expect(reqConsentResult.valid).toBe(false);
    expect(reqConsentResult.errorCode).toBe('REQUIRED');
    expectLocalizedNonEmptyMessages(reqConsentResult.messages);

    expect(validateCardValue(consentCard, true)).toEqual({ valid: true });
  });

  it('validates DD/MM/YYYY and YYYY-MM-DD dates strictly against Gregorian calendar rules', () => {
    const doc = parseHtmlDocument(`
      <form>
        <label for="textDob">Date of Birth</label>
        <input id="textDob" type="text" placeholder="DD/MM/YYYY" required>
        <label for="nativeDob">Date of Birth</label>
        <input id="nativeDob" type="date" required>
      </form>
    `);

    const ast = compileFormAST(doc, createTestDomEnv());
    const ddMmYyyyCard = requireCardByElementId(ast.cards, ast.elementMap, 'textDob');
    const isoDateCard = requireCardByElementId(ast.cards, ast.elementMap, 'nativeDob');

    for (const invalidDate of ['31/02/2025', '29/02/2025', '13/13/2025', '1/2/2025', '2024-02-29']) {
      const result = validateCardValue(ddMmYyyyCard, invalidDate);
      expect(result.valid).toBe(false);
      expect(result.errorCode).toBe('INVALID_DATE');
      expectLocalizedNonEmptyMessages(result.messages);
    }

    expect(validateCardValue(ddMmYyyyCard, '29/02/2024')).toEqual({ valid: true });
    expect(validateCardValue(ddMmYyyyCard, '15/08/1995')).toEqual({ valid: true });

    for (const invalidIso of ['2025-02-29', '2025-04-31', '29/02/2024']) {
      const result = validateCardValue(isoDateCard, invalidIso);
      expect(result.valid).toBe(false);
      expect(result.errorCode).toBe('INVALID_DATE');
      expectLocalizedNonEmptyMessages(result.messages);
    }

    expect(validateCardValue(isoDateCard, '2024-02-29')).toEqual({ valid: true });
  });

  it('validates numeric inputs for non-numeric text and min/max bounds', () => {
    const doc = parseHtmlDocument(`
      <form>
        <label for="ageInput">Applicant Age</label>
        <input id="ageInput" type="number" min="18" max="99" required>
      </form>
    `);

    const ast = compileFormAST(doc, createTestDomEnv());
    const ageCard = requireCardByElementId(ast.cards, ast.elementMap, 'ageInput');

    const nonNumericResult = validateCardValue(ageCard, 'abc');
    expect(nonNumericResult.valid).toBe(false);
    expect(nonNumericResult.errorCode).toBe('PATTERN_MISMATCH');
    expectLocalizedNonEmptyMessages(nonNumericResult.messages);

    const infinityResult = validateCardValue(ageCard, 'Infinity');
    expect(infinityResult.valid).toBe(false);
    expect(infinityResult.errorCode).toBe('PATTERN_MISMATCH');

    const belowMinResult = validateCardValue(ageCard, '17');
    expect(belowMinResult.valid).toBe(false);
    expect(belowMinResult.errorCode).toBe('OUT_OF_RANGE');
    expectLocalizedNonEmptyMessages(belowMinResult.messages);

    const aboveMaxResult = validateCardValue(ageCard, '100');
    expect(aboveMaxResult.valid).toBe(false);
    expect(aboveMaxResult.errorCode).toBe('OUT_OF_RANGE');
    expectLocalizedNonEmptyMessages(aboveMaxResult.messages);

    expect(validateCardValue(ageCard, '18')).toEqual({ valid: true });
    expect(validateCardValue(ageCard, '99')).toEqual({ valid: true });
    expect(validateCardValue(ageCard, ' 42 ')).toEqual({ valid: true });
  });

  it('validates mobile_no, pincode, space-stripped aadhaar_id, minLength/maxLength, and full-string anchored patterns', () => {
    const doc = parseHtmlDocument(`
      <form>
        <label for="mobileInput">Applicant Mobile No</label>
        <input id="mobileInput" type="tel" required>

        <label for="pinInput">PIN Code</label>
        <input id="pinInput" type="text" pattern="[0-9]{6}" required>

        <label for="aadhaarInput">Aadhaar Number</label>
        <input id="aadhaarInput" type="text" maxlength="12" required>

        <label for="boundedCode">Reference Tag</label>
        <input id="boundedCode" type="text" minlength="4" maxlength="6" required>

        <label for="brokenRegex">Custom Pattern</label>
        <input id="brokenRegex" type="text" pattern="[unclosed">
      </form>
    `);

    const ast = compileFormAST(doc, createTestDomEnv());
    const mobileCard = requireCardByElementId(ast.cards, ast.elementMap, 'mobileInput');
    const pinCard = requireCardByElementId(ast.cards, ast.elementMap, 'pinInput');
    const aadhaarCard = requireCardByElementId(ast.cards, ast.elementMap, 'aadhaarInput');
    const boundedCard = requireCardByElementId(ast.cards, ast.elementMap, 'boundedCode');
    const brokenRegexCard = requireCardByElementId(ast.cards, ast.elementMap, 'brokenRegex');

    const badStartMobile = validateCardValue(mobileCard, '5987654321');
    expect(badStartMobile.valid).toBe(false);
    expect(badStartMobile.errorCode).toBe('PATTERN_MISMATCH');
    expectLocalizedNonEmptyMessages(badStartMobile.messages);

    const shortMobile = validateCardValue(mobileCard, '987654321');
    expect(shortMobile.valid).toBe(false);
    expect(shortMobile.errorCode).toBe('PATTERN_MISMATCH');

    expect(validateCardValue(mobileCard, '9876543210')).toEqual({ valid: true });
    expect(validateCardValue(mobileCard, '98765 43210')).toEqual({ valid: true });

    const unanchoredPin = validateCardValue(pinCard, '123456abc');
    expect(unanchoredPin.valid).toBe(false);
    expect(unanchoredPin.errorCode).toBe('PATTERN_MISMATCH');
    expectLocalizedNonEmptyMessages(unanchoredPin.messages);

    const shortPin = validateCardValue(pinCard, '38001');
    expect(shortPin.valid).toBe(false);
    expect(shortPin.errorCode).toBe('PATTERN_MISMATCH');

    expect(validateCardValue(pinCard, '380015')).toEqual({ valid: true });

    expect(validateCardValue(aadhaarCard, '1234 5678 9012')).toEqual({ valid: true });
    const shortAadhaar = validateCardValue(aadhaarCard, '12345678901');
    expect(shortAadhaar.valid).toBe(false);
    expect(shortAadhaar.errorCode).toBe('PATTERN_MISMATCH');
    const longAadhaar = validateCardValue(aadhaarCard, '1234 5678 90123');
    expect(longAadhaar.valid).toBe(false);
    expect(longAadhaar.errorCode).toBe('MAX_LENGTH');

    const tooShortBounded = validateCardValue(boundedCard, 'abc');
    expect(tooShortBounded.valid).toBe(false);
    expect(tooShortBounded.errorCode).toBe('MIN_LENGTH');
    expectLocalizedNonEmptyMessages(tooShortBounded.messages);

    const tooLongBounded = validateCardValue(boundedCard, 'abcdefg');
    expect(tooLongBounded.valid).toBe(false);
    expect(tooLongBounded.errorCode).toBe('MAX_LENGTH');
    expectLocalizedNonEmptyMessages(tooLongBounded.messages);

    expect(validateCardValue(boundedCard, 'abcd')).toEqual({ valid: true });

    expect(() => validateCardValue(brokenRegexCard, 'test123')).not.toThrow();
  });

  it('validates select, radio, and checkbox_group choices against enabled non-empty options', () => {
    const doc = parseHtmlDocument(`
      <form>
        <label for="distSelect">District</label>
        <select id="distSelect" required>
          <option value="">-- Select --</option>
          <option value="d1">District One</option>
          <option value="d2" disabled>District Two</option>
        </select>
        <fieldset>
          <legend>Gender</legend>
          <label><input type="radio" name="gender" value="M" required> Male</label>
          <label><input type="radio" name="gender" value="F"> Female</label>
        </fieldset>
        <div role="group" aria-label="Supporting Proofs">
          <input type="checkbox" name="proofs" value="id_card" required> Identity Card
          <input type="checkbox" name="proofs" value="bill"> Utility Bill
          <input type="checkbox" name="proofs" value="legacy_pass" disabled> Legacy Pass
        </div>
      </form>
    `);

    const ast = compileFormAST(doc, createTestDomEnv());
    const selectCard = requireCardByElementId(ast.cards, ast.elementMap, 'distSelect');
    const radioCard = requireCardByLabel(ast.cards, 'Gender');
    const checkboxGroupCard = requireCardByLabel(ast.cards, 'Supporting Proofs');

    expect(validateCardValue(selectCard, 'd1')).toEqual({ valid: true });
    const emptySelectResult = validateCardValue(selectCard, '');
    expect(emptySelectResult.valid).toBe(false);
    expect(emptySelectResult.errorCode).toBe('REQUIRED');
    expectLocalizedNonEmptyMessages(emptySelectResult.messages);

    const disabledSelectResult = validateCardValue(selectCard, 'd2');
    expect(disabledSelectResult.valid).toBe(false);
    expect(disabledSelectResult.errorCode).toBe('INVALID_OPTION');
    expectLocalizedNonEmptyMessages(disabledSelectResult.messages);

    const bogusSelectResult = validateCardValue(selectCard, 'unknown');
    expect(bogusSelectResult.valid).toBe(false);
    expect(bogusSelectResult.errorCode).toBe('INVALID_OPTION');

    expect(validateCardValue(radioCard, 'F')).toEqual({ valid: true });
    const bogusRadioResult = validateCardValue(radioCard, 'X');
    expect(bogusRadioResult.valid).toBe(false);
    expect(bogusRadioResult.errorCode).toBe('INVALID_OPTION');

    expect(validateCardValue(checkboxGroupCard, ['id_card', 'bill'])).toEqual({ valid: true });
    const emptyGroupResult = validateCardValue(checkboxGroupCard, []);
    expect(emptyGroupResult.valid).toBe(false);
    expect(emptyGroupResult.errorCode).toBe('REQUIRED');
    expectLocalizedNonEmptyMessages(emptyGroupResult.messages);

    const bogusGroupResult = validateCardValue(checkboxGroupCard, ['id_card', 'invalid_doc']);
    expect(bogusGroupResult.valid).toBe(false);
    expect(bogusGroupResult.errorCode).toBe('INVALID_OPTION');
    expectLocalizedNonEmptyMessages(bogusGroupResult.messages);

    const disabledGroupResult = validateCardValue(checkboxGroupCard, ['legacy_pass']);
    expect(disabledGroupResult.valid).toBe(false);
    expect(disabledGroupResult.errorCode).toBe('INVALID_OPTION');

    const cardWithDisabledOption: CardNode = {
      ...checkboxGroupCard,
      options: [
        ...checkboxGroupCard.options,
        { value: 'disabled_choice', label: 'Disabled Choice', disabled: true },
      ],
    };
    const programmaticDisabledResult = validateCardValue(cardWithDisabledOption, [
      'disabled_choice',
    ]);
    expect(programmaticDisabledResult.valid).toBe(false);
    expect(programmaticDisabledResult.errorCode).toBe('INVALID_OPTION');
  });

  it('computes isCardCompleted and recomputeSectionProgress accurately for normal and security cards', () => {
    const doc = parseHtmlDocument(`
      <form>
        <fieldset>
          <legend>Main Section</legend>
          <label for="optName">Full Name</label>
          <input id="optName" type="text">
          <label for="pinFld">PIN Code</label>
          <input id="pinFld" type="text" pattern="[0-9]{6}" value="123">
          <div class="captcha-wrap">
            <img id="cImg" src="c.png" alt="Captcha">
            <input id="cInput" type="text" required>
          </div>
        </fieldset>
      </form>
    `);

    const ast = compileFormAST(doc, createTestDomEnv());
    const nameCard = requireCardByElementId(ast.cards, ast.elementMap, 'optName');
    const pinCard = requireCardByElementId(ast.cards, ast.elementMap, 'pinFld');
    const captchaCard = requireCardByElementId(ast.cards, ast.elementMap, 'cInput');

    expect(isCardCompleted(nameCard)).toBe(false);
    expect(isCardCompleted(nameCard, 'Ramesh Bhai')).toBe(true);

    expect(isCardCompleted(pinCard)).toBe(false);
    expect(isCardCompleted(pinCard, '380015')).toBe(true);

    expect(isCardCompleted(captchaCard)).toBe(false);
    expect(isCardCompleted(captchaCard, 'XY9Z')).toBe(true);

    expect(ast.sections[0].completedCount).toBe(0);

    nameCard.value = 'Ramesh Bhai';
    nameCard.completed = isCardCompleted(nameCard);
    pinCard.value = '380015';
    pinCard.completed = isCardCompleted(pinCard);
    captchaCard.value = 'XY9Z';
    captchaCard.completed = isCardCompleted(captchaCard);
    recomputeSectionProgress(ast);

    expect(ast.sections[0].completedCount).toBe(3);

    pinCard.value = 'bad';
    pinCard.completed = isCardCompleted(pinCard);
    recomputeSectionProgress(ast);

    expect(ast.sections[0].completedCount).toBe(2);
  });
});
