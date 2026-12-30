// Facts, dates and pasted text: the interface words of this area in English and Hindi. Every key starts with "facts.".
// The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const factsWords: UiCatalogue = {
  // The facts and dates editor.
  'facts.heading': { en: 'Facts', hi: 'तथ्य' },
  'facts.fact_label': { en: 'Fact', hi: 'तथ्य' },
  'facts.confirm': { en: 'Confirm', hi: 'पुष्ट करें' },
  'facts.confirmed': { en: 'Confirmed', hi: 'पुष्ट' },
  'facts.delete': { en: 'Delete', hi: 'हटाएँ' },
  'facts.no_facts': { en: 'No facts yet', hi: 'अभी कोई तथ्य नहीं है।' },
  'facts.no_facts_hint': {
    en: 'Use "Check what will be sent" in The order and the facts to extract facts.',
    hi: 'तथ्य निकालने के लिए "आदेश और तथ्य" में "जो भेजा जाएगा उसे जाँचें" पर जाएँ।',
  },
  'facts.add_fact': { en: 'Add fact', hi: 'तथ्य जोड़ें' },
  'facts.dates_heading': { en: 'List of dates', hi: 'तारीखों की सूची' },
  'facts.date_as_written': { en: 'Date as written', hi: 'तिथि जैसी लिखी है' },
  'facts.date_label': { en: 'Date', hi: 'तिथि' },
  'facts.event_label': { en: 'Event', hi: 'घटना' },
  'facts.no_dates': { en: 'No dates yet', hi: 'अभी कोई तिथि नहीं है।' },
  'facts.add_date': { en: 'Add date', hi: 'तिथि जोड़ें' },
  // The count of facts confirmed, one line above the list of facts. One fact is said in words, not counted.
  'facts.count': { en: '{confirmed} of {total} facts confirmed', hi: '{total} में से {confirmed} तथ्य पुष्ट' },
  'facts.count_one_unconfirmed': { en: '1 fact, not confirmed yet', hi: '1 तथ्य, अभी पुष्ट नहीं' },
  'facts.count_one_confirmed': { en: '1 fact, confirmed', hi: '1 तथ्य, पुष्ट' },
  // The month names, for a date written out in words under its box (dateWords.ts), in calendar order.
  'facts.month.january': { en: 'January', hi: 'जनवरी' },
  'facts.month.february': { en: 'February', hi: 'फरवरी' },
  'facts.month.march': { en: 'March', hi: 'मार्च' },
  'facts.month.april': { en: 'April', hi: 'अप्रैल' },
  'facts.month.may': { en: 'May', hi: 'मई' },
  'facts.month.june': { en: 'June', hi: 'जून' },
  'facts.month.july': { en: 'July', hi: 'जुलाई' },
  'facts.month.august': { en: 'August', hi: 'अगस्त' },
  'facts.month.september': { en: 'September', hi: 'सितंबर' },
  'facts.month.october': { en: 'October', hi: 'अक्टूबर' },
  'facts.month.november': { en: 'November', hi: 'नवंबर' },
  'facts.month.december': { en: 'December', hi: 'दिसंबर' },

  // The paste screen.
  'facts.paste_heading': { en: 'Paste the matter', hi: 'मुकदमा चिपकाएँ' },
  'facts.paste_intro': {
    en: 'Paste the impugned order and the bare facts as you have them. The interview follows.',
    hi: 'आक्षेपित आदेश और जो मूल तथ्य आपके पास हैं, उन्हें चिपकाएँ। इसके बाद सवाल-जवाब का दौर चलेगा।',
  },
  'facts.need_party': {
    en: 'Add at least one party to the register.',
    hi: 'रजिस्टर में कम से कम एक पक्ष जोड़ें।',
  },
  'facts.stale_preview': {
    en: 'The preview is out of date. Refresh it before you send.',
    hi: 'पूर्वावलोकन पुराना हो गया है। भेजने से पहले उसे ताज़ा करें।',
  },
  'facts.paste_intro_notice': {
    en: 'Paste any order or document the notice rests on, and the bare facts as you have them. The interview follows.',
    hi: 'जिस आदेश या दस्तावेज़ पर नोटिस आधारित है वह, और तथ्य जैसे आपके पास हैं, यहाँ चिपकाएँ। इसके बाद प्रश्न पूछे जाएँगे।' },
  'facts.paste_intro_reply': {
    en: 'Paste the written statement or reply you are answering, and the bare facts as you have them. The interview follows.',
    hi: 'जिस लिखित कथन या जवाब का उत्तर दिया जा रहा है उसे, और तथ्य जैसे आपके पास हैं, यहाँ चिपकाएँ। इसके बाद प्रश्न पूछे जाएँगे।' },
  'facts.paste_intro_counter_affidavit': {
    en: 'Paste the counter affidavit you are answering, and the bare facts as you have them. The interview follows.',
    hi: 'जिस प्रति शपथपत्र का उत्तर दिया जा रहा है उसे, और तथ्य जैसे आपके पास हैं, यहाँ चिपकाएँ। इसके बाद प्रश्न पूछे जाएँगे।' },
  'facts.reply_document': {
    en: 'Written statement or reply you are answering (optional)',
    hi: 'जिस लिखित कथन या जवाब का उत्तर दिया जा रहा है (वैकल्पिक)' },
  'facts.counter_affidavit_document': {
    en: 'Counter affidavit you are answering (optional)',
    hi: 'जिस प्रति शपथपत्र का उत्तर दिया जा रहा है (वैकल्पिक)' },
  'facts.paste_intro_petition': {
    en: 'Paste the petition the counter affidavit answers and the bare facts as you have them. The interview follows.',
    hi: 'जिस याचिका का प्रति शपथपत्र उत्तर है, उसे और तथ्य जैसे आपके पास हैं, यहाँ चिपकाएँ। इसके बाद प्रश्न पूछे जाएँगे।' },
  'facts.petition_answered': { en: 'Petition answered (optional)', hi: 'जिस याचिका का उत्तर है (वैकल्पिक)' },
  'facts.upload_petition': { en: 'Upload the petition', hi: 'याचिका अपलोड करें' },
  'facts.notice_document': { en: 'Order or document (optional)', hi: 'आदेश या दस्तावेज़ (वैकल्पिक)' },
  'facts.upload_document': { en: 'Upload the document', hi: 'दस्तावेज़ अपलोड करें' },
  'facts.impugned_order': { en: 'Impugned order', hi: 'आक्षेपित आदेश' },
  'facts.bare_facts': { en: 'Bare facts', hi: 'मूल तथ्य' },
  'facts.names_found': { en: 'Names found in the text', hi: 'पाठ में मिले नाम' },
  'facts.add_name_to_register': { en: 'Add {name} to register', hi: '{name} को रजिस्टर में जोड़ें' },
  'facts.refresh_preview': { en: 'Refresh preview', hi: 'पूर्वावलोकन ताज़ा करें' },
  'facts.send': { en: 'Send', hi: 'भेजें' },
  'facts.changed_since_preview': {
    en: 'The text changed after the preview was made. Refresh it to see the current wording.',
    hi: 'पूर्वावलोकन बनने के बाद पाठ बदल गया है। मौजूदा शब्द देखने के लिए उसे ताज़ा करें।',
  },
  // translator: check
  'facts.fact_deleted': { en: 'The fact was deleted.', hi: 'तथ्य हटा दिया गया।' },
  'facts.date_deleted': { en: 'The date was deleted.', hi: 'तिथि हटा दी गई।' },
  'facts.undo_delete': { en: 'Undo delete', hi: 'हटाना वापस लें' },
  // translator: check
  'facts.date_differs': {
    en: 'The date as written and the date chosen are different days.',
    hi: 'जैसी लिखी तिथि और चुनी गई तिथि अलग-अलग दिन हैं।',
  },
  // translator: check
  'facts.date_not_in_calendar': { en: 'This date is not in the calendar.', hi: 'यह तिथि कैलेंडर में नहीं है।' },
}
