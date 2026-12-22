// Common-name words: a single name word that is also an ordinary English or place word is hidden in every casing
// unless short grammar shows the ordinary word (ruling 22 Dec: a registered name is hidden in every casing unless
// grammar shows the ordinary word); a place or public phrase exempts only the occurrence, never a title, relation or
// role word. Both outgoing paths are checked: the document answer and the revise request, as the body really sent.
// Invented names only.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1, Paragraph, SectionDraft } from '@arzi/core/matter';
import * as K from '@arzi/core/masking';
import * as S from '@arzi/core/sections';
import { definitionFor } from '@arzi/core/buildDocument';
import { docAnswerLines } from '@arzi/core/docAnswers';
import type { DocAnswers } from '@arzi/core/docAnswers';
import { withOutgoingHidden, withRequestHidden } from './docAnswerNames';
import { buildOutgoing } from './outgoing';

const AT = '2026-12-22T10:00:00.000Z';
const def = definitionFor('substitution_application' as const);
if (def === null) throw new Error('substitution_application definition is missing');

const TEXT = [
  'Justice Will West Family Court heard the matter.',
  'West signed the order.',
  'Will appeared.',
  'Shri Will West attended.',
  'The court will consider the law.',
  'WILL governs this deed.',
  'The west side is open.',
  'West Bengal and West Delhi are places.',
  'North Goa and South Mumbai are places.',
  'Will the court agree?',
].join(' ');

// The same words as the text, with every name occurrence of Will or West shown as NAME and every ordinary use
// left exactly as typed.
const EXPECTED = [
  'Justice NAME Family Court heard the matter.',
  'NAME signed the order.',
  'NAME appeared.',
  'Shri NAME attended.',
  'The court will consider the law.',
  // Ruling 22 Dec: a word in capitals is read as a name, as cause titles write names; hiding this ordinary
  // all-capital WILL is the safe side.
  'NAME governs this deed.',
  // Ruling 22 Dec: a registered name is hidden in every casing unless grammar shows the ordinary word; this
  // lower-case "west" is the ordinary direction, not one of the short grammar exemptions, so it is hidden.
  'The NAME side is open.',
  'West Bengal and West Delhi are places.',
  'North Goa and South Mumbai are places.',
  'Will the court agree?',
].join(' ');
const expectation = (text: string) => new RegExp(`^${text.split(' ').map((part) =>
  (part === 'NAME' ? '\\[\\[PARTY_\\d+\\]\\]' : part.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'))).join(' ')}$`);

const ZORVAN = { id: 'pa', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' };
const WILL = { id: 'pa', role: 'petitioner' as const, order: 1, name: 'Will', aliases: [], description: '' };

const paragraph = (id: string, text: string): Paragraph => ({ id, text, factIds: ['f1'], basis: null });
const draft = (sectionId: string, paragraphs: Paragraph[]): SectionDraft =>
  ({ sectionId: sectionId as never, status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }] });

const matterOf = (parties: typeof ZORVAN[], over: Partial<MatterBodyV1>, docTypeId: string): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties,
  facts: [{ id: 'f1', text: 'The notice was served on 1 December 2026.', source: 'advocate',
    status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], docTypeId, ...over,
});

const docRequest = (parties: typeof ZORVAN[], text: string) => {
  const answers: DocAnswers = { legal_representatives: text };
  const matter = matterOf(parties, { docAnswers: answers }, 'substitution_application');
  return {
    matter,
    // The request a document answer really sends: its built answer lines, nothing else.
    request: { task: 'draft_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts',
      docType: 'substitution_application', matter: { answers: docAnswerLines(def, answers) }, context: [], authorities: [] },
  };
};

const docBody = (parties: typeof ZORVAN[], text: string, outgoing: boolean) => {
  const { matter, request } = docRequest(parties, text);
  const base = K.buildMaskMapFromParties(parties);
  const map = outgoing
    ? withOutgoingHidden(base, def, matter, null, request)
    : withRequestHidden(base, def, matter, request);
  const built = buildOutgoing('model', request as never, map);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  const parsed = JSON.parse(built.body.json) as { matter: { answers: { answer: string }[] } };
  return { json: built.body.json, answer: parsed.matter.answers.map((entry) => entry.answer).join('\n'), map, request, parsed };
};

const reviseBody = (parties: typeof ZORVAN[], text: string) => {
  const matter = matterOf(parties, { sections: { facts: draft('facts', [paragraph('p1', text)]) } }, 'petition');
  const request = S.buildSectionRequest({ m: matter, matterId: 'm-1', sectionId: 'facts', instruction: text,
    requestId: 'r-1', passageText: () => null });
  if (request.task !== 'revise_section') throw new Error('the revise request was not built');
  const map = withRequestHidden(K.buildMaskMapFromParties(parties), definitionFor('petition'), matter, request);
  const built = buildOutgoing('model', request as never, map);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  const parsed = JSON.parse(built.body.json) as { instruction: string; current: { paragraphs: { text: string }[] } };
  return { json: built.body.json, instruction: parsed.instruction, paragraph: parsed.current.paragraphs.map((p) => p.text).join('\n'),
    map, request, parsed };
};

const CLEAR = [
  'The court will consider the law.',
  'West Bengal and West Delhi are places.',
  'North Goa and South Mumbai are places.',
  'Will the court agree?',
];
// round 4 ruling: back to main - a registered Will is hidden at the head of a question too.
const EXPECTED_WILL = EXPECTED.replace('Will the court agree?', 'NAME the court agree?');
const CLEAR_WILL = CLEAR.filter((text) => text !== 'Will the court agree?');

describe('common name words on the document answer path', () => {
  it.each([false, true])('hides title-case names and leaves ordinary words, places and questions clear (outgoing=%s)', (outgoing) => {
    const { answer, json, map, request, parsed } = docBody([ZORVAN], TEXT, outgoing);
    expect(answer).toMatch(expectation(EXPECTED));
    for (const clear of CLEAR) expect(answer).toContain(clear);
    expect(json).not.toContain('Will West');
    expect(K.unmaskDeep(parsed, map)).toEqual(JSON.parse(JSON.stringify(request)));
  });

  it.each([false, true])('does the same for a single common word registered as a party (outgoing=%s)', (outgoing) => {
    const { answer, map, request, parsed } = docBody([WILL], TEXT, outgoing);
    expect(answer).toMatch(expectation(EXPECTED_WILL));
    for (const clear of CLEAR_WILL) expect(answer).toContain(clear);
    expect(K.unmaskDeep(parsed, map)).toEqual(JSON.parse(JSON.stringify(request)));
  });
});

describe('common name words on the revise path', () => {
  it('hides title-case names in the instruction and the current paragraph', () => {
    const { instruction, paragraph, json, map, request, parsed } = reviseBody([ZORVAN], TEXT);
    expect(instruction).toMatch(expectation(EXPECTED));
    expect(paragraph).toMatch(expectation(EXPECTED));
    for (const clear of CLEAR) {
      expect(instruction).toContain(clear);
      expect(paragraph).toContain(clear);
    }
    expect(json).not.toContain('Will West');
    expect(K.unmaskDeep(parsed, map)).toEqual(JSON.parse(JSON.stringify(request)));
  });

  it('does the same for a single common word registered as a party', () => {
    const { instruction, paragraph, map, request, parsed } = reviseBody([WILL], TEXT);
    expect(instruction).toMatch(expectation(EXPECTED_WILL));
    expect(paragraph).toMatch(expectation(EXPECTED_WILL));
    for (const clear of CLEAR_WILL) {
      expect(instruction).toContain(clear);
      expect(paragraph).toContain(clear);
    }
    expect(K.unmaskDeep(parsed, map)).toEqual(JSON.parse(JSON.stringify(request)));
  });
});

describe('common name words in the core masker', () => {
  it('leaves a lower-case ordinary use clear and hides the title-case and all-capital name', () => {
    const map = K.buildMaskMap(['Will', 'West']);
    // Ruling 22 Dec: a registered name is hidden in every casing unless grammar shows the ordinary word.
    expect(K.mask('will west WILL WEST', map)).toBe('[[PARTY_1]] [[PARTY_2]] [[PARTY_1]] [[PARTY_2]]');
    expect(K.mask('West signed. Will appeared.', map)).toBe('[[PARTY_2]] signed. [[PARTY_1]] appeared.');
    expect(K.mask('The court will consider the law.', map)).toBe('The court will consider the law.');
    expect(K.mask('The west side is open.', map)).toBe('The [[PARTY_2]] side is open.');
  });
});

// An all-capital cause title names the parties in capitals: both common name words are hidden on both paths.
describe('an all-capital cause title', () => {
  const TITLE = 'SMT. ROSE KING versus STATE.';
  const ROSE_KING = { id: 'pa', role: 'petitioner' as const, order: 1, name: 'Rose King', aliases: [], description: '' };
  const ROSE = { id: 'pa', role: 'petitioner' as const, order: 1, name: 'Rose', aliases: [], description: '' };
  const KING = { id: 'pb', role: 'petitioner' as const, order: 2, name: 'King', aliases: [], description: '' };
  for (const parties of [[ROSE_KING], [ROSE, KING]]) {
    const label = parties.map((party) => party.name).join(' and ');
    it.each([false, true])(`hides ROSE and KING on the document answer path (${label}, outgoing=%s)`, (outgoing) => {
      const { answer, json, map, request, parsed } = docBody(parties, TITLE, outgoing);
      expect(json).not.toMatch(/ROSE|KING/u);
      expect(answer).toMatch(/^SMT\. \[\[PARTY_\d+\]\]( \[\[PARTY_\d+\]\])? versus STATE\.$/u);
      expect(K.unmaskDeep(parsed, map)).toEqual(JSON.parse(JSON.stringify(request)));
    });
    it(`hides ROSE and KING on the revise path (${label})`, () => {
      const { json, instruction, paragraph, map, request, parsed } = reviseBody(parties, TITLE);
      expect(json).not.toMatch(/ROSE|KING/u);
      expect(instruction).toMatch(/^SMT\. \[\[PARTY_\d+\]\]( \[\[PARTY_\d+\]\])? versus STATE\.$/u);
      expect(paragraph).toBe(instruction);
      expect(K.unmaskDeep(parsed, map)).toEqual(JSON.parse(JSON.stringify(request)));
    });
  }

  // A one-word party written later in capitals is hidden too. It comes back in the party's own spelling ("Rose"),
  // as main already does for any name typed in another case, so the round trip is compared without case.
  const LATER = 'SMT. ROSE KING versus STATE. ROSE signed. KING appeared.';
  it.each([false, true])('hides a later all-capital ROSE and KING on the document answer path (outgoing=%s)', (outgoing) => {
    const { json, map, request, parsed } = docBody([ROSE, KING], LATER, outgoing);
    expect(json).not.toMatch(/ROSE|KING/u);
    expect(JSON.stringify(K.unmaskDeep(parsed, map)).toLowerCase()).toBe(JSON.stringify(request).toLowerCase());
  });
  it('hides a later all-capital ROSE and KING on the revise path', () => {
    const { json, map, request, parsed } = reviseBody([ROSE, KING], LATER);
    expect(json).not.toMatch(/ROSE|KING/u);
    expect(JSON.stringify(K.unmaskDeep(parsed, map)).toLowerCase()).toBe(JSON.stringify(request).toLowerCase());
  });
});
