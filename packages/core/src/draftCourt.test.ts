import { describe, expect, it } from 'vitest';
import { emptyMatter } from './matterOps';
import { draftCourtOf, withDraftCourt, withNewDraftCourt } from './draftCourt';

describe('the court and bench picked when a draft was made', () => {
  it('fills a blank Court and Bench from the default (Lucknow Bench) template', () => {
    const filled = withDraftCourt(emptyMatter());
    expect(filled.caseDetails?.court).toBe('Allahabad High Court');
    expect(filled.caseDetails?.bench).toBe('Lucknow Bench');
  });

  it('leaves the bench out for the Delhi template', () => {
    const filled = withDraftCourt({ ...emptyMatter(), templateId: 'delhi-hc' });
    expect(filled.caseDetails?.court).toBe('Delhi High Court');
    expect(filled.caseDetails?.bench).toBeUndefined();
  });

  it('never replaces what the advocate typed', () => {
    const typed = { ...emptyMatter(), caseDetails: { court: 'Invented Forum', bench: 'Invented Bench' } };
    expect(withDraftCourt(typed)).toBe(typed);
  });

  it('fills only the blank field of the two', () => {
    const half = { ...emptyMatter(), templateId: 'delhi-hc', caseDetails: { court: 'Invented Court' } };
    const filled = withDraftCourt(half);
    expect(filled.caseDetails?.court).toBe('Invented Court');
    expect(filled.caseDetails?.bench).toBeUndefined();
  });

  it('knows the default template when no template id is stored', () => {
    expect(draftCourtOf(undefined)).toEqual({ court: 'Allahabad High Court', bench: 'Lucknow Bench' });
    expect(draftCourtOf('a-template-of-the-future')).toBeNull();
  });

  it('keeps a field the advocate cleared empty', () => {
    const cleared = { ...emptyMatter(), caseDetails: { court: '', bench: '' } };
    expect(withDraftCourt(cleared)).toBe(cleared);
  });

  it('adds no bench to a draft saved with another court and no bench', () => {
    // My details Court "Delhi High Court", blank bench: the new draft stores the court alone, and opening it
    // must not hand it the default template's Lucknow Bench.
    const saved = { ...emptyMatter(), caseDetails: { court: 'Delhi High Court' } };
    expect(withDraftCourt(saved)).toBe(saved);
    const forum = { ...emptyMatter(), caseDetails: { court: 'Invented Forum' } };
    expect(withDraftCourt(forum)).toBe(forum);
  });

  it('fills the bench when the court is the template\'s own', () => {
    const own = { ...emptyMatter(), caseDetails: { court: 'Allahabad High Court' } };
    expect(withDraftCourt(own).caseDetails?.bench).toBe('Lucknow Bench');
  });
});

describe('the court and bench written into a new draft when it is made', () => {
  it('writes the chosen High Court and bench into a new writ', () => {
    const made = withNewDraftCourt({ ...emptyMatter(), docTypeId: 'petition' });
    expect(made.caseDetails).toEqual({ court: 'Allahabad High Court', bench: 'Lucknow Bench' });
  });

  it('writes only the court for the Delhi High Court template', () => {
    const made = withNewDraftCourt({ ...emptyMatter(), docTypeId: 'petition', templateId: 'delhi-hc' });
    expect(made.caseDetails).toEqual({ court: 'Delhi High Court' });
  });

  it('writes no court into a district paper, whose own court question asks it', () => {
    const district = { ...emptyMatter(), docTypeId: 'injunction_application' };
    const made = withNewDraftCourt(district);
    expect(made.caseDetails).toBeUndefined();
    expect(made).toBe(district);
  });

  it('writes no court into a notice, which has no court at all', () => {
    const notice = { ...emptyMatter(), docTypeId: 'notice_tpa_106' };
    const made = withNewDraftCourt(notice);
    expect(made.caseDetails).toBeUndefined();
    expect(made).toBe(notice);
  });

  it('writes no court into a High Court application that was offered no court choice', () => {
    const bail = { ...emptyMatter(), docTypeId: 'bail_application' };
    expect(withNewDraftCourt(bail).caseDetails).toBeUndefined();
  });

  it('never replaces a court or bench the draft already holds', () => {
    const typed = { ...emptyMatter(), docTypeId: 'petition', caseDetails: { court: 'Invented Forum', bench: 'Invented Bench' } };
    expect(withNewDraftCourt(typed)).toBe(typed);
  });

  it('adds no bench of the default template for a typed court of another forum', () => {
    const typed = { ...emptyMatter(), docTypeId: 'petition', caseDetails: { court: 'Invented Forum' } };
    expect(withNewDraftCourt(typed)).toBe(typed);
  });

  it('writes nothing for a template this build does not know', () => {
    const other = { ...emptyMatter(), docTypeId: 'petition', templateId: 'a-template-of-the-future' };
    expect(withNewDraftCourt(other)).toBe(other);
  });

  it('leaves an old draft without court and bench as it stands when it is only read', () => {
    const old = { ...emptyMatter() };
    expect(old.caseDetails).toBeUndefined();
    expect(withDraftCourt(old).caseDetails).toEqual({ court: 'Allahabad High Court', bench: 'Lucknow Bench' });
    expect(old.caseDetails).toBeUndefined();
  });
});
