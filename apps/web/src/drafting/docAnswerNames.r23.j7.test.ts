// R23 j7: the forum-phrase exception applies only after a judicial title, never after Dr/Mr/Smt or a private role,
// and a possible surname right before a forum head stays masked. Invented names only.
import { describe, expect, it } from 'vitest';
import { definitionFor } from '@arzi/core/buildDocument';
import { docAnswerLines } from '@arzi/core/docAnswers';
import type { DocAnswers } from '@arzi/core/docAnswers';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import { emptyMatter } from '@arzi/core/matterOps';
import { withRequestHidden } from './docAnswerNames';
import { buildOutgoing } from './outgoing';

const def = definitionFor('substitution_application' as const);
if (def === null) throw new Error('substitution_application definition is missing');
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
const revisionRequest = (text: string) => ({
  task: 'revise_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', docType: 'substitution_application',
  matter: {}, context: [], authorities: [],
  current: { sectionId: 'facts', paragraphs: [{ id: 'p1', text, factIds: [], basis: null }] },
  instruction: text,
});
const revisionSent = (text: string): { json: string; instruction: string } => {
  const request = revisionRequest(text);
  const map = withRequestHidden(buildMaskMapFromParties(PARTIES), null, emptyMatter(), request);
  const built = buildOutgoing('model', request as never, map);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  const parsed = JSON.parse(built.body.json) as { instruction: string };
  return { json: built.body.json, instruction: parsed.instruction };
};

describe('R23 j7: the forum-phrase exception never discloses a titled or private-role name', () => {
  it.each([
    ['Judge Dehat District Court heard the appeal.', /^Judge \[\[PARTY_\d+\]\] District Court heard the appeal\.$/],
    ['Justice Dehat High Court heard the appeal.', /^Justice \[\[PARTY_\d+\]\] High Court heard the appeal\.$/],
    ['Dr Daniel Board signed the affidavit.', /^Dr \[\[PARTY_\d+\]\] signed the affidavit\.$/],
    ['It records the widow of Daniel Board as the claimant.', /^It records the widow of \[\[PARTY_\d+\]\] as the claimant\.$/],
    ['It records the son of Grace Council as the claimant.', /^It records the son of \[\[PARTY_\d+\]\] as the claimant\.$/],
    ['Judge Nagar Family Court heard the matter.', /^Judge \[\[PARTY_\d+\]\] Family Court heard the matter\.$/],
    ['Judge Banks Family Court heard the matter.', /^Judge \[\[PARTY_\d+\]\] Family Court heard the matter\.$/],
    ['Justice Small High Court heard the appeal.', /^Justice \[\[PARTY_\d+\]\] High Court heard the appeal\.$/],
  ])('masks the name in %s in both final JSON paths', (text, expected) => {
    const doc = docSent(text);
    expect(doc.answer).toMatch(expected);
    expect(doc.json).not.toContain('Dehat');
    expect(doc.json).not.toContain('Daniel');
    expect(doc.json).not.toContain('Board');
    expect(doc.json).not.toContain('Grace');
    expect(doc.json).not.toContain('Council');
    expect(doc.json).not.toContain('Nagar');
    expect(doc.json).not.toContain('Banks');
    expect(doc.json).not.toContain('Small');
    const rev = revisionSent(text);
    expect(rev.instruction).toMatch(expected);
  });
});

describe('R23 j8: a name before a trimmed forum suffix stays hidden in every final JSON path', () => {
  it.each([
    ['Justice Will West Family Court heard the matter.',
      /^Justice \[\[PARTY_\d+\]\] Family Court heard the matter\.$/, ['Will', 'West']],
    ['Judge Kelvar Sales Tribunal heard the matter.',
      /^Judge \[\[PARTY_\d+\]\] Tribunal heard the matter\.$/, ['Kelvar', 'Sales']],
    ['Judge Orvek Quillon Family Court heard it.',
      /^Judge \[\[PARTY_\d+\]\] Family Court heard it\.$/, ['Orvek', 'Quillon']],
    ['Justice Mira Hope High Court heard it.',
      /^Justice \[\[PARTY_\d+\]\] High Court heard it\.$/, ['Mira', 'Hope']],
  ])('masks the name in %s in the answer, the request JSON and the revise current paragraph', (text, expected, hidden) => {
    const doc = docSent(text);
    expect(doc.answer).toMatch(expected);
    expect(doc.json).toContain(doc.answer);
    for (const word of hidden) expect(doc.json).not.toContain(word);
    const rev = revisionSent(text);
    expect(rev.instruction).toMatch(expected);
    expect(rev.json).toContain(rev.instruction);
    for (const word of hidden) expect(rev.json).not.toContain(word);
  });
});

describe('R23 j7 must stay readable', () => {
  it.each([
    'Judge Family Court Agra heard the matter.',
    'Principal Judge Family Court Agra heard the matter.',
    'Judge Commercial Court heard the matter.',
    'Judge Motor Accident Claims Tribunal heard the matter.',
    'Judge Small Causes Court heard the matter.',
    'Judge Labour Court heard the matter.',
    'Judge High Court heard the matter.',
    'Justice District Court heard the matter.',
    'Judge CBI heard the matter.',
    'Special Judge CBI heard the matter.',
    'Justice Allahabad High Court heard the matter.',
    'Delhi Jal Board issued the notice.',
  ])('leaves %s clear in both final JSON paths', (text) => {
    const doc = docSent(text);
    expect(doc.json).not.toMatch(/\[\[PARTY_\d+\]\]/);
    expect(doc.answer).toBe(text);
    const rev = revisionSent(text);
    expect(rev.json).not.toMatch(/\[\[PARTY_\d+\]\]/);
    expect(rev.instruction).toBe(text);
  });
});
