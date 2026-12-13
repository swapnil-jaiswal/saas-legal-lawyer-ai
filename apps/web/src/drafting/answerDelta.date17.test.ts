// Fix pass: the typed date a section was drafted from. The request carried the date fields with withDateFacts, so a
// correction made while the call ran must mark the answer out of date, and an answer nothing moved must not.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { withSectionAnswer } from './answerDelta';

const AT = '2026-12-13T10:00:00.000Z';

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'before the call',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  docTypeId: 'first_appeal', dateValues: { decree_date: '2031-07-01' },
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
        paragraphs: [{ id: 'n1', text: 'The decree under appeal was passed on 1 July 2031.', factIds: ['date:decree_date'], basis: null }],
      }],
    },
  },
});

const landed = (sent: MatterBodyV1, current: MatterBodyV1, reason = 'a date moved while the call ran') =>
  withSectionAnswer(current, sent, answer(sent), 'facts', reason);

describe('answerDelta: the typed dates a section was drafted from', () => {
  it('marks the revision stale when the typed date it was judged against changed', () => {
    const sent = matter();
    const next = landed(sent, matter({ dateValues: { decree_date: '2031-08-02' } }));
    expect(next?.sections.facts?.status).toBe('stale');
    expect(next?.sections.facts?.staleBecause).toBe('a date moved while the call ran');
  });

  it('marks it stale when the typed date was cleared', () => {
    expect(landed(matter(), matter({ dateValues: {} }))?.sections.facts?.status).toBe('stale');
  });

  it('marks it stale when a second typed date that the request also carried changed', () => {
    const sent = matter({ dateValues: { decree_date: '2031-07-01', copy_ready_date: '2031-07-05' } });
    const current = matter({ dateValues: { decree_date: '2031-07-01', copy_ready_date: '2031-07-06' } });
    expect(landed(sent, current)?.sections.facts?.status).toBe('stale');
  });

  it('leaves it drafted when a typed date the request never carried changed', () => {
    // copy_ready_date belongs to this type, so it is in the request; a key no definition names is not, and a change to
    // it marks nothing out of date.
    const sent = matter({ dateValues: { decree_date: '2031-07-01' } });
    const current = matter({ dateValues: { decree_date: '2031-07-01', not_a_field: '2031-09-09' } });
    expect(landed(sent, current)?.sections.facts?.status).toBe('drafted');
  });

  it('leaves it drafted when nothing the request carried moved', () => {
    const next = landed(matter(), matter());
    expect(next?.sections.facts?.status).toBe('drafted');
    expect(next?.sections.facts?.staleBecause).toBeNull();
  });

  it('leaves it drafted when the typed dates are unchanged and only the bare facts, which no request carries, moved', () => {
    const next = landed(matter(), matter({ bareFacts: 'typed while the call ran' }));
    expect(next?.sections.facts?.status).toBe('drafted');
  });

  it('leaves it drafted for a version 1 matter, which has no date fields at all', () => {
    const v1: Partial<MatterBodyV1> = { docTypeId: undefined, dateValues: undefined };
    expect(landed(matter(v1), matter(v1))?.sections.facts?.status).toBe('drafted');
  });

  it('still marks it stale when a confirmed fact it was drafted from changed', () => {
    const fact = { id: 'f1', text: 'The fee was Rs 1,20,000.', source: 'advocate' as const, status: 'confirmed' as const,
      quote: null, createdAt: AT };
    const sent = matter({ facts: [fact] });
    const current = matter({ facts: [{ ...fact, text: 'The fee was Rs 1,25,000.' }] });
    expect(landed(sent, current)?.sections.facts?.status).toBe('stale');
  });
});
