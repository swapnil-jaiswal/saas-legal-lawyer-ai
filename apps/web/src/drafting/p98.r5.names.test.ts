// Round 5 probes: four words after a title, a stop after Advocate ends the phrase, a forum or role word needs
// support for a lower-case name, the role stop and the alias token. Invented names only; every check reads the
// outgoing JSON body the relay receives and the restored text.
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

interface Case {
  id: string;
  register: readonly string[];
  aliases?: readonly string[];
  input: string;
  expected: string;
  restored: string;
}
const CASES: readonly Case[] = [
  // A: four words after a title and a stop after Advocate: main sends, head at 8005676e refused.
  {
    id: 'A: Advocate. IT WAS ARGUED BY IMRAN KHAN',
    register: ['Imran Khan'],
    input: 'Notice was served on Imran Khan, Advocate. IT WAS ARGUED BY IMRAN KHAN ON 5 MAY 2026.',
    expected: 'Notice was served on [[PARTY_1]], Advocate. IT WAS ARGUED BY [[PARTY_2]] ON 5 MAY 2026.',
    restored: 'Notice was served on Imran Khan, Advocate. IT WAS ARGUED BY IMRAN KHAN ON 5 MAY 2026.',
  },
  // B: a lower-case word after a capitalised forum needs support; nothing is hidden, exactly as main.
  {
    id: 'B1: The High Court stayed the order.',
    register: DUMMY,
    input: 'The High Court stayed the order.',
    expected: 'The High Court stayed the order.',
    restored: 'The High Court stayed the order.',
  },
  {
    id: 'B2: The Supreme Court upheld the decree.',
    register: DUMMY,
    input: 'The Supreme Court upheld the decree.',
    expected: 'The Supreme Court upheld the decree.',
    restored: 'The Supreme Court upheld the decree.',
  },
  {
    id: 'B3: THE BOARD MET.',
    register: DUMMY,
    input: 'THE BOARD MET.',
    expected: 'THE BOARD MET.',
    restored: 'THE BOARD MET.',
  },
  {
    id: 'B4: The Kerala State Electricity Board disconnected supply without notice.',
    register: DUMMY,
    input: 'The Kerala State Electricity Board disconnected supply without notice.',
    expected: 'The Kerala State Electricity Board disconnected supply without notice.',
    restored: 'The Kerala State Electricity Board disconnected supply without notice.',
  },
  {
    id: 'B4b: a registered board masks as main masks it, the rest stays clear',
    register: ['Rose Mathew', 'Kerala State Electricity Board'],
    input: 'The Kerala State Electricity Board disconnected supply without notice.',
    expected: 'The [[PARTY_2]] disconnected supply without notice.',
    restored: 'The Kerala State Electricity Board disconnected supply without notice.',
  },
  // C1: a role word takes no abbreviation stop; Her is no name.
  {
    id: 'C1: a manager. Her services',
    register: DUMMY,
    input: 'She was employed by Eastern Logistics as a manager. Her services were terminated without inquiry.',
    expected: 'She was employed by [[PARTY_2]] as a manager. Her services were terminated without inquiry.',
    restored: 'She was employed by Eastern Logistics as a manager. Her services were terminated without inquiry.',
  },
  // C2: party Will with alias Wilfred Kerr: the alias restores as the party spelling and WILL keeps its capitals.
  {
    id: 'C2: alias Wilfred Kerr and WILL',
    register: ['Will'],
    aliases: ['Wilfred Kerr'],
    input: 'The plaintiff Wilfred Kerr filed the suit. WILL signed the plaint.',
    expected: 'The plaintiff [[PARTY_1]] filed the suit. [[PARTY_2]] signed the plaint.',
    restored: 'The plaintiff Will filed the suit. WILL signed the plaint.',
  },
];

for (const c of CASES) {
  describe(c.id, () => {
    const setup = setupFor(c.register, c.aliases);
    for (const field of FIELDS) {
      it(`sends and restores in the ${field.label}`, () => {
        const out = field.sent(setup, c.input);
        expect(out.sent).toBe(c.expected);
        expect(out.restored).toBe(c.restored);
      });
    }
  });
}

describe('C1 keeps Her clear', () => {
  const setup = setupFor(DUMMY);
  for (const field of FIELDS) {
    it(`keeps Her readable in the ${field.label}`, () => {
      const out = field.sent(setup,
        'She was employed by Eastern Logistics as a manager. Her services were terminated without inquiry.');
      expect(out.sent).toContain('Her services were terminated without inquiry.');
    });
  }
});
