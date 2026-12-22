// Surnames beside legal subject words, court post words and places after a court, and lower-case prose after a role
// word: every example is checked on both outgoing paths as the body really sent, with exact unmask and no refusal.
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

const ZORVAN = { id: 'pa', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' };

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

// A whole name stays hidden, the subject word beside it is no reason to split the surname out.
// Round 3 ruling (privacy first): a court post or place word that is also a possible name (Mediator, Bailiff,
// Registry, Nazir, Receiver, Sadar, Saket, Agra) right before an unknown name is hidden with the name; Magistrate
// stays readable.
const HIDDEN = [
  ['The witness Christian Marriage signed the affidavit.', 'The witness [[PARTY_2]] signed the affidavit.'],
  ['Christian Adoptions signed the reply.', '[[PARTY_2]] signed the reply.'],
  ['Family Court Mediator Zendrik Vexmoor signed. The Mediators signed.',
    'Family Court [[PARTY_2]] signed. The Mediators signed.'],
  ['District Court Bailiff Zendrik Vexmoor served it. The Bailiffs signed.',
    'District Court [[PARTY_2]] served it. The Bailiffs signed.'],
  ['Family Court Mediator Zendrik Vexmoor signed.', 'Family Court [[PARTY_2]] signed.'],
  ['District Court Registry Zendrik Vexmoor signed.', 'District Court [[PARTY_2]] signed.'],
  ['Family Court Nazir Zendrik Vexmoor filed the report.', 'Family Court [[PARTY_2]] filed the report.'],
  ['Sessions Court Magistrate Zendrik Vexmoor signed.', 'Sessions Court Magistrate [[PARTY_2]] signed.'],
  ['Family Court Receiver Zendrik Vexmoor signed.', 'Family Court [[PARTY_2]] signed.'],
  ['District Court Sadar Zendrik Vexmoor signed.', 'District Court [[PARTY_2]] signed.'],
  ['District Court Saket Zendrik Vexmoor signed.', 'District Court [[PARTY_2]] signed.'],
  ['Family Court Agra Zendrik Vexmoor signed.', 'Family Court [[PARTY_2]] signed.'],
  // round 4 ruling: back to main; Saket after District Court hides as main does.
  ['District Court Saket heard the matter.', 'District Court [[PARTY_2]] heard the matter.'],
] as const;

// Bounded legal phrases, court prose and lower-case words after a role stay readable, with no refusal.
const CLEAR = [
  'The Christian Marriage Act applies.',
  'under the Hindu Adoptions and Maintenance Act the reply was filed.',
  'Its proprietor firm and the partners of the firm agreed.',
  'it was its proprietor firm and the partners of the firm in the reply.',
  'The guardian ad litem and the receiver appointed by the court agreed.',
  'the guardian ad litem and the receiver appointed by the court agreed.',
  'The tribunal awarded costs. The court quashed the order and ratified the award.',
  'The court granted status quo and found a prima facie case.',
  'The Mediators signed. The Bailiffs served. The Registry filed the record. The Nazir reported. The Receiver attended.',
  'Family Court Agra heard the matter.',
] as const;

describe('legal phrase split, court words and lower-case prose after a role on the document answer path', () => {
  it.each([false, true])('hides the whole name and keeps the court words clear (outgoing=%s)', (outgoing) => {
    for (const [text, expected] of HIDDEN) {
      const { answer, map, request, parsed } = docBody([ZORVAN], text, outgoing);
      expect(answer, text).toBe(expected);
      expect(answer, text).not.toMatch(/Christian|Adoptions|Marriage|Zendrik|Vexmoor/u);
      expect(K.unmaskDeep(parsed, map), text).toEqual(JSON.parse(JSON.stringify(request)));
    }
  });

  it.each([false, true])('keeps bounded legal phrases, court prose and role prose in clear (outgoing=%s)', (outgoing) => {
    for (const text of CLEAR) {
      const { answer, map, request, parsed } = docBody([ZORVAN], text, outgoing);
      expect(answer, text).toBe(text);
      expect(K.unmaskDeep(parsed, map), text).toEqual(JSON.parse(JSON.stringify(request)));
    }
  });
});

describe('legal phrase split, court words and lower-case prose after a role on the revise path', () => {
  it('hides the whole name and keeps the court words clear in the instruction and the paragraph', () => {
    for (const [text, expected] of HIDDEN) {
      const { instruction, paragraph: current, json, map, request, parsed } = reviseBody([ZORVAN], text);
      expect(instruction, text).toBe(expected);
      expect(current, text).toBe(expected);
      expect(json, text).not.toMatch(/Christian|Adoptions|Marriage|Zendrik|Vexmoor/u);
      expect(K.unmaskDeep(parsed, map), text).toEqual(JSON.parse(JSON.stringify(request)));
    }
  });

  it('keeps bounded legal phrases, court prose and role prose clear in the instruction and the paragraph', () => {
    for (const text of CLEAR) {
      const { instruction, paragraph: current, map, request, parsed } = reviseBody([ZORVAN], text);
      expect(instruction, text).toBe(text);
      expect(current, text).toBe(text);
      expect(K.unmaskDeep(parsed, map), text).toEqual(JSON.parse(JSON.stringify(request)));
    }
  });
});
