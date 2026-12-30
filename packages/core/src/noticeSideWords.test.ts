// A notice body that still calls the sides the petitioner and the respondent: the finder names the sentences that
// can be changed, and the replacer changes them to my client / I and you, never inside a quotation or a case title.
import { describe, expect, it } from 'vitest';
import { findNoticeSideWords, noticeSideWordsFor, previewNoticeSideWords } from './noticeSideWords';

const EN_ADV = noticeSideWordsFor({ caseDetails: { advocateName: 'Invented Advocate' }, draftLanguage: 'en' }, 'notice_ni_138');
const EN_SELF = noticeSideWordsFor({ caseDetails: {}, draftLanguage: 'en' }, 'notice_tpa_106');
const HI_ADV = noticeSideWordsFor({ caseDetails: { advocateName: 'Invented Advocate' }, draftLanguage: 'hi' }, 'notice_ni_138');
const HI_SELF = noticeSideWordsFor({ caseDetails: {}, draftLanguage: 'hi' }, 'notice_tpa_106');

describe('the words a notice uses for its two sides', () => {
  it('names the sender my client with an advocate and I without one', () => {
    expect(EN_ADV).toEqual({ sender: 'my client', addressee: 'you', addresseeSide: 'the drawer', hindi: false });
    expect(EN_SELF).toEqual({ sender: 'I', addressee: 'you', addresseeSide: 'the addressee', hindi: false });
  });

  it('speaks Hindi in a Hindi draft', () => {
    expect(HI_ADV).toEqual({ sender: 'मेरे मुवक्किल', addressee: 'आप', addresseeSide: 'चेक जारी करने वाला', hindi: true });
    expect(HI_SELF).toEqual({ sender: 'मैं', addressee: 'आप', addresseeSide: 'प्राप्तकर्ता', hindi: true });
  });
});

describe('finding the court words in a notice body', () => {
  it('finds the petitioner and the respondent, singular and plural', () => {
    const hits = findNoticeSideWords('The petitioner issued this notice. The respondents ignored it.');
    expect(hits.map((hit) => hit.side)).toEqual(['sender', 'addressee']);
    expect(hits.map((hit) => hit.text)).toEqual(['The petitioner', 'The respondents']);
  });

  it('finds the Hindi words', () => {
    const hits = findNoticeSideWords('याची ने यह नोटिस दिया। प्रतिवादी ने इसे अनदेखा किया।');
    expect(hits.map((hit) => hit.side)).toEqual(['sender', 'addressee']);
    expect(hits.map((hit) => hit.text)).toEqual(['याची', 'प्रतिवादी']);
  });

  it('leaves words inside a quotation alone', () => {
    const text = 'The court said, “The petitioner must prove the cheque.” The respondent replied.';
    const hits = findNoticeSideWords(text);
    expect(hits.map((hit) => hit.side)).toEqual(['addressee']);
    expect(findNoticeSideWords('It was held that "the petitioner is a payee" in that case.')).toEqual([]);
  });

  it('leaves words inside a case title alone', () => {
    expect(findNoticeSideWords('The petitioner v. the respondent was dismissed.')).toEqual([]);
    expect(findNoticeSideWords('In Mirel Tandakar v. the respondent the court held so.')).toEqual([]);
    expect(findNoticeSideWords('याची बनाम प्रतिवादी खारिज हुआ।')).toEqual([]);
  });

  it('leaves a proforma respondent alone', () => {
    expect(findNoticeSideWords('The notice went to the proforma respondent and to the respondent.')).toEqual([]);
    expect(findNoticeSideWords('औपचारिक प्रतिवादी को सूचना दी गई।')).toEqual([]);
  });
});

describe('previewing and applying the replacement', () => {
  const paragraphs = [
    { id: 'p1', text: 'The petitioner issued a notice. The respondent ignored it.' },
    { id: 'p2', text: 'The court held, “The petitioner must prove the cheque.”' },
  ];

  it('previews every changed sentence with an advocate', () => {
    const plan = previewNoticeSideWords(paragraphs, EN_ADV);
    expect(plan.changes).toEqual([
      { paragraphId: 'p1', before: 'The petitioner issued a notice.', after: 'My client issued a notice.' },
      { paragraphId: 'p1', before: 'The respondent ignored it.', after: 'You ignored it.' },
    ]);
    expect(plan.paragraphs).toEqual([
      { id: 'p1', text: 'My client issued a notice. You ignored it.' },
      { id: 'p2', text: 'The court held, “The petitioner must prove the cheque.”' },
    ]);
  });

  it('uses I without an advocate and leaves a quotation byte for byte', () => {
    const plan = previewNoticeSideWords(paragraphs, EN_SELF);
    expect(plan.changes.map((change) => change.after)).toEqual(['I issued a notice.', 'You ignored it.']);
    expect(plan.paragraphs[1]).toEqual(paragraphs[1]);
  });

  it('gives nothing to change when every word is quoted or in a case title', () => {
    const plan = previewNoticeSideWords([{ id: 'p1', text: 'The petitioner v. the respondent was dismissed. The court said, “the respondent paid”.' }], EN_ADV);
    expect(plan.changes).toEqual([]);
    expect(plan.paragraphs).toEqual([{ id: 'p1', text: 'The petitioner v. the respondent was dismissed. The court said, “the respondent paid”.' }]);
  });

  it('replaces the Hindi words and joins मैं and आप with ने', () => {
    const hi = [{ id: 'p1', text: 'याची ने नोटिस दिया। प्रतिवादी ने इसे अनदेखा किया।' }];
    const plan = previewNoticeSideWords(hi, HI_ADV);
    expect(plan.paragraphs[0]?.text).toBe('मेरे मुवक्किल ने नोटिस दिया। आपने इसे अनदेखा किया।');
    const self = previewNoticeSideWords(hi, HI_SELF);
    expect(self.paragraphs[0]?.text).toBe('मैंने नोटिस दिया। आपने इसे अनदेखा किया।');
  });

  it('notices nothing when the body already says sender and addressee words', () => {
    const plan = previewNoticeSideWords([{ id: 'p1', text: 'My client issued a notice. You ignored it.' }], EN_ADV);
    expect(plan.changes).toEqual([]);
  });
});
