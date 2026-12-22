// Page lines on the document-answer path and both revise_section fields. Invented names only.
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

interface Outcome { refused: boolean; sent: string; restored: string }
const outcomeOf = (setup: Setup, field: (typeof FIELDS)[number], text: string): Outcome => {
  try {
    const out = field.sent(setup, text);
    return { refused: false, ...out };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('refused:')) return { refused: true, sent: '', restored: '' };
    throw error;
  }
};

const PARTY = 'Mirel Tandakar';
const PAGE_LINES = [
  '12', '[12]', '- 12 -', 'Page 3 of 9', 'Page No. 12', 'p. 12', 'p 12',
  '१२', 'पृष्ठ 12', 'पृष्ठ १२', 'पृष्ठ संख्या 12', 'पेज 12',
  'Contd... 12', 'Contd. 12', 'contd',
  'WRIT PETITION NO 5',
] as const;

describe('a name split by a page line', () => {
  const setup = setupFor([PARTY]);
  // Known gap, as on main: on these lines the drafting paths hide one half and send the other.
  const LATER: readonly string[] = ['Page 3 of 9', 'Page No. 12', 'Contd... 12', 'Contd. 12'];
  for (const line of PAGE_LINES) {
    const test = LATER.includes(line) ? it.fails : it;
    test(`is hidden or refused for "${line}"`, () => {
      const text = `heard Mirel\n${line}\nTandakar in court`;
      for (const field of FIELDS) {
        const out = outcomeOf(setup, field, text);
        if (out.refused) {
          expect(out.refused).toBe(true);
          continue;
        }
        // Both halves are hidden, or the sending is refused: one half alone in clear is not enough.
        const hasMirel = /(?<![\p{L}\p{M}])Mirel(?![\p{L}\p{M}])/u.test(out.sent);
        const hasTandakar = /(?<![\p{L}\p{M}])Tandakar(?![\p{L}\p{M}])/u.test(out.sent);
        expect(hasMirel || hasTandakar).toBe(false);
        expect(out.sent).toMatch(/\[\[PARTY_\d+\]\]/u);
      }
    });
  }
});

describe('ordinary drafts with headings and lists', () => {
  const setup = setupFor([PARTY]);
  const HEADINGS = [
    'IN THE HIGH COURT OF JUDICATURE AT ALLAHABAD',
    'PRAYER',
    'VERIFICATION',
    'GROUNDS',
    'SYNOPSIS AND LIST OF DATES',
  ] as const;
  for (const heading of HEADINGS) {
    it(`is not refused around "${heading}"`, () => {
      const text = `Mirel signed the deed.\n${heading}\nTandakar is a village nearby.`;
      for (const field of FIELDS) {
        const out = outcomeOf(setup, field, text);
        expect(out.refused).toBe(false);
        expect(out.sent).toContain('Mirel signed the deed.');
        expect(out.sent).toContain('is a village nearby.');
        expect(out.restored).toContain('Mirel');
        expect(out.restored).toContain('Tandakar');
      }
    });
  }

  it('is not refused around a numbered list', () => {
    const text = 'Mirel signed the deed.\n1. The witness saw Tandakar.\n2. The deed was read.';
    for (const field of FIELDS) {
      const out = outcomeOf(setup, field, text);
      expect(out.refused).toBe(false);
      expect(out.sent).toBe(text);
      expect(out.restored).toBe(text);
    }
  });

  it('refuses when the two halves end and start the lines around a heading line', () => {
    const text = 'heard Mirel\nGROUNDS\nTandakar in court';
    for (const field of FIELDS) {
      const out = outcomeOf(setup, field, text);
      expect(out.refused).toBe(true);
    }
  });
});
