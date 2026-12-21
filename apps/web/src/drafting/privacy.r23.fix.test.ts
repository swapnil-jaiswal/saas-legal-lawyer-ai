// R23 j1 fixes: title/role evidence wins over aliases, register exemptions stay within one complete name,
// statute phrases do not bridge punctuation, Hindi legal words stay clear, bracketed POSH title readable.
import { describe, expect, it } from 'vitest';
import { definitionFor } from '@arzi/core/buildDocument';
import { docAnswerLines } from '@arzi/core/docAnswers';
import type { DocAnswers } from '@arzi/core/docAnswers';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import { emptyMatter } from '@arzi/core/matterOps';
import { withRequestHidden } from './docAnswerNames';
import { buildOutgoing } from './outgoing';

const substitutionDef = definitionFor('substitution_application' as const);
if (substitutionDef === null) throw new Error('substitution_application definition is missing');
const def = substitutionDef;
const PARTIES = [{ id: 'pa', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }];
const answersOf = (text: string): DocAnswers => ({ legal_representatives: text });
const matterOf = (answers: DocAnswers) => ({
  kind: 'matter' as const, version: 1, entryMode: 'full_form' as const, impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: PARTIES, facts: [], chronology: [], annexures: [],
  interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [], docAnswers: answers,
});
const docRequest = (text: string) => ({
  task: 'draft_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', docType: 'substitution_application',
  matter: { answers: docAnswerLines(def, answersOf(text)) }, context: [], authorities: [],
});
const docSent = (text: string): { json: string; answer: string } => {
  const matter = matterOf(answersOf(text));
  const request = docRequest(text);
  const map = withRequestHidden(buildMaskMapFromParties(PARTIES), def, matter as never, request);
  const built = buildOutgoing('model', request as never, map);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  const parsed = JSON.parse(built.body.json) as { matter: { answers: { answer: string }[] } };
  return { json: built.body.json, answer: parsed.matter.answers.map((entry) => entry.answer).join('\n') };
};
const registerParty = (party: string): Record<string, unknown>[] => [
  { id: 'p1', order: 1, name: party, aliases: [] },
];
const registerSent = (party: string, repeat: string): { json: string; party: string; answer: string } => {
  const map = buildMaskMapFromParties(registerParty(party) as never);
  const request = {
    task: 'draft_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', docType: 'substitution_application',
    matter: {
      parties: [{ name: party, role: 'respondent', description: '' }],
      answers: [{ question: 'Q', answer: `The affidavit mentions ${repeat} as witness.` }],
    },
    context: [], authorities: [],
  };
  const hidden = withRequestHidden(map, null, emptyMatter(), request);
  const built = buildOutgoing('model', request as never, hidden);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  const parsed = JSON.parse(built.body.json) as {
    matter: { parties: { name: string }[]; answers: { answer: string }[] };
  };
  return { json: built.body.json, party: parsed.matter.parties[0]?.name ?? '',
    answer: parsed.matter.answers[0]?.answer ?? '' };
};

describe('R23: title and role evidence wins over a public-body, statute or forum alias', () => {
  it.each([
    ['Mr Rera signed the affidavit.', /Rera/i],
    ['Judge Dehat heard the appeal.', /Dehat/i],
    ['Justice Nagar Nigam signed the order.', /Nagar Nigam/i],
  ])('hides the person in %s in the final outgoing JSON', (text, needle) => {
    const sent = docSent(text);
    expect(sent.json).not.toMatch(needle);
    expect(sent.json).toMatch(/\[\[PARTY_\d+\]\]/);
  });
});

describe('R23: complete statute phrases do not bridge punctuation into an appositive', () => {
  it('hides the witness name before an appositive statute title', () => {
    const text = 'Dr Mahatma Gandhi, National Rural Employment Guarantee Act witness, signed the affidavit.';
    const sent = docSent(text);
    expect(sent.json).not.toMatch(/Mahatma|Gandhi/);
    expect(sent.json).toContain('National Rural Employment Guarantee Act');
    expect(sent.json).toMatch(/\[\[PARTY_\d+\]\]/);
  });
  it.each([
    'The witness Christian Marriage signed the affidavit.',
  ])('hides the person in %s', (text) => {
    const sent = docSent(text);
    expect(sent.json).not.toMatch(/Christian/i);
    expect(sent.json).toMatch(/\[\[PARTY_\d+\]\]/);
  });
  it.each([
    'Indian Christian Marriage Act was applied.',
    'Christian Marriage Act was applied.',
  ])('keeps %s readable', (text) => {
    const sent = docSent(text);
    expect(sent.json).not.toMatch(/\[\[PARTY_\d+\]\]/);
    expect(sent.answer).toBe(text);
  });
});

describe('R23: register exemptions do not cross a comma or a numeric tail', () => {
  it('records the proprietor name beside a private numeric tail and masks both', () => {
    const sent = registerSent('M/s Zorvan Traders through its proprietor Rera 11223344556677', 'rera');
    expect(sent.party).toBe('[[PARTY_1]] through its proprietor [[PARTY_2]]');
    expect(sent.json).not.toContain('11223344556677');
    expect(sent.answer).not.toMatch(/\brera\b/i);
    expect(sent.answer).toMatch(/\[\[PARTY_\d+\]\]/);
  });
  it('records a named proprietor even when the name is a public alias', () => {
    const sent = registerSent('M/s Zorvan Traders through its proprietor Rera', 'rera');
    expect(sent.party).toBe('[[PARTY_1]] through its proprietor [[PARTY_2]]');
    expect(sent.answer).not.toMatch(/\brera\b/i);
  });
  it.each([
    ['M/s Zorvan Traders through Salem, District Court', 'salem', '[[PARTY_1]] through [[PARTY_2]], District Court'],
    ['M/s Zorvan Traders through Puri, Lok Adalat', 'puri', '[[PARTY_1]] through [[PARTY_2]], Lok Adalat'],
    ['M/s Zorvan Traders through Kota, Kendriya Vidyalaya Sangathan', 'kota',
      '[[PARTY_1]] through [[PARTY_2]], Kendriya Vidyalaya Sangathan'],
  ])('records the person segment in %s and masks its lower-case repeat', (party, repeat, expected) => {
    const sent = registerSent(party, repeat);
    expect(sent.party).toBe(expected);
    expect(sent.answer).not.toContain(repeat);
    expect(sent.answer).toMatch(/\[\[PARTY_\d+\]\]/);
  });
});

describe('R23: Hindi legal words before an English forum stay clear, the named person hides in any case', () => {
  it.each([
    'माननीय High Court ने आदेश दिया',
    'यह प्रकरण District Court में है',
    'अधीन District Court',
    'मान्यवर High Court',
  ])('leaves %s readable', (text) => {
    const sent = docSent(text);
    expect(sent.json).not.toMatch(/\[\[PARTY_\d+\]\]/);
    expect(sent.answer).toBe(text);
  });
  it('hides the Hindi name before a lower-case English forum', () => {
    const text = 'सरिता high court में पेश हुई।';
    const sent = docSent(text);
    expect(sent.json).not.toContain('सरिता');
    expect(sent.json).toMatch(/\[\[PARTY_\d+\]\]/);
  });
});

describe('R23: full bracketed POSH title stays readable', () => {
  it('keeps the bracketed statute title clear', () => {
    const text = 'Sexual Harassment of Women at Workplace (Prevention, Prohibition and Redressal) Act was applied.';
    const sent = docSent(text);
    expect(sent.json).not.toMatch(/\[\[PARTY_\d+\]\]/);
    expect(sent.answer).toBe(text);
  });
});

describe('R23: negative controls stay readable', () => {
  it.each([
    'RERA was applied.',
    'UP RERA was applied.',
    'Indian Christian Marriage Act was applied.',
    'Nagar Nigam replied.',
    'Lok Adalat replied.',
    'Kendriya Vidyalaya Sangathan replied.',
    'District Court replied.',
    'Mahatma Gandhi National Rural Employment Guarantee Act was applied.',
  ])('leaves %s clear in the final outgoing JSON', (text) => {
    const sent = docSent(text);
    expect(sent.json).not.toMatch(/\[\[PARTY_\d+\]\]/);
    expect(sent.answer).toBe(text);
  });
});
