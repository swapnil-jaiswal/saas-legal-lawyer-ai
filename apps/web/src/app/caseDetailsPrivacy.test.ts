// The case details never leave the browser: no model body and no Indian Kanoon body holds one, and a body that tried
// to carry them is refused by the shared outgoing builder before any fetch. Names and values here are made up.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import { buildSectionRequest } from '@arzi/core/sections';
import type { OutgoingBodies } from '@arzi/core/api';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { buildOutgoing } from '../drafting/outgoing';

const DETAILS = { court: 'Zq Invented Court Line', bench: 'Zq Invented Bench Line', caseNumber: 'Zq No. 42',
  advocateName: 'Zq Invented Advocate', advocateEnrolment: 'ENR-9-9', counselFor: 'Zq Invented Side',
  deponent: 'Zq Invented Deponent', place: 'Zq Invented Town', date: 'Zq 1 of Month, 2030' };
const VALUES = Object.values(DETAILS);

const matter: MatterBodyV1 = {
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null,
  bareFacts: 'Zorvan Quillfeather was dismissed by Mirel Tandakar (invented).', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p-1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'p-2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], caseDetails: { ...DETAILS },
};

const map = buildMaskMapFromParties(matter.parties);

describe('case details on the way out', () => {
  it('are absent from a model body', () => {
    const request = buildSectionRequest({ m: matter, matterId: 'made-up-matter', sectionId: 'facts',
      instruction: null, requestId: 'made-up-request', passageText: () => null });
    const built = buildOutgoing('model', request, map);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    for (const value of VALUES) expect(built.body.json, value).not.toContain(value);
    expect(built.body.json).not.toContain('caseDetails');
  });

  it('are absent from an Indian Kanoon search body', () => {
    const built = buildOutgoing('search', { query: 'an invented order about a dismissal', page: 0 }, map);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    for (const value of VALUES) expect(built.body.json, value).not.toContain(value);
  });

  it('are refused outright when a caller tries to put them in a search body', () => {
    const body = { query: 'an invented order', page: 0, caseDetails: { ...DETAILS } } as unknown as OutgoingBodies['search'];
    const built = buildOutgoing('search', body, map);
    expect(built.ok).toBe(false);
    if (built.ok) return;
    expect(built.code).toBe('bad_request');
  });
});
