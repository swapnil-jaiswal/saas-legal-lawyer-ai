// A new draft takes the advocate's own details from Settings (My details): name, enrolment and place. Only a field
// the draft never held takes a value, and the draft remembers which fields came from there. The court and bench come
// from the chosen template only.
import { describe, expect, it } from 'vitest';
import { emptyMatter } from './matterOps';
import { withDraftCourt } from './draftCourt';
import { withMyDetails } from './myDetailsFill';

describe('withMyDetails', () => {
  it('fills the never-written fields of a new draft and names them', () => {
    const matter = withMyDetails(emptyMatter(), {
      name: 'Zorvan Quillfeather', enrolment: 'UP/0001/2026', place: 'Zentapur',
    });
    expect(matter.caseDetails).toEqual({
      advocateName: 'Zorvan Quillfeather', advocateEnrolment: 'UP/0001/2026', place: 'Zentapur',
    });
    expect(matter.myDetailsFields).toEqual(['advocateName', 'advocateEnrolment', 'place']);
  });

  it('never replaces a value the draft already holds and skips blank details', () => {
    const base = { ...emptyMatter(), caseDetails: { court: 'Delhi High Court' } };
    const matter = withMyDetails(base, { name: 'Zorvan Quillfeather' });
    expect(matter.caseDetails).toEqual({ court: 'Delhi High Court', advocateName: 'Zorvan Quillfeather' });
    expect(matter.myDetailsFields).toEqual(['advocateName']);
  });

  it('changes nothing when My details is blank', () => {
    const base = emptyMatter();
    expect(withMyDetails(base, {})).toBe(base);
  });

  it('puts no court or bench in a new draft from My details', () => {
    const matter = withMyDetails(emptyMatter(), {
      name: 'Zorvan Quillfeather', enrolment: 'UP/0001/2026', place: 'Zentapur',
    });
    expect(matter.caseDetails?.court).toBeUndefined();
    expect(matter.caseDetails?.bench).toBeUndefined();
    const opened = withDraftCourt(matter);
    expect(opened.caseDetails?.court).toBe('Allahabad High Court');
    expect(opened.caseDetails?.bench).toBe('Lucknow Bench');
  });
});
