// Residual name gaps on the document-answer path and the revise_section path: a Devanagari form of a registered
// Latin name, a common-word first name in capitals, a later bare word of a registered name, and a registered
// surname that is an ordinary forum word. Invented names only; every check reads the outgoing JSON body the relay
// receives and the restored text equals the input exactly.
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

const maskToken = /\[\[PARTY_\d+\]\]/u;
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

describe('(a) a Devanagari form of a registered Latin name is hidden like the Latin form', () => {
  const setup = setupFor(['Rose King']);
  for (const field of FIELDS) {
    // Gap today: the Devanagari form stays clear while the Latin form is masked.
    it.fails(`masks the name in the ${field.label}`, () => {
      const latin = field.sent(setup, 'Smt Rose King versus State');
      expect(latin.sent).toMatch(/Smt \[\[PARTY_\d+\]\] versus State/);
      expect(latin.sent).not.toContain('Rose');
      expect(latin.sent).not.toContain('King');
      expect(latin.restored).toBe('Smt Rose King versus State');

      const hindi = field.sent(setup, 'श्रीमती रोज़ किंग बनाम राज्य');
      expect(hindi.sent).toMatch(maskToken);
      expect(hindi.sent).not.toContain('रोज़');
      expect(hindi.sent).not.toContain('किंग');
      expect(hindi.restored).toBe('श्रीमती रोज़ किंग बनाम राज्य');
    });
  }
});

describe('(b) a common-word first name written in capitals is hidden with the surname', () => {
  const setup = setupFor(['Will West', 'Hope Gold']);
  const text = 'SHRI WILL WEST S/O LATE HOPE GOLD versus UNION OF INDIA';
  for (const field of FIELDS) {
    it(`masks WILL in the ${field.label}`, () => {
      const out = field.sent(setup, text);
      expect(out.sent).toMatch(maskToken);
      expect(out.sent).not.toMatch(/(?<![\p{L}\p{M}])WILL(?![\p{L}\p{M}])/u);
      expect(out.sent).not.toMatch(/(?<![\p{L}\p{M}])WEST(?![\p{L}\p{M}])/u);
      expect(out.sent).not.toMatch(/(?<![\p{L}\p{M}])HOPE(?![\p{L}\p{M}])/u);
      expect(out.sent).not.toMatch(/(?<![\p{L}\p{M}])GOLD(?![\p{L}\p{M}])/u);
    });
  }
});

describe('(c) a later bare word of a registered name is hidden', () => {
  const setup = setupFor(['Rose King']);
  const text = 'Smt Rose King filed the suit. Later ROSE signed and KING verified.';
  for (const field of FIELDS) {
    it(`masks the later ROSE and KING in the ${field.label}`, () => {
      const out = field.sent(setup, text);
      expect(out.sent).toMatch(maskToken);
      expect(out.sent).not.toMatch(/(?<![\p{L}\p{M}])ROSE(?![\p{L}\p{M}])/u);
      expect(out.sent).not.toMatch(/(?<![\p{L}\p{M}])KING(?![\p{L}\p{M}])/u);
      expect(out.sent).not.toMatch(/(?<![\p{L}\p{M}])Rose(?![\p{L}\p{M}])/u);
      expect(out.sent).not.toMatch(/(?<![\p{L}\p{M}])King(?![\p{L}\p{M}])/u);
      expect(out.restored).toBe(text);
    });
  }
});

describe('(d) an ordinary forum word stays readable while the registered person name is hidden', () => {
  const setup = setupFor(['Meera Bench', 'Kavi Tribunal']);
  const text = 'Dr Meera Bench heard the matter. The Bench rose. Dr Kavi Tribunal signed the order. The Tribunal sat.';
  for (const field of FIELDS) {
    // Gap today: "The Tribunal sat." loses its ordinary word "sat".
    it.fails(`keeps Bench and Tribunal readable in the ${field.label}`, () => {
      const out = field.sent(setup, text);
      expect(out.sent).toMatch(/Dr \[\[PARTY_\d+\]\] heard the matter\./);
      expect(out.sent).toMatch(/Dr \[\[PARTY_\d+\]\] signed the order\./);
      expect(out.sent).not.toContain('Meera');
      expect(out.sent).not.toContain('Kavi');
      expect(out.sent).toContain('The Bench rose.');
      expect(out.sent).toContain('The Tribunal sat.');
      expect(out.restored).toBe(text);
    });
  }
});
