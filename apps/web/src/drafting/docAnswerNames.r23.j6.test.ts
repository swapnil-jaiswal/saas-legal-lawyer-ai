// R23 j6 fixes: bounded case-insensitive English forum after a Hindi candidate, and a forum phrase after a
// Judge/Justice title stays clear instead of being tokenised as a person's name.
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

describe('R23 j6: Hindi name before a bounded English forum with English prose after it', () => {
  it.each([
    'सरिता High Court today गई।',
    'सरिता high court today गई।',
    'सरिता Delhi Jal Board today',
    'सरिता District Court today',
    'सरिता High Court before noon',
    'सुनीता अधिकारी High Court today गई।',
  ])('hides the name in %s in both final JSON paths', (text) => {
    const doc = docSent(text);
    expect(doc.json).not.toContain('सरिता');
    expect(doc.json).not.toContain('सुनीता');
    expect(doc.json).toMatch(/\[\[PARTY_\d+\]\]/);
    const rev = revisionSent(text);
    expect(rev.json).not.toContain('सरिता');
    expect(rev.json).not.toContain('सुनीता');
    expect(rev.json).toMatch(/\[\[PARTY_\d+\]\]/);
  });

  it.each([
    'माननीय High Court today',
    'यह प्रकरण District Court में है',
  ])('leaves ordinary Hindi prose before a forum clear in %s', (text) => {
    const doc = docSent(text);
    expect(doc.json).not.toMatch(/\[\[PARTY_\d+\]\]/);
    expect(doc.answer).toBe(text);
    const rev = revisionSent(text);
    expect(rev.json).not.toMatch(/\[\[PARTY_\d+\]\]/);
    expect(rev.instruction).toBe(text);
  });
});

describe('R23 j6: a forum phrase after Judge/Justice stays readable', () => {
  it.each([
    'Principal Judge Family Court Agra heard the matter.',
    'Judge Family Court Agra heard the matter.',
    'Additional Principal Judge Family Court heard the matter.',
    'Principal Judge Family Court, Agra heard the matter.',
    'Judge Commercial Court heard the matter.',
    'Judge Fast Track Court heard the matter.',
    'Judge Small Causes Court heard the matter.',
    'Judge Small Cause Court heard the matter.',
    'Judge Motor Accident Claims Tribunal heard the matter.',
    'Judge Consumer Forum heard the matter.',
    'Judge Gram Nyayalaya heard the matter.',
    'Special Judge CBI heard the matter.',
  ])('leaves %s clear in both final JSON paths', (text) => {
    const doc = docSent(text);
    expect(doc.json).not.toMatch(/\[\[PARTY_\d+\]\]/);
    expect(doc.answer).toBe(text);
    const rev = revisionSent(text);
    expect(rev.json).not.toMatch(/\[\[PARTY_\d+\]\]/);
    expect(rev.instruction).toBe(text);
  });

  it.each([
    ['Justice Puri High Court heard the appeal', /Puri/i],
    ['Mr Rera signed the affidavit.', /Rera/i],
    ['Judge Dehat heard the appeal.', /Dehat/i],
    ['Justice Nagar Nigam signed the order.', /Nagar Nigam/i],
    ['Judge Nigam signed the order.', /Nigam/i],
    ['Justice Ramesh Kelvar signed the order.', /Ramesh|Kelvar/i],
  ])('keeps hiding the person in %s in both final JSON paths', (text, needle) => {
    const doc = docSent(text);
    expect(doc.json).not.toMatch(needle);
    expect(doc.json).toMatch(/\[\[PARTY_\d+\]\]/);
    const rev = revisionSent(text);
    expect(rev.json).not.toMatch(needle);
    expect(rev.json).toMatch(/\[\[PARTY_\d+\]\]/);
  });
});
