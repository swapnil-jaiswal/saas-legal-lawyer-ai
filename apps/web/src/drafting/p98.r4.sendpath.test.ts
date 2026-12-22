// Round 3 probes: person names, places, forums, office words and account/phone-like numbers on the document-answer
// path and both revise_section fields. Invented names only; every check reads the outgoing JSON body the relay
// receives and the restored text equals the input exactly. Agra and Patna are places unless a case shows otherwise.
import { describe, expect, it } from 'vitest';
import { definitionFor } from '@arzi/core/buildDocument';
import { docAnswerLines } from '@arzi/core/docAnswers';
import type { DocAnswers } from '@arzi/core/docAnswers';
import { buildMaskMapFromParties, unmaskDeep } from '@arzi/core/masking';
import type { MaskMap } from '@arzi/core/masking';
import { emptyMatter } from '@arzi/core/matterOps';
import { withOutgoingHidden, withRequestHidden } from './docAnswerNames';
import { buildOutgoing } from './outgoing';

const DOC = 'substitution_application' as const;
const def = definitionFor(DOC);
if (def === null) throw new Error('substitution_application definition is missing');

const answersOf = (text: string): DocAnswers => ({ legal_representatives: text });
const partiesOf = (names: readonly string[]) =>
  names.map((name, index) => ({
    id: `p${String(index + 1)}`, role: 'petitioner' as const, order: index + 1, name, aliases: [] as string[],
    description: '',
  }));

interface Setup {
  names: readonly string[];
  base: MaskMap;
  matterOf: (answers: DocAnswers) => Record<string, unknown>;
}
const setupFor = (names: readonly string[]): Setup => {
  const parties = partiesOf(names);
  return {
    names,
    base: buildMaskMapFromParties(parties),
    matterOf: (answers: DocAnswers) => ({
      kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
      stay: { sought: false, interimRelief: '' }, parties, facts: [], chronology: [], annexures: [],
      interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
      docAnswers: answers,
    }),
  };
};

const docRequestOf = (text: string): Record<string, unknown> => ({
  task: 'draft_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', docType: DOC,
  matter: { answers: docAnswerLines(def, answersOf(text)) }, context: [], authorities: [],
});
const revisionRequestOf = (text: string): Record<string, unknown> => ({
  task: 'revise_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', docType: DOC,
  matter: {}, context: [], authorities: [],
  current: { sectionId: 'facts', paragraphs: [{ id: 'p1', text, factIds: [], basis: null }] },
  instruction: text,
});

const docSentOf = (setup: Setup, text: string): { sent: string; restored: string } => {
  const request = docRequestOf(text);
  const matter = setup.matterOf(answersOf(text));
  const map = withRequestHidden(setup.base, def, matter as never, request);
  const built = buildOutgoing('model', request as never, map);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  const parsed = JSON.parse(built.body.json) as { matter: { answers: { answer: string }[] } };
  const sent = parsed.matter.answers.map((entry) => entry.answer).join('\n');
  const restoredWhole = unmaskDeep(parsed, map) as { matter: { answers: { answer: string }[] } };
  const restored = restoredWhole.matter.answers.map((entry) => entry.answer).join('\n');
  return { sent, restored };
};
const revSentOf = (setup: Setup, text: string): { current: string; instruction: string; restoredCurrent: string; restoredInstruction: string } => {
  const request = revisionRequestOf(text);
  const map = withOutgoingHidden(setup.base, null, emptyMatter(), text, request);
  const built = buildOutgoing('model', request as never, map);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  const parsed = JSON.parse(built.body.json) as { instruction: string; current: { paragraphs: { text: string }[] } };
  const current = parsed.current.paragraphs[0]?.text ?? '';
  const restored = unmaskDeep(parsed, map) as { instruction: string; current: { paragraphs: { text: string }[] } };
  return {
    current, instruction: parsed.instruction,
    restoredCurrent: restored.current.paragraphs[0]?.text ?? '', restoredInstruction: restored.instruction,
  };
};

const FIELDS: readonly { label: string; sent: (setup: Setup, text: string) => { sent: string; restored: string } }[] = [
  {
    label: 'document answer',
    sent: (setup, text) => {
      const doc = docSentOf(setup, text);
      return { sent: doc.sent, restored: doc.restored };
    },
  },
  {
    label: 'revise field 1 (current paragraph)',
    sent: (setup, text) => {
      const rev = revSentOf(setup, text);
      return { sent: rev.current, restored: rev.restoredCurrent };
    },
  },
  {
    label: 'revise field 2 (instruction)',
    sent: (setup, text) => {
      const rev = revSentOf(setup, text);
      return { sent: rev.instruction, restored: rev.restoredInstruction };
    },
  },
];

// Round 4 follow-up: main's hiding for a registered common word, main's clear for an unrelated ALL-CAPS modal,
// "the said Board"/"That Board" as on main, and a long comma-grouped digit run on the real send path.
// Invented names and numbers only.
describe('round 4 follow-up: main behaviour on the send path', () => {
  // round 6 ruling: a hidden entry is always hidden, as on main
  type Case = { label: string; register: readonly string[]; text: string; expected: string };
  const cases: readonly Case[] = [
    { label: 'H4 Sales registered alone', register: ['Sales'], text: 'The witness and Sales were present.',
      expected: 'The witness and [[PARTY_1]] were present.' },
    { label: 'H4 West registered alone, of the village', register: ['West'], text: 'I met West of the village.',
      expected: 'I met [[PARTY_1]] of the village.' },
    { label: 'H4 West registered alone, West Delhi', register: ['West'], text: 'West Delhi signed the deed.',
      expected: '[[PARTY_1]] Delhi signed the deed.' },
    { label: 'accepted trade: lower-case modal will with registered Will', register: ['Will'],
      text: 'then will file the reply', expected: 'then will file the reply' },
    { label: 'M2 ALL-CAPS WILL with an unrelated register', register: ['Zorvan Quillfeather'],
      text: 'THE RESPONDENT WILL FILE A REPLY BY 1 MAY 2026.', expected: 'THE RESPONDENT WILL FILE A REPLY BY 1 MAY 2026.' },
    { label: 'M2 ALL-CAPS MAY with an unrelated register', register: ['Zorvan Quillfeather'],
      text: 'THE PARTIES MAY COMPLY.', expected: 'THE PARTIES MAY COMPLY.' },
    { label: 'M3 the said Board hides Board', register: ['Zorvan Quillfeather'],
      text: 'Dr Daniel Board signed it. The said Board resolved to sell.',
      expected: 'Dr [[PARTY_2]] signed it. The said [[PARTY_4]] resolved to sell.' },
    { label: 'M3 That Board meeting hides Board', register: ['Zorvan Quillfeather'],
      text: 'Dr Daniel Board signed it. That Board meeting was adjourned.',
      expected: 'Dr [[PARTY_2]] signed it. That [[PARTY_4]] meeting was adjourned.' },
  ];
  for (const entry of cases) {
    describe(entry.label, () => {
      const setup = setupFor(entry.register);
      for (const field of FIELDS) {
        it(`sends the exact expected text in the ${field.label}`, () => {
          const out = field.sent(setup, entry.text);
          expect(out.sent).toBe(entry.expected);
          expect(out.restored).toBe(entry.text);
        });
      }
    });
  }

  describe('M4 1600 comma-grouped digit runs', () => {
    const big = '1234,'.repeat(1600);
    const expected = [...Array<string>(145).fill('[[PARTY_2]]'), '[[PARTY_3]]'].join(',') + ',';
    const setup = setupFor(['Zorvan Quillfeather']);
    for (const field of FIELDS) {
      it(`hides every digit under 200ms in the ${field.label}`, () => {
        expect(big).toHaveLength(8000);
        const start = performance.now();
        const out = field.sent(setup, big);
        const ms = performance.now() - start;
        expect(ms, `${field.label} took ${String(ms)}ms`).toBeLessThan(200);
        expect(out.sent).toBe(expected);
        expect(out.sent.replace(/\[\[PARTY_\d+\]\]/gu, '')).not.toMatch(/\p{Nd}/u);
        expect(out.restored).toBe(big);
      });
    }
  });
});
