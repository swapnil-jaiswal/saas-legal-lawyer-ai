// Round 4 probes: titled paper words, no peeling of personal names, verbs after forums and a bounded title look-back.
// Invented names only; every check reads the outgoing JSON body the relay receives and the restored text equals input.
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

// A dummy registered party keeps the register map non-empty; it does not appear in any input below.
const NO_INPUT_NAME_REGISTERED = ['Zorvan Quillfeather'] as const;

interface Case {
  id: string;
  input: string;
  expected: string;
  register?: readonly string[];
}

const expectCase = (c: Case): void => {
  const setup = setupFor(c.register ?? NO_INPUT_NAME_REGISTERED);
  for (const field of FIELDS) {
    it(`${c.id}: exact output in the ${field.label}`, () => {
      const out = field.sent(setup, c.input);
      expect(out.sent).toBe(c.expected);
      expect(out.restored).toBe(c.input);
    });
  }
};

// H1: a titled person whose only name is a word added to the paper list in this PR is hidden, as on main.
const H1: readonly Case[] = [
  { id: 'H1.1 Mr Nazir repeated', input: 'Mr Nazir is the tenant. Mr Nazir paid rent.',
    expected: 'Mr [[PARTY_2]] is the tenant. Mr [[PARTY_2]] paid rent.' },
  { id: 'H1.2 Smt. Sadar', input: 'Smt. Sadar sold the plot.', expected: 'Smt. [[PARTY_2]] sold the plot.' },
  { id: 'H1.3 Mr Nazir and NAZIR', input: 'Mr Nazir appeared. Did NAZIR sign the affidavit?',
    expected: 'Mr [[PARTY_2]] appeared. Did [[PARTY_3]] sign the affidavit?' },
  { id: 'H1.4 Mr Nazir May and bare Nazir', input: 'Mr Nazir May appeared. Nazir signed the affidavit.',
    expected: 'Mr [[PARTY_2]] May appeared. [[PARTY_2]] signed the affidavit.' },
  { id: 'H1.5 Judge Board Nazir Family Court', input: 'Judge Board Nazir Family Court heard it. Nazir signed.',
    expected: 'Judge [[PARTY_2]] Court heard it. [[PARTY_3]] signed.' },
  { id: 'H1.6 Dr Registry', input: 'Dr Registry signed.', expected: 'Dr [[PARTY_2]] signed.' },
  { id: 'H1.7 Justice Mediator', input: 'Justice Mediator heard it.', expected: 'Justice [[PARTY_2]] heard it.' },
  { id: 'H1.8 Shri Bailiff', input: 'Shri Bailiff signed.', expected: 'Shri [[PARTY_2]] signed.' },
  { id: 'H1.9 Adv. Receiver', input: 'Adv. Receiver appeared.', expected: 'Adv. [[PARTY_2]] appeared.' },
  { id: 'H1.10 Late Saket', input: 'Late Saket owned it.', expected: 'Late [[PARTY_2]] owned it.' },
  { id: 'H1.11 Mrs Awarded', input: 'Mrs Awarded signed.', expected: 'Mrs [[PARTY_2]] signed.' },
  { id: 'H1.12 Shri Quashed', input: 'Shri Quashed signed.', expected: 'Shri [[PARTY_2]] signed.' },
];
for (const c of H1) describe(`H1 ${c.id}`, () => expectCase(c));

// H2: a whole personal name stays hidden; one known word is never peeled off a two or three word name.
const H2: readonly Case[] = [
  { id: 'H2.1 Mohd Nazir, son of Imran Khan', input: 'Mohd Nazir, son of Imran Khan, is the tenant.',
    expected: '[[PARTY_2]], son of [[PARTY_3]], is the tenant.' },
  { id: 'H2.2 Imran Nazir and Salma Nazir', input: 'Imran Nazir and Salma Nazir are heirs.',
    expected: '[[PARTY_2]] and [[PARTY_3]] are heirs.' },
  { id: 'H2.3 Kelvar Board', input: 'Kelvar Board signed the affidavit.',
    expected: '[[PARTY_2]] signed the affidavit.' },
  { id: 'H2.4 Rose Nazir after the Family Court', input: 'At the Family Court, Rose Nazir signed the affidavit.',
    expected: 'At the Family Court, [[PARTY_2]] signed the affidavit.' },
  { id: 'H2.5 Sales Nazir', input: 'Sales Nazir signed the affidavit.',
    expected: '[[PARTY_2]] signed the affidavit.' },
  { id: 'H2.6 Let Nazir with a registered Nazir Khan', input: 'Let Nazir sign it.', expected: '[[PARTY_2]] sign it.',
    register: ['Nazir Khan'] },
];
for (const c of H2) describe(`H2 ${c.id}`, () => expectCase(c));

// M1: an ordinary lower-case verb after a forum or a role stays exactly as typed, as on main.
const M1: readonly Case[] = [
  { id: 'M1.1 remanded', input: 'The High Court remanded the matter.', expected: 'The High Court remanded the matter.' },
  { id: 'M1.2 wrongly', input: 'The Tribunal wrongly held that', expected: 'The Tribunal wrongly held that' },
  { id: 'M1.3 decreed', input: 'The Civil Court decreed the suit.', expected: 'The Civil Court decreed the suit.' },
  { id: 'M1.4 approved', input: 'The Board approved it.', expected: 'The Board approved it.' },
  { id: 'M1.5 refused', input: 'The partner refused.', expected: 'The partner refused.' },
];
for (const c of M1) describe(`M1 ${c.id}`, () => expectCase(c));

// R4 follow-up: whole name runs of list words, three-word names, no refusals, verbs and relations readable.
const R4: readonly Case[] = [
  // Item 1: an untitled run of list words is a personal name and hides whole, as on main.
  { id: 'R4.1a untitled two-word name', input: 'Nazir Sadar signed the affidavit.',
    expected: '[[PARTY_2]] signed the affidavit.' },
  { id: 'R4.1b witness saw the name', input: 'The witness saw Nazir Sadar sign the affidavit.',
    expected: 'The witness saw [[PARTY_2]] sign the affidavit.' },
  { id: 'R4.1c capitals name', input: 'Did NAZIR SADAR sign it?',
    expected: 'Did [[PARTY_2]] sign it?' },
  { id: 'R4.1d repeated name', input: 'Nazir Sadar is the tenant and Nazir Sadar paid rent.',
    expected: '[[PARTY_2]] is the tenant and [[PARTY_2]] paid rent.' },
  { id: 'R4.1e name after the court', input: 'At the Family Court, Nazir Sadar signed the affidavit.',
    expected: 'At the Family Court, [[PARTY_2]] signed the affidavit.' },
  { id: 'R4.1f single-word register hides the whole run', input: 'Nazir Sadar signed the affidavit.',
    expected: '[[PARTY_2]] signed the affidavit.', register: ['Nazir'] },
  // Item 2: part of a name run is never left clear.
  { id: 'R4.2 Let two-word name sign it', input: 'Let Nazir Sadar sign it.',
    expected: '[[PARTY_2]] sign it.' },
  // Item 3: three-word names hide whole; the last words are never peeled off.
  { id: 'R4.3a Kelvar Nazir Nazir', input: 'Kelvar Nazir Nazir signed the affidavit.',
    expected: '[[PARTY_2]] signed the affidavit.' },
  { id: 'R4.3b Kelvar Sadar Kumar', input: 'Kelvar Sadar Kumar signed the affidavit.',
    expected: '[[PARTY_2]] signed the affidavit.' },
  // Item 4: no refusal where main sends; the whole run is hidden before the guard looks.
  { id: 'R4.4a summoned Kelvar Sadar Kumar', input: 'The Tribunal summoned Kelvar Sadar Kumar and Kelvar Sadar Kumar appeared.',
    expected: 'The Tribunal summoned [[PARTY_2]] and [[PARTY_2]] appeared.' },
  { id: 'R4.4b same with Sadar registered', input: 'The Tribunal summoned Kelvar Sadar Kumar and Kelvar Sadar Kumar appeared.',
    expected: 'The Tribunal summoned [[PARTY_2]] and [[PARTY_2]] appeared.', register: ['Sadar'] },
  { id: 'R4.4c same with Sadar Khan registered', input: 'The Tribunal summoned Kelvar Sadar Kumar and Kelvar Sadar Kumar appeared.',
    expected: 'The Tribunal summoned [[PARTY_2]] and [[PARTY_2]] appeared.', register: ['Sadar Khan'] },
  // Item 5: lower-case verbs and relation words after a name stay readable, as on main.
  { id: 'R4.5a summoned stays readable', input: 'The Tribunal summoned Nazir Nazir and Nazir Nazir appeared.',
    expected: 'The Tribunal summoned [[PARTY_2]] and [[PARTY_2]] appeared.' },
  { id: 'R4.5b resides stays readable', input: 'According to the affidavit, Nazir Board resides at the address given.',
    expected: 'According to the affidavit, [[PARTY_2]] resides at the address given.' },
  { id: 'R4.5c son stays readable', input: 'Imran Receiver, son of Imran Khan, is the tenant.',
    expected: '[[PARTY_2]], son of [[PARTY_3]], is the tenant.' },
  { id: 'R4.5d Tribunal stays readable', input: 'Tribunal Nazir signed.',
    expected: 'Tribunal [[PARTY_2]] signed.' },
];
for (const c of R4) describe(`R4 ${c.id}`, () => expectCase(c));

describe('M5: a bounded title look-back keeps a 10,000-character text fast and unchanged', () => {
  const setup = setupFor(NO_INPUT_NAME_REGISTERED);
  const repeated = 'The petitioner Zorvan Quillfeather and Mr Kelvar Nazir filed the reply before the court. ';
  const text = repeated.repeat(Math.ceil(10000 / repeated.length)).slice(0, 10000);
  const maskedSentence = 'The petitioner [[PARTY_1]] and Mr [[PARTY_2]] filed the reply before the court. ';
  const expected = `${maskedSentence.repeat(112)}The petitioner [[PARTY_3]]`;
  for (const field of FIELDS) {
    it(`runs under 300 ms with the same output in the ${field.label}`, () => {
      const started = performance.now();
      const out = field.sent(setup, text);
      const elapsed = performance.now() - started;
      expect(out.sent).toBe(expected);
      expect(out.restored).toBe(text);
      expect(elapsed).toBeLessThan(300);
    });
  }
});
