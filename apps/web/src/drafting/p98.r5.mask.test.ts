// Round 5 probes: a name run ends at a line break, a list of many different numbers and a long comma-grouped run go
// through the send path without one large regex or a refusal. Invented names and numbers only; every check reads the
// outgoing JSON body the relay receives and the restored text equals the input exactly.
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

describe('A1 a name run ends at a line break and the text is never refused', () => {
  const setup = setupFor(['Anil Nagar']);
  const text = 'Anil Nagar\nKelvar Nagar\nAnil Nagar left.';
  const expected = '[[PARTY_1]]\n[[PARTY_2]]\n[[PARTY_1]] left.';
  for (const field of FIELDS) {
    it(`sends and restores exactly in the ${field.label}`, () => {
      const out = field.sent(setup, text);
      expect(out.sent).toBe(expected);
      expect(out.restored).toBe(text);
    });
  }
});

describe('A2 two names on two lines restore the line break exactly', () => {
  const setup = setupFor(['Zorvan Quillfeather']);
  const text = 'Legal heirs:\nSunita Gautam\nImran Khan\nAll are adults.';
  const expected = 'Legal heirs:\n[[PARTY_2]]\n[[PARTY_3]]\nAll are adults.';
  for (const field of FIELDS) {
    it(`sends and restores exactly in the ${field.label}`, () => {
      const out = field.sent(setup, text);
      expect(out.sent).toBe(expected);
      expect(out.restored).toBe(text);
    });
  }
});

describe('A3 King is hidden and the lines stay apart', () => {
  const setup = setupFor(['Zorvan Quillfeather']);
  const text = 'Sunita King\nImran Gautam\nSunita King is the tenant.';
  const expected = '[[PARTY_2]]\n[[PARTY_3]]\n[[PARTY_2]] is the tenant.';
  for (const field of FIELDS) {
    it(`hides King and restores exactly in the ${field.label}`, () => {
      const out = field.sent(setup, text);
      expect(out.sent).toBe(expected);
      expect(out.sent).not.toContain('King');
      expect(out.restored).toBe(text);
    });
  }
});

describe('B1 1,600 different 9-digit numbers stay quick and are all hidden', () => {
  const setup = setupFor(['Zorvan Quillfeather']);
  const text = 'Ref ' + Array.from({ length: 1600 }, (_, index) => String(100000001 + index)).join(', ') + '.';
  const expected = 'Ref ' + Array.from({ length: 1600 }, (_, index) => `[[PARTY_${String(index + 2)}]]`).join(', ') + '.';
  for (const field of FIELDS) {
    it(`sends every number hidden under 300ms in the ${field.label}`, () => {
      const start = performance.now();
      const out = field.sent(setup, text);
      const ms = performance.now() - start;
      expect(ms, `${field.label} took ${String(ms)}ms`).toBeLessThan(300);
      expect(out.sent).toBe(expected);
      expect(out.sent.replace(/\[\[PARTY_\d+\]\]/gu, '')).not.toMatch(/\p{Nd}/u);
      expect(out.restored).toBe(text);
    }, 20_000);
  }
});

describe('B2 "1234," repeated 1,400 times sends with every digit run hidden', () => {
  const setup = setupFor(['Zorvan Quillfeather']);
  const text = '1234,'.repeat(1400);
  const expected = [...Array<string>(127).fill('[[PARTY_2]]'), '[[PARTY_3]]'].join(',') + ',';
  for (const field of FIELDS) {
    it(`sends under 300ms with every digit hidden in the ${field.label}`, () => {
      const start = performance.now();
      const out = field.sent(setup, text);
      const ms = performance.now() - start;
      expect(ms, `${field.label} took ${String(ms)}ms`).toBeLessThan(300);
      expect(out.sent).toBe(expected);
      expect(out.sent.replace(/\[\[PARTY_\d+\]\]/gu, '')).not.toMatch(/\p{Nd}/u);
      expect(out.restored).toBe(text);
    }, 20_000);
  }
});
