// A new draft takes the advocate's own details from Settings (My details): court, bench, name, enrolment and place.
// Only a field the draft never held takes a value, and the draft remembers which fields came from there.
import { describe, expect, it } from 'vitest';
import { emptyMatter } from './matterOps';
import { withMyDetails } from './myDetailsFill';

describe('withMyDetails', () => {
  it('fills the never-written fields of a new draft and names them', () => {
    const matter = withMyDetails(emptyMatter(), {
      court: 'Allahabad High Court', bench: 'Lucknow Bench', name: 'Zorvan Quillfeather',
      enrolment: 'UP/0001/2026', place: 'Zentapur', phone: '0000000000', address: '1 Invented Lane',
    });
    expect(matter.caseDetails).toEqual({
      court: 'Allahabad High Court', bench: 'Lucknow Bench', advocateName: 'Zorvan Quillfeather',
      advocateEnrolment: 'UP/0001/2026', place: 'Zentapur',
    });
    expect(matter.myDetailsFields).toEqual(['court', 'bench', 'advocateName', 'advocateEnrolment', 'place']);
  });

  it('never replaces a value the draft already holds and skips blank details', () => {
    const base = { ...emptyMatter(), caseDetails: { court: 'Delhi High Court' } };
    const matter = withMyDetails(base, { court: 'Allahabad High Court', bench: '  ', name: 'Zorvan Quillfeather' });
    expect(matter.caseDetails).toEqual({ court: 'Delhi High Court', advocateName: 'Zorvan Quillfeather' });
    expect(matter.myDetailsFields).toEqual(['advocateName']);
  });

  it('changes nothing when My details is blank', () => {
    const base = emptyMatter();
    expect(withMyDetails(base, {})).toBe(base);
  });
});
