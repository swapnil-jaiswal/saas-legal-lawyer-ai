// Export panel: the interface words of this area in English and Hindi. Every key starts with "export_panel.".
// The Hindi text waits for a check by a native speaker.
// The words follow the ones i18n.ts and messagesHi.ts already use: निर्यात, प्रारूप, हवाला, अनुक्रमणिका, संस्करण, दायर,
// पुष्ट, रुका हुआ. Nothing here is a value: a document id, a file name, a path and a warning line are data.
import type { UiCatalogue } from '../signaturesNext'

export const exportPanelWords: UiCatalogue = {
  // The screen and its two choices.
  'export_panel.heading': { en: 'Export', hi: 'निर्यात' },
  'export_panel.document_label': { en: 'Document', hi: 'दस्तावेज़' },
  'export_panel.document.petition': { en: 'Petition', hi: 'याचिका' },
  'export_panel.document.stay': { en: 'Stay application', hi: 'स्थगन आवेदन' },
  'export_panel.paper_size': { en: 'Paper size', hi: 'पेपर का आकार' },
  // The paper the draft's own page values print on, shown first in the paper list. It is a size, not a choice of the
  // list: picking a named size below is what changes the file.
  'export_panel.own_paper': { en: 'Own size: {width} x {height} mm', hi: 'अपना आकार: {width} x {height} mm' },
  // Per-document margins, entered in inches beside the paper size; the reset returns to the court template's own.
  'export_panel.margins': { en: 'Margins (inches)', hi: 'हाशिए (इंच)' },
  'export_panel.margin_top': { en: 'Top', hi: 'ऊपर' },
  'export_panel.margin_bottom': { en: 'Bottom', hi: 'नीचे' },
  'export_panel.margin_left': { en: 'Left', hi: 'बाएँ' },
  'export_panel.margin_right': { en: 'Right', hi: 'दाएँ' },
  'export_panel.margin_reset': { en: 'Reset to court default', hi: 'न्यायालय के मानक पर लौटें' },
  'export_panel.margin_range': { en: 'Enter 0.25 to 3 inches.', hi: '0.25 से 3 इंच तक दर्ज करें।' },
  'export_panel.margin_dropped': {
    en: 'The margins you entered leave too little room for the text, so the file prints with the margins from the page settings.',
    hi: 'आपके दर्ज किए हाशिए पाठ के लिए बहुत कम जगह छोड़ते हैं, इसलिए फ़ाइल पृष्ठ सेटिंग के हाशियों से छपेगी।',
  },
  'export_panel.margin_not_saved': {
    en: 'Your margin change was not saved. The draft still prints with the last margins saved.',
    hi: 'हाशिए का बदलाव सहेजा नहीं गया। मसौदा अभी भी पिछले सहेजे गए हाशियों से छपेगा।',
  },
  'export_panel.margin_outside_range': {
    en: 'A saved margin of {value} in was outside 0.25 to 3 in, so the court default is used.',
    hi: 'सहेजा गया हाशिया {value} इंच का था, जो 0.25 से 3 इंच के बाहर है, इसलिए न्यायालय का मानक हाशिया लिया जाता है।',
  },

  // The checks before the file is written, and the word each check ends with.
  'export_panel.checks_heading': { en: 'Before the file is written', hi: 'फ़ाइल लिखने से पहले' },
  'export_panel.checks_label': { en: 'Export checks', hi: 'निर्यात की जाँचें' },
  'export_panel.status.pass': { en: 'Pass', hi: 'ठीक' },
  'export_panel.status.warn': { en: 'Warning', hi: 'चेतावनी' },
  'export_panel.status.block': { en: 'Blocked', hi: 'रुका हुआ' },
  // translator: check
  'export_panel.status.not_checked': { en: 'Not checked', hi: 'जाँचा नहीं गया' },

  // What each check looks at, in the words a clerk reads: one name for every id the gate can report, so no row of
  // the list is left without words. A name never repeats the id it is filed under.
  'export_panel.check.citations': { en: 'Citations', hi: 'हवाले' },
  'export_panel.check.sworn_basis': { en: 'Basis of sworn paragraphs', hi: 'शपथ वाले अनुच्छेदों का आधार' },
  'export_panel.check.appeal_particulars': { en: 'Court fee and particulars', hi: 'न्यायालय शुल्क और विवरण' },
  'export_panel.check.revision_missing': { en: 'Chosen version of each section', hi: 'हर खंड का चुना हुआ संस्करण' },
  'export_panel.check.impugned_order_missing': { en: 'Impugned order or decree', hi: 'आक्षेपित आदेश या डिक्री' },
  'export_panel.check.annexures': { en: 'Annexures', hi: 'संलग्नक' },
  'export_panel.check.details_missing': { en: 'Case details', hi: 'मुकदमे की जानकारी' },
  'export_panel.check.filed_under_missing': { en: 'Filed under', hi: 'किसके अंतर्गत दायर' },
  'export_panel.check.required_answer_missing': { en: 'Required answers', hi: 'ज़रूरी उत्तर' },
  'export_panel.check.required_date_missing': { en: 'Required dates', hi: 'ज़रूरी तिथियाँ' }, // translator: check
  'export_panel.check.earlier_petition': { en: 'Earlier petition', hi: 'पूर्व याचिका' },
  'export_panel.earlier.conflict_none_answer': { en: 'Earlier petition: you chose none, but the Brief also has a written answer. Make the two agree.', hi: 'पूर्व याचिका: आपने “कोई नहीं” चुना, पर ब्रीफ़ में एक लिखित उत्तर भी है। दोनों को एक जैसा करें।' }, // translator: check
  'export_panel.earlier.conflict_filed_no': { en: 'Earlier petition: in Case details you chose that one was filed, but the answer in the Brief says no. Correct one of the two.', hi: 'पूर्व याचिका: मामले के विवरण में आपने चुना कि याचिका दाख़िल हुई थी, पर ब्रीफ़ का उत्तर “नहीं” है। दोनों में से एक ठीक करें।' }, // translator: check
  'export_panel.earlier.conflict_none_recorded': { en: 'Earlier petition: you chose none, but an earlier case is recorded.', hi: 'पूर्व याचिका: आपने “कोई नहीं” चुना, पर एक पूर्व मामला दर्ज है।' }, // translator: check
  'export_panel.earlier.question_note': { en: 'Earlier petition: the Brief answer says no earlier petition was filed. Choose whether the declaration is printed.', hi: 'पूर्व याचिका: ब्रीफ़ का उत्तर कहता है कि पहले कोई याचिका दाख़िल नहीं हुई। चुनें कि घोषणा छपे या नहीं।' }, // translator: check
  'export_panel.earlier.none_stated': { en: 'Earlier petition: this paper says nothing about earlier petitions, because you chose not to print the declaration. To print it, choose it in Case details.', hi: 'पूर्व याचिका: यह दस्तावेज़ पूर्व याचिकाओं के बारे में कुछ नहीं कहता, क्योंकि आपने घोषणा न छापना चुना। इसे छापने के लिए मामले के विवरण में चुनें।' }, // translator: check
  'export_panel.action.open_question_on_brief': { en: 'Open the question on the Brief', hi: 'ब्रीफ़ पर प्रश्न खोलें' }, // translator: check
  'export_panel.check.party_role_missing': { en: 'Party roles', hi: 'पक्षकारों की भूमिका' },
  // translator: check
  'export_panel.check.party_side_missing': { en: 'First and second party', hi: 'पहला और दूसरा पक्षकार' },
  'export_panel.check.sections_missing': { en: 'Required sections', hi: 'ज़रूरी खंड' },
  'export_panel.check.verification_missing': { en: 'Verification', hi: 'सत्यापन' },
  'export_panel.check.verification_numbers': { en: 'Verification paragraph numbers', hi: 'सत्यापन के अनुच्छेद नंबर' },
  // translator: check
  'export_panel.check.counter_paragraphs_unanswered': { en: 'Counter affidavit paragraphs answered', hi: 'प्रति शपथपत्र के अनुच्छेदों के उत्तर' },
  'export_panel.check.dates_unconfirmed': { en: 'Dates on the list', hi: 'सूची की तारीखें' },
  'export_panel.check.dates_not_printed': { en: 'Entered dates found in the text', hi: 'दर्ज तारीखें पाठ में' },
  'export_panel.check.format_unconfirmed': { en: 'Layout settings', hi: 'लेआउट सेटिंग' },
  'export_panel.check.import_pending': { en: 'Imported text', hi: 'आयातित पाठ' },
  // translator: check
  'export_panel.check.cheque_demand_missing': { en: 'Demand for payment within 15 days', hi: '15 दिन के भीतर भुगतान की माँग' },
  // translator: check
  'export_panel.check.cheque_demand_unclear': { en: 'Demand for payment within 15 days (check)', hi: '15 दिन के भीतर भुगतान की माँग (जाँचें)' },
  'export_panel.check.cheque_demand_amount': { en: 'Amount demanded equals the cheque amount', hi: 'माँगी गई राशि चेक की राशि के बराबर' },
  // translator: check
  'export_panel.check.notice_side_words': { en: 'Words for the two sides of the notice', hi: 'नोटिस के दोनों पक्षों के शब्द' },
  'export_panel.check.notice_court_words': { en: 'Words that speak to a court in a notice', hi: 'नोटिस में न्यायालय को संबोधित शब्द' },
  'export_panel.message.enter_cheque_amount': { en: 'Enter the cheque amount', hi: 'चेक की राशि भरें' }, // translator: check
  // translator: check
  'export_panel.message.cheque_demand_unclear': { en: 'Check that the notice demands the cheque amount within 15 days of its receipt', hi: 'जाँचें कि नोटिस में चेक की राशि की माँग उसकी प्राप्ति के 15 दिन के भीतर की गई है' }, // translator: check
  // translator: check
  'export_panel.message.demand_amount_blank': { en: 'The demand paragraph leaves the amount blank. Fill in the cheque amount in that paragraph, then export again.', hi: 'माँग वाले अनुच्छेद में राशि खाली है। उस अनुच्छेद में चेक की राशि भरें, फिर दोबारा निर्यात करें।' },
  'export_panel.action.add_demand': { en: 'Add the demand', hi: 'माँग जोड़ें' }, // translator: check
  'export_panel.action.open_demand_days': { en: 'Go to the paragraph that names the 15 days', hi: '15 दिन वाले अनुच्छेद पर जाएँ' }, // translator: check
  'export_panel.action.open_notice_body': { en: 'Open the notice body', hi: 'नोटिस का मुख्य भाग खोलें' }, // translator: check
  'export_panel.action.open_paragraph': { en: 'Go to the paragraph', hi: 'अनुच्छेद पर जाएँ' }, // translator: check
  'export_panel.message.cheque_demand_stop': { en: 'The notice demands Rs. {other}, but the cheque amount is Rs. {cheque}. A notice that demands another sum may be invalid. Correct one of the two.', hi: 'नोटिस में रु. {other} की माँग है, जबकि चेक की राशि रु. {cheque} है। अलग राशि माँगने वाला नोटिस अमान्य हो सकता है। दोनों में से एक ठीक करें।' }, // translator: check
  'export_panel.message.cheque_demand_stop_part': { en: 'The notice demands Rs. {other}, but the cheque amount is Rs. {cheque}. A notice that demands another sum may be invalid. Correct one of the two, or, if a part payment is endorsed on the cheque, confirm that under the notice text in Draft.', hi: 'नोटिस में रु. {other} की माँग है, जबकि चेक की राशि रु. {cheque} है। अलग राशि माँगने वाला नोटिस अमान्य हो सकता है। दोनों में से एक ठीक करें, या यदि चेक पर आंशिक भुगतान दर्ज है तो ड्राफ़्ट में नोटिस के पाठ के नीचे इसकी पुष्टि करें।' }, // translator: check
  'export_panel.message.cheque_demand_stop_extra': { en: 'The demand names Rs. {other}, and the cheque amount is Rs. {cheque}. A notice that demands more than the cheque amount may be invalid. Correct the demand, or, if the other sums are interest, costs or details of the cheque amount, confirm that under the notice text in Draft.', hi: 'माँग में रु. {other} लिखा है और चेक की राशि रु. {cheque} है। चेक की राशि से अधिक माँगने वाला नोटिस अमान्य हो सकता है। माँग ठीक करें, या यदि बाकी राशियाँ ब्याज, खर्च या चेक की राशि का ब्योरा हैं तो ड्राफ़्ट में नोटिस के पाठ के नीचे इसकी पुष्टि करें।' }, // translator: check
  'export_panel.message.cheque_demand_stop_repeat': { en: 'The demand names the cheque amount of Rs. {cheque} more than once (Rs. {other}). A notice that demands more than the cheque amount may be invalid. Correct the demand, or confirm under the notice text in Draft that the sum is only repeated.', hi: 'माँग में चेक की राशि रु. {cheque} एक से अधिक बार लिखी है (रु. {other})। चेक की राशि से अधिक माँगने वाला नोटिस अमान्य हो सकता है। माँग ठीक करें, या ड्राफ़्ट में नोटिस के पाठ के नीचे पुष्टि करें कि राशि केवल दोहराई गई है।' }, // translator: check
  'export_panel.message.cheque_demand_part': { en: 'The notice demands Rs. {other} of the cheque amount of Rs. {cheque}. You confirmed that a part payment is endorsed on the cheque.', hi: 'नोटिस में रु. {cheque} के चेक में से रु. {other} की माँग है। आपने पुष्टि की है कि चेक पर आंशिक भुगतान दर्ज है।' }, // translator: check
  'export_panel.message.cheque_demand_extra': { en: 'The demand names Rs. {other}, and the cheque amount is Rs. {cheque}. You confirmed that the other sums are interest, costs or details of the cheque amount.', hi: 'माँग में रु. {other} लिखा है और चेक की राशि रु. {cheque} है। आपने पुष्टि की है कि बाकी राशियाँ ब्याज, खर्च या चेक की राशि का ब्योरा हैं।' }, // translator: check
  'export_panel.message.cheque_demand_repeat': { en: 'The demand names the cheque amount of Rs. {cheque} more than once (Rs. {other}). You confirmed that it is only repeated.', hi: 'माँग में चेक की राशि रु. {cheque} एक से अधिक बार लिखी है (रु. {other})। आपने पुष्टि की है कि वह केवल दोहराई गई है।' }, // translator: check
  'export_panel.message.cheque_demand_other': { en: 'The demand paragraph names Rs. {other} while the cheque amount is Rs. {cheque}.', hi: 'माँग वाले अनुच्छेद में रु. {other} लिखा है, जबकि चेक की राशि रु. {cheque} है।' }, // translator: check
  'export_panel.check.registry_defects': { en: 'Registry checklist', hi: 'रजिस्ट्री जाँच सूची' },
  'export_panel.check.doctype_unknown': { en: 'Document type', hi: 'दस्तावेज़ का प्रकार' },
  'export_panel.check.template_invalid': { en: 'Format of the file', hi: 'फ़ाइल का प्रारूप' },
  'export_panel.check.refs_missing': { en: 'References to other paragraphs', hi: 'दूसरे अनुच्छेदों के संदर्भ' },
  'export_panel.check.token_unknown': { en: 'Check for leftover name codes', hi: 'बचे हुए नाम के कूट की जाँच' }, // translator: check
  'export_panel.check.placeholder_left': { en: 'Leftover codes and removed citations', hi: 'बचे हुए कोड और हटाए गए हवाले' },
  'export_panel.check.register_undecided': { en: 'Case register flags', hi: 'मुकदमे के रजिस्टर के चिह्न' },
  'export_panel.check.register_redraft': { en: 'Sections resting on replaced words', hi: 'बदले शब्दों पर टिके खंड' },
  // translator: check
  'export_panel.check.register_unread': { en: 'Case register record', hi: 'मुकदमे के रजिस्टर का रिकॉर्ड' },

  // The rows of the checks that passed, counted and folded behind one quiet button. Two keys: English marks one and
  // many on the noun, and a language that marks the number on the verb has its own line for one.
  'export_panel.check_passed': { en: '1 check passed', hi: '1 जाँच ठीक मिली' },
  'export_panel.checks_passed': { en: '{count} checks passed', hi: '{count} जाँचें ठीक मिलीं' },
  'export_panel.passed_label': { en: 'Checks that passed', hi: 'जो जाँचें ठीक मिलीं' },
  // What the import check says once the read has finished and the text waits for Keep or Discard: nothing is being
  // read any more, and the two buttons beside the text are the first step.
  'export_panel.import_waiting': {
    en: 'The text has been read. Press "Keep imported text" to keep it, or "Discard imported text" to drop it, then export again.',
    hi: 'पाठ पढ़ा जा चुका है। उसे रखने के लिए "आयात किया पाठ रखें" या हटाने के लिए "आयात किया पाठ हटाएँ" दबाएँ, फिर दोबारा निर्यात करें।',
  },
  'export_panel.gate.details_missing_held': {
    en: "The download is held until the empty case details named here are filled: the deponent's age, parentage and address are in the party register under Parties.",
    hi: 'सूची में नामित खाली मुकदमे की जानकारी भरने तक डाउनलोड रुका है: शपथकर्ता की आयु, माता-पिता का नाम और पता पक्षकार रजिस्टर में, पक्षकार चरण में भरें।',
  },
  'export_panel.gate.details_missing_held_particulars': {
    en: "The download is held until the empty case details named here are filled: the deponent's particulars are in the party register under Parties.",
    hi: 'सूची में नामित खाली मुकदमे की जानकारी भरने तक डाउनलोड रुका है: शपथकर्ता का विवरण पक्षकार रजिस्टर में, पक्षकार चरण में भरें।',
  },
  'export_panel.gate.details_missing_held_both': {
    en: "The download is held until the empty case details named here are filled: the deponent's particulars are in the party register under Parties, and the other named details are under Brief > Court and counsel.",
    hi: 'सूची में नामित खाली मुकदमे की जानकारी भरने तक डाउनलोड रुका है: शपथकर्ता का विवरण पक्षकार रजिस्टर में, पक्षकार चरण में, और बाकी नामित जानकारी ब्रीफ़ > न्यायालय और अधिवक्ता में भरें।',
  },
  // The annexure check status when no file is attached and the text never names the annexure: separate from
  // not_attached, which is said of an annexure the text does name.
  'export_panel.annexure_not_attached_unreferenced': {
    en: 'The annexure is on the list, but no file is attached and the text does not name it. Add the file and mention it in the text.',
    hi: 'संलग्नक सूची में है, पर कोई फ़ाइल संलग्न नहीं है और पाठ में उसका ज़िक्र नहीं है। फ़ाइल जोड़ें और पाठ में उसका ज़िक्र करें।',
  },

  // The name each list of places is read aloud as. The places themselves are labels from the matter, never words.
  'export_panel.places.citations': { en: 'Where each citation stands', hi: 'हर हवाले की स्थिति' },
  'export_panel.places.details_missing': { en: 'Case details still to fill in', hi: 'मुकदमे की जो जानकारी अभी भरनी है' },
  // translator: check
  'export_panel.places.party_side_missing': { en: 'The missing side', hi: 'जो पक्षकार छूटा है' },
  'export_panel.places.refs_missing': {
    en: 'Where a reference will print a blank line',
    hi: 'जहाँ संदर्भ की जगह खाली पंक्ति छपेगी',
  },
  'export_panel.places.token_unknown': { en: 'Where a name is missing', hi: 'जहाँ नाम छूट गया है' },
  'export_panel.places.placeholder_left': { en: 'Where a placeholder would print', hi: 'जहाँ रिक्त-चिह्न छपेगा' },
  'export_panel.places.register_redraft': {
    en: 'Sections still resting on replaced words',
    hi: 'जो खंड अभी बदले शब्दों पर टिके हैं',
  },
  'export_panel.places.dates_not_printed': { en: 'Dates that are not in the text', hi: 'जो तारीखें पाठ में नहीं हैं' },
  'export_panel.places.sworn_basis': {
    en: 'Sections to open and choose a basis in',
    hi: 'जिन खंडों को खोलकर आधार चुनना है',
  },
  'export_panel.places.sections_missing': { en: 'Sections still to write', hi: 'जिन खंडों को अभी लिखना है' },
  'export_panel.places.required_answer_missing': {
    en: 'Questions still to answer',
    hi: 'जिन प्रश्नों के उत्तर अभी देने हैं',
  },
  'export_panel.places.required_date_missing': {
    en: 'Dates still to fill in',
    hi: 'जिन तिथियों को अभी भरना है',
  }, // translator: check
  // The link on the citations check that opens the open question a citation taken out left behind.
  'export_panel.open_citation_question': { en: 'Open the question', hi: 'प्रश्न खोलें' }, // translator: check
  'export_panel.places.verification_numbers': {
    en: 'Numbers the paragraphs now have',
    hi: 'अनुच्छेदों के अभी के नंबर',
  },
  'export_panel.places.cheque_demand_amount': {
    en: 'The amounts typed in the notice',
    hi: 'नोटिस में लिखी दोनों राशियाँ',
  },
  'export_panel.detail.cheque_amount': { en: 'Cheque amount: {amount}', hi: 'चेक की राशि: {amount}' },
  'export_panel.detail.demand_amount': { en: 'Amount demanded: {amount}', hi: 'माँगी गई राशि: {amount}' },
  'export_panel.detail.amount_check_same': {
    en: 'Check that both amounts are the same',
    hi: 'जाँचें कि दोनों राशियाँ एक ही हैं',
  },
  'export_panel.detail.amount_check_demand': {
    en: 'Check the amount in the demand yourself',
    hi: 'माँग में लिखी राशि स्वयं जाँचें',
  }, // translator: check
  // translator: check
  'export_panel.detail.counter_not_answered': {
    en: 'Counter paragraph {n} is not answered',
    hi: 'प्रति शपथपत्र का पैरा {n} का उत्तर नहीं दिया गया है',
  },
  'export_panel.detail.preliminary_numbers': {
    en: 'Preliminary submissions: {numbers}',
    hi: 'प्रारंभिक बातें: {numbers}',
  },
  'export_panel.detail.parawise_numbers': {
    en: 'Para-wise reply to the writ petition: {numbers}',
    hi: 'रिट याचिका का पैरा-वार उत्तर: {numbers}',
  },
  'export_panel.detail.rejoinder_preliminary_numbers': {
    en: 'Reply to the preliminary submissions: {numbers}',
    hi: 'प्रारंभिक प्रस्तुतियों का उत्तर: {numbers}',
  },
  'export_panel.detail.rejoinder_parawise_numbers': {
    en: 'Para-wise reply to the counter affidavit: {numbers}',
    hi: 'प्रति शपथपत्र का पैरा-वार उत्तर: {numbers}',
  },
  // The same warning for any other numbered type: the section's own heading, then the numbers it now prints.
  'export_panel.detail.section_numbers': {
    en: '{section}: {numbers}',
    // translator: check
    hi: '{section} के अनुच्छेद: {numbers}',
  },
  // The line under a placeholder check: the place the check names, then what to do there. The English sentences are the
  // check's own, word for word (exportGate.ts PLACEHOLDER_TEXT).
  'export_panel.detail.sender_address': { en: 'Sender address', hi: 'प्रेषक का पता' }, // translator: check
  'export_panel.detail.addressee_address': { en: 'Addressee address', hi: 'प्रेषिती का पता' }, // translator: check
  'export_panel.detail.citation_removed': {
    en: '{place}: a citation was taken out here. Write the sentence without it, or add the judgment.',
    hi: '{place}: यहाँ से एक उद्धरण हटाया गया है। वाक्य उसके बिना लिखें, या निर्णय जोड़ें।', // translator: check
  },
  'export_panel.detail.marker_left': {
    en: '{place}: a placeholder is still in the text here. Write the words out, or remove it.',
    hi: '{place}: यहाँ पाठ में अब भी एक रिक्त-चिह्न है। शब्द पूरे लिखें, या इसे हटा दें।', // translator: check
  },
  'export_panel.detail.unknown_placeholder': {
    en: '{place}: this placeholder is not one the page fills, so it prints as a blank line. Write the words out, or use a placeholder the page fills.',
    hi: '{place}: यह रिक्त-चिह्न उस तरह का नहीं है जिसे पन्ना भरता है, इसलिए यह खाली पंक्ति बनकर छपता है। शब्द पूरे लिखें, या ऐसा रिक्त-चिह्न लगाएँ जिसे पन्ना भरता है।', // translator: check
  },
  // The place a check line names. The English is the check's own phrase, word for word (printedTexts.ts, annexures.ts
  // and exportGate.ts); the numbers and the section names are parameters.
  'export_panel.place.facts_row': { en: 'Facts, row {n}', hi: 'तथ्य, पंक्ति {n}' }, // translator: check
  'export_panel.place.list_dates_row': { en: 'List of dates, row {n}', hi: 'तारीखों की सूची, पंक्ति {n}' }, // translator: check
  'export_panel.place.annexure_list_row': { en: 'Annexure list, row {n}', hi: 'संलग्नक सूची, पंक्ति {n}' }, // translator: check
  'export_panel.place.earlier_row': { en: 'Earlier proceedings, row {n}', hi: 'पूर्व कार्यवाही, पंक्ति {n}' }, // translator: check
  'export_panel.place.answered_question': { en: 'Answered questions, row {n}, question', hi: 'उत्तर दिए गए प्रश्न, पंक्ति {n}, प्रश्न' }, // translator: check
  'export_panel.place.answered_answer': { en: 'Answered questions, row {n}, answer', hi: 'उत्तर दिए गए प्रश्न, पंक्ति {n}, उत्तर' }, // translator: check
  'export_panel.place.paragraph': { en: '{section}, paragraph {n}', hi: '{section}, अनुच्छेद {n}' }, // translator: check
  'export_panel.place.section_heading': { en: 'Section heading, {section}', hi: 'खंड शीर्षक, {section}' }, // translator: check
  // Two section ids whose headings differ by document type, or that stand outside a draft: the place names the id, and
  // these are its words on a Hindi check line.
  'export_panel.section_id.reply': { en: 'Reply', hi: 'उत्तर' },
  'export_panel.section_id.index': { en: 'Index', hi: 'अनुक्रमणिका' },
  'export_panel.place.document_title': { en: 'Document title, heading', hi: 'दस्तावेज़ का शीर्षक, शीर्षक' }, // translator: check
  'export_panel.place.template_heading': { en: 'Template heading, line {n}', hi: 'टेम्पलेट शीर्षक, पंक्ति {n}' }, // translator: check
  'export_panel.place.stay_title_line': { en: 'Stay title, line {n}', hi: 'स्थगन शीर्षक, पंक्ति {n}' }, // translator: check
  'export_panel.place.stay_title_app_number': { en: 'Stay title, line {n}, application number', hi: 'स्थगन शीर्षक, पंक्ति {n}, आवेदन संख्या' }, // translator: check
  'export_panel.place.party_row_name': { en: 'Party register, row {n}, name', hi: 'पक्षकार रजिस्टर, पंक्ति {n}, नाम' }, // translator: check
  'export_panel.place.party_row_address': { en: 'Party register, row {n}, address', hi: 'पक्षकार रजिस्टर, पंक्ति {n}, पता' }, // translator: check
  'export_panel.place.party_row_description': { en: 'Party register, row {n}, description', hi: 'पक्षकार रजिस्टर, पंक्ति {n}, विवरण' }, // translator: check
  'export_panel.place.affidavit_age': { en: 'Affidavit opening, line {n}, deponent age', hi: 'शपथपत्र की शुरुआत, पंक्ति {n}, शपथकर्ता की आयु' }, // translator: check
  'export_panel.place.affidavit_parentage': { en: 'Affidavit opening, line {n}, deponent parentage', hi: 'शपथपत्र की शुरुआत, पंक्ति {n}, शपथकर्ता के माता-पिता का नाम' }, // translator: check
  'export_panel.place.affidavit_address': { en: 'Affidavit opening, line {n}, deponent address', hi: 'शपथपत्र की शुरुआत, पंक्ति {n}, शपथकर्ता का पता' }, // translator: check
  'export_panel.place.cause_title_court': { en: 'Cause title, court line', hi: 'पक्षों का शीर्ष, न्यायालय की पंक्ति' }, // translator: check
  'export_panel.place.cause_title_suit': { en: 'Cause title, suit number', hi: 'पक्षों का शीर्ष, वाद संख्या' }, // translator: check
  'export_panel.place.case_details': { en: 'Case details, {detail}', hi: 'मुकदमे की जानकारी, {detail}' }, // translator: check
  'export_panel.place.filed_under_provision': { en: 'Filed under, provision', hi: 'जिसके अंतर्गत दायर, उपबंध' }, // translator: check
  'export_panel.place.bare_facts': { en: 'Bare facts, typed text', hi: 'मूल तथ्य, लिखा हुआ पाठ' }, // translator: check
  'export_panel.place.impugned_order': { en: 'Impugned order, typed text', hi: 'आक्षेपित आदेश, लिखा हुआ पाठ' }, // translator: check
  'export_panel.place.relief_sought': { en: 'Relief sought, typed text', hi: 'माँगी गई राहत, लिखा हुआ पाठ' }, // translator: check
  'export_panel.place.interim_relief': { en: 'Interim relief, typed text', hi: 'अंतरिम राहत, लिखा हुआ पाठ' }, // translator: check
  'export_panel.place.table_of_particulars': { en: 'Table of particulars', hi: 'विवरण की तालिका' }, // translator: check
  'export_panel.place.appeal_particulars': { en: 'Appeal particulars, {row}', hi: 'अपील का विवरण, {row}' }, // translator: check
  'export_panel.place.answer_earlier_proceedings': { en: 'Earlier proceedings, written answer', hi: 'पूर्व कार्यवाही, लिखित उत्तर' }, // translator: check
  'export_panel.place.answer_alternative_remedy': { en: 'Alternative remedy, written answer', hi: 'वैकल्पिक उपाय, लिखित उत्तर' }, // translator: check
  'export_panel.place.answer_maintainability_alternative_remedy': { en: 'Maintainability and alternative remedy, written answer', hi: 'ग्राह्यता और वैकल्पिक उपाय, लिखित उत्तर' }, // translator: check
  'export_panel.place.answer_territorial_jurisdiction': { en: 'Territorial jurisdiction, written answer', hi: 'क्षेत्रीय अधिकारिता, लिखित उत्तर' }, // translator: check
  'export_panel.place.answer_delay': { en: 'Delay, written answer', hi: 'विलंब, लिखित उत्तर' }, // translator: check
  'export_panel.place.answer_necessary_parties': { en: 'Necessary parties, written answer', hi: 'आवश्यक पक्षकार, लिखित उत्तर' }, // translator: check
  'export_panel.place.answer_urgency': { en: 'Urgency, written answer', hi: 'तात्कालिकता, लिखित उत्तर' }, // translator: check
  'export_panel.place.answer_deponent_authority': { en: "Deponent's authority, written answer", hi: 'शपथकर्ता का अधिकार, लिखित उत्तर' }, // translator: check
  'export_panel.place.answer_filed_under': { en: 'Filed under, written answer', hi: 'जिसके अंतर्गत दायर, लिखित उत्तर' }, // translator: check
  'export_panel.place.answer_late_appeal': { en: 'Late appeal, written answer', hi: 'देर से अपील, लिखित उत्तर' }, // translator: check
  // One line of the broken references check: the section and how many of its references would print blank.
  'export_panel.detail.references_one': { en: '{section}: {count} reference', hi: '{section}: {count} संदर्भ' },
  'export_panel.detail.references_many': { en: '{section}: {count} references', hi: '{section}: {count} संदर्भ' },
  'export_panel.detail.no_numbers': { en: 'none', hi: 'कोई नहीं' },
  // A case detail the check reports as still blank is shown in the words of the field the advocate fills in on the
  // Brief (parties.case.*), so a Hindi screen never lists English field names. The one detail that is not a field
  // of the form is a party whose role is not printed: the check counts it, and the screen counts it here. The English
  // text is the check's own line, word for word.
  'export_panel.detail.role_not_printed_one': {
    en: '{count} party whose role is not printed',
    hi: '{count} पक्षकार जिसकी भूमिका फ़ाइल पर नहीं छपती',
  },
  'export_panel.detail.role_not_printed_many': {
    en: '{count} parties whose role is not printed',
    hi: '{count} पक्षकार जिनकी भूमिका फ़ाइल पर नहीं छपती',
  },
  'export_panel.blocked_note': {
    en: 'The file cannot be written until the blocked items above are cleared.',
    hi: 'जब तक ऊपर बताई रुकी हुई चीज़ें पूरी नहीं होतीं, तब तक फ़ाइल नहीं लिखी जा सकती।',
  },

  // The values the format came with and nobody has checked yet: one sentence naming the layout on the check screen,
  // and the list of them under the court formats in Settings, behind the unconfirmed_label heading.
  'export_panel.unconfirmed_heading': { en: 'Not confirmed', hi: 'पुष्ट नहीं' },
  'export_panel.unconfirmed_sentence': {
    en: 'The layout "{template_name}" (revision {template_revision}) has not been confirmed by an advocate yet. The default layout is the plain format used for a district court paper; the court name is typed in Brief. Check the printed file against your court\'s format.',
    hi: 'लेआउट "{template_name}" (संस्करण {template_revision}) को अभी तक किसी अधिवक्ता ने पुष्ट नहीं किया है। डिफ़ॉल्ट लेआउट सादा प्रारूप है और जिला न्यायालय के कागज़ के लिए लिया जाता है; न्यायालय का नाम सार में लिखा जाता है। छपी फ़ाइल को अपने न्यायालय के प्रारूप से मिलाकर जाँचें।',
  },
  'export_panel.unconfirmed_label': { en: 'Not confirmed values', hi: 'जो मान पुष्ट नहीं हैं' },

  // The index and the download.
  'export_panel.index_heading': { en: 'Index', hi: 'अनुक्रमणिका' },
  'export_panel.download_heading': { en: 'Download', hi: 'डाउनलोड' },
  'export_panel.backup_note': {
    en: 'Keep a backup first. The export lives in the browser until you move it, and a cleared browser loses it.',
    hi: 'पहले बैकअप रख लें। जब तक आप इसे कहीं और नहीं ले जाते, निर्यात ब्राउज़र में ही रहता है, और ब्राउज़र साफ़ होने पर वह मिट जाता है।',
  },
  'export_panel.backup_first': { en: 'Back up first', hi: 'पहले बैकअप लें' },
  'export_panel.file_name_label': { en: 'File name:', hi: 'फ़ाइल का नाम:' },
  'export_panel.download_button': { en: 'Download', hi: 'डाउनलोड करें' },
  // Why the one button of this panel is off, in a line directly under it that the button points at.
  'export_panel.download_off_blocked': {
    en: 'Download is off until the blocked points above are cleared.',
    hi: 'ऊपर बताई रुकी हुई चीज़ें पूरी होने तक डाउनलोड बंद है।',
  },
  'export_panel.download_off_busy': {
    en: 'The file is being made. Download is off until it is ready.',
    hi: 'फ़ाइल बन रही है। तैयार होने तक डाउनलोड बंद है।',
  },
  // translator: check
  // The second button under a blocked Download and the words it says aloud when it moves the focus to the first stop.
  'export_panel.download_stops_button': {
    en: 'Show what stops the download',
    hi: 'डाउनलोड क्या रोक रहा है, दिखाएँ',
  },
  'export_panel.download_stops_first': {
    en: 'First stop: {text}',
    hi: 'पहली रुकावट: {text}',
  },
  'export_panel.last_export': { en: 'Last export: {when}', hi: 'पिछला निर्यात: {when}' },

  // What the written file still needs, one line per kind, counted. Two keys: English counts one time and many
  // times, and the pair stays so a language that marks the number on the verb has its own line for one.
  'export_panel.warnings_heading': {
    en: 'The file was written. It still needs this before you file it:',
    hi: 'फ़ाइल लिख दी गई। दायर करने से पहले यह अभी बाकी है:',
  },
  'export_panel.warnings_label': { en: 'Export warnings', hi: 'निर्यात की चेतावनियाँ' },
  'export_panel.warning_once': { en: '{text} This came up {count} time.', hi: '{text} यह {count} बार आया।' },
  'export_panel.warning_many': { en: '{text} This came up {count} times.', hi: '{text} यह {count} बार आया।' },
  // translator: check
  // The folded headings of the shorter Check and download: each names what is inside and how many, except the page.
  'export_panel.fold_warnings_one': { en: '1 warning', hi: '1 चेतावनी' },
  'export_panel.fold_warnings_many': { en: '{count} warnings', hi: '{count} चेतावनियाँ' },
  'export_panel.fold_notes_one': { en: '1 note', hi: '1 बात' },
  'export_panel.fold_notes_many': { en: '{count} notes', hi: '{count} बातें' },
  'export_panel.fold_report_one': { en: '1 check', hi: '1 जाँच' },
  'export_panel.fold_report_many': { en: '{count} checks', hi: '{count} जाँचें' },
  // translator: check
  // What the verdict names in plain words, each a link to its place, and never a stop: a side not yet added, a blank
  // court or advocate, and the facts and dates not confirmed that the draft leaves out.
  'export_panel.verdict.no_side': { en: 'No {side} has been added', hi: 'कोई {side} नहीं जोड़ा गया है' },
  'export_panel.verdict.missing_label': { en: 'What is missing', hi: 'क्या कमी है' },
  'export_panel.verdict.blank_detail': { en: '{detail} is blank', hi: '{detail} खाली है' },
  'export_panel.verdict.fact_one': { en: '1 fact', hi: '1 तथ्य' },
  'export_panel.verdict.fact_many': { en: '{count} facts', hi: '{count} तथ्य' },
  'export_panel.verdict.date_one': { en: '1 date', hi: '1 तारीख' },
  'export_panel.verdict.date_many': { en: '{count} dates', hi: '{count} तारीखें' },
  'export_panel.verdict.and': { en: 'and', hi: 'और' },
  'export_panel.verdict.left_out_one': {
    en: '{what} is not confirmed and is left out of the draft',
    hi: '{what} पुष्ट नहीं है और मसौदे से छोड़ दिया गया है',
  },
  'export_panel.verdict.left_out_many': {
    en: '{what} are not confirmed and are left out of the draft',
    hi: '{what} पुष्ट नहीं हैं और मसौदे से छोड़ दिए गए हैं',
  },
  // translator: check
  // What stands open on a paper that is otherwise ready: the verdict begins "Not ready" and names each point first, in
  // plain words with a link, and the button asks once before downloading.
  'export_panel.verdict.not_ready': { en: 'Not ready. Look at these first:', hi: 'तैयार नहीं। पहले इन्हें देखें:' },
  'export_panel.verdict.open_label': { en: 'What needs a look first', hi: 'पहले क्या देखना है' },
  'export_panel.verdict.stale_one': { en: '{sections} is out of date: {why}', hi: '{sections} पुराना है: {why}' },
  'export_panel.verdict.stale_many': { en: '{sections} are out of date: {why}', hi: '{sections} पुराने हैं: {why}' },
  'export_panel.verdict.stale_fact': { en: 'a fact they rest on changed', hi: 'जिस तथ्य पर वे टिके हैं वह बदल गया' },
  'export_panel.verdict.stale_case': { en: 'the case register changed', hi: 'केस रजिस्टर बदल गया' },
  'export_panel.verdict.stale_basis': {
    en: 'the basis they rest on changed',
    hi: 'जिस आधार पर वे टिके हैं वह बदल गया', // to confirm
  }, // translator: check
  'export_panel.verdict.stale_verification_source': {
    en: 'the facts, the affidavit or their basis changed after this verification was written',
    hi: 'यह सत्यापन लिखे जाने के बाद तथ्य, शपथपत्र या उनका आधार बदल गया', // to confirm
  }, // translator: check
  'export_panel.verdict.renamed_petitioner_one': {
    en: '{sections} was drafted before the petitioner\'s name changed',
    hi: '{sections} याचिकाकर्ता का नाम बदलने से पहले बना था',
  },
  'export_panel.verdict.renamed_petitioner_many': {
    en: '{sections} were drafted before the petitioner\'s name changed',
    hi: '{sections} याचिकाकर्ता का नाम बदलने से पहले बने थे',
  },
  'export_panel.verdict.renamed_respondent_one': {
    en: '{sections} was drafted before the respondent\'s name changed',
    hi: '{sections} प्रतिवादी का नाम बदलने से पहले बना था',
  },
  'export_panel.verdict.renamed_respondent_many': {
    en: '{sections} were drafted before the respondent\'s name changed',
    hi: '{sections} प्रतिवादी का नाम बदलने से पहले बने थे',
  },
  'export_panel.verdict.renamed_party_one': {
    en: '{sections} was drafted before a party\'s name changed',
    hi: '{sections} किसी पक्ष का नाम बदलने से पहले बना था',
  },
  'export_panel.verdict.renamed_party_many': {
    en: '{sections} were drafted before a party\'s name changed',
    hi: '{sections} किसी पक्ष का नाम बदलने से पहले बने थे',
  },
  // translator: check
  // The section 138 notice: a late notice (the typed notice date and its last day), dates that cannot be used, and
  // the warning when the dates needed to check the notice time are not there.
  'export_panel.verdict.cheque_late': {
    en: 'The notice is out of time: it is dated {date}, after its last day {last_day}',
    hi: 'माँग नोटिस समय के बाहर है: उसकी तिथि {date} है, जो उसके अंतिम दिन {last_day} के बाद है',
  },
  'export_panel.verdict.cheque_maybe_late': {
    en: 'The notice may be out of time: counted from the return memo it is dated {date}, after {last_day}',
    hi: 'माँग नोटिस समय के बाहर हो सकता है: रिटर्न मेमो से गिनने पर उसकी तिथि {date} है, जो {last_day} के बाद है',
  },
  'export_panel.verdict.cheque_dates': {
    en: 'The dates under section 138 cannot be right. {problem}',
    hi: 'धारा 138 की तिथियाँ सही नहीं हो सकतीं। {problem}',
  },
  'export_panel.verdict.cheque_unchecked': {
    en: 'The time of the notice could not be checked: the dates under section 138 are not enough.',
    hi: 'माँग नोटिस का समय जाँचा नहीं जा सका: धारा 138 की तिथियाँ पर्याप्त नहीं हैं।',
  },
  // translator: check
  // Blanks a case detail leaves for hand filling, folded under Ready and never making the paper Not ready.
  'export_panel.verdict.blanks_one': { en: '1 blank to fill by hand', hi: 'हाथ से भरने के लिए 1 खाली स्थान' },
  'export_panel.verdict.blanks_many': {
    en: '{count} blanks to fill by hand',
    hi: 'हाथ से भरने के लिए {count} खाली स्थान',
  },
  // translator: check
  'export_panel.status.empty': { en: 'Nothing entered', hi: 'कुछ दर्ज नहीं' },
  // translator: check
  // What the verdict names when the paper is not ready: no party, empty parts, or both.
  'export_panel.verdict.no_party': { en: 'No party is entered', hi: 'कोई पक्षकार दर्ज नहीं है' },
  'export_panel.verdict.empty_parts': { en: 'These parts are empty: {parts}', hi: 'ये भाग खाली हैं: {parts}' },
  'export_panel.verdict.no_party_empty': {
    en: 'No party is entered and these parts are empty: {parts}',
    hi: 'कोई पक्षकार दर्ज नहीं है और ये भाग खाली हैं: {parts}',
  },
  // translator: check
  // The deliberate button beside the open points, and the one question it asks before the file is made.
  'export_panel.download_anyway': { en: 'Download anyway', hi: 'फिर भी डाउनलोड करें' },
  'export_panel.download_anyway_ask': { en: 'Download anyway?', hi: 'फिर भी डाउनलोड करें?' },
  'export_panel.download_anyway_points': { en: 'This paper still stands open:', hi: 'यह कागज़ अभी खुला है:' },
  'export_panel.download_anyway_yes': { en: 'Yes, download anyway', hi: 'हाँ, फिर भी डाउनलोड करें' },
  'export_panel.download_anyway_no': { en: 'Cancel', hi: 'रद्द करें' },
  // The one warning over the drafted sections nobody has approved yet; the section links follow the colon. translator: check
  'export_panel.unapproved_one': { en: '1 section is not approved yet:', hi: '1 खंड अभी स्वीकृत नहीं है:' },
  'export_panel.unapproved_many': { en: '{count} sections are not approved yet:', hi: '{count} खंड अभी स्वीकृत नहीं हैं:' },
  'export_panel.fold_page': { en: 'Page settings', hi: 'पृष्ठ सेटिंग' },
  'export_panel.fold_file': { en: 'File name and index', hi: 'फ़ाइल का नाम और अनुक्रमणिका' },
  // translator: check
  // The one closed fold of the shorter Check and download: everything that is not the next step, under one heading.
  'export_panel.fold_more': { en: 'More checks and settings', hi: 'और जाँचें और सेटिंग' },
  'export_panel.more_settings': { en: 'Export settings', hi: 'निर्यात सेटिंग' },
}
