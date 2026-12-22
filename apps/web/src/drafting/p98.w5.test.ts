// p98-w5: a place word or court post word right before a name belongs to the name run, and the same words stay
// readable in ordinary prose. Every case is checked on the document answer path (withRequestHidden + buildOutgoing)
// and the revise_section path (withOutgoingHidden + buildOutgoing), current paragraph and instruction: the sent
// text is read from the outgoing JSON body and unmask restores the input exactly. Invented names only.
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
const revSentOf = (setup: Setup, text: string): {
  current: string; instruction: string; restoredCurrent: string; restoredInstruction: string;
} => {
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
    label: 'revise current paragraph',
    sent: (setup, text) => {
      const rev = revSentOf(setup, text);
      return { sent: rev.current, restored: rev.restoredCurrent };
    },
  },
  {
    label: 'revise instruction',
    sent: (setup, text) => {
      const rev = revSentOf(setup, text);
      return { sent: rev.instruction, restored: rev.restoredInstruction };
    },
  },
];

describe('(1) a place word before a name stays part of the name after a forum', () => {
  for (const field of FIELDS) {
    it(`hides Agra in the name Agra Quillon in the ${field.label}`, () => {
      const setup = setupFor(['Agra Quillon']);
      const text = 'Before the District Court Agra Quillon deposed.';
      const out = field.sent(setup, text);
      expect(out.sent).toMatch(/^Before the District Court \[\[PARTY_\d+\]\] deposed\.$/u);
      expect(out.sent).not.toMatch(/Agra|Quillon/u);
      expect(out.restored).toBe(text);
    });

    it(`keeps Agra readable before a plain word in the ${field.label}`, () => {
      const setup = setupFor(['Agra Quillon']);
      const text = 'Before the District Court Agra heard it.';
      const out = field.sent(setup, text);
      expect(out.sent).toBe(text);
      expect(out.restored).toBe(text);
    });
  }
});

describe('(2) a court post word directly before an unknown name belongs to the name run', () => {
  // No party named Nazir, Sadar or Quillon is registered; one unrelated party keeps the send accepted.
  const setup = setupFor(['Zorvan Quillfeather']);
  for (const field of FIELDS) {
    it(`hides Nazir Quillon whole in the ${field.label}`, () => {
      const text = 'The High Court Nazir Quillon signed.';
      const out = field.sent(setup, text);
      expect(out.sent).toMatch(/^The High Court \[\[PARTY_\d+\]\] signed\.$/u);
      expect(out.sent).not.toMatch(/Nazir|Quillon/u);
      expect(out.restored).toBe(text);
    });

    it(`hides Sadar Quillon whole in the ${field.label}`, () => {
      const text = 'District Court Sadar Quillon signed.';
      const out = field.sent(setup, text);
      expect(out.sent).toMatch(/^District Court \[\[PARTY_\d+\]\] signed\.$/u);
      expect(out.sent).not.toMatch(/Sadar|Quillon/u);
      expect(out.restored).toBe(text);
    });

    it(`hides a lone court post word after a forum in the ${field.label}`, () => {
      const text = 'The High Court Nazir signed the order.';
      const out = field.sent(setup, text);
      expect(out.sent).toMatch(/^The High Court \[\[PARTY_\d+\]\] signed the order\.$/u);
      expect(out.sent).not.toMatch(/Nazir/u);
      expect(out.restored).toBe(text);
    });

    // p98.w2.test.ts already asserts this sentence readable: a court post word in ordinary prose stays clear.
    it(`keeps a court post word in ordinary prose in the ${field.label}`, () => {
      const text = 'The Nazir reported.';
      const out = field.sent(setup, text);
      expect(out.sent).toBe(text);
      expect(out.restored).toBe(text);
    });
  }
});
