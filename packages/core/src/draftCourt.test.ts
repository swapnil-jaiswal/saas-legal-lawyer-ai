import { describe, expect, it } from 'vitest';
import { emptyMatter } from './matterOps';
import { draftCourtOf, withDraftCourt } from './draftCourt';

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
});
