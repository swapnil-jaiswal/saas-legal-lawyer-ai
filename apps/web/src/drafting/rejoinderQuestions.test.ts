// The new reply questions are optional, reach the drafting request like the other answers, and their names are hidden.
import { describe, expect, it } from 'vitest';
import { definitionFor } from '@arzi/core/buildDocument';
import { buildMaskMapFromParties, maskDeep } from '@arzi/core/masking';
import { emptyMatter } from '@arzi/core/matterOps';
import type { DocTypeId } from '@arzi/core/doctype';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { buildDocRequest } from '../app/useDrafting';
import { outgoingNamesNotInRegister, withRequestHidden } from './docAnswerNames';

const NAMES = /ramesh|kelvar/i;
const PARTIES = [
  { id: 'p1', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
  { id: 'r1', role: 'respondent' as const, order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
];

const matterOf = (docType: DocTypeId, docAnswers: Record<string, string>): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: docType, parties: PARTIES, docAnswers,
  interview: [{ key: 'delay', answer: 'Invented delay answer.', notApplicable: false,
    answeredAt: '2031-01-01T00:00:00.000Z' }],
});

describe('the new reply questions in the drafting request', () => {
  it.each(['replication', 'rejoinder'] as const)('%s sends new facts and leave as question and answer lines', (docType) => {
    const docAnswers = {
      new_facts: 'Ramesh Kelvar signed the new deed.',
      leave_of_court: 'Order dated 1 January 2031 allowed this paper.',
    };
    const req = buildDocRequest({ matter: matterOf(docType, docAnswers), matterId: 'd1', docType,
      sectionId: 'reply', instruction: null, requestId: 'r-1', passageText: () => null });
    expect(req.matter.answers).toContainEqual({ question: 'Which new facts in the reply must be answered?',
      answer: 'Ramesh Kelvar signed the new deed.' });
    expect(req.matter.answers).toContainEqual({ question: 'Has the court allowed this paper? Give the order and its date.',
      answer: 'Order dated 1 January 2031 allowed this paper.' });
  });

  it.each(['replication', 'rejoinder'] as const)('%s hides a name typed in the new answers in the request', (docType) => {
    const matter = matterOf(docType, { new_facts: 'Ramesh Kelvar signed the new deed.',
      leave_of_court: 'Order dated 1 January 2031 allowed this paper.' });
    const definition = definitionFor(docType)!;
    expect(outgoingNamesNotInRegister(definition, matter, ['Zorvan Quillfeather'])).toContain('Ramesh Kelvar');
    const req = buildDocRequest({ matter, matterId: 'd1', docType, sectionId: 'reply', instruction: null,
      requestId: 'r-1', passageText: () => null });
    const map = withRequestHidden(buildMaskMapFromParties(PARTIES), definition, matter, req);
    const sent = JSON.stringify(maskDeep(req, map));
    expect(sent).not.toMatch(NAMES);
  });

  it.each(['replication', 'rejoinder'] as const)('%s never blocks on an empty new question', (docType) => {
    const definition = definitionFor(docType)!;
    const required = definition.questions.filter((q) => q.required === true).map((q) => q.key);
    expect(required).not.toContain('new_facts');
    expect(required).not.toContain('leave_of_court');
    // The gate only blocks a required question that is unanswered, and these new ones are not required.
    for (const q of definition.questions) {
      if (q.key === 'new_facts' || q.key === 'leave_of_court') expect(q.required ?? false).toBe(false);
    }
  });
});
