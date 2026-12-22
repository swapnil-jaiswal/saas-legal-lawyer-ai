// Round 6: an online report name in a citation. Only the fixed list of report names stays readable there; a word the
// advocate hid, or a registered party's name, is hidden even when it is part of that name. Invented names only; every
// check reads the outgoing JSON body the relay receives and the restored text.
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
const partiesOf = (names: readonly string[], aliases: readonly string[] = []) =>
  names.map((name, index) => ({
    id: `p${String(index + 1)}`, role: 'petitioner' as const, order: index + 1, name,
    aliases: index === 0 ? [...aliases] : [] as string[], description: '',
  }));

interface Setup {
  names: readonly string[];
  base: MaskMap;
  matterOf: (answers: DocAnswers) => Record<string, unknown>;
}
const setupFor = (names: readonly string[], aliases: readonly string[] = [], hidden: readonly string[] = []): Setup => {
  const parties = [...partiesOf(names, aliases), ...hidden.map((word, index) => ({
    id: `h${String(index + 1)}`, role: 'other_person' as const, order: 100 + index, name: word, aliases: [] as string[],
    description: '', hidden: true as const,
  }))];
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

const TEXT = 'See 2025 SCC OnLine Board 12.';

describe('an online report name in a citation', () => {
  for (const { label: field, sent: sentOf } of FIELDS) {
    it(`keeps SCC OnLine readable and hides the word the advocate hid (${field})`, () => {
      for (const hidden of ['Board', 'BOARD', 'board']) {
        const { sent, restored } = sentOf(setupFor(['Zorvan Quillfeather'], [], [hidden]), TEXT);
        expect(sent).toContain('SCC OnLine [[PARTY_');
        expect(sent).not.toMatch(/board/iu);
        expect(restored.toLowerCase()).toBe(TEXT.toLowerCase());
      }
    });
    it(`hides SCC and OnLine when the advocate hid them (${field})`, () => {
      for (const hidden of [['SCC'], ['OnLine'], ['Online'], ['SCC OnLine'], ['SCC', 'OnLine']]) {
        const { sent, restored } = sentOf(setupFor(['Zorvan Quillfeather'], [], hidden), TEXT);
        for (const word of hidden.flatMap((one) => one.split(' '))) expect(sent.toLowerCase()).not.toContain(word.toLowerCase());
        expect(restored.toLowerCase()).toBe(TEXT.toLowerCase());
      }
    });
    it(`hides a registered party named Online or SCC inside the citation (${field})`, () => {
      for (const name of ['Online', 'SCC']) {
        const { sent, restored } = sentOf(setupFor([name]), TEXT);
        expect(sent.toLowerCase()).not.toContain(name.toLowerCase());
        // A party token restores in the register's own spelling, as on main ("SCC Online" for the party Online).
        expect(restored.toLowerCase()).toBe(TEXT.toLowerCase());
      }
    });
    it(`keeps only listed report names readable: a made-up report word is not kept (${field})`, () => {
      const text = 'See 2025 Zorvan OnLine Board 12.';
      const { sent } = sentOf(setupFor(['Zorvan Quillfeather'], [], ['Board']), text);
      expect(sent).not.toMatch(/board/iu);
      expect(sent).not.toContain('Zorvan');
    });
  }
});
