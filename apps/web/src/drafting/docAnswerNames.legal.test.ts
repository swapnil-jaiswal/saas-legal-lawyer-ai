// Legal and institutional phrases in a document-type answer stay in clear: they are no person's name. A real-looking
// invented person name is still hidden and still offered in the preview as a possible name.
import { describe, expect, it } from 'vitest';
import { definitionFor } from '@arzi/core/buildDocument';
import { buildMaskMapFromParties, maskDeep, unmaskDeep } from '@arzi/core/masking';
import type { DocAnswers } from '@arzi/core/docAnswers';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { outgoingNamesNotInRegister, withOutgoingHidden, withRequestHidden } from './docAnswerNames';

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


describe('Hindi public bodies and ordinary phrases in document-type answers', () => {
  const sentence = 'भारत संघ बनाम मंगल चरण के विरुद्ध याचिका दायर है।';
  const answers = answersOf(sentence);
  it('leaves भारत संघ बनाम in clear while hiding and offering the invented name मंगल चरण', () => {
    const names = outgoingNamesNotInRegister(def, matterOf(answers), ['Zorvan Quillfeather']);
    expect(names).toContain('मंगल चरण');
    expect(names.join(' ')).not.toMatch(/भारत|संघ|बनाम/u);
    const map = withOutgoingHidden(buildMaskMapFromParties(PARTIES), def, matterOf(answers));
    const hidden = maskDeep({ text: sentence }, map) as { text: string };
    expect(hidden.text).toContain('भारत संघ बनाम');
    expect(hidden.text).not.toContain('मंगल चरण');
  });
  it('leaves प्रथम चरण, भारत माता and भारत देश in clear', () => {
    const text = 'प्रथम चरण में भारत माता और भारत देश का उल्लेख है।';
    expect(outgoingNamesNotInRegister(def, matterOf(answersOf(text)), ['Zorvan Quillfeather'])).toEqual([]);
    const map = withOutgoingHidden(buildMaskMapFromParties(PARTIES), def, matterOf(answersOf(text)));
    expect(maskDeep({ text }, map)).toEqual({ text });
  });
});

describe('legal and institutional phrases in document-type answers', () => {
  const legal = [
    'Hindu Succession Act',
    'Negotiable Instruments Act',
    'Motor Accident Claims Tribunal',
    'State Bank of India',
    'Delhi High Court',
    'Punjab National Bank',
    'Life Insurance Corporation',
    'Board of Revenue',
    'Central Board of Secondary Education',
  ];

  for (const phrase of legal) {
    it(`leaves "${phrase}" in clear and offers it as no name`, () => {
      const answers = answersOf(`${phrase} is invoked.`);
      const names = outgoingNamesNotInRegister(def, matterOf(answers), ['Zorvan Quillfeather']);
      expect(names).not.toContain(phrase);
      const map = withOutgoingHidden(buildMaskMapFromParties(PARTIES), def, matterOf(answers));
      const hidden = maskDeep({ text: `${phrase} is invoked.` }, map) as { text: string };
      expect(hidden.text).toBe(`${phrase} is invoked.`);
      expect(hidden.text).not.toMatch(/\[\[PARTY_\d+\]\]/);
    });
  }

  const plainAnswers = [
    'without prejudice',
    'ex parte',
    'prima facie',
    'rupees fifty thousand',
    'Order 2024 A',
    'Diary 1234 A',
    'dated 2024 a',
    'Case No. 1234567890',
  ];
  for (const text of plainAnswers) {
    it(`leaves the whole answer "${text}" in clear`, () => {
      const answers = answersOf(text);
      expect(outgoingNamesNotInRegister(def, matterOf(answers), ['Zorvan Quillfeather'])).not.toContain(text);
      const map = withOutgoingHidden(buildMaskMapFromParties(PARTIES), def, matterOf(answers));
      const hidden = maskDeep({ text }, map) as { text: string };
      expect(hidden.text).toBe(text);
    });
  }

  it('hides dotted, glued and paid-range phones in answers, and keeps dates, amounts and case numbers clear', () => {
    const DOTTED = ['98', '76', '54', '32', '10'].join('.');
    const DOT_PAIR = ['98765', '43210'].join('.');
    const MOBILE = ['98765', '43210'].join('');
    const DASH = ['98765', '43210'].join('-');
    const hidden = [
      [`Call ${DOTTED} now`, DOTTED],
      [`Call ${DOT_PAIR} now`, DOT_PAIR],
      [`${['paid', MOBILE].join('')} today`, MOBILE],
      [`Paid ${DASH} Rs today`, DASH],
    ] as const;
    for (const [text, needle] of hidden) {
      const answers = answersOf(text);
      const map = withOutgoingHidden(buildMaskMapFromParties(PARTIES), def, matterOf(answers));
      const masked = (maskDeep({ text }, map) as { text: string }).text;
      expect(masked, text).not.toContain(needle);
      expect((unmaskDeep({ text: masked }, map) as { text: string }).text).toBe(text);
    }
    const clear = [
      `Case No. ${DOTTED} is listed`,
      `Diary No. ${DOT_PAIR} is listed`,
      'Dated 21.12.2026 the application was filed.',
      `The fee is Rs. ${MOBILE} in all.`,
      `The fee is ₹${MOBILE} in all.`,
    ];
    for (const text of clear) {
      const answers = answersOf(text);
      const map = withOutgoingHidden(buildMaskMapFromParties(PARTIES), def, matterOf(answers));
      const masked = (maskDeep({ text }, map) as { text: string }).text;
      expect(masked, text).toBe(text);
    }
  });

  it('still hides a real PAN, a phone after a phone cue and a real-looking invented person name', () => {
    const PAN = ['ABCDE', '1234', 'F'].join('');
    const TEN = ['12345', '67890'].join('');
    const answers = answersOf(`Code ${PAN}, Phone No. ${TEN} and Ramesh Kumar Verma.`);
    const names = outgoingNamesNotInRegister(def, matterOf(answers), ['Zorvan Quillfeather']);
    expect(names).toContain('Ramesh Kumar Verma');
    const map = withOutgoingHidden(buildMaskMapFromParties(PARTIES), def, matterOf(answers));
    const hidden = maskDeep({ text: `Code ${PAN}, Phone No. ${TEN} and Ramesh Kumar Verma.` }, map) as { text: string };
    expect(hidden.text).not.toContain(PAN);
    expect(hidden.text).not.toContain(TEN);
    expect(hidden.text).not.toContain('Ramesh Kumar Verma');
    expect(hidden.text).toMatch(/\[\[PARTY_\d+\]\]/);
  });

  it.each([
    ['Ramesh Kelvar Trust', 'Ramesh Kelvar'],
    ['Sunita Dorawat Company', 'Sunita Dorawat'],
    ['Ramesh Kelvar Bank', 'Ramesh Kelvar'],
    ['Sunita Dorawat Board', 'Sunita Dorawat'],
    ['Kelvar Trust', 'Kelvar'],
  ])('hides the person in an organisation phrase "%s" and offers it as a possible name', (phrase, name) => {
    const text = `${phrase} is invoked.`;
    const answers = answersOf(text);
    const names = outgoingNamesNotInRegister(def, matterOf(answers), ['Zorvan Quillfeather']);
    expect(names.some((found) => found.includes(name)), names.join('|')).toBe(true);
    const map = withOutgoingHidden(buildMaskMapFromParties(PARTIES), def, matterOf(answers));
    const hidden = maskDeep({ text }, map) as { text: string };
    expect(hidden.text).not.toContain(name.split(' ')[0] ?? '');
    expect(hidden.text).toMatch(/\[\[PARTY_\d+\]\]/);
    expect((unmaskDeep({ text: hidden.text }, map) as { text: string }).text).toBe(text);
  });

  it.each([
    'Uttar Pradesh Power Corporation', 'Lucknow Development Authority', 'Delhi Jal Board',
    'Delhi Development Authority', 'Rajasthan State Road Transport Corporation', 'Bank of Baroda',
    'Canara Bank', 'New India Assurance', 'Oriental Insurance', 'Bar Council of India',
    'State Bank of India', 'Allahabad Bank', 'Board of Revenue', 'Life Insurance Corporation of India',
    'Punjab National Bank', 'Central Board of Secondary Education',
    'New India Assurance Company Limited', 'Oriental Insurance Company Limited',
    'Greater Noida Industrial Development Authority', 'Nainital Bank', 'HDFC Bank', 'ICICI Bank Limited',
    'Central Bureau of Investigation', 'Food Corporation of India', 'Indian Oil Corporation',
    'Directorate of Enforcement', 'Power Grid Corporation', 'Bharat Petroleum Corporation',
    'Oriental Bank of Commerce',
  ])('leaves the real public body "%s" in clear and offers it as no name', (phrase) => {
    const text = `${phrase} is invoked.`;
    const answers = answersOf(text);
    const names = outgoingNamesNotInRegister(def, matterOf(answers), ['Zorvan Quillfeather']);
    expect(names.join('|')).not.toContain(phrase);
    const map = withOutgoingHidden(buildMaskMapFromParties(PARTIES), def, matterOf(answers));
    const hidden = maskDeep({ text }, map) as { text: string };
    expect(hidden.text).toBe(text);
    expect(hidden.text).not.toMatch(/\[\[PARTY_\d+\]\]/);
  });

  it.each(['Ramesh Kelvar Trust', 'Sunita Dorawat Company', 'Kelvar Trust', 'Ramesh Kelvar Trust Court',
    'सरिता Trust', 'सरिता देवी Trust'])('still hides the person in "%s"', (phrase) => {
    const text = `${phrase} is invoked.`;
    const answers = answersOf(text);
    const names = outgoingNamesNotInRegister(def, matterOf(answers), ['Zorvan Quillfeather']);
    expect(names.some((found) => found.includes(phrase.split(' ')[0] ?? ''))).toBe(true);
    const map = withOutgoingHidden(buildMaskMapFromParties(PARTIES), def, matterOf(answers));
    const hidden = maskDeep({ text }, map) as { text: string };
    expect(hidden.text).not.toContain(phrase.split(' ')[0] ?? '');
    expect(hidden.text).toMatch(/\[\[PARTY_\d+\]\]/);
    expect((unmaskDeep({ text: hidden.text }, map) as { text: string }).text).toBe(text);
  });

  it('still hides a real-looking invented person name and offers it in the preview', () => {
    const answers = answersOf('Ramesh Kumar Verma signed the application.');
    expect(outgoingNamesNotInRegister(def, matterOf(answers), ['Zorvan Quillfeather'])).toContain('Ramesh Kumar Verma');
    const map = withOutgoingHidden(buildMaskMapFromParties(PARTIES), def, matterOf(answers));
    const hidden = maskDeep({ text: 'Ramesh Kumar Verma signed the application.' }, map) as { text: string };
    expect(hidden.text).not.toContain('Ramesh Kumar Verma');
    expect(hidden.text).toMatch(/\[\[PARTY_\d+\]\]/);
  });
});

describe('institutions, places and terms of court papers stay in clear', () => {
  const REGISTER = { entries: [{ original: 'Zorvan Quillfeather', token: '[[PARTY_1]]' }] };
  const hiddenIn = (text: string): string[] => withRequestHidden(REGISTER, null, matterOf({}),
    { task: 'extract', maskedText: text }).entries.slice(1).map((entry) => entry.original);
  it.each(['He visited Zentapur Vidyalaya.', 'He was taken to Kelvar Hospital.', 'She was in Zentapur Civil Hospital.',
    'He lived in Tamil Nadu and West Bengal.', 'The unit is in Navi Mumbai.', 'A Show Cause Notice was sent.',
    'It went by Registered Post from the Post Office.', 'The Gram Sabha met.', 'His Aadhaar Card was lost.',
    'He was a Junior Basic Teacher.'])('%s', (text) => {
    expect(hiddenIn(text)).toEqual([]);
  });
  it.each([['She met School Principal Sunita Verma.', 'Sunita Verma'], ['He told Hotel Manager Ramesh Verma.', 'Ramesh Verma'],
    ['Notice to Meenakshi Tandakar.', 'Meenakshi Tandakar'], ['The Branch Manager Suresh Pillai signed.', 'Suresh Pillai'],
    ['He met Zentapur Vidyalaya Clerk Mohan Das.', 'Mohan Das'], ['He met Sunita Nigam.', 'Sunita Nigam'],
    ['He met Sunita Mill.', 'Sunita Mill'], ['He met Sunita Temple.', 'Sunita Temple'], ['He met Sunita Branch.', 'Sunita Branch'],
    ['He went to Sunita Verma Hospital.', 'Sunita Verma'], ['It was paid to Ramesh Verma Hotel.', 'Ramesh Verma'],
    ['He worked at Ramesh Kelvar Trust.', 'Ramesh Kelvar'], ['He worked at Sunita Dorawat Company.', 'Sunita Dorawat'],
    ['He worked at Ramesh Kelvar Bank.', 'Ramesh Kelvar'], ['He worked at Sunita Dorawat Board.', 'Sunita Dorawat'],
    ['He met Vijay Sale.', 'Vijay Sale']])(
    'still hides the person in: %s', (text, name) => {
      expect(hiddenIn(text).some((entry) => entry.includes(name)), hiddenIn(text).join('|')).toBe(true);
    });
});
