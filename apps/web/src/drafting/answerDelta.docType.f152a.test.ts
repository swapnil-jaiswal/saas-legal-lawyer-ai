// F152A: answerDelta and runSection must judge one draft against one set of typed dates. runSection adds a matter's date
// facts from the document type the call was made for — the chosen type first, the matter's own second — so this file
// reads the same type when it decides whether the answer is still current. An invented name and date only.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { withSectionAnswer } from './answerDelta';

const AT = '2026-12-13T10:00:00.000Z';

// A version 1 matter: it names no document type of its own, which is what a petition drafted before any type was
// chosen looks like, while the typed date is the one the call was made with.
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'before the call',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  dateValues: { decree_date: '2031-07-01' },
  ...over,
});

const answer = (sent: MatterBodyV1): MatterBodyV1 => ({
  ...sent,
  sections: {
    ...sent.sections,
    facts: {
      sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{
        rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'n1', text: 'The decree under appeal was passed on 1 July 2031.',
          factIds: ['date:decree_date'], basis: null }],
      }],
    },
  },
});

describe('answerDelta: the document type the dates were read from', () => {
  it('marks the revision stale when a typed date of the chosen type moved while the call ran', () => {
    const sent = matter();
    const current = matter({ dateValues: { decree_date: '2031-08-02' } });
    const next = withSectionAnswer(current, sent, answer(sent), 'facts', 'a date moved while the call ran',
      'first_appeal');
    expect(next?.sections.facts?.status).toBe('stale');
  });

  it('keeps the revision current when the chosen type says nothing moved', () => {
    const sent = matter();
    const next = withSectionAnswer(sent, sent, answer(sent), 'facts', 'a date moved while the call ran',
      'first_appeal');
    expect(next?.sections.facts?.status).toBe('drafted');
  });

  it('reads the same dates runSection read, so a date the check judged against cannot be missed here', () => {
    // The date fact the check stands on is the one the chosen type names: with no type of its own in the matter, the
    // matter's own type reads no date at all and the moved date would go unseen.
    const sent = matter();
    const moved = matter({ dateValues: { decree_date: '2031-08-02' } });
    expect(withSectionAnswer(moved, sent, answer(sent), 'facts', 'a date moved', 'first_appeal')?.sections.facts?.status)
      .toBe('stale');
  });
});
