// A new draft takes the advocate's own details from Settings (My details): name, enrolment and place. Only a field
// the draft never held takes a value, and the draft remembers which fields came from there. The court and bench come
// from the chosen template only.
import { describe, expect, it } from 'vitest';
import { emptyMatter } from './matterOps';
import { withDraftCourt } from './draftCourt';
import { withMyDetails } from './myDetailsFill';
import { repairDraft } from './draftRepair';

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

describe('withMyDetails and the paper fields that print address and phone', () => {
  it('fills the vakalatnama address and mobile from My details without touching other fields', () => {
    const matter = withMyDetails(emptyMatter(), {
      name: 'Zorvan Quillfeather', enrolment: 'UP/0001/2026', address: '1 Invented Lane, Zentapur',
      place: 'Zentapur', phone: '0000000000',
    });
    expect(matter.fieldValues).toEqual({
      'vakalatnama.address': '1 Invented Lane, Zentapur', 'vakalatnama.mobile': '0000000000',
    });
    expect(matter.caseDetails).toEqual({
      advocateName: 'Zorvan Quillfeather', advocateEnrolment: 'UP/0001/2026', place: 'Zentapur',
    });
  });

  it('never replaces an address or phone the draft already holds', () => {
    const base = { ...emptyMatter(), fieldValues: { 'vakalatnama.address': 'Invented Old Chambers' } };
    const matter = withMyDetails(base, { address: '1 Invented Lane, Zentapur', phone: '0000000000' });
    expect(matter.fieldValues).toEqual({
      'vakalatnama.address': 'Invented Old Chambers', 'vakalatnama.mobile': '0000000000',
    });
  });

  it('adds no vakalatnama address or mobile to a notice, which offers no vakalatnama', () => {
    const notice = { ...emptyMatter(), docTypeId: 'notice_tpa_106' };
    const matter = withMyDetails(notice, {
      name: 'Zorvan Quillfeather', address: '1 Invented Lane, Zentapur', phone: '0000000000',
    });
    expect(matter.fieldValues).toBeUndefined();
    expect(matter.caseDetails).toEqual({ advocateName: 'Zorvan Quillfeather' });
  });

  it('adds no vakalatnama field when address and phone are blank', () => {
    const base = emptyMatter();
    const matter = withMyDetails(base, { name: 'Zorvan Quillfeather', address: '', phone: '  ' });
    expect(matter.fieldValues).toBeUndefined();
  });

  it('keeps the filled fields through draft repair', () => {
    const matter = withMyDetails(emptyMatter(), {
      name: 'Zorvan Quillfeather', enrolment: 'UP/0001/2026', address: '1 Invented Lane, Zentapur',
      place: 'Zentapur', phone: '0000000000',
    });
    const repaired = repairDraft({ schemaVersion: 1, meta: { id: 'd1', title: 'Invented writ' } as never,
      body: matter } as never);
    expect(repaired.body).toMatchObject({
      caseDetails: { advocateName: 'Zorvan Quillfeather', advocateEnrolment: 'UP/0001/2026', place: 'Zentapur' },
      fieldValues: { 'vakalatnama.address': '1 Invented Lane, Zentapur', 'vakalatnama.mobile': '0000000000' },
      myDetailsFields: ['advocateName', 'advocateEnrolment', 'place'],
    });
  });
});
