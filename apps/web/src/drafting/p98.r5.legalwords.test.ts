// Round 5: legal words from the fixed word lists before a phone number. Invented names and numbers only; every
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
const setupFor = (names: readonly string[], aliases: readonly string[] = []): Setup => {
  const parties = partiesOf(names, aliases);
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

const DUMMY = ['Zorvan Quillfeather'] as const;

// Round 5 ruling: a legal word from the fixed word lists ("Cri LJ", "Claim Nos.", "Execution Nos.") before a phone
// number stays readable while the number is hidden. A word the advocate registered or hid is still hidden there.
const PHONE = ['98765', '43210'].join('');
const withHidden = (setup: Setup, word: string): Setup => {
  const matter = setup.matterOf({});
  const parties = [...(matter['parties'] as Record<string, unknown>[]),
    { id: 'h1', role: 'petitioner', order: 99, name: word, aliases: [], description: '', hidden: true }];
  return {
    names: setup.names,
    base: buildMaskMapFromParties(parties as never),
    matterOf: (answers: DocAnswers) => ({ ...setup.matterOf(answers), parties }),
  };
};
const LEGAL = [
  { text: `Cri LJ ${PHONE} was filed in the registry.`, kept: ['Cri', 'LJ'] },
  { text: `Claim Nos. ${PHONE} was filed.`, kept: ['Claim'] },
  { text: `The Execution Nos. ${PHONE} was listed today.`, kept: ['Execution'] },
  { text: `REVISION Nos. ${PHONE} was filed.`, kept: ['REVISION'] },
] as const;
const wordIn = (text: string, word: string): boolean =>
  new RegExp(`(?<![\\p{L}\\p{M}])${word}(?![\\p{L}\\p{M}])`, 'u').test(text);

describe('a legal word before a phone number', () => {
  for (const one of LEGAL) {
    for (const field of FIELDS) {
      it(`${one.kept[0] === 'Cri' ? 'hides' : 'keeps'} ${one.kept.join(' ')} and hides the number (${field.label}): ${one.text}`, () => {
        // round 6 ruling: a hidden entry is always hidden, as on main
        const out = field.sent(setupFor(DUMMY), one.text);
        const kept = one.kept[0] !== 'Cri';
        for (const word of one.kept) expect(wordIn(out.sent, word)).toBe(kept);
        expect(out.sent).not.toContain(PHONE);
        expect(out.restored).toBe(one.text);
      });
      it(`hides a registered ${one.kept[0]} (${field.label}): ${one.text}`, () => {
        const out = field.sent(setupFor([one.kept[0]]), one.text);
        expect(wordIn(out.sent, one.kept[0])).toBe(false);
        expect(out.sent).not.toContain(PHONE);
        expect(out.restored).toBe(one.text);
      });
      if (one.kept[0] === 'Cri') continue;
      it(`hides ${one.kept[0]} when the advocate hid it (${field.label}): ${one.text}`, () => {
        const out = field.sent(withHidden(setupFor(DUMMY), one.kept[0]), one.text);
        expect(wordIn(out.sent, one.kept[0])).toBe(false);
        expect(out.sent).not.toContain(PHONE);
        expect(out.restored).toBe(one.text);
      });
    }
  }
});
