// Annexures, import and the annexure check: the interface words of this area in English and Hindi. Every key starts with "annexures.".
// The English is the text these screens showed before the language was chosen, word for word. The Hindi text waits for a
// check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const annexuresWords: UiCatalogue = {
  // The annexure list: what each row says.
  'annexures.list.empty': { en: 'No annexures yet', hi: 'अभी कोई संलग्नक नहीं है' },
  'annexures.list.description': { en: 'Description', hi: 'विवरण' },
  // Q15: which application an annexure is filed with. The labels are the application names in both languages.
  'annexures.list.filed_with': { en: 'Filed with', hi: 'किसके साथ दायर' },
  'annexures.list.main_petition': { en: 'Main petition', hi: 'मुख्य याचिका' },
  'annexures.list.application.stay': { en: 'Stay application', hi: 'स्थगन आवेदन' },
  'annexures.list.application.misc_application': { en: 'Miscellaneous application', hi: 'विविध आवेदन' },
  'annexures.list.application.condonation_application': { en: 'Condonation of delay', hi: 'विलंब की क्षमा' },
  'annexures.list.application.early_hearing_application': { en: 'Early hearing application', hi: 'शीघ्र सुनवाई आवेदन' },
  'annexures.list.application.amendment_application': { en: 'Amendment application', hi: 'संशोधन आवेदन' },
  'annexures.list.application.substitution_application': { en: 'Substitution application', hi: 'प्रतिस्थापन आवेदन' },
  'annexures.list.application.interim_relief_application': { en: 'Interim relief application', hi: 'अंतरिम राहत आवेदन' },
  'annexures.list.application.injunction_application': { en: 'Application for temporary injunction', hi: 'अस्थायी निषेधाज्ञा आवेदन' },
  // The advocate's tick naming the impugned order or decree of an appeal (shown on appeals only).
  'annexures.list.impugned': { en: 'This is the impugned order or decree', hi: 'यह आक्षेपित आदेश या डिक्री है' },
  'annexures.list.date': { en: 'Date', hi: 'दिनांक' },
  'annexures.list.attached': { en: 'Attached', hi: 'संलग्न' },
  'annexures.list.scanned': { en: 'Scanned', hi: 'स्कैन किया गया' },
  'annexures.list.move_up': { en: 'Move up', hi: 'ऊपर ले जाएँ' },
  'annexures.list.move_down': { en: 'Move down', hi: 'नीचे ले जाएँ' },
  'annexures.list.remove': { en: 'Remove', hi: 'हटाएँ' },
  'annexures.list.add': { en: 'Add annexure', hi: 'संलग्नक जोड़ें' },
  'annexures.list.add_suggested': { en: 'Add {description}', hi: '{description} जोड़ें' },
  // The names the suggested annexure can carry, in the language of the screen, as the blocked message names them.
  'annexures.suggestion.impugned_decree': { en: 'Impugned decree', hi: 'आक्षेपित डिक्री' },
  'annexures.suggestion.impugned_order': { en: 'Impugned order', hi: 'आक्षेपित आदेश' },
  // translator: check
  'annexures.list.removed': { en: 'The annexure was removed.', hi: 'संलग्नक हटा दिया गया।' },
  'annexures.list.labels_in_force': {
    en: 'The numbers stay as they are, because the text refers to them.',
    hi: 'अंक वैसे ही रहेंगे, क्योंकि पाठ में उनका ज़िक्र है।',
  },
  'annexures.list.number_again': { en: 'Number again in this order', hi: 'इसी क्रम में फिर से अंक दें' },
  // translator: check
  'annexures.list.filing_order_note': {
    en: 'The Word index and the joined PDF follow the filing order saved in the PDF panel, not the order shown here.',
    hi: 'वर्ड इंडेक्स और जुड़ी हुई पीडीएफ़, पीडीएफ़ पैनल में सहेजे गए फ़ाइलिंग क्रम का अनुसरण करते हैं, यहाँ दिखाए गए क्रम का नहीं।',
  },

  // The annexure list: the places a text names an annexure, which the advocate corrects by hand.
  'annexures.list.places_none': {
    en: 'No text was found that names an annexure. Read the draft for one yourself first.',
    hi: 'ऐसा कोई पाठ नहीं मिला जिसमें किसी संलग्नक का नाम हो। पहले मसौदा खुद पढ़कर देखें।',
  },
  'annexures.list.places_heading': {
    en: 'The text refers to these places. Correct those sentences yourself first.',
    hi: 'पाठ इन जगहों का ज़िक्र करता है। पहले वे वाक्य खुद ठीक करें।',
  },
  'annexures.list.places_note': {
    en: 'Then press “Number again in this order” a second time to number the list in this order.',
    hi: 'फिर सूची को इसी क्रम में अंक देने के लिए “इसी क्रम में फिर से अंक दें” दूसरी बार दबाएँ।',
  },
  'annexures.list.check_heading': {
    en: 'These places must be checked: their number now belongs to another annexure.',
    hi: 'ये जगहें जाँची जानी चाहिए: इनका अंक अब किसी दूसरे संलग्नक का है।',
  },
  'annexures.list.check_note': {
    en: 'The draft still prints the old wording. Read each sentence and correct it before the draft is downloaded.',
    hi: 'मसौदे में अब भी पुराने शब्द छपेंगे। मसौदा डाउनलोड करने से पहले हर वाक्य पढ़कर उसे ठीक करें।',
  },
  // One place a text names: the label and the place are data and go in as written.
  'annexures.list.place_named': { en: '{label} is named in {place}', hi: '{label} का ज़िक्र {place} में है' },
  'annexures.list.place_unnamed': { en: 'An annexure is mentioned in {place}', hi: '{place} में एक संलग्नक का ज़िक्र है' },

  // The import panel.
  'annexures.import.heading': { en: 'Import text', hi: 'पाठ आयात करें' },
  'annexures.import.intro': {
    en: 'Paste the text of an order, or choose a file. The file stays on this device and is not sent anywhere. A .pdf file is read here, in this browser, and is also listed as an annexure; the file itself is never kept.',
    hi: 'किसी आदेश का पाठ चिपकाएँ, या फ़ाइल चुनें। फ़ाइल इसी डिवाइस पर रहती है और कहीं नहीं भेजी जाती। .pdf फ़ाइल यहीं, इसी ब्राउज़र में पढ़ी जाती है, और संलग्नक के रूप में भी सूची में जुड़ती है; फ़ाइल खुद कभी नहीं रखी जाती।',
  },
  'annexures.import.pdf_scanned': {
    en: 'No text could be read from this PDF. It may be a scan, a locked or damaged file, or typed in an old Hindi font. Paste the text you need, or check the file yourself.',
    hi: 'इस PDF से कोई पाठ पढ़ा नहीं जा सका। यह स्कैन की हुई, लॉक या खराब फ़ाइल हो सकती है, या पुराने हिन्दी फ़ॉन्ट में टाइप की हुई। जो पाठ चाहिए वह चिपकाएँ, या फ़ाइल खुद जाँच लें।',
  },
  // A partly read PDF: these pages gave no readable text. A blank page looks the same as an image of one, so the
  // words say "no readable text" and never "scan". One page and several pages have their own wording.
  'annexures.import.no_text.one': {
    en: 'Page {pages} had no readable text. Type or paste it.',
    hi: 'पृष्ठ {pages} में पढ़ने योग्य पाठ नहीं मिला। इसे टाइप करें या चिपकाएँ।',
  },
  'annexures.import.no_text.many': {
    en: 'Pages {pages} had no readable text. Type or paste them.',
    hi: 'पृष्ठ {pages} में पढ़ने योग्य पाठ नहीं मिला। इन्हें टाइप करें या चिपकाएँ।',
  },
  // The word between the last two page numbers of a list: "3 and 5", "1, 3 and 5".
  'annexures.import.no_text.and': { en: ' and ', hi: ' और ' },
  'annexures.import.paste_label': { en: 'Paste text', hi: 'पाठ चिपकाएँ' },
  'annexures.import.too_large': {
    en: 'That file is too large to read in the browser. Choose a smaller file, or paste the text instead.',
    hi: 'यह फ़ाइल ब्राउज़र में पढ़ने के लिए बहुत बड़ी है। छोटी फ़ाइल चुनें या पाठ चिपकाएँ।',
  },
  'annexures.import.decide_first': {
    en: 'Keep or discard the text you have already read, then read the next one.',
    hi: 'जो पाठ पढ़ा जा चुका है, पहले उसे रखें या हटाएँ, फिर अगला पढ़ें।',
  },
  'annexures.import.paste_hint': { en: 'Blank space on its own is not imported.', hi: 'अकेली खाली जगह आयात नहीं होती।' },
  'annexures.import.import_pasted': { en: 'Import pasted text', hi: 'चिपकाया पाठ आयात करें' },
  'annexures.import.choose_file': { en: 'Choose a file', hi: 'फ़ाइल चुनें' },
  // The accepted types come from the props, so they are inserted as written.
  'annexures.import.accepted_types': { en: 'Accepted types: {types}.', hi: 'स्वीकार किए जाने वाले प्रकार: {types}।' },
  'annexures.import.pdf_not_stored': {
    en: 'The app does not keep the PDF. It adds a line to the list of annexures; attach the file yourself when you file.',
    hi: 'ऐप PDF नहीं रखता। यह संलग्नकों की सूची में एक पंक्ति जोड़ता है; दायर करते समय फ़ाइल आप खुद जोड़ें।',
  },
  'annexures.import.waiting_heading': { en: 'Text waiting', hi: 'पाठ प्रतीक्षा में है' },
  'annexures.import.waiting_hint': {
    en: 'Keep the imported text, or discard it and go back to what was there before? The next text can be read after that.',
    hi: 'आयात किया हुआ पाठ रखें, या उसे हटाकर पहले जैसा कर दें? उसके बाद अगला पाठ पढ़ा जा सकेगा।',
  },
  'annexures.import.keep': { en: 'Keep imported text', hi: 'आयात किया पाठ रखें' },
  'annexures.import.discard': { en: 'Discard imported text', hi: 'आयात किया पाठ हटाएँ' },

  // The annexure check. The labels, the status words and the queries come from the report and are never translated here.
  'annexures.check.heading': { en: 'Annexure check', hi: 'संलग्नक की जाँच' },
  'annexures.check.empty': { en: 'No annexures to check.', hi: 'जाँचने के लिए कोई संलग्नक नहीं है।' },
  'annexures.check.col_annexure': { en: 'Annexure', hi: 'संलग्नक' },
  'annexures.check.col_status': { en: 'Status', hi: 'स्थिति' },
  'annexures.check.col_query': { en: 'Query', hi: 'प्रश्न' },
  'annexures.check.open': { en: 'Open annexures', hi: 'संलग्नक खोलें' },
  'annexures.check.defects': { en: 'Registry defects', hi: 'रजिस्ट्री की त्रुटियाँ' },
  'annexures.check.severity_stop': { en: 'Stop', hi: 'रोकें' },
  'annexures.check.severity_fix': { en: 'Fix', hi: 'ठीक करें' },
}
