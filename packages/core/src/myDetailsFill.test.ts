// A new draft takes the advocate's own details from Settings (My details): court, bench, name, enrolment and place.
// Only a field the draft never held takes a value, and the draft remembers which fields came from there.
import { describe, expect, it } from 'vitest';
import { emptyMatter } from './matterOps';
import { withDraftCourt } from './draftCourt';
import { withMyDetails } from './myDetailsFill';

describe('withMyDetails', () => {
  it('fills the never-written fields of a new draft and names them', () => {
    const matter = withMyDetails(emptyMatter(), {
      court: 'Allahabad High Court', bench: 'Lucknow Bench', name: 'Zorvan Quillfeather',
      enrolment: 'UP/0001/2026', place: 'Zentapur',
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

  it('leaves court and bench to the chosen Delhi template when the usual court is another court', () => {
    const base = { ...emptyMatter(), templateId: 'delhi-hc' };
    const matter = withMyDetails(base, {
      court: 'Allahabad High Court', bench: 'Lucknow Bench', name: 'Zorvan Quillfeather',
    });
    expect(matter.caseDetails).toEqual({ advocateName: 'Zorvan Quillfeather' });
    expect(matter.myDetailsFields).toEqual(['advocateName']);
    const opened = withDraftCourt(matter);
    expect(opened.caseDetails?.court).toBe('Delhi High Court');
    expect(opened.caseDetails?.bench).toBeUndefined();
  });

  it('leaves court and bench to the default template when the usual court is Delhi', () => {
    const matter = withMyDetails(emptyMatter(), {
      court: 'Delhi High Court', bench: '', name: 'Zorvan Quillfeather',
    });
    expect(matter.caseDetails).toEqual({ advocateName: 'Zorvan Quillfeather' });
    const opened = withDraftCourt(matter);
    expect(opened.caseDetails?.court).toBe('Allahabad High Court');
    expect(opened.caseDetails?.bench).toBe('Lucknow Bench');
  });

  it('fills court and bench from My details when the usual court is the chosen template\'s court', () => {
    const base = { ...emptyMatter(), templateId: 'delhi-hc' };
    const matter = withMyDetails(base, { court: 'Delhi High Court', bench: '', name: 'Zorvan Quillfeather' });
    expect(matter.caseDetails).toEqual({ court: 'Delhi High Court', advocateName: 'Zorvan Quillfeather' });
    expect(matter.myDetailsFields).toEqual(['court', 'advocateName']);
    expect(withDraftCourt(matter).caseDetails?.court).toBe('Delhi High Court');
  });

  it('puts no court or bench in a draft of a template this build does not know', () => {
    const base = { ...emptyMatter(), templateId: 'a-template-of-the-future' };
    const matter = withMyDetails(base, { court: 'Allahabad High Court', bench: 'Lucknow Bench', name: 'Zorvan Quillfeather' });
    expect(matter.caseDetails).toEqual({ advocateName: 'Zorvan Quillfeather' });
  });

  it('adds no bench from My details to a body that already holds another court', () => {
    const base = { ...emptyMatter(), caseDetails: { court: 'Delhi High Court' } };
    const matter = withMyDetails(base, { court: 'Allahabad High Court', bench: 'Lucknow Bench', name: 'Zorvan Quillfeather' });
    expect(matter.caseDetails).toEqual({ court: 'Delhi High Court', advocateName: 'Zorvan Quillfeather' });
    expect(matter.myDetailsFields).toEqual(['advocateName']);
  });
});
