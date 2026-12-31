// Check and download warns, for a new notice only, when the notice body speaks to a court. It never blocks, never
// warns on a court that is named or spoken about, and an old draft keeps exactly the checks it had.
import { describe, expect, it } from 'vitest';
import { exportGate } from './exportGate';
import { emptyMatter } from './matterOps';
import { findNoticeCourtWords } from './noticeSideWords';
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
  gate(m, documentId).items.find((one) => one.id === 'notice_court_words');

describe('the notice court words warning', () => {
  it('warns, never blocks, a notice body that says Hon\'ble Court', () => {
    const m = body('You are requested to pay; failing which my client will approach this Hon\'ble Court.');
    expect(item(m)?.status).toBe('warn');
    expect(gate(m).blockedBy).not.toContain('notice_court_words');
    expect(item(m)?.detail).toEqual(['this Hon\'ble Court']);
  });

  it('finds the court words in any case, with any apostrophe, line breaks and double spaces', () => {
    expect(findNoticeCourtWords('HON’BLE  COURT is asked to act.').map((h) => h.text)).toEqual(['HON’BLE COURT']);
    expect(findNoticeCourtWords("Honble\nCourt may be pleased to order.").map((h) => h.text))
      .toEqual(['Honble Court', 'may be pleased to']);
    expect(findNoticeCourtWords('Most respectfully submitted before you.').map((h) => h.text))
      .toEqual(['Most respectfully submitted']);
    expect(findNoticeCourtWords('My Lord, hear the drawer.').map((h) => h.text)).toEqual(['My Lord']);
    expect(findNoticeCourtWords('माननीय न्यायालय के समक्ष।').map((h) => h.text)).toEqual(['माननीय न्यायालय']);
    expect(findNoticeCourtWords('माननीय अदालत का आदेश।')).toEqual([]);
    expect(findNoticeCourtWords('सादर प्रार्थना है।').map((h) => h.text)).toEqual(['सादर प्रार्थना']);
  });

  it('passes a notice body that names a court or speaks about it', () => {
    expect(findNoticeCourtWords("The Hon'ble Supreme Court has held so.")).toEqual([]);
    expect(findNoticeCourtWords("The Hon'ble High Court of Judicature at Nyayapur has the record.")).toEqual([]);
    expect(findNoticeCourtWords('The court of competent jurisdiction shall decide.')).toEqual([]);
    expect(findNoticeCourtWords('The court held that the drawer must pay. My client wrote twice.')).toEqual([]);
    expect(item(body('The drawer owes my client money. The court held that such a notice is valid.'))?.status).toBe('pass');
  });

  it('finds Hon. Court written with a full stop', () => {
    expect(findNoticeCourtWords('My client will approach Hon. Court at the next hearing.')).toEqual([]);
    expect(findNoticeCourtWords('Hon. Court may be pleased to order. My client wrote twice.').map((h) => h.text))
      .toEqual(['Hon. Court', 'may be pleased to']);
  });

  it('passes a notice that speaks of a court, and warns on one that speaks to it', () => {
    expect(findNoticeCourtWords('My client will file a complaint before the Hon\'ble Court at Lucknow.')).toEqual([]);
    expect(findNoticeCourtWords('The proceedings before the Hon\'ble Court were adjourned.')).toEqual([]);
    expect(findNoticeCourtWords('The order passed in another matter by the Hon\'ble Court is on record.')).toEqual([]);
    expect(findNoticeCourtWords('What a court held in the earlier matter does not bind my client.')).toEqual([]);
    expect(findNoticeCourtWords('My client will approach this Hon\'ble Court if you do not pay.')
      .map((h) => h.text)).toEqual(['this Hon\'ble Court']);
    expect(item(body('My client will approach Hon. Court if you do not pay.'))?.status).toBe('pass');
    expect(item(body('My client will file a complaint before the Hon\'ble Court at Lucknow.'))?.status).toBe('pass');
  });

  it('passes on what a court held, with the holding word after the court word or before it with by', () => {
    expect(findNoticeCourtWords("The Hon'ble Court held that the drawer must pay.")).toEqual([]);
    expect(findNoticeCourtWords("The order was passed by the Hon'ble Court in another matter.")).toEqual([]);
    expect(findNoticeCourtWords("In a different case the Hon'ble Court held that such a notice is valid.")).toEqual([]);
    expect(findNoticeCourtWords("As held by the Hon'ble Court, the drawer must pay.")).toEqual([]);
    expect(findNoticeCourtWords('माननीय न्यायालय ने कहा था कि ऐसा नोटिस वैध है।')).toEqual([]);
  });

  it('still warns when an ordinary word like recorded or found stands before a prayer', () => {
    expect(findNoticeCourtWords("The facts recorded above show that this Hon'ble Court may be pleased to pass orders.")
      .map((h) => h.text)).toEqual(["this Hon'ble Court", 'may be pleased to']);
    expect(findNoticeCourtWords("It is found that this Hon'ble Court may be pleased to order.").map((h) => h.text))
      .toEqual(["this Hon'ble Court", 'may be pleased to']);
  });

  it('passes the words inside a quotation and a case title', () => {
    expect(findNoticeCourtWords('It was said, "this Hon\'ble Court may be pleased to act". You must pay.')).toEqual([]);
    expect(findNoticeCourtWords('Mirel Tandakar v. My Lord Textiles was dismissed.')).toEqual([]);
    expect(item(body('It was said, “may be pleased to” in that order. You owe my client.'))?.status).toBe('pass');
  });

  it('reads the notice subject as well as the body', () => {
    const clean = body('The drawer owes my client money.');
    const withSubject = (text: string): MatterBodyV1 => ({
      ...clean,
      sections: { ...clean.sections, notice_subject: { sectionId: 'notice_subject', status: 'approved',
        currentRev: 1, staleBecause: null, revisions: [{ rev: 1, createdAt: '2031-01-01T00:00:00.000Z', instruction: null,
          model: null, promptVersion: null,
          paragraphs: [{ id: 'ns-1', text, factIds: [], basis: null }] }] } } as never,
    });
    expect(item(clean)?.status).toBe('pass');
    const subject = withSubject("Subject: my client will approach this Hon'ble Court.");
    expect(item(subject)?.status).toBe('warn');
    expect(item(subject)?.detail).toEqual(["this Hon'ble Court"]);
    expect(gate(subject).blockedBy).not.toContain('notice_court_words');
  });

  it('is not reported for an old draft, which keeps the checks it had', () => {
    const { paperLayout: _layout, ...old } = body('My client will approach this Hon\'ble Court.');
    expect(item(old)).toBeUndefined();
  });

  it('is not reported for a paper that is not a notice', () => {
    expect(item(body('My client will approach this Hon\'ble Court.', 'petition'), 'petition')).toBeUndefined();
  });

  it('passes a notice that moves, approaches, files before, complains to or appears before the court', () => {
    expect(findNoticeCourtWords('My client will move the Hon\'ble Court if you do not pay.')).toEqual([]);
    expect(findNoticeCourtWords('My client will approach the Hon\'ble Court next week.')).toEqual([]);
    expect(findNoticeCourtWords('My client will complain to the Hon\'ble Court if you do not pay.')).toEqual([]);
    expect(findNoticeCourtWords('My client will file before the Hon\'ble Court at Patna.')).toEqual([]);
    expect(findNoticeCourtWords('My client will appear before the Hon\'ble Court on that day.')).toEqual([]);
    expect(findNoticeCourtWords('The proceedings in or before the Hon\'ble Court are still pending.')).toEqual([]);
    expect(findNoticeCourtWords('You did not comply with the Hon\'ble Court\'s order.')).toEqual([]);
    expect(findNoticeCourtWords('The order of the Hon\'ble Court is on record.')).toEqual([]);
    expect(findNoticeCourtWords('The Hon\'ble Court of the Judicial Magistrate has the record.')).toEqual([]);
    expect(findNoticeCourtWords('मेरे मुवक्किल माननीय न्यायालय में शिकायत दाखिल करेंगे।')).toEqual([]);
    expect(findNoticeCourtWords('You may be pleased to know that my client will allow another week for payment.')).toEqual([]);
  });

  it('warns on a direct request to the court in English and Hindi', () => {
    expect(findNoticeCourtWords('We ask this Hon\'ble Court to take another matter off the list.').map((h) => h.text))
      .toEqual(['this Hon\'ble Court']);
    expect(findNoticeCourtWords('We respectfully request this Hon\'ble Court at Navapur to grant costs.')
      .map((h) => h.text)).toEqual(['this Hon\'ble Court']);
    expect(findNoticeCourtWords('We respectfully request the Hon\'ble Court at Navapur to grant costs.')
      .map((h) => h.text).length).toBeGreaterThan(0);
    expect(findNoticeCourtWords('We respectfully ask the Court to grant costs.').map((h) => h.text))
      .toEqual(['the Court']);
    expect(findNoticeCourtWords('We respectfully ask the Court to pass an order.').map((h) => h.text))
      .toEqual(['the Court']);
    expect(findNoticeCourtWords('We respectfully request the Court to direct payment.').map((h) => h.text))
      .toEqual(['the Court']);
    expect(findNoticeCourtWords('हम न्यायालय से खर्च दिलाने का अनुरोध करते हैं।').map((h) => h.text))
      .toEqual(['न्यायालय']);
    expect(findNoticeCourtWords('हम न्यायालय से खर्च की प्रार्थना करते हैं।').map((h) => h.text))
      .toEqual(['न्यायालय']);
    expect(findNoticeCourtWords('माननीय न्यायालय से प्रार्थना है कि खर्च दिलाया जाए।').map((h) => h.text))
      .toEqual(['माननीय न्यायालय']);
    expect(findNoticeCourtWords('Most respectfully prayed that the drawer be directed to pay.').map((h) => h.text))
      .toEqual(['Most respectfully prayed']);
  });

  it('warns on this Hon\'ble Court in any sentence not quoted and on the bare court word', () => {
    expect(findNoticeCourtWords('This Hon\'ble Court has the record of the drawer.').map((h) => h.text))
      .toEqual(['This Hon\'ble Court']);
    expect(findNoticeCourtWords('The drawer owes my client; the Hon\'ble Court is closed today.').map((h) => h.text))
      .toEqual(['the Hon\'ble Court']);
    expect(findNoticeCourtWords('Hon\'ble Court, the drawer owes my client.').map((h) => h.text))
      .toEqual(['Hon\'ble Court']);
    expect(findNoticeCourtWords('This Hon\'ble Court held that the drawer must pay.').map((h) => h.text))
      .toEqual(['This Hon\'ble Court']);
  });

  it('applies an exemption only to the court words it stands beside, not the whole sentence', () => {
    expect(findNoticeCourtWords('The Hon\'ble Court held that the drawer must pay and may be pleased to order costs.')
      .map((h) => h.text)).toEqual(['may be pleased to']);
  });
});
