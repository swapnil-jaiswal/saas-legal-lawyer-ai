// R21 join-1 findings in the document-type answers: unverified markers, Hindi-before-office over-hide, PSU names.
import { describe, expect, it } from 'vitest';
import { definitionFor } from '@arzi/core/buildDocument';
import { emptyMatter } from '@arzi/core/matterOps';
import { findUnmasked, maskDeep } from '@arzi/core/masking';
import type { DocAnswers } from '@arzi/core/docAnswers';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { outgoingNamesNotInRegister, withRequestHidden } from './docAnswerNames';

const DOC = 'substitution_application' as const;
const def = definitionFor(DOC);
const PARTIES = [{ id: 'pa', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }];
const answersOf = (text: string): DocAnswers => ({ legal_representatives: text });
const matterOf = (answers: DocAnswers): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: PARTIES, facts: [], chronology: [], annexures: [],
  interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [], docAnswers: answers,
});
const AUTHORITY = 'bd69b140-1a23-4905-a601-573551ef369d';
const PASSAGE = '4db0648b-aaff-4812-945a-307239908558';
const MARKER = `{{cite:${AUTHORITY}#${PASSAGE}}}`;
const requestWith = (text: string, authorities: Record<string, unknown>[] = [
  { id: AUTHORITY, title: 'Invented Board', citation: '(2001) 1 INV 1',
    passages: [{ id: PASSAGE, text: 'A dismissal without notice is void.' }] },
]): Record<string, unknown> => ({
  task: 'revise_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', matter: {}, context: [], authorities,
  current: { sectionId: 'facts', paragraphs: [{ id: 'p-1', text, factIds: [], basis: null }] },
  instruction: 'Repeat the point plainly.',
});
const hiddenOf = (request: unknown): string[] =>
  withRequestHidden({ entries: [] }, null, emptyMatter(), request).entries.map((entry) => entry.original);

describe('unverified citation and paragraph markers never suppress masking', () => {
  it.each([
    'See {{cite:00000000-0000-4000-8000-987654321098#p1}} filed.',
    'See {{cte:00000000-0000-4000-8000-987654321098#p1}} filed.',
    'See {{para:00000000-0000-4000-8000-987654321098}} filed.',
  ])('hides the typed digits in %s when no authority lists them', (text) => {
    expect(hiddenOf(requestWith(text, [])).join(' ')).toContain('987654321098');
  });

  it('hides an unknown paragraph reference even when authorities are present', () => {
    expect(hiddenOf(requestWith('See {{para:00000000-0000-4000-8000-987654321098}} above.')).join(' '))
      .toContain('987654321098');
  });

  it('keeps a real marker and still builds a body past the final guard when private digits overlap its id', () => {
    const digits = '307239908558';
    const request = requestWith(`Call ${digits}. ${MARKER}`);
    const map = withRequestHidden({ entries: [] }, null, emptyMatter(), request);
    expect(map.entries.map((entry) => entry.original)).toContain(digits);
    const masked = maskDeep(request, map) as { current: { paragraphs: { text: string }[] } };
    expect(masked.current.paragraphs[0]?.text).toContain(MARKER);
    expect(findUnmasked(JSON.stringify(masked), map)).toEqual([]);
  });
});

describe('Hindi prose before an English office word is not a name', () => {
  it.each([
    'प्रतिवादी Union of India है।',
    'बनाम State Bank of India',
    'उत्तरदाता संख्या 2 Delhi Jal Board',
    'प्रथम चरण में Board ने सुनवाई की',
    'भारत सरकार Ministry of Finance',
    'सुनवाई पहले हुई। फिर Trust ने जवाब दिया। फिर जिरह हुई।',
  ])('leaves %s in clear', (text) => {
    expect(outgoingNamesNotInRegister(def, matterOf(answersOf(text)), ['Zorvan Quillfeather'])).toEqual([]);
    const map = withRequestHidden({ entries: [] }, null, matterOf(answersOf(text)), { task: 'extract', maskedText: text });
    expect(maskDeep({ text }, map)).toEqual({ text });
  });

  it.each([
    ['सरिता Trust', 'सरिता'],
    ['सरिता देवी Trust', 'सरिता देवी'],
    ['सरिता Bank', 'सरिता'],
  ])('still hides the person in %s', (text, name) => {
    const names = outgoingNamesNotInRegister(def, matterOf(answersOf(text)), ['Zorvan Quillfeather']);
    expect(names.some((found) => found.includes(name)), names.join('|')).toBe(true);
    const map = withRequestHidden({ entries: [] }, null, matterOf(answersOf(text)), { task: 'extract', maskedText: text });
    const masked = maskDeep({ text }, map) as { text: string };
    expect(masked.text).not.toContain(name);
  });
});

describe('public-sector names stay clear and private place-plus-office names hide', () => {
  it.each([
    'Bharat Sanchar Nigam Limited', 'Mahanagar Telephone Nigam Limited',
    'Uttar Pradesh Rajya Vidyut Utpadan Nigam Limited', 'Employees State Insurance Corporation',
    'District Consumer Disputes Redressal Commission', 'Securities and Exchange Board of India',
    'Central Pollution Control Board', 'Delhi Pollution Control Committee', 'Competition Commission of India',
    'Telecom Regulatory Authority of India', 'Central Electricity Regulatory Commission',
    'University Grants Commission', 'Central Vigilance Commission', 'State Bank of Saurashtra',
    'State Bank of Travancore', 'State Bank of Patiala', 'State Bank of Bikaner and Jaipur',
    'Nagar Nigam', 'Union of India', 'ICICI Ltd',
  ])('leaves %s in clear', (phrase) => {
    const text = `${phrase} is invoked.`;
    expect(outgoingNamesNotInRegister(def, matterOf(answersOf(text)), ['Zorvan Quillfeather']).join('|')).not.toContain(phrase);
    const map = withRequestHidden({ entries: [] }, null, matterOf(answersOf(text)), { task: 'extract', maskedText: text });
    expect(maskDeep({ text }, map)).toEqual({ text });
  });

  it.each(['Kota Trust', 'Agra Society', 'Power Company', 'Puri Trust', 'Kotak Trust',
    'National Trust', 'Vijaya Puri Trust'])('hides the private name %s', (phrase) => {
    const text = `${phrase} replied.`;
    const names = outgoingNamesNotInRegister(def, matterOf(answersOf(text)), ['Zorvan Quillfeather']);
    expect(names.some((found) => found.includes(phrase.split(' ')[0] ?? '')), names.join('|')).toBe(true);
    const map = withRequestHidden({ entries: [] }, null, matterOf(answersOf(text)), { task: 'extract', maskedText: text });
    expect((maskDeep({ text }, map) as { text: string }).text).toMatch(/\[\[PARTY_\d+\]\]/);
  });
});

describe('the festival phrase beside a name still hides the name in the request', () => {
  it('masks the name and keeps the festival phrase', () => {
    const text = 'गुरु पूर्णिमा रमेश वर्मा ने बयान दिया।';
    const names = outgoingNamesNotInRegister(def, matterOf(answersOf(text)), ['Zorvan Quillfeather']);
    expect(names.some((found) => found.includes('रमेश वर्मा')), names.join('|')).toBe(true);
    const map = withRequestHidden({ entries: [] }, null, matterOf(answersOf(text)), { task: 'extract', maskedText: text });
    const masked = (maskDeep({ text }, map) as { text: string }).text;
    expect(masked).toContain('गुरु पूर्णिमा');
    expect(masked).not.toContain('रमेश वर्मा');
  });
});

describe('R21 re-review: single Hindi name before a public body, gated vikas/mahindra, more public bodies', () => {
  it.each(['सरिता Commission', 'सरिता Board ने', 'रमेश Commission के सामने', 'सरिता Union of India',
    'सरिता Bank of Baroda में खाता है।', 'सरिता State Bank of India में', 'सरिता Board of Revenue'])(
    'still hides and offers the one-word Hindi name in %s', (text) => {
      const names = outgoingNamesNotInRegister(def, matterOf(answersOf(text)), ['Zorvan Quillfeather']);
      expect(names.some((found) => /सरिता|रमेश/u.test(found)), names.join('|')).toBe(true);
      const map = withRequestHidden({ entries: [] }, null, matterOf(answersOf(text)), { task: 'extract', maskedText: text });
      const masked = (maskDeep({ text }, map) as { text: string }).text;
      expect(masked).toMatch(/\[\[PARTY_\d+\]\]/);
      expect(masked).toMatch(/Commission|Board|Union of India|Bank of Baroda|State Bank of India/u);
    });

  it.each(['Vikas Board replied.', 'Vikas Authority', 'Vikas National Bank', 'Vikas Mahindra Bank',
    'Vikas Patiala Corporation', 'Vikas Electricity Board', 'Vikas United Insurance'])(
    'hides the name built on vikas/mahindra in %s', (text) => {
      const names = outgoingNamesNotInRegister(def, matterOf(answersOf(text)), ['Zorvan Quillfeather']);
      expect(names.some((found) => found.includes('Vikas')), names.join('|')).toBe(true);
      const map = withRequestHidden({ entries: [] }, null, matterOf(answersOf(text)), { task: 'extract', maskedText: text });
      expect((maskDeep({ text }, map) as { text: string }).text).toMatch(/\[\[PARTY_\d+\]\]/);
    });

  it.each(['Kotak Mahindra Bank', 'Ghaziabad Vikas Pradhikaran', 'Uttar Pradesh Awas Evam Vikas Parishad',
    'Indian Overseas Bank', 'Uttar Pradesh Cooperative Bank', 'Prathama UP Gramin Bank',
    'Bharat Heavy Electricals Limited', 'Coal India Limited', 'Government of Rajasthan', 'Government of Maharashtra',
    'Indian Institute of Technology', 'BSNL', 'SBI', 'UPRVUNL', 'Lok Adalat', 'District Lok Adalat',
    'NTPC Limited', 'Employees Provident Fund Organisation', 'Haryana Vidyut Prasaran Nigam Limited',
    'Dakshin Haryana Bijli Vitran Nigam', 'Kendriya Vidyalaya Sangathan'])(
    'keeps the public body %s in clear', (phrase) => {
      const text = `${phrase} replied.`;
      expect(outgoingNamesNotInRegister(def, matterOf(answersOf(text)), ['Zorvan Quillfeather']).join('|')).not.toContain(phrase);
      const map = withRequestHidden({ entries: [] }, null, matterOf(answersOf(text)), { task: 'extract', maskedText: text });
      expect(maskDeep({ text }, map)).toEqual({ text });
    });

  it.each(['Kanpur Bank', 'Kanpur Trust', 'Vijaya Puri Telecom Board', 'Vijaya Puri Grants Commission',
    'Kota Assurance Company'])('hides the private name %s', (phrase) => {
      const text = `${phrase} replied.`;
      const names = outgoingNamesNotInRegister(def, matterOf(answersOf(text)), ['Zorvan Quillfeather']);
      expect(names.some((found) => found.includes(phrase.split(' ')[0] ?? '')), names.join('|')).toBe(true);
      const map = withRequestHidden({ entries: [] }, null, matterOf(answersOf(text)), { task: 'extract', maskedText: text });
      expect((maskDeep({ text }, map) as { text: string }).text).toMatch(/\[\[PARTY_\d+\]\]/);
    });
});
