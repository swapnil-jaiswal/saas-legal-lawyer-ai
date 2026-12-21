// R23 j7: unit tests for round 7 (titled surnames before forum words and private-role names before Board/Council).
// WIP: test matrix being written; invented names only.
import { describe, expect, it } from 'vitest';
import { definitionFor } from '@arzi/core/buildDocument';
import { docAnswerLines } from '@arzi/core/docAnswers';
import type { DocAnswers } from '@arzi/core/docAnswers';
import { buildMaskMapFromParties, unmaskDeep } from '@arzi/core/masking';
import { withOutgoingHidden, withRequestHidden } from './docAnswerNames';
import { buildOutgoing } from './outgoing';

const def = definitionFor('substitution_application' as const);
if (def === null) throw new Error('substitution_application definition is missing');
const PARTIES = [{ id: 'pa', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }];
const answersOf = (text: string): DocAnswers => ({ legal_representatives: text });
const matterOf = (text: string) => ({
  kind: 'matter' as const, version: 1, entryMode: 'full_form' as const, impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: PARTIES, facts: [], chronology: [], annexures: [],
  interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  docAnswers: answersOf(text),
});
const requestOf = (text: string) => ({
  task: 'draft_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', docType: 'substitution_application',
  matter: { answers: docAnswerLines(def, answersOf(text)) }, context: [], authorities: [],
});

describe('R23 j7 setup', () => {
  it('both final outgoing paths carry the answer', () => {
    const text = 'Mr Quillfeather High Court heard the matter.';
    const matter = matterOf(text);
    const request = requestOf(text);
    const base = buildMaskMapFromParties(PARTIES);
    const reqMap = withRequestHidden(base, def, matter as never, request);
    const reqBuilt = buildOutgoing('model', request as never, reqMap);
    if (!reqBuilt.ok) throw new Error(reqBuilt.code);
    const outMap = withOutgoingHidden(base, def, matter as never, null);
    const outBuilt = buildOutgoing('model', request as never, outMap);
    if (!outBuilt.ok) throw new Error(outBuilt.code);
    expect(reqBuilt.body.json).not.toContain('Quillfeather');
    expect(outBuilt.body.json).not.toContain('Quillfeather');
    const restoredReq = unmaskDeep(JSON.parse(reqBuilt.body.json), reqMap) as { matter: { answers: { answer: string }[] } };
    const restoredOut = unmaskDeep(JSON.parse(outBuilt.body.json), outMap) as { matter: { answers: { answer: string }[] } };
    expect(restoredReq.matter.answers.map((entry) => entry.answer).join('\n')).toBe(text);
    expect(restoredOut.matter.answers.map((entry) => entry.answer).join('\n')).toBe(text);
  });
});
