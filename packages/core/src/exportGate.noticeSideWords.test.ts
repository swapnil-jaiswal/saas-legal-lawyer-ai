// Check and download warns when a notice body still calls the sides the petitioner and the respondent.
import { describe, expect, it } from 'vitest';
import { exportGate } from './exportGate';
import { emptyMatter } from './matterOps';
import { COURT_TEMPLATE_DATA } from './templateData';
import type { CourtTemplateV1 } from './courtFormat';
import type { MatterBodyV1 } from './matter';

const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
const body = (text: string, docTypeId = 'notice_ni_138'): MatterBodyV1 => ({
  ...emptyMatter(), paperLayout: 2, docTypeId,
  docAnswers: { cheque_amount: '1,25,000', filed_under: 'Section 138 of the Negotiable Instruments Act' },
  sections: {
    notice_subject: { sectionId: 'notice_subject', status: 'approved', currentRev: 1, staleBecause: null, revisions: [{
      rev: 1, createdAt: '2031-01-01T00:00:00.000Z', instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'ns-1', text: 'Invented subject.', factIds: [], basis: null }] }] },
    notice_body: { sectionId: 'notice_body', status: 'approved', currentRev: 1, staleBecause: null, revisions: [{
      rev: 1, createdAt: '2031-01-01T00:00:00.000Z', instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'nb-1', text, factIds: [], basis: null }] }] },
  } as never,
});
const gate = (m: MatterBodyV1, documentId = 'notice_ni_138') => exportGate({
  matter: m, template: template(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: { items: [], complete: true }, importPending: false, defects: [], documentId,
});
const item = (m: MatterBodyV1, documentId = 'notice_ni_138') =>
  gate(m, documentId).items.find((one) => one.id === 'notice_side_words');

describe('the notice side words warning', () => {
  it('warns, never blocks, a notice body that says the petitioner or the respondent', () => {
    const m = body('The petitioner issued this notice. The respondent ignored it.');
    expect(item(m)?.status).toBe('warn');
    expect(gate(m).blockedBy).not.toContain('notice_side_words');
  });

  it('passes a notice body that names the sides as my client and you', () => {
    expect(item(body('My client issued this notice. You ignored it.'))?.status).toBe('pass');
  });

  it('passes a notice body that says the words only inside a quotation or a case title', () => {
    expect(item(body('The court held, “the petitioner must prove the cheque”. You ignored it.'))?.status).toBe('pass');
    expect(item(body('The petitioner v. the respondent was dismissed. You ignored it.'))?.status).toBe('pass');
  });

  it('warns in Hindi words too', () => {
    expect(item(body('याची ने यह नोटिस दिया।'))?.status).toBe('warn');
  });

  it('is not reported for an old draft, which keeps the checks it had', () => {
    const { paperLayout: _layout, ...old } = body('The petitioner issued this notice. The respondent ignored it.');
    expect(item(old)).toBeUndefined();
  });

  it('is not reported for a paper that is not a notice', () => {
    expect(item(body('The petitioner issued this notice.', undefined), 'petition')).toBeUndefined();
  });

  it('warns for PETITIONER and RESPONDENT in block capitals', () => {
    expect(item(body('PETITIONER issued this notice. RESPONDENT ignored it.'))?.status).toBe('warn');
  });

  it('names the Hindi words in Hindi for a Hindi draft', () => {
    const m = { ...body('याची ने यह नोटिस दिया।'), draftLanguage: 'hi' as const };
    expect(item(m)?.detail).toEqual(['याची']);
  });

  it('still warns and names the word when the form to suggest is not sure', () => {
    const m = { ...body('याचीगण से शुल्क लिया गया।'), draftLanguage: 'hi' as const };
    expect(item(m)?.status).toBe('warn');
    expect(item(m)?.detail).toEqual(['याचीगण']);
  });
});
