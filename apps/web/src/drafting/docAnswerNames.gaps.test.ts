// Name gaps on the document-answer path: a later repeated surname, a title without a trailing forum, a lower-case
// judicial title, a title plus a forum designation word, a place after a forum and a surname that is also a forum
// word. Invented names only; every check reads the final outgoing JSON body and restores the text exactly.
import { describe, expect, it } from 'vitest';
import { definitionFor } from '@arzi/core/buildDocument';
import { docAnswerLines } from '@arzi/core/docAnswers';
import type { DocAnswers } from '@arzi/core/docAnswers';
import { buildMaskMapFromParties, unmaskDeep } from '@arzi/core/masking';
import { emptyMatter } from '@arzi/core/matterOps';
import { outgoingNamesNotInRegister, withOutgoingHidden, withRequestHidden } from './docAnswerNames';
import { buildOutgoing } from './outgoing';

const DOC = 'substitution_application' as const;
const def = definitionFor(DOC);
if (def === null) throw new Error('substitution_application definition is missing');
const PARTIES = [{ id: 'pa', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }];
const REGISTER_NAMES = ['Zorvan Quillfeather'];
const answersOf = (text: string): DocAnswers => ({ legal_representatives: text });
const matterOf = (answers: DocAnswers) => ({
  kind: 'matter' as const, version: 1, entryMode: 'full_form' as const, impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: PARTIES, facts: [], chronology: [], annexures: [],
  interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  docAnswers: answers,
});
const docRequest = (text: string) => ({
  task: 'draft_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', docType: DOC,
  matter: { answers: docAnswerLines(def, answersOf(text)) }, context: [], authorities: [],
});
const revisionRequest = (text: string) => ({
  task: 'revise_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', docType: DOC,
  matter: {}, context: [], authorities: [],
  current: { sectionId: 'facts', paragraphs: [{ id: 'p1', text, factIds: [], basis: null }] },
  instruction: text,
});
interface Sent { json: string; answer: string; instruction: string; paragraph: string; restored: string; restoredInstruction: string }
const sentOf = (text: string): Sent => {
  const matter = matterOf(answersOf(text));
  const request = docRequest(text);
  const base = buildMaskMapFromParties(PARTIES);
  const map = withRequestHidden(base, def, matter as never, request);
  const built = buildOutgoing('model', request as never, map);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  const parsed = JSON.parse(built.body.json) as { matter: { answers: { answer: string }[] } };
  const answer = parsed.matter.answers.map((entry) => entry.answer).join('\n');
  const restored = (unmaskDeep({ text: answer }, map) as { text: string }).text;

  // The same text through withOutgoingHidden when no built request is handed in, then the body really sent.
  const outgoingMap = withOutgoingHidden(base, def, matter as never);
  const outgoingBuilt = buildOutgoing('model', request as never, outgoingMap);
  if (!outgoingBuilt.ok) throw new Error(`refused: ${outgoingBuilt.code}`);
  const outgoingParsed = JSON.parse(outgoingBuilt.body.json) as { matter: { answers: { answer: string }[] } };
  expect(outgoingParsed.matter.answers.map((entry) => entry.answer).join('\n'), text).toBe(answer);

  const revReq = revisionRequest(text);
  const revMap = withRequestHidden(buildMaskMapFromParties(PARTIES), null, emptyMatter(), revReq);
  const revBuilt = buildOutgoing('model', revReq as never, revMap);
  if (!revBuilt.ok) throw new Error(`refused: ${revBuilt.code}`);
  const revParsed = JSON.parse(revBuilt.body.json) as { instruction: string; current: { paragraphs: { text: string }[] } };
  const paragraph = revParsed.current.paragraphs.map((entry) => entry.text).join('\n');
  const restoredInstruction = (unmaskDeep({ text: revParsed.instruction }, revMap) as { text: string }).text;
  return { json: built.body.json, answer, instruction: revParsed.instruction, paragraph, restored, restoredInstruction };
};
const namesIn = (text: string): string[] =>
  outgoingNamesNotInRegister(def, matterOf(answersOf(text)) as never, REGISTER_NAMES);

const expectHidden = (text: string, pattern: RegExp): Sent => {
  const sent = sentOf(text);
  expect(sent.answer, text).not.toMatch(pattern);
  expect(sent.json, text).not.toMatch(pattern);
  expect(sent.instruction, text).not.toMatch(pattern);
  expect(sent.paragraph, text).not.toMatch(pattern);
  expect(sent.answer, text).toMatch(/\[\[PARTY_\d+\]\]/);
  expect(sent.restored, text).toBe(text);
  expect(sent.restoredInstruction, text).toBe(text);
  expect(namesIn(text).some((name) => pattern.test(name)), `${text}: ${namesIn(text).join('|')}`).toBe(true);
  return sent;
};
const expectClear = (text: string, phrase: string): void => {
  const sent = sentOf(text);
  expect(sent.answer, text).toBe(text);
  expect(sent.json, text).not.toMatch(/\[\[PARTY_\d+\]\]/);
  expect(sent.instruction, text).toBe(text);
  expect(sent.paragraph, text).toBe(text);
  expect(sent.answer, text).toContain(phrase);
  expect(namesIn(text).some((name) => text.includes(name)), `${text}: ${namesIn(text).join('|')}`).toBe(false);
};

describe('gap (a): a later standalone surname that is also a forum designation word is hidden', () => {
  it.each([
    'Judge Kelvar Sales Tribunal heard the matter. Sales signed the order.',
    'Judge Kelvar Sales Tribunal heard the matter. SALES signed the order.',
    'Judge Kelvar Sales, Tribunal heard the matter. Sales signed the order.',
  ])('hides the later "Sales" in "%s"', (text) => {
    const sent = expectHidden(text, /Sales/iu);
    expect(sent.answer).toContain('Tribunal');
  });

  it('keeps a real Sales Tax Tribunal phrase clear', () => {
    expectClear('The Sales Tax Tribunal heard the appeal.', 'Sales Tax Tribunal');
  });

  it.each([
    'Judge Kelvar Sales Tribunal heard it. Sales signed.',
    'Judge Kelvar Sales Tribunal heard it. SALES signed.',
  ])('hides the later bare Sales in "%s"', (text) => {
    const sent = expectHidden(text, /Sales/iu);
    expect(sent.answer).toMatch(/^Judge \[\[PARTY_\d+\]\] Tribunal heard it\. \[\[PARTY_\d+\]\] signed\.$/);
    expect(sent.restored).toBe(text);
    expect(sent.restoredInstruction).toBe(text);
  });

  it('hides the later Sales of a Sales Tax Tribunal phrase after a known name', () => {
    // round 6 ruling: a hidden entry is always hidden, as on main
    const text = 'Judge Kelvar Sales Tribunal heard it. the Sales Tax Tribunal sat.';
    const sent = sentOf(text);
    expect(sent.answer).toMatch(/^Judge \[\[PARTY_\d+\]\] Tribunal heard it\. the \[\[PARTY_\d+\]\] Tax Tribunal sat\.$/);
    expect(sent.json).not.toContain('Sales');
    expect(sent.json).not.toContain('Kelvar');
    expect(sent.instruction).toMatch(/^Judge \[\[PARTY_\d+\]\] Tribunal heard it\. the \[\[PARTY_\d+\]\] Tax Tribunal sat\.$/);
    expect(sent.instruction).not.toContain('Kelvar');
    expect(sent.paragraph).toMatch(/^Judge \[\[PARTY_\d+\]\] Tribunal heard it\. the \[\[PARTY_\d+\]\] Tax Tribunal sat\.$/);
    expect(sent.paragraph).not.toContain('Kelvar');
    expect(sent.restored).toBe(text);
    expect(sent.restoredInstruction).toBe(text);
  });
});

describe('gap (b): a name after Justice with no forum is hidden', () => {
  it.each([
    'Justice Will West heard it.',
    'Justice Will West, heard it.',
    'Justice Will West appeared in न्यायालय.',
  ])('hides the name in "%s"', (text) => {
    expectHidden(text, /Will|West/iu);
  });

  it('hides a later mention of the name too', () => {
    const sent = expectHidden('Justice Will West heard it. West signed the order.', /Will|West/iu);
    expect(sent.answer).toMatch(/^Justice \[\[PARTY_\d+\]\] heard it\. \[\[PARTY_\d+\]\] signed the order\.$/);
  });

  it('keeps the real High Court phrase clear', () => {
    expectClear('The High Court heard the appeal.', 'High Court');
  });
});

describe('gap (c): a lower-case judicial title hides the lower-case name and keeps the forum', () => {
  it.each([
    ['judge orvek family court', 'family court'],
    ['judge orvek, family court', 'family court'],
    ['judge orvek family court ने आदेश दिया।', 'family court'],
  ])('hides orvek in "%s"', (text, forum) => {
    const sent = expectHidden(text, /orvek/iu);
    expect(sent.answer).toContain(forum);
    expect(sent.json).not.toContain('orvek');
    expect(sent.json).toContain(forum);
  });

  it('keeps the lower-case forum phrase clear when no name stands before it', () => {
    expectClear('the family court heard the matter.', 'family court');
    expectClear('judge family court heard the matter.', 'family court');
  });
});

describe('gap (d): a title plus a designation word hides the name and the designation word', () => {
  it.each([
    'Judge Senior Orvek heard it.',
    'Judge Senior Orvek heard the appeal in न्यायालय.',
    'Justice Senior Orvek signed the order.',
  ])('hides Orvek in "%s"', (text) => {
    const sent = expectHidden(text, /Orvek/iu);
    expect(sent.answer).not.toMatch(/Senior/iu);
  });

  it('keeps the real Senior Division forum clear', () => {
    expectClear('Judge Senior Division Court heard the appeal.', 'Senior Division Court');
  });
});

describe('gap (e): Agra after a forum is hidden while the surname stays hidden', () => {
  it.each([
    'Judge Agra Quillon Family Court heard it. Judge Family Court Agra heard the appeal.',
    'Judge Agra Quillon, Family Court heard it. Judge Family Court, Agra heard the appeal.',
    'Judge Agra Quillon Family Court heard it. Judge Family Court Agra heard it. Quillon signed.',
  ])('hides Agra after Family Court in "%s"', (text) => {
    // round 6 ruling: a hidden entry is always hidden, as on main
    const sent = expectHidden(text, /Quillon/u);
    expect(sent.answer).toMatch(/Judge Family Court,? \[\[PARTY_\d+\]\] heard/);
    expect(sent.json).not.toContain('Agra');
    expect(sent.json).not.toContain('Quillon');
  });

  it('keeps the real Family Court Agra phrase clear', () => {
    expectClear('Judge Family Court Agra heard the matter.', 'Family Court Agra');
    expectClear('Principal Judge Family Court Agra heard the matter.', 'Family Court Agra');
  });
});

describe('gap (f): a surname that is also a forum word is hidden when it repeats a known name', () => {
  it.each([
    'Dr Daniel Board signed the affidavit. Board met later.',
    'Dr Daniel Board, the manager, signed. Board met later.',
  ])('hides the later Board in "%s"', (text) => {
    expectHidden(text, /Board/u);
  });

  it('hides an article before a forum word after a known name', () => {
    // round 6 ruling: a hidden entry is always hidden, as on main
    const text = 'Dr Daniel Board signed the affidavit. The Board met later.';
    const sent = sentOf(text);
    expect(sent.answer).toMatch(/^Dr \[\[PARTY_\d+\]\] signed the affidavit\. The \[\[PARTY_\d+\]\] met later\.$/);
    expect(sent.json).not.toContain('Board');
    expect(sent.json).not.toContain('Daniel');
    expect(sent.instruction).toMatch(/^Dr \[\[PARTY_\d+\]\] signed the affidavit\. The \[\[PARTY_\d+\]\] met later\.$/);
    expect(sent.instruction).not.toContain('Daniel');
    expect(sent.paragraph).toMatch(/^Dr \[\[PARTY_\d+\]\] signed the affidavit\. The \[\[PARTY_\d+\]\] met later\.$/);
    expect(sent.paragraph).not.toContain('Daniel');
    expect(sent.restored).toBe(text);
    expect(sent.restoredInstruction).toBe(text);
  });

  it('hides a bare later Board after a known name', () => {
    const text = 'Dr Daniel Board signed the affidavit. Board signed the reply.';
    const sent = expectHidden(text, /Board/u);
    expect(sent.answer).toMatch(/^Dr \[\[PARTY_\d+\]\] signed the affidavit\. \[\[PARTY_\d+\]\] signed the reply\.$/);
    expect(sent.restored).toBe(text);
    expect(sent.restoredInstruction).toBe(text);
  });

  it('keeps a real Delhi Jal Board phrase clear', () => {
    expectClear('Delhi Jal Board issued the notice.', 'Delhi Jal Board');
  });
});

describe('the real forum and statute phrases stay clear', () => {
  it.each([
    'High Court of Judicature at Allahabad', 'Lucknow Bench', 'Board of Revenue', 'Debts Recovery Tribunal',
    'Motor Accident Claims Tribunal', 'Family Court', 'Juvenile Justice Board', 'Delhi Jal Board',
    'Uttar Pradesh Sales Tax Act', 'Central Sales Tax Act', 'Provincial Small Cause Courts Act',
    'Uttar Pradesh Board of Revenue', 'District and Sessions Judge',
  ])('keeps "%s" readable', (phrase) => {
    const sent = sentOf(phrase);
    expect(sent.answer).toBe(phrase);
    expect(sent.json).not.toMatch(/\[\[PARTY_\d+\]\]/);
  });
});
