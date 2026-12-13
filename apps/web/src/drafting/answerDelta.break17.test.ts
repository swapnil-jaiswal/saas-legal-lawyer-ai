// Break pass: is a section drafted from a typed date marked out of date when that date changes?
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { definitionFor } from '@arzi/core/buildDocument';
import { withDateFacts } from '@arzi/core/dateFacts';
import { withSectionAnswer } from './answerDelta';

const AT = '2026-12-13T10:00:00.000Z';

const matter = (decreeDate: string): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'before the call',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  docTypeId: 'first_appeal', dateValues: { decree_date: decreeDate },
});

const answer = (sent: MatterBodyV1): MatterBodyV1 => ({
  ...sent,
  sections: {
    ...sent.sections,
    facts: {
      sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{
        rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'n1', text: 'The decree under appeal was passed on 1 July 2031.', factIds: ['date:decree_date'], basis: null }],
      }],
    },
  },
});

describe('answerDelta: the typed date a section was drafted from', () => {
  // Input: an appeal section is drafted while the decree date typed for the appeal is 2031-07-01, and the
  // advocate corrects that date to 2031-08-02 before the answer lands.
  // The request carried the first date: buildDocRequest and runSection add it with withDateFacts (dateFacts.ts),
  // and grounding judged the paragraph against it.
  // Result now: the revision is stored as 'drafted', not 'stale', because withSectionAnswer compares toPromptMatter
  // only, and toPromptMatter carries no typed date (answerDelta.ts:92-93). Expected: 'stale'.
  it('marks the new revision stale when the typed date it was judged against changed', () => {
    const sent = matter('2031-07-01');
    const current = matter('2031-08-02');
    const definition = definitionFor('first_appeal');
    expect(definition?.dateFields.map((f) => f.key)).toContain('decree_date');
    // The two bodies carry different facts as the request builder sees them.
    expect(withDateFacts(sent, definition).facts).not.toEqual(withDateFacts(current, definition).facts);
    const next = withSectionAnswer(current, sent, answer(sent), 'facts', 'reason');
    expect(next?.sections.facts?.status).toBe('stale');
  });
});
