// Document answers hide emails and phones in every common spelling, hide two-word person names (capitalised or
// lower-case after a name cue), and leave legal text, dates, amounts and ordinary prose in clear. Numbers are
// assembled from pieces, as other mask tests do.
import { describe, expect, it } from 'vitest';
import { definitionFor } from '@arzi/core/buildDocument';
import { buildMaskMapFromParties, maskDeep, unmaskDeep } from '@arzi/core/masking';
import type { DocAnswers } from '@arzi/core/docAnswers';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { outgoingNamesNotInRegister, withOutgoingHidden } from './docAnswerNames';

const DOC = 'substitution_application' as const;
const PARTIES = [{ id: 'pa', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }];
const def = definitionFor(DOC);
const answersOf = (text: string): DocAnswers => ({ legal_representatives: text });
const AT = '2026-12-21T10:00:00.000Z';
const matterOf = (answers: DocAnswers, interview: { key: string; answer: string }[] = []): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: PARTIES, facts: [], chronology: [], annexures: [],
  interview: interview.map((entry) => ({ ...entry, notApplicable: false, answeredAt: AT })) as MatterBodyV1['interview'], sections: {},
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [], docAnswers: answers,
});

const maskOf = (text: string): { masked: string; names: string[] } => {
  const answers = answersOf(text);
  const map = withOutgoingHidden(buildMaskMapFromParties(PARTIES), def, matterOf(answers));
  return {
    masked: (maskDeep({ text }, map) as { text: string }).text,
    names: outgoingNamesNotInRegister(def, matterOf(answers), ['Zorvan Quillfeather']),
  };
};

const EMAIL = ['advocate', 'example.com'].join('@');
const MOBILE = ['98765', '43210'].join('');
const PLUS_SPACE = ['+91', '98765', '43210'].join(' ');
const PLUS_DASH = ['+91', '98765', '43210'].join('-');
const DASH = ['98765', '43210'].join('-');
const LAND_011 = ['011', '2345', '6789'].join(' ');
const LAND_022 = ['022', '23456789'].join('-');
const LAND_BARE = ['011', '23456789'].join('');
const SEC_LIST = ['65', '66', '67', '72', '79'].join('/');
const AMOUNT_RS = ['8000', '0000', '00'].join('');
const AMOUNT_PAISE = ['60000000', '.00'].join('');
const DATE_DIARY = ['7.12.2025', '123'].join(' ');
const DATE_PLAIN = ['21/12', '/2026'].join('');

describe('emails and phones in document answers never stay in clear', () => {
  const contacts: string[] = [EMAIL, MOBILE, PLUS_SPACE, PLUS_DASH, DASH, LAND_011, LAND_022, LAND_BARE];
  for (const contact of contacts) {
    it(`hides "${contact}" whole and restores it`, () => {
      const text = `Contact ${contact} for the application.`;
      const answers = answersOf(text);
      const map = withOutgoingHidden(buildMaskMapFromParties(PARTIES), def, matterOf(answers));
      const masked = (maskDeep({ text }, map) as { text: string }).text;
      expect(masked).not.toContain(contact);
      expect(masked).toMatch(/\[\[PARTY_\d+\]\]/);
      expect((unmaskDeep({ text: masked }, map) as { text: string }).text).toBe(text);
    });
  }

  it('hides the local part and the digits of an email and a +91 number', () => {
    const { masked } = maskOf(`Mail ${EMAIL} or call ${PLUS_SPACE}.`);
    expect(masked).not.toContain('advocate');
    expect(masked).not.toContain('example.com');
    expect(masked).not.toContain('98765');
    expect(masked).not.toContain('43210');
    expect(masked).not.toContain('91');
  });
});

describe('person names of two or more words are hidden', () => {
  it('hides a capitalised two-or-more-word name', () => {
    const { masked, names } = maskOf('Ramesh Kumar Verma signed the application.');
    expect(names).toContain('Ramesh Kumar Verma');
    expect(masked).not.toContain('Ramesh Kumar Verma');
  });

  it('hides a lower-case full name after a name cue', () => {
    const { masked, names } = maskOf('signed by ravi shankar pillai in the office.');
    expect(names).toContain('ravi shankar pillai');
    expect(masked).not.toContain('ravi shankar pillai');
  });

  it('hides a lower-case full name that is the whole answer', () => {
    const { masked } = maskOf('ravi shankar pillai');
    expect(masked).toMatch(/\[\[PARTY_\d+\]\]/);
    expect(masked).not.toContain('ravi');
  });

  it('does not mask ordinary lower-case prose', () => {
    for (const text of ['the application is allowed', 'signed by the petitioner', 'the claim is pending in court']) {
      const { masked, names } = maskOf(text);
      expect(names).toEqual([]);
      expect(masked).toBe(text);
    }
  });

  it('keeps a single first name alone as the accepted limit (no over-masking of ordinary words)', () => {
    const { masked } = maskOf('The application of Ramesh is allowed.');
    expect(masked).toContain('Ramesh');
  });
});

describe('legal text in document answers stays in clear', () => {
  for (const text of [
    `Sections ${SEC_LIST} of the Act apply.`,
    `The claim is INR ${AMOUNT_RS} in all.`,
    `The claim is INR ${AMOUNT_PAISE} in all.`,
    `Order dated ${DATE_DIARY} was passed.`,
    `Order dated ${DATE_PLAIN} was passed.`,
    'Section 151 CPC applies.',
    'Negotiable Instruments Act is invoked.',
    'Hindu Succession Act and Motor Vehicles Act apply.',
  ]) {
    it(`leaves "${text}" in clear`, () => {
      expect(maskOf(text).masked).toBe(text);
    });
  }
});
