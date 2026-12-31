// A notice body that still calls the sides the petitioner and the respondent: the finder names the sentences that
// can be changed, and the replacer changes them to my client / I and you, never inside a quotation or a case title.
import { describe, expect, it } from 'vitest';
import { findNoticeSideWords, noticeRequestParties, noticeSideWordsFor, previewNoticeSideWords } from './noticeSideWords';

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
    expect(findNoticeSideWords('The notice went only to the proforma respondent.')).toEqual([]);
    expect(findNoticeSideWords('औपचारिक प्रतिवादी को सूचना दी गई।')).toEqual([]);
  });

  it('does not point at a third person: a party of a body, another case, or a numbered respondent', () => {
    expect(findNoticeSideWords('The petitioner bank honoured the cheque in that case.')).toEqual([]);
    expect(findNoticeSideWords('The State Bank of India was the respondent bank in that case.')).toEqual([]);
    expect(findNoticeSideWords('In that case the respondent was acquitted on appeal.')).toEqual([]);
    expect(findNoticeSideWords('Respondent No. 2, the drawer, issued the cheque.')).toEqual([]);
    expect(findNoticeSideWords('The court held that the respondent of another case must pay.')).toEqual([]);
  });

  it('finds our own role word that follows a finished case title', () => {
    const text = 'The court relied on Mirel Tandakar v. Zorvan Quillfeather the petitioner must pay.';
    expect(findNoticeSideWords(text).map((hit) => hit.side)).toEqual(['sender']);
    const plan = previewNoticeSideWords([{ id: 'p', text }], EN_ADV);
    expect(plan.paragraphs[0]?.text).toBe(
      'The court relied on Mirel Tandakar v. Zorvan Quillfeather my client must pay.');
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

  it('keeps the number of the sides right: plural words and the sender as object', () => {
    const plural = [{ id: 'p1', text: 'The respondents owe the petitioners Rs 2,00,000.' }];
    expect(previewNoticeSideWords(plural, EN_SELF).paragraphs[0]?.text).toBe('You owe us Rs 2,00,000.');
    expect(previewNoticeSideWords(plural, EN_ADV).paragraphs[0]?.text).toBe('You owe my clients Rs 2,00,000.');
    const subject = [{ id: 'p1', text: 'The petitioners owe the respondents Rs 2,00,000.' }];
    expect(previewNoticeSideWords(subject, EN_SELF).paragraphs[0]?.text).toBe('We owe you Rs 2,00,000.');
  });

  it('takes the case its sentence gives the sender, and suggests nothing when the case form is not sure', () => {
    const NOTICES = ['notice_ni_138', 'notice_tpa_106'] as const;
    const selfWords = (docTypeId: string, draftLanguage: 'en' | 'hi') =>
      noticeSideWordsFor({ caseDetails: {}, draftLanguage }, docTypeId);
    for (const docTypeId of NOTICES) {
      const maybeSubject = previewNoticeSideWords([{ id: 'p1', text: 'The respondent paid the petitioner.' }],
        selfWords(docTypeId, 'en'));
      expect(maybeSubject.paragraphs[0]?.text).toBe('You paid me.');
      expect(maybeSubject.changes).toEqual([
        { paragraphId: 'p1', before: 'The respondent paid the petitioner.', after: 'You paid me.' },
      ]);
      const pluralObject = previewNoticeSideWords([{ id: 'p1', text: 'The respondents paid the petitioners.' }],
        selfWords(docTypeId, 'en'));
      expect(pluralObject.paragraphs[0]?.text).toBe('You paid us.');
      const pluralSubject = previewNoticeSideWords([{ id: 'p1', text: 'याचीगण प्रतिवादीगण को रुपये दें।' }],
        selfWords(docTypeId, 'hi'));
      expect(pluralSubject.paragraphs[0]?.text).toBe('हम आप को रुपये दें।');
      const objectWithKo = previewNoticeSideWords([{ id: 'p1', text: 'प्रतिवादीगण याचीगण को रुपये दें।' }],
        selfWords(docTypeId, 'hi'));
      expect(objectWithKo.paragraphs[0]?.text).toBe('आप हमें रुपये दें।');
    }
    const withNe = previewNoticeSideWords([{ id: 'p1', text: 'याचीगण ने नोटिस दिया।' }], selfWords('notice_tpa_106', 'hi'));
    expect(withNe.paragraphs[0]?.text).toBe('हमने नोटिस दिया।');
    const hiUnsure = [{ id: 'p1', text: 'याचीगण से शुल्क लिया गया।' }];
    expect(findNoticeSideWords(hiUnsure[0]!.text).map((hit) => hit.side)).toEqual(['sender']);
    expect(previewNoticeSideWords(hiUnsure, selfWords('notice_ni_138', 'hi')).changes).toEqual([]);
    expect(previewNoticeSideWords(hiUnsure, selfWords('notice_ni_138', 'hi')).paragraphs).toEqual(hiUnsure);
    const enUnsure = [{ id: 'p1', text: 'The petitioner.' }];
    expect(findNoticeSideWords(enUnsure[0]!.text).map((hit) => hit.side)).toEqual(['sender']);
    expect(previewNoticeSideWords(enUnsure, selfWords('notice_ni_138', 'en')).changes).toEqual([]);
  });

  it('notices nothing when the body already says sender and addressee words', () => {
    const plan = previewNoticeSideWords([{ id: 'p1', text: 'My client issued a notice. You ignored it.' }], EN_ADV);
    expect(plan.changes).toEqual([]);
  });
});

describe('the notice side words in block capitals and possessives', () => {
  it('finds PETITIONER and RESPONDENT in block capitals', () => {
    const hits = findNoticeSideWords('PETITIONER issued this notice. RESPONDENT ignored it.');
    expect(hits.map((hit) => hit.side)).toEqual(['sender', 'addressee']);
    const plan = previewNoticeSideWords([{ id: 'p1', text: 'PETITIONER issued this notice. RESPONDENT ignored it.' }], EN_ADV);
    expect(plan.paragraphs[0]?.text).toBe('My client issued this notice. You ignored it.');
  });

  it('replaces a possessive respondent with Your, never You\'s', () => {
    const plan = previewNoticeSideWords([{ id: 'p1', text: "The respondent's cheque was dishonoured." }], EN_ADV);
    expect(plan.changes).toEqual([
      { paragraphId: 'p1', before: "The respondent's cheque was dishonoured.", after: 'Your cheque was dishonoured.' },
    ]);
    expect(plan.paragraphs[0]?.text).toBe('Your cheque was dishonoured.');
  });

  it('leaves the case title alone while changing the party words around it', () => {
    const text = 'The petitioner relies on Mirel Tandakar v. Zorvan Quillfeather and the respondent must pay.';
    expect(findNoticeSideWords(text).map((hit) => hit.side)).toEqual(['sender', 'addressee']);
    const plan = previewNoticeSideWords([{ id: 'p', text }], EN_ADV);
    expect(plan.paragraphs[0]?.text).toBe(
      'My client relies on Mirel Tandakar v. Zorvan Quillfeather and you must pay.');
  });

  it('finds the feminine Hindi respondent word प्रतिवादिनी', () => {
    expect(findNoticeSideWords('प्रतिवादिनी ने उत्तर नहीं दिया।').map((hit) => hit.side)).toEqual(['addressee']);
    const plan = previewNoticeSideWords([{ id: 'p1', text: 'प्रतिवादिनी ने उत्तर नहीं दिया।' }], HI_ADV);
    expect(plan.paragraphs[0]?.text).toBe('आपने उत्तर नहीं दिया।');
  });
});

describe('a notice request keeps its own party roles, and Hindi titles keep every court word form', () => {
  it('names every party sender or addressee in a notice request, and a proforma party keeps its own role', () => {
    const parties = noticeRequestParties([
      { role: 'petitioner', name: 'A' }, { role: 'respondent', name: 'B' }, { role: 'proforma_respondent', name: 'C' },
    ]);
    expect(parties.map((party) => party.role)).toEqual(['sender', 'addressee', 'proforma_respondent']);
  });

  it('leaves Hindi feminine and plural court words inside a case title alone', () => {
    expect(findNoticeSideWords('याची बनाम प्रत्यर्थिनी खारिज हुआ।')).toEqual([]);
    expect(findNoticeSideWords('प्रतिवादिनीगण बनाम याची खारिज हुआ।')).toEqual([]);
    expect(findNoticeSideWords('प्रत्यर्थिनीगण बनाम याची खारिज हुआ।')).toEqual([]);
    expect(findNoticeSideWords('प्रत्यर्थिनियों ने उत्तर नहीं दिया।').map((hit) => hit.side)).toEqual(['addressee']);
    expect(findNoticeSideWords('याची बनाम प्रत्यर्थिनी खारिज हुआ। प्रत्यर्थिनी ने उत्तर नहीं दिया।').map((hit) => hit.side))
      .toEqual(['addressee']);
    const title = 'याची बनाम प्रत्यर्थिनी खारिज हुआ।';
    const plan = previewNoticeSideWords([{ id: 'p1', text: title }],
      noticeSideWordsFor({ caseDetails: { advocateName: 'Invented Advocate' }, draftLanguage: 'hi' }, 'notice_ni_138'));
    expect(plan.changes).toEqual([]);
    expect(plan.paragraphs).toEqual([{ id: 'p1', text: title }]);
  });
});

describe('the message for a notice body naming the court words tells the advocate to change them', () => {
  it('says in English and Hindi to change the words to my client / you', async () => {
    const { messageFor } = await import('./messages');
    const { hindiMessageFor } = await import('./messagesHi');
    expect(messageFor('notice_side_words')).toContain('my client');
    expect(messageFor('notice_side_words')).toContain('you');
    expect(hindiMessageFor('notice_side_words')).toContain('मेरे मुवक्किल');
    expect(hindiMessageFor('notice_side_words')).toContain('आप');
  });
});
