// The download panel's notes, in the interface words of this piece: the calm list an advocate reads before the file is
// written. English and Hindi, nothing here a value of the matter: a place, a date or a party name is data and is shown
// by the panel as the data writes it.
import type { UiCatalogue } from '../signaturesNext'

export const notesBeforeDownloadWords: UiCatalogue = {
  'notes_before_download.heading': { en: 'Notes before the download', hi: 'डाउनलोड से पहले की बातें' },
  'notes_before_download.intro': {
    en: 'These are notes, not checks. Nothing here stops the download, and nothing here changes the text.',
    hi: 'ये बातें जाँच नहीं हैं। यहाँ कुछ भी डाउनलोड नहीं रोकता और यहाँ कुछ भी पाठ नहीं बदलता।',
  },
  'notes_before_download.list_label': { en: 'Notes', hi: 'बातें' },
  'notes_before_download.one': { en: '1 note.', hi: '1 बात।' },
  'notes_before_download.many': { en: '{count} notes.', hi: '{count} बातें।' },
  'notes_before_download.open': { en: 'Open the place', hi: 'वह जगह खोलें' },
  'notes_before_download.leave': { en: 'Leave it', hi: 'छोड़ दें' },
  'notes_before_download.left_mark': { en: 'Left', hi: 'छोड़ी गई' },
  'notes_before_download.show_left': { en: 'Show the notes you left ({count})', hi: 'छोड़ी गई बातें दिखाएँ ({count})' },
  'notes_before_download.hide_left': { en: 'Hide the notes you left', hi: 'छोड़ी गई बातें छिपाएँ' },
  'notes_before_download.left_label': { en: 'Notes you left', hi: 'छोड़ी गई बातें' },
  'notes_before_download.restore': { en: 'Show it again', hi: 'फिर दिखाएँ' },

  // What each kind of note says. A fixed sentence, and one fixed word for the thing it is about.
  'notes_before_download.kind.section_party': {
    en: 'This section still names a party as the register no longer does. Correct the name, then approve it.',
    hi: 'इस खंड में किसी पक्षकार का नाम या पक्ष अब रजिस्टर जैसा नहीं है। नाम सुधारें, फिर खंड स्वीकृत करें।', // translator: check
  },
  'notes_before_download.kind.section_stale': {
    en: 'This section is out of date.',
    hi: 'यह खंड पुराना है।',
  },
  'notes_before_download.kind.section_stale.why': {
    en: 'This section is out of date: {reason}.',
    hi: 'यह खंड पुराना है: {reason}।',
  },
  'notes_before_download.kind.part_missing': {
    en: 'This part is empty: {part}.',
    hi: 'यह भाग खाली है: {part}।',
  },
  'notes_before_download.kind.reference_undefined': {
    en: 'A reference to {what} with no date and no number in the paper.',
    hi: '{what} का हवाला है, पर पूरे पत्र में उसकी कोई तारीख और कोई संख्या नहीं।',
  },
  'notes_before_download.what.order': { en: 'the order', hi: 'आदेश' },
  'notes_before_download.what.notice': { en: 'the notice', hi: 'नोटिस' },
  'notes_before_download.what.judgment': { en: 'the judgment', hi: 'निर्णय' },
  'notes_before_download.what.application': { en: 'the application', hi: 'आवेदन' },
  'notes_before_download.what.report': { en: 'the report', hi: 'रिपोर्ट' },
  'notes_before_download.what.letter': { en: 'the letter', hi: 'पत्र' },
  'notes_before_download.what.agreement': { en: 'the agreement', hi: 'करार' }, // translator: check
  'notes_before_download.kind.date_two_forms': {
    en: 'The same date is written two ways here: {first} and {second}.',
    hi: 'एक ही तारीख यहाँ दो तरह से लिखी है: {first} और {second}।',
  },
  'notes_before_download.form.numbers': { en: 'in numbers', hi: 'अंकों में' },
  'notes_before_download.form.names': { en: 'with the month by name', hi: 'महीने के नाम के साथ' },
  'notes_before_download.form.iso': { en: 'with the year first', hi: 'जिसमें पहले वर्ष हो' },
  'notes_before_download.why.list_out_of_order': {
    en: 'This row of the list of dates is earlier than the row above it.',
    hi: 'तारीखों की सूची की यह पंक्ति अपने ऊपर की पंक्ति से पहले की है।',
  },
  'notes_before_download.move_up': { en: 'Move it up to its place', hi: 'इसे ऊपर इसके सही स्थान पर ले जाएँ' },
  'notes_before_download.moved': {
    en: 'The row was moved up. It is now row {row} of the list of dates.',
    hi: 'पंक्ति ऊपर कर दी गई है। अब यह तारीखों की सूची की पंक्ति {row} है।',
  },
  'notes_before_download.why.row_two_days': {
    en: 'The date as written and the date chosen in the calendar are different days. The file prints the date as written.',
    hi: 'लिखी हुई तिथि और कैलेंडर में चुनी हुई तिथि अलग-अलग दिन की हैं। फ़ाइल में वही तिथि छपती है जो लिखी हुई है।',
  },
  'notes_before_download.why.list_after_filing': {
    en: 'This date is after the filing date.',
    hi: 'यह तारीख दायर करने की तारीख के बाद की है।',
  },
  'notes_before_download.why.order_after_filing': {
    en: 'The order under challenge is dated after the filing date.',
    hi: 'जिस आदेश को चुनौती दी गई है, उसकी तारीख दायर करने की तारीख के बाद की है।',
  },
  'notes_before_download.why.hearing_after_filing': {
    en: 'This sentence puts a hearing or an order after the filing date.',
    hi: 'यह वाक्य सुनवाई या आदेश को दायर करने की तारीख के बाद रखता है।',
  },
  'notes_before_download.why.valid_ended': {
    en: 'This says a licence, a lease or a stay is still running, and its last day is before the filing date.',
    hi: 'यह कहता है कि लाइसेंस, पट्टा या स्थगन अभी चल रहा है, जबकि उसका अंतिम दिन दायर करने की तारीख से पहले है।',
  },
  'notes_before_download.kind.party_count.one_petitioner': {
    en: 'The text speaks of petitioners, and this draft has one petitioner.',
    hi: 'पाठ में याचिकाकर्ताओं की बात है, जबकि इस मसौदे में एक ही याचिकाकर्ता है।',
  },
  'notes_before_download.kind.party_count.many_petitioners': {
    en: 'The text speaks of one petitioner, and this draft has more than one.',
    hi: 'पाठ में एक याचिकाकर्ता है, जबकि इस मसौदे में एक से अधिक याचिकाकर्ता हैं।',
  },
  'notes_before_download.kind.party_count.one_appellant': {
    en: 'The text speaks of appellants, and this draft has one appellant.',
    hi: 'पाठ में अपीलार्थियों की बात है, जबकि इस मसौदे में एक ही अपीलार्थी है।',
  },
  'notes_before_download.kind.party_count.many_appellants': {
    en: 'The text speaks of one appellant, and this draft has more than one.',
    hi: 'पाठ में एक अपीलार्थी है, जबकि इस मसौदे में एक से अधिक अपीलार्थी हैं।',
  },
  'notes_before_download.kind.party_count.one_applicant': {
    en: 'The text speaks of applicants, and this draft has one applicant.',
    hi: 'पाठ में आवेदकों की बात है, जबकि इस मसौदे में एक ही आवेदक है।',
  },
  'notes_before_download.kind.party_count.many_applicants': {
    en: 'The text speaks of one applicant, and this draft has more than one.',
    hi: 'पाठ में एक आवेदक है, जबकि इस मसौदे में एक से अधिक आवेदक हैं।',
  },
  'notes_before_download.kind.party_count.one_opposite_party': {
    en: 'The text speaks of opposite parties, and this draft has one opposite party.',
    hi: 'पाठ में प्रत्यर्थियों की बात है, जबकि इस मसौदे में एक ही प्रत्यर्थी है।',
  },
  'notes_before_download.kind.party_count.one_respondent': {
    en: 'The text speaks of respondents, and this draft has one respondent.',
    hi: 'पाठ में प्रतिवादियों की बात है, जबकि इस मसौदे में एक ही प्रतिवादी है।',
  },
  'notes_before_download.kind.party_count.one_proforma_respondent': {
    en: 'The text speaks of proforma respondents, and this draft has one proforma respondent.',
    hi: 'पाठ में प्रपत्र प्रतिवादियों की बात है, जबकि इस मसौदे में एक ही प्रपत्र प्रतिवादी है।',
  },
  'notes_before_download.kind.party_count.one_plaintiff': {
    en: 'The text speaks of plaintiffs, and this draft has one plaintiff.',
    hi: 'पाठ में वादियों की बात है, जबकि इस मसौदे में एक ही वादी है।',
  },
  'notes_before_download.kind.party_count.many_plaintiffs': {
    en: 'The text speaks of one plaintiff, and this draft has more than one.',
    hi: 'पाठ में एक वादी है, जबकि इस मसौदे में एक से अधिक वादी हैं।',
  },
  'notes_before_download.kind.party_count.one_defendant': {
    en: 'The text speaks of defendants, and this draft has one defendant.',
    hi: 'पाठ में प्रतिवादियों की बात है, जबकि इस मसौदे में एक ही प्रतिवादी है।',
  },
  'notes_before_download.kind.party_count.one_sender': {
    en: 'The text speaks of senders, and this draft has one sender.',
    hi: 'पाठ में प्रेषकों की बात है, जबकि इस मसौदे में एक ही प्रेषक है।',
  },
  'notes_before_download.kind.party_count.many_senders': {
    en: 'The text speaks of one sender, and this draft has more than one.',
    hi: 'पाठ में एक प्रेषक है, जबकि इस मसौदे में एक से अधिक प्रेषक हैं।',
  },
  'notes_before_download.kind.party_count.one_addressee': {
    en: 'The text speaks of addressees, and this draft has one addressee.',
    hi: 'पाठ में प्राप्तकर्ताओं की बात है, जबकि इस मसौदे में एक ही प्राप्तकर्ता है।',
  },
  'notes_before_download.kind.party_count.many_addressees': {
    en: 'The text speaks of one addressee, and this draft has more than one.',
    hi: 'पाठ में एक प्राप्तकर्ता है, जबकि इस मसौदे में एक से अधिक प्राप्तकर्ता हैं।',
  },
  'notes_before_download.kind.party_unnamed.sender': {
    en: 'The text of the notice does not name this sender.',
    hi: 'नोटिस के पाठ में इस प्रेषक का नाम नहीं है।',
  },
  'notes_before_download.kind.party_unnamed.addressee': {
    en: 'The text of the notice does not name this addressee.',
    hi: 'नोटिस के पाठ में इस प्राप्तकर्ता का नाम नहीं है।',
  },
  'notes_before_download.kind.blank_left': {
    en: 'A blank is still to be filled in here.',
    hi: 'यहाँ एक खाली जगह अभी भरनी बाकी है।',
  },
  'notes_before_download.kind.verification_reference': {
    en: 'The verification is now one clause without paragraph numbers. Reword this sentence instead of referring to a paragraph of the verification.',
    hi: 'सत्यापन अब बिना अनुच्छेद संख्या के एक ही खंड के रूप में छपता है। सत्यापन के अनुच्छेद के हवाले के बिना यह वाक्य दोबारा लिखें।', // translator: check
  },
  // translator: check
  'notes_before_download.kind.party_address': {
    en: 'This party has no address in the register.',
    hi: 'इस पक्षकार का पता रजिस्टर में नहीं है।',
  },
  // translator: check
  'notes_before_download.kind.deponent_particulars.name': {
    en: "The deponent's name is blank in the affidavit's opening line.",
    hi: 'शपथपत्र की शुरुआती पंक्ति में शपथकर्ता का नाम खाली है।',
  },
  // translator: check
  'notes_before_download.kind.deponent_particulars.age': {
    en: "The deponent's age is blank in the affidavit's opening line.",
    hi: 'शपथपत्र की शुरुआती पंक्ति में शपथकर्ता की आयु खाली है।',
  },
  // translator: check
  'notes_before_download.kind.deponent_particulars.parentage': {
    en: "The deponent's parentage is blank in the affidavit's opening line.",
    hi: 'शपथपत्र की शुरुआती पंक्ति में शपथकर्ता के माता-पिता का नाम खाली है।',
  },
  'notes_before_download.kind.deponent_particulars.address': {
    en: "The deponent's address is blank in the affidavit's opening line.",
    hi: 'शपथपत्र की शुरुआती पंक्ति में शपथकर्ता का पता खाली है।',
  },
  'notes_before_download.kind.typed_answer_unprinted': {
    en: 'The answer you typed to "{label}", {answer}, is not in the paper.',
    hi: 'आपका लिखा उत्तर "{label}", {answer}, कागज़ में नहीं है।',
  },
  'notes_before_download.kind.capacity_unplaced': {
    en: 'More than one deponent-role party is recorded as signing in a capacity, so no capacity is placed on the signature.',
    hi: 'एक से अधिक शपथकर्ता-भूमिका वाले पक्षकार किसी पद में हस्ताक्षर करते हुए दर्ज हैं, इसलिए हस्ताक्षर पर कोई पद नहीं रखा गया।', // translator: check
  },
  'notes_before_download.kind.notice_opening_printed': {
    en: 'This notice prints its date line, addressee block, salutation and opening sentence itself, so any opening already in the body will print twice.',
    hi: 'यह नोटिस अपनी दिनांक पंक्ति, प्रति का भाग, संबोधन और आरंभिक वाक्य स्वयं छापता है, इसलिए पाठ में पहले से लिखा कोई भी आरंभ दो बार छपेगा।', // translator: check
  },
  'notes_before_download.kind.notice_opening_printed.date': {
    en: "The body has its own date line, so the app leaves out its date line and uses the body's date line.",
    hi: 'पाठ में ही अपनी दिनांक पंक्ति है, इसलिए ऐप अपनी दिनांक पंक्ति नहीं छापता और पाठ की दिनांक पंक्ति प्रयोग होती है।', // translator: check
  },
  'notes_before_download.kind.notice_opening_printed.salutation': {
    en: "The body has its own salutation, so the app leaves out its salutation and uses the body's salutation.",
    hi: 'पाठ में ही अपना संबोधन है, इसलिए ऐप अपना संबोधन नहीं छापता और पाठ का संबोधन प्रयोग होता है।', // translator: check
  },
  'notes_before_download.kind.notice_opening_printed.date_salutation': {
    en: "The body has its own date line and salutation, so the app leaves out both of its own and uses the body's lines.",
    hi: 'पाठ में ही अपनी दिनांक पंक्ति और संबोधन है, इसलिए ऐप अपनी दोनों पंक्तियाँ नहीं छापता और पाठ की पंक्तियाँ प्रयोग होती हैं।', // translator: check
  },
  'notes_before_download.kind.notice_opening_printed.salutation_greeting': {
    en: "The body has its own salutation, so the app uses it. The greeting you typed stays in the body after it, so two greetings print. Remove one of them.",
    hi: 'पाठ में ही अपना संबोधन है, इसलिए ऐप उसी को प्रयोग करता है। आपने जो संबोधन लिखा है वह उसके बाद पाठ में रहता है, इसलिए दो संबोधन छपते हैं। इनमें से एक हटा दें।', // translator: check
  },
  'notes_before_download.kind.notice_opening_printed.date_salutation_greeting': {
    en: "The body has its own date line and salutation, so the app uses them. The greeting you typed stays in the body after them, so two greetings print. Remove one of them.",
    hi: 'पाठ में ही अपनी दिनांक पंक्ति और संबोधन है, इसलिए ऐप उन्हीं को प्रयोग करता है। आपने जो संबोधन लिखा है वह उनके बाद पाठ में रहता है, इसलिए दो संबोधन छपते हैं। इनमें से एक हटा दें।', // translator: check
  },
  'notes_before_download.kind.notice_opening_printed.to': {
    en: 'The body has its own "To," line inside a paragraph, and the app prints its addressee block beside it, so the "To," line prints twice. Remove one of them.',
    hi: 'पाठ के एक अनुच्छेद में ही "प्रति," पंक्ति है और ऐप उसके साथ अपना प्रति-खंड भी छापता है, इसलिए "प्रति," पंक्ति दो बार छपती है। इनमें से एक हटा दें।', // translator: check
  },
  'notes_before_download.kind.notice_opening_printed.greeting': {
    en: 'The greeting you typed stays in the body after the printed salutation, so two greetings print. Remove one of them.',
    hi: 'आपने जो संबोधन लिखा है वह छपे हुए संबोधन के बाद पाठ में रहता है, इसलिए दो संबोधन छपते हैं। इनमें से एक हटा दें।',
  },
  'notes_before_download.kind.notice_opening_printed.date_greeting': {
    en: 'The body has its own date line, so the app uses it. The greeting you typed stays in the body after the printed salutation, so two greetings print. Remove one of them.',
    hi: 'पाठ में ही अपनी दिनांक पंक्ति है, इसलिए ऐप उसी को प्रयोग करता है। आपने जो संबोधन लिखा है वह छपे हुए संबोधन के बाद पाठ में रहता है, इसलिए दो संबोधन छपते हैं। इनमें से एक हटा दें।',
  },
  'notes_before_download.party_row': { en: 'Party register, row {row}', hi: 'पक्षकार रजिस्टर, पंक्ति {row}' },
  'notes_before_download.impugned_order': { en: 'The order under challenge', hi: 'जिस आदेश को चुनौती दी गई है' },
  // The two places the screen names in the words of the stage it opens.
  'notes_before_download.place_entry': { en: 'the Brief', hi: 'सार' },
  'notes_before_download.place_sections': { en: 'the Draft', hi: 'मसौदा' },
}
