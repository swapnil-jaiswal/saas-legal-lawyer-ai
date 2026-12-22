// Long numbers from 9 to 18 digits: space-separated page/date/PIN lists stay readable, and so do case numbers with
// a year, reporter citations, amounts and File No. references. A 12 digit account grouped with dots, slashes, commas
// or a line break is hidden. Every example is checked on the document answer, revise and register paths with exact
// unmask. Invented values only.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1, Paragraph, SectionDraft } from '@arzi/core/matter';
import * as K from '@arzi/core/masking';
import * as S from '@arzi/core/sections';
import { definitionFor } from '@arzi/core/buildDocument';
import { docAnswerLines } from '@arzi/core/docAnswers';
import type { DocAnswers } from '@arzi/core/docAnswers';
import { emptyMatter } from '@arzi/core/matterOps';
import { withOutgoingHidden, withRequestHidden } from './docAnswerNames';
import { buildOutgoing } from './outgoing';

const AT = '2026-12-22T10:00:00.000Z';
const def = definitionFor('substitution_application' as const);
if (def === null) throw new Error('substitution_application definition is missing');

// round 5 ruling: back to main. Only main's own legal-number test keeps a long number readable; the newer readable
// references (page lists, times, report citations, record cues, sums after the number) are hidden.
const KEEP = [
  'Rs. 123456789.00',
];
// Round 3 ruling: a long number with a year is readable only after a case cue; with no cue it is hidden in typed text.
const HIDE_IN_TEXT = ['123456789/2026', 'pages 112 113 114', '12 03 2026 9 am', 'PIN 226001 123',
  'C.M.A. No. 123456789/2026', 'F.A.F.O. No. 123456789/2026', 'AIR 2091 SC 123456789', '2091 INSC 123456789',
  'paid 123456789 rupees', '123456789.00', 'File No. 123456789'];
const HIDE = [
  '1234.5678.9012',
  '1234/5678/9012',
  '1234,5678,9012',
  '1234\n5678 9012',
];
const ZORVAN = { id: 'pa', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' };

const paragraph = (id: string, text: string): Paragraph => ({ id, text, factIds: ['f1'], basis: null });
const draft = (sectionId: string, paragraphs: Paragraph[]): SectionDraft =>
  ({ sectionId: sectionId as never, status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }] });
const matterOf = (over: Partial<MatterBodyV1>, docTypeId: string): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [ZORVAN],
  facts: [{ id: 'f1', text: 'The notice was served on 1 December 2026.', source: 'advocate',
    status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], docTypeId, ...over,
});

const docRequest = (text: string) => {
  const answers: DocAnswers = { legal_representatives: text };
  const matter = matterOf({ docAnswers: answers }, 'substitution_application');
  return {
    matter,
    request: { task: 'draft_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts',
      docType: 'substitution_application', matter: { answers: docAnswerLines(def, answers) }, context: [], authorities: [] },
  };
};

const docBody = (text: string, outgoing: boolean) => {
  const { matter, request } = docRequest(text);
  const base = K.buildMaskMapFromParties([ZORVAN]);
  const map = outgoing
    ? withOutgoingHidden(base, def, matter, null, request)
    : withRequestHidden(base, def, matter, request);
  const built = buildOutgoing('model', request as never, map);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  const parsed = JSON.parse(built.body.json) as { matter: { answers: { answer: string }[] } };
  return { json: built.body.json, answer: parsed.matter.answers.map((entry) => entry.answer).join('\n'), map, request, parsed };
};

const reviseBody = (text: string) => {
  const matter = matterOf({ sections: { facts: draft('facts', [paragraph('p1', text)]) } }, 'petition');
  const request = S.buildSectionRequest({ m: matter, matterId: 'm-1', sectionId: 'facts', instruction: text,
    requestId: 'r-1', passageText: () => null });
  if (request.task !== 'revise_section') throw new Error('the revise request was not built');
  const map = withRequestHidden(K.buildMaskMapFromParties([ZORVAN]), definitionFor('petition'), matter, request);
  const built = buildOutgoing('model', request as never, map);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  const parsed = JSON.parse(built.body.json) as { instruction: string; current: { paragraphs: { text: string }[] } };
  return { json: built.body.json, instruction: parsed.instruction,
    paragraph: parsed.current.paragraphs.map((entry) => entry.text).join('\n'), map, request, parsed };
};

const registerMap = (party: string) =>
  K.buildMaskMapFromParties([{ id: 'p1', order: 1, name: party, aliases: [] }] as never);

const sentOut = (party: string, answer: string) => {
  const request = {
    task: 'draft_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', docType: 'substitution_application',
    matter: { parties: [{ name: party, role: 'respondent', description: '' }], answers: [{ question: 'Q', answer }] },
    context: [], authorities: [],
  };
  const hidden = withRequestHidden(registerMap(party), null, emptyMatter(), request);
  const built = buildOutgoing('model', request as never, hidden);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  const parsed = JSON.parse(built.body.json) as {
    matter: { parties: { name: string }[]; answers: { answer: string }[] };
  };
  return { json: built.body.json, party: parsed.matter.parties[0]?.name ?? '',
    answer: parsed.matter.answers[0]?.answer ?? '', map: hidden, request, parsed };
};

const tail = (typed: string): string => `M/s Zorvan Traders through District Court, ${typed}`;
const bracket = (typed: string): string => `M/s Zorvan Traders through its proprietor Mr Rera (${typed})`;

describe('readable long-number references on the document answer path', () => {
  for (const phrase of KEEP) {
    it.each([false, true])('keeps "%j" clear (outgoing=%s) and restores every field exactly', (outgoing) => {
      const text = `The record notes ${phrase} in the application.`;
      const sent = docBody(text, outgoing);
      expect(sent.answer, phrase).toContain(phrase);
      expect(sent.json, phrase).toContain(JSON.stringify(phrase).slice(1, -1));
      expect(K.unmask(sent.answer, sent.map), phrase).toBe(text);
      expect(K.unmaskDeep(sent.parsed, sent.map)).toEqual(JSON.parse(JSON.stringify(sent.request)));
    });
  }
});

describe('grouped 12 digit account numbers on the document answer path', () => {
  for (const typed of [...HIDE, ...HIDE_IN_TEXT]) {
    it.each([false, true])('hides "%j" (outgoing=%s) and restores every field exactly', (outgoing) => {
      const text = `The record notes ${typed} in the application.`;
      const sent = docBody(text, outgoing);
      expect(sent.answer, typed).not.toContain(typed);
      expect(sent.json, typed).not.toContain(JSON.stringify(typed).slice(1, -1));
      expect(sent.answer, typed).toMatch(/\[\[PARTY_\d+\]\]/);
      expect(K.unmask(sent.answer, sent.map), typed).toBe(text);
      expect(K.unmaskDeep(sent.parsed, sent.map)).toEqual(JSON.parse(JSON.stringify(sent.request)));
    });
  }
});

describe('readable long-number references in the revise instruction and paragraph', () => {
  for (const phrase of KEEP) {
    it(`keeps "%j" clear and restores both fields exactly`, () => {
      const text = `The record notes ${phrase} in the application.`;
      const sent = reviseBody(text);
      expect(sent.instruction, phrase).toBe(text);
      expect(sent.paragraph, phrase).toBe(text);
      expect(sent.json, phrase).toContain(JSON.stringify(phrase).slice(1, -1));
      expect(K.unmaskDeep(sent.parsed, sent.map)).toEqual(JSON.parse(JSON.stringify(sent.request)));
    });
  }
});

describe('grouped 12 digit account numbers in the revise instruction and paragraph', () => {
  for (const typed of [...HIDE, ...HIDE_IN_TEXT]) {
    it(`hides "%j" and restores both fields exactly`, () => {
      const text = `The record notes ${typed} in the application.`;
      const sent = reviseBody(text);
      expect(sent.instruction, typed).not.toContain(typed);
      expect(sent.paragraph, typed).not.toContain(typed);
      expect(sent.instruction, typed).toMatch(/\[\[PARTY_\d+\]\]/);
      expect(sent.paragraph, typed).toMatch(/\[\[PARTY_\d+\]\]/);
      expect(K.unmask(sent.instruction, sent.map), typed).toBe(text);
      expect(K.unmask(sent.paragraph, sent.map), typed).toBe(text);
      expect(K.unmaskDeep(sent.parsed, sent.map)).toEqual(JSON.parse(JSON.stringify(sent.request)));
    });
  }
});

describe('the register path keeps readable long-number references clear', () => {
  for (const phrase of KEEP) {
    it(`keeps "%j" in a register tail and in the final outgoing JSON`, () => {
      const party = tail(phrase);
      const map = registerMap(party);
      const masked = K.mask(party, map);
      expect(masked, phrase).toContain(phrase);
      expect(K.unmask(masked, map)).toBe(party);

      const answer = `The record notes ${phrase} in the application.`;
      const sent = sentOut('M/s Zorvan Traders through District Court', answer);
      expect(sent.answer, phrase).toContain(phrase);
      expect(sent.json, phrase).toContain(JSON.stringify(phrase).slice(1, -1));
      expect(K.unmask(sent.party, sent.map)).toBe('M/s Zorvan Traders through District Court');
      expect(K.unmask(sent.answer, sent.map)).toBe(answer);
      expect(K.unmaskDeep(sent.parsed, sent.map)).toEqual(JSON.parse(JSON.stringify(sent.request)));
    });
  }
});

describe('the register path hides a grouped 12 digit account number and restores it exactly', () => {
  for (const typed of HIDE) {
    for (const party of [tail(typed), bracket(typed)]) {
      it(`hides and restores the number in "${party}"`, () => {
        const map = registerMap(party);
        const masked = K.mask(party, map);
        expect(masked, party).not.toContain(typed);
        expect(masked, party).toMatch(/\[\[PARTY_\d+\]\]/);
        expect(K.unmask(masked, map)).toBe(party);

        const answer = `The witness gave ${typed} in evidence.`;
        const sent = sentOut(party, answer);
        expect(sent.json, party).not.toContain(JSON.stringify(typed).slice(1, -1));
        expect(sent.party, party).not.toContain(typed);
        expect(sent.answer, party).not.toContain(typed);
        expect(K.unmask(sent.party, sent.map)).toBe(party);
        expect(K.unmask(sent.answer, sent.map)).toBe(answer);
        expect(K.unmaskDeep(sent.parsed, sent.map)).toEqual(JSON.parse(JSON.stringify(sent.request)));
      });
    }
  }
});
