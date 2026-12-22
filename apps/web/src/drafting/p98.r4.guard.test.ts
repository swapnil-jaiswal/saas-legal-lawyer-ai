// Round 4 guard: inputs that main (0069020c) hides and head (ef630e71) must keep hidden. Expected output in all three
// fields is main's recorded output. M1 verbs (remanded, held, decreed, approved, refused) stay exactly as typed. M2:
// "THE PARTIES MAY COMPLY." with May or Will registered keeps COMPLY readable, and "Dated 1 MAY 2026." keeps MAY.
// Invented names only; no input names a real person, case or citation.
import { describe, expect, it } from 'vitest';
import { definitionFor } from '@arzi/core/buildDocument';
import { docAnswerLines } from '@arzi/core/docAnswers';
import type { DocAnswers } from '@arzi/core/docAnswers';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import type { MaskMap } from '@arzi/core/masking';
import { emptyMatter } from '@arzi/core/matterOps';
import { withOutgoingHidden, withRequestHidden } from './docAnswerNames';
import { buildOutgoing } from './outgoing';

const DOC = 'substitution_application' as const;
const def = definitionFor(DOC);
if (def === null) throw new Error('substitution_application definition is missing');

const DUMMY = ['Zorvan Quillfeather'] as const;
const answersOf = (text: string): DocAnswers => ({ legal_representatives: text });
const partiesOf = (names: readonly string[]) =>
  names.map((name, index) => ({
    id: `p${String(index + 1)}`, role: 'petitioner' as const, order: index + 1, name, aliases: [] as string[],
    description: '',
  }));

interface Setup {
  base: MaskMap;
  matterOf: (answers: DocAnswers) => Record<string, unknown>;
}
const setupFor = (names: readonly string[]): Setup => {
  const parties = partiesOf(names.length === 0 ? DUMMY : names);
  return {
    base: buildMaskMapFromParties(parties),
    matterOf: (answers: DocAnswers) => ({
      kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
      stay: { sought: false, interimRelief: '' }, parties, facts: [], chronology: [], annexures: [],
      interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
      docAnswers: answers,
    }),
  };
};

const docSentOf = (setup: Setup, text: string): string => {
  const request = {
    task: 'draft_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', docType: DOC,
    matter: { answers: docAnswerLines(def, answersOf(text)) }, context: [], authorities: [],
  };
  const matter = setup.matterOf(answersOf(text));
  const map = withRequestHidden(setup.base, def, matter as never, request);
  const built = buildOutgoing('model', request as never, map);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  const parsed = JSON.parse(built.body.json) as { matter: { answers: { answer: string }[] } };
  return parsed.matter.answers.map((entry) => entry.answer).join('\n');
};
const revSentOf = (setup: Setup, text: string): { current: string; instruction: string } => {
  const request = {
    task: 'revise_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', docType: DOC,
    matter: {}, context: [], authorities: [],
    current: { sectionId: 'facts', paragraphs: [{ id: 'p1', text, factIds: [], basis: null }] },
    instruction: text,
  };
  const map = withOutgoingHidden(setup.base, null, emptyMatter(), text, request);
  const built = buildOutgoing('model', request as never, map);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  const parsed = JSON.parse(built.body.json) as { instruction: string; current: { paragraphs: { text: string }[] } };
  return { current: parsed.current.paragraphs[0]?.text ?? '', instruction: parsed.instruction };
};

interface Row { kind: string; register: string[]; text: string; out: string[] }
const ROWS: Row[] = [
  {
    "kind": "H1",
    "register": [],
    "text": "Mr Nazir is the tenant. Mr Nazir paid rent.",
    "out": [
      "Mr [[PARTY_2]] is the tenant. Mr [[PARTY_2]] paid rent.",
      "Mr [[PARTY_2]] is the tenant. Mr [[PARTY_2]] paid rent.",
      "Mr [[PARTY_2]] is the tenant. Mr [[PARTY_2]] paid rent."
    ]
  },
  {
    "kind": "H1",
    "register": [],
    "text": "Smt. Sadar sold the plot.",
    "out": [
      "Smt. [[PARTY_2]] sold the plot.",
      "Smt. [[PARTY_2]] sold the plot.",
      "Smt. [[PARTY_2]] sold the plot."
    ]
  },
  {
    "kind": "H1",
    "register": [],
    "text": "Mr Nazir appeared. Did NAZIR sign the affidavit?",
    "out": [
      "Mr [[PARTY_2]] appeared. Did [[PARTY_3]] sign the affidavit?",
      "Mr [[PARTY_2]] appeared. Did [[PARTY_3]] sign the affidavit?",
      "Mr [[PARTY_2]] appeared. Did [[PARTY_3]] sign the affidavit?"
    ]
  },
  {
    "kind": "H1",
    "register": [],
    "text": "Mr Nazir May appeared. Nazir signed the affidavit.",
    "out": [
      "Mr [[PARTY_2]] May appeared. [[PARTY_2]] signed the affidavit.",
      "Mr [[PARTY_2]] May appeared. [[PARTY_2]] signed the affidavit.",
      "Mr [[PARTY_2]] May appeared. [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "H1",
    "register": [],
    "text": "Judge Board Nazir Family Court heard it. Nazir signed.",
    "out": [
      "Judge [[PARTY_2]] Court heard it. [[PARTY_3]] signed.",
      "Judge [[PARTY_2]] Court heard it. [[PARTY_3]] signed.",
      "Judge [[PARTY_2]] Court heard it. [[PARTY_3]] signed."
    ]
  },
  {
    "kind": "H1",
    "register": [],
    "text": "Dr Registry signed.",
    "out": [
      "Dr [[PARTY_2]] signed.",
      "Dr [[PARTY_2]] signed.",
      "Dr [[PARTY_2]] signed."
    ]
  },
  {
    "kind": "H1",
    "register": [],
    "text": "Justice Mediator heard it.",
    "out": [
      "Justice [[PARTY_2]] heard it.",
      "Justice [[PARTY_2]] heard it.",
      "Justice [[PARTY_2]] heard it."
    ]
  },
  {
    "kind": "H1",
    "register": [],
    "text": "Shri Bailiff signed.",
    "out": [
      "Shri [[PARTY_2]] signed.",
      "Shri [[PARTY_2]] signed.",
      "Shri [[PARTY_2]] signed."
    ]
  },
  {
    "kind": "H1",
    "register": [],
    "text": "Adv. Receiver appeared.",
    "out": [
      "Adv. [[PARTY_2]] appeared.",
      "Adv. [[PARTY_2]] appeared.",
      "Adv. [[PARTY_2]] appeared."
    ]
  },
  {
    "kind": "H1",
    "register": [],
    "text": "Late Saket owned it.",
    "out": [
      "Late [[PARTY_2]] owned it.",
      "Late [[PARTY_2]] owned it.",
      "Late [[PARTY_2]] owned it."
    ]
  },
  {
    "kind": "H1",
    "register": [],
    "text": "Mrs Awarded signed.",
    "out": [
      "Mrs [[PARTY_2]] signed.",
      "Mrs [[PARTY_2]] signed.",
      "Mrs [[PARTY_2]] signed."
    ]
  },
  {
    "kind": "H1",
    "register": [],
    "text": "Shri Quashed signed.",
    "out": [
      "Shri [[PARTY_2]] signed.",
      "Shri [[PARTY_2]] signed.",
      "Shri [[PARTY_2]] signed."
    ]
  },
  {
    "kind": "H2",
    "register": [],
    "text": "Mohd Nazir, son of Imran Khan, is the tenant.",
    "out": [
      "[[PARTY_2]], son of [[PARTY_3]], is the tenant.",
      "[[PARTY_2]], son of [[PARTY_3]], is the tenant.",
      "[[PARTY_2]], son of [[PARTY_3]], is the tenant."
    ]
  },
  {
    "kind": "H2",
    "register": [],
    "text": "Imran Nazir and Salma Nazir are heirs.",
    "out": [
      "[[PARTY_2]] and [[PARTY_3]] are heirs.",
      "[[PARTY_2]] and [[PARTY_3]] are heirs.",
      "[[PARTY_2]] and [[PARTY_3]] are heirs."
    ]
  },
  {
    "kind": "H2",
    "register": [],
    "text": "Kelvar Board signed the affidavit.",
    "out": [
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "H2",
    "register": [],
    "text": "At the Family Court, Rose Nazir signed the affidavit.",
    "out": [
      "At the Family Court, [[PARTY_2]] signed the affidavit.",
      "At the Family Court, [[PARTY_2]] signed the affidavit.",
      "At the Family Court, [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "H2",
    "register": [],
    "text": "Sales Nazir signed the affidavit.",
    "out": [
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "H2",
    "register": [
      "Nazir Khan"
    ],
    "text": "Let Nazir sign it.",
    "out": [
      "[[PARTY_2]] sign it.",
      "[[PARTY_2]] sign it.",
      "[[PARTY_2]] sign it."
    ]
  },
  {
    "kind": "M1",
    "register": [],
    "text": "The High Court remanded the matter.",
    "out": [
      "The High Court remanded the matter.",
      "The High Court remanded the matter.",
      "The High Court remanded the matter."
    ]
  },
  {
    "kind": "M1",
    "register": [],
    "text": "The Tribunal wrongly held that",
    "out": [
      "The Tribunal wrongly held that",
      "The Tribunal wrongly held that",
      "The Tribunal wrongly held that"
    ]
  },
  {
    "kind": "M1",
    "register": [],
    "text": "The Civil Court decreed the suit.",
    "out": [
      "The Civil Court decreed the suit.",
      "The Civil Court decreed the suit.",
      "The Civil Court decreed the suit."
    ]
  },
  {
    "kind": "M1",
    "register": [],
    "text": "The Board approved it.",
    "out": [
      "The Board approved it.",
      "The Board approved it.",
      "The Board approved it."
    ]
  },
  {
    "kind": "M1",
    "register": [],
    "text": "The partner refused.",
    "out": [
      "The partner refused.",
      "The partner refused.",
      "The partner refused."
    ]
  },
  {
    "kind": "M2",
    "register": [
      "May"
    ],
    "text": "THE PARTIES MAY COMPLY.",
    "out": [
      "THE PARTIES [[PARTY_1]] COMPLY.",
      "THE PARTIES [[PARTY_1]] COMPLY.",
      "THE PARTIES [[PARTY_1]] COMPLY."
    ]
  },
  {
    "kind": "M2",
    "register": [
      "Will"
    ],
    "text": "THE PARTIES MAY COMPLY.",
    "out": [
      "THE PARTIES MAY COMPLY.",
      "THE PARTIES MAY COMPLY.",
      "THE PARTIES MAY COMPLY."
    ]
  },
  {
    "kind": "M2",
    "register": [],
    "text": "Dated 1 MAY 2026.",
    "out": [
      "Dated 1 MAY 2026.",
      "Dated 1 MAY 2026.",
      "Dated 1 MAY 2026."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Mr Nazir signed the affidavit.",
    "out": [
      "Mr [[PARTY_2]] signed the affidavit.",
      "Mr [[PARTY_2]] signed the affidavit.",
      "Mr [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Mrs Sadar signed the affidavit.",
    "out": [
      "Mrs [[PARTY_2]] signed the affidavit.",
      "Mrs [[PARTY_2]] signed the affidavit.",
      "Mrs [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Ms Saket signed the affidavit.",
    "out": [
      "Ms [[PARTY_2]] signed the affidavit.",
      "Ms [[PARTY_2]] signed the affidavit.",
      "Ms [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Smt. Registry signed the affidavit.",
    "out": [
      "Smt. [[PARTY_2]] signed the affidavit.",
      "Smt. [[PARTY_2]] signed the affidavit.",
      "Smt. [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Shri Mediator signed the affidavit.",
    "out": [
      "Shri [[PARTY_2]] signed the affidavit.",
      "Shri [[PARTY_2]] signed the affidavit.",
      "Shri [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Dr Bailiff signed the affidavit.",
    "out": [
      "Dr [[PARTY_2]] signed the affidavit.",
      "Dr [[PARTY_2]] signed the affidavit.",
      "Dr [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Judge Receiver signed the affidavit.",
    "out": [
      "Judge [[PARTY_2]] signed the affidavit.",
      "Judge [[PARTY_2]] signed the affidavit.",
      "Judge [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Justice Awarded signed the affidavit.",
    "out": [
      "Justice [[PARTY_2]] signed the affidavit.",
      "Justice [[PARTY_2]] signed the affidavit.",
      "Justice [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Adv. Quashed signed the affidavit.",
    "out": [
      "Adv. [[PARTY_2]] signed the affidavit.",
      "Adv. [[PARTY_2]] signed the affidavit.",
      "Adv. [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Late Ratified signed the affidavit.",
    "out": [
      "Late [[PARTY_2]] signed the affidavit.",
      "Late [[PARTY_2]] signed the affidavit.",
      "Late [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Mr Sat signed the affidavit.",
    "out": [
      "Mr [[PARTY_2]] signed the affidavit.",
      "Mr [[PARTY_2]] signed the affidavit.",
      "Mr [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Mrs Rose signed the affidavit.",
    "out": [
      "Mrs [[PARTY_2]] signed the affidavit.",
      "Mrs [[PARTY_2]] signed the affidavit.",
      "Mrs [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Ms Will signed the affidavit.",
    "out": [
      "Ms [[PARTY_2]] signed the affidavit.",
      "Ms [[PARTY_2]] signed the affidavit.",
      "Ms [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Smt. May signed the affidavit.",
    "out": [
      "Smt. May signed the affidavit.",
      "Smt. May signed the affidavit.",
      "Smt. May signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Shri Sales signed the affidavit.",
    "out": [
      "Shri [[PARTY_2]] signed the affidavit.",
      "Shri [[PARTY_2]] signed the affidavit.",
      "Shri [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Dr West signed the affidavit.",
    "out": [
      "Dr West signed the affidavit.",
      "Dr West signed the affidavit.",
      "Dr West signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Judge Board signed the affidavit.",
    "out": [
      "Judge Board signed the affidavit.",
      "Judge Board signed the affidavit.",
      "Judge Board signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Justice Nazir signed the affidavit.",
    "out": [
      "Justice [[PARTY_2]] signed the affidavit.",
      "Justice [[PARTY_2]] signed the affidavit.",
      "Justice [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Adv. Sadar signed the affidavit.",
    "out": [
      "Adv. [[PARTY_2]] signed the affidavit.",
      "Adv. [[PARTY_2]] signed the affidavit.",
      "Adv. [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Late Saket signed the affidavit.",
    "out": [
      "Late [[PARTY_2]] signed the affidavit.",
      "Late [[PARTY_2]] signed the affidavit.",
      "Late [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Mr Registry signed the affidavit.",
    "out": [
      "Mr [[PARTY_2]] signed the affidavit.",
      "Mr [[PARTY_2]] signed the affidavit.",
      "Mr [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Mrs Mediator signed the affidavit.",
    "out": [
      "Mrs [[PARTY_2]] signed the affidavit.",
      "Mrs [[PARTY_2]] signed the affidavit.",
      "Mrs [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Ms Bailiff signed the affidavit.",
    "out": [
      "Ms [[PARTY_2]] signed the affidavit.",
      "Ms [[PARTY_2]] signed the affidavit.",
      "Ms [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Smt. Receiver signed the affidavit.",
    "out": [
      "Smt. [[PARTY_2]] signed the affidavit.",
      "Smt. [[PARTY_2]] signed the affidavit.",
      "Smt. [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Shri Awarded signed the affidavit.",
    "out": [
      "Shri [[PARTY_2]] signed the affidavit.",
      "Shri [[PARTY_2]] signed the affidavit.",
      "Shri [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Dr Quashed signed the affidavit.",
    "out": [
      "Dr [[PARTY_2]] signed the affidavit.",
      "Dr [[PARTY_2]] signed the affidavit.",
      "Dr [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Judge Ratified signed the affidavit.",
    "out": [
      "Judge [[PARTY_2]] signed the affidavit.",
      "Judge [[PARTY_2]] signed the affidavit.",
      "Judge [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Justice Sat signed the affidavit.",
    "out": [
      "Justice [[PARTY_2]] signed the affidavit.",
      "Justice [[PARTY_2]] signed the affidavit.",
      "Justice [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Adv. Rose signed the affidavit.",
    "out": [
      "Adv. [[PARTY_2]] signed the affidavit.",
      "Adv. [[PARTY_2]] signed the affidavit.",
      "Adv. [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-title",
    "register": [],
    "text": "Late Will signed the affidavit.",
    "out": [
      "Late [[PARTY_2]] signed the affidavit.",
      "Late [[PARTY_2]] signed the affidavit.",
      "Late [[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Nazir Receiver signed the affidavit.",
    "out": [
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Sadar Awarded signed the affidavit.",
    "out": [
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Saket Quashed signed the affidavit.",
    "out": [
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Registry Ratified signed the affidavit.",
    "out": [
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Mediator Sat signed the affidavit.",
    "out": [
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Bailiff Rose signed the affidavit.",
    "out": [
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Receiver Will signed the affidavit.",
    "out": [
      "Receiver Will signed the affidavit.",
      "Receiver Will signed the affidavit.",
      "Receiver Will signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Awarded May signed the affidavit.",
    "out": [
      "Awarded May signed the affidavit.",
      "Awarded May signed the affidavit.",
      "Awarded May signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Quashed Sales signed the affidavit.",
    "out": [
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Ratified West signed the affidavit.",
    "out": [
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Sat Board signed the affidavit.",
    "out": [
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Rose Nazir signed the affidavit.",
    "out": [
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Will Sadar signed the affidavit.",
    "out": [
      "Will Sadar signed the affidavit.",
      "Will Sadar signed the affidavit.",
      "Will Sadar signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "May Saket signed the affidavit.",
    "out": [
      "May Saket signed the affidavit.",
      "May Saket signed the affidavit.",
      "May Saket signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Sales Registry signed the affidavit.",
    "out": [
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "West Mediator signed the affidavit.",
    "out": [
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Board Bailiff signed the affidavit.",
    "out": [
      "Board Bailiff signed the affidavit.",
      "Board Bailiff signed the affidavit.",
      "Board Bailiff signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Nazir Receiver signed the affidavit.",
    "out": [
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Sadar Awarded signed the affidavit.",
    "out": [
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Saket Quashed signed the affidavit.",
    "out": [
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Registry Ratified signed the affidavit.",
    "out": [
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Mediator Sat signed the affidavit.",
    "out": [
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Bailiff Rose signed the affidavit.",
    "out": [
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Receiver Will signed the affidavit.",
    "out": [
      "Receiver Will signed the affidavit.",
      "Receiver Will signed the affidavit.",
      "Receiver Will signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Awarded May signed the affidavit.",
    "out": [
      "Awarded May signed the affidavit.",
      "Awarded May signed the affidavit.",
      "Awarded May signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Quashed Sales signed the affidavit.",
    "out": [
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Ratified West signed the affidavit.",
    "out": [
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Sat Board signed the affidavit.",
    "out": [
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Rose Nazir signed the affidavit.",
    "out": [
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit.",
      "[[PARTY_2]] signed the affidavit."
    ]
  },
  {
    "kind": "gen-two",
    "register": [],
    "text": "Will Sadar signed the affidavit.",
    "out": [
      "Will Sadar signed the affidavit.",
      "Will Sadar signed the affidavit.",
      "Will Sadar signed the affidavit."
    ]
  }
];

const GROUPS: Record<string, string> = {
  H1: 'H1: titles and the court-post words',
  H2: 'H2: untitled names, relations and a registered Nazir',
  M1: 'M1: ordinary verbs after a forum or role stay as typed',
  M2: 'M2: MAY, WILL and COMPLY stay readable',
  'gen-title': 'generated: titles x the new words',
  'gen-two': 'generated: untitled two-word names from the new words',
};

describe('round 4 guard: main 0069020c output is kept in all three fields', () => {
  for (const group of Object.keys(GROUPS)) {
    describe(GROUPS[group]!, () => {
      for (const row of ROWS.filter((entry) => entry.kind === group)) {
        it(row.text + (row.register.length > 0 ? ` [register: ${row.register.join(', ')}]` : ''), () => {
          const setup = setupFor(row.register);
          expect(docSentOf(setup, row.text)).toBe(row.out[0]);
          const rev = revSentOf(setup, row.text);
          expect(rev.current).toBe(row.out[1]);
          expect(rev.instruction).toBe(row.out[2]);
        });
      }
    });
  }
});
