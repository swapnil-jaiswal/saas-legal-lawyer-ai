import { writeFileSync } from 'node:fs';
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

describe('probe', () => {
  it('logs', () => {
    const setup = setupFor(['Zorvan Quillfeather']);
    const texts = [
      'Judge Kelvar Nazir Family Court signed. Nazir appeared later.',
      'judge kelvar nazir family court signed. nazir appeared later.',
      'judge kelvar nazir family court',
      'Justice Kelvar Nazir Family Court signed. Nazir appeared later.',
      'Dr Kelvar Nazir Family Court signed. Nazir appeared later.',
      'Dr Kelvar Nazir signed. Nazir appeared later.',
      'Judge Kelvar Patna Family Court heard it. Patna signed.',
      'Judge Kelvar Nazir, Family Court signed. Nazir appeared later.',
      'Judge Kelvar Nazir: Family Court signed. Nazir appeared later.',
      'At the Family Court, Agra Quillon signed the affidavit.',
      'High Court: Agra Quillon signed.',
      'Judge Family Court: Agra signed.',
      'Judge Family Court, Agra heard the matter.',
      'Principal Judge Family Court, Agra heard the matter.',
      'श्री रोज़ क़िल्वर आगरा जिला न्यायालय में उपस्थित थे। आगरा में आदेश जारी हुआ।',
      'न्यायमूर्ति रोज़ क़िल्वर ने आदेश दिया।',
      'श्री रोज़ क़िल्वर सचिव ने कहा।',
    ];
    const out: unknown[] = [];
    for (const text of texts) {
      const doc = docSentOf(setup, text);
      const rev = revSentOf(setup, text);
      out.push({ text, doc: doc.sent, restored: doc.restored === text, current: rev.current, instr: rev.instruction, restoredRev: rev.restoredCurrent === text && rev.restoredInstruction === text });
    }
    writeFileSync('/home/swapnil/.hermes/cache/scratch/p98w7-probe.json', JSON.stringify(out, null, 1));
    expect(true).toBe(true);
  });
});
