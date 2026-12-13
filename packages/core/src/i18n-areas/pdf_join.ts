// The interface words of "one PDF for e-filing": one area, English and Hindi, every key starting with "pdf_join.".
// Owner: pieces S3B-5 (the panel) and S3B-6 (the wiring, which adds this area to the catalogue in one line).
// The Hindi text waits for a check by a native speaker. No label, description, file name or page of the advocate's own
// is translated: those are data and travel as they are.
import type { UiCatalogue } from '../signaturesNext'

export const pdfJoinWords: UiCatalogue = {
  // The panel, closed by default, and what it says about where the files stay.
  'pdf_join.open': { en: 'One PDF for e-filing', hi: 'ई फाइलिंग के लिए एक पीडीएफ' },
  'pdf_join.intro': {
    en: 'This joins the files here in this browser. Nothing is uploaded and nothing is sent to the service.',
    hi: 'यह फ़ाइलों को इसी ब्राउज़र में जोड़ता है। कुछ भी अपलोड नहीं होता और सेवा को कुछ नहीं भेजा जाता।',
  },
  'pdf_join.files_lost': {
    en: 'The files are not saved with the draft. After a reload, add them again. The order you chose is kept.',
    hi: 'फ़ाइलें मसौदे के साथ सहेजी नहीं जातीं। पेज दोबारा लोड होने पर उन्हें फिर से जोड़ें। आपका चुना क्रम बना रहता है।',
  },

  // Choosing the files. The main file is the finished Word file saved as PDF; each annexure has its own box.
  'pdf_join.main_file': { en: 'The finished Word file, saved as PDF', hi: 'तैयार वर्ड फ़ाइल, पीडीएफ में सहेजी हुई' },
  'pdf_join.annexure_file': { en: 'The file of {label}', hi: '{label} की फ़ाइल' },
  'pdf_join.not_accepted': {
    en: 'That file is not a PDF, a JPEG or a PNG. Save it in one of those kinds and add it again.',
    hi: 'वह फ़ाइल पीडीएफ, जेपीईजी या पीएनजी नहीं है। उसे इनमें से किसी रूप में सहेजकर दोबारा जोड़ें।',
  },

  // The order, by drag or by the keyboard, and the two ways it can be wrong.
  'pdf_join.order': { en: 'Order in the joined file', hi: 'जुड़ी फ़ाइल में क्रम' },
  'pdf_join.order_note': {
    en: 'The paper is always first, then the annexures in this order. Drag an annexure, or use the buttons to move it.',
    hi: 'मुख्य दस्तावेज़ सदा पहले रहता है, फिर अनुलग्नक इसी क्रम में। किसी अनुलग्नक को खींचें, या उसे हटाने के लिए बटन लगाएँ।',
  },
  'pdf_join.move_up': { en: 'Move up', hi: 'ऊपर ले जाएँ' },
  'pdf_join.move_down': { en: 'Move down', hi: 'नीचे ले जाएँ' },
  'pdf_join.missing': { en: 'No file is added for {label}.', hi: '{label} के लिए कोई फ़ाइल नहीं जोड़ी गई।' },
  'pdf_join.unmatched': {
    en: 'A file was added for an annexure this draft no longer has, so it is left out.',
    hi: 'ऐसे अनुलग्नक के लिए फ़ाइल जोड़ी गई जो अब इस मसौदे में नहीं है, इसलिए उसे छोड़ दिया गया है।',
  },

  // The settings for one court's filing.
  'pdf_join.settings': { en: 'Settings for this filing', hi: 'इस फाइलिंग की सेटिंग' },
  'pdf_join.one_file': { en: 'One file for the whole filing', hi: 'पूरी फाइलिंग के लिए एक ही फ़ाइल' },
  'pdf_join.bookmarks': { en: 'Add a bookmark for each paper', hi: 'हर काग़ज़ के लिए बुकमार्क जोड़ें' },
  'pdf_join.page_numbers': { en: 'Print a page number on every page', hi: 'हर पृष्ठ पर पृष्ठ संख्या छापें' },
  'pdf_join.number_place': { en: 'Place of the page number', hi: 'पृष्ठ संख्या का स्थान' },
  'pdf_join.number_start': { en: 'Number printed on the first page', hi: 'पहले पृष्ठ पर छपने वाली संख्या' },
  'pdf_join.label_annexures': {
    en: 'Print the label of an annexure on its first page',
    hi: 'अनुलग्नक का लेबल उसके पहले पृष्ठ पर छापें',
  },
  'pdf_join.check_paper': { en: 'Check that every page is the same size', hi: 'जाँचें कि हर पृष्ठ एक ही आकार का है' },
  'pdf_join.size_limit': { en: 'Size limit in MB', hi: 'आकार की सीमा, एमबी में' },
  'pdf_join.size_limit_none': {
    en: 'No size limit is set. The limit belongs to the court portal and is not confirmed here, so nothing is refused for size.',
    hi: 'आकार की कोई सीमा तय नहीं है। यह सीमा न्यायालय के पोर्टल की होती है और यहाँ पुष्ट नहीं है, इसलिए आकार के कारण कुछ नहीं रोका जाता।',
  },

  // The checks, the status of each and the one button.
  'pdf_join.checks': { en: 'Checks before the file is made', hi: 'फ़ाइल बनने से पहले की जाँच' },
  'pdf_join.status.pass': { en: 'Pass', hi: 'ठीक' },
  'pdf_join.status.warn': { en: 'Check this', hi: 'इसे जाँचें' },
  'pdf_join.status.block': { en: 'Cannot file', hi: 'दायर नहीं हो सकता' },
  'pdf_join.pages': { en: 'Pages {pages}', hi: 'पृष्ठ {pages}' },
  'pdf_join.download': { en: 'Make the PDF', hi: 'पीडीएफ बनाएँ' },
  'pdf_join.blocked': { en: 'Fix what is listed before making the file.', hi: 'फ़ाइल बनाने से पहले सूची में दिया सुधारें।' },
  'pdf_join.busy': { en: 'Making the file.', hi: 'फ़ाइल बन रही है।' },
  'pdf_join.error': {
    en: 'The file could not be made. Add the files again and try once more.',
    hi: 'फ़ाइल नहीं बन सकी। फ़ाइलें दोबारा जोड़कर एक बार और कोशिश करें।',
  },
  'pdf_join.saved': { en: 'Files made: {count}', hi: 'बनी फ़ाइलें: {count}' },
  // Said plainly, in both languages, before the file is made: the finished PDF is the advocate's own to look through.
  'pdf_join.read_before': {
    en: 'Look through the finished PDF page by page before you file it. Check every page, every label and every signature yourself. The app cannot check them for you.',
    hi: 'दायर करने से पहले बनी पीडीएफ को पन्ना दर पन्ना देख लें। हर पृष्ठ, हर लेबल और हर हस्ताक्षर स्वयं जाँच लें। ऐप उन्हें आपके लिए जाँच नहीं सकता।',
  },

  // Limits, so a refusal is a plain sentence and never a crash.
  'pdf_join.limits_parts': {
    en: 'This filing has {count} parts. This version joins at most {most}.',
    hi: 'इस फाइलिंग में {count} हिस्से हैं। यह संस्करण अधिकतम {most} जोड़ता है।',
  },
  'pdf_join.limits_pages': {
    en: 'The filing would have {count} pages. This version joins at most {most}.',
    hi: 'फाइलिंग में {count} पृष्ठ होंगे। यह संस्करण अधिकतम {most} जोड़ता है।',
  },
  'pdf_join.over_limits': {
    en: 'This filing is over a limit of this version, so it cannot be made here. Remove a part or fewer pages and try again.',
    hi: 'यह फाइलिंग इस संस्करण की सीमा से बड़ी है, इसलिए यहाँ नहीं बन सकती। कोई हिस्सा या कुछ पृष्ठ हटाकर फिर कोशिश करें।',
  },
  // A file that could not be opened at all: its own words, then the plain reason. Never a page, a key or a word of
  // the reader's own.
  'pdf_join.cannot_open': {
    en: 'The file {file} could not be opened. {why}',
    hi: '{file} की फ़ाइल खोली नहीं जा सकी। {why}',
  },
  'pdf_join.cannot_open.encrypted': { en: 'It needs a password.', hi: 'इसे खोलने के लिए पासवर्ड चाहिए।' },
  'pdf_join.cannot_open.damaged': {
    en: 'It is damaged, or it is not really a PDF.',
    hi: 'यह ख़राब है, या यह असल में पीडीएफ नहीं है।',
  },
  'pdf_join.device': { en: 'This device can join up to {mb} MB in one go.', hi: 'यह डिवाइस एक बार में {mb} एमबी तक जोड़ सकता है।' },

  // One line per check of the core (FilingCheckId in pdfJoinFormat.ts). Plain words, saying what was looked at.
  'pdf_join.check.no_files': { en: 'No file is added yet.', hi: 'अभी कोई फ़ाइल नहीं जोड़ी गई।' },
  'pdf_join.check.missing_file': {
    en: 'An annexure of the list has no file, so the joined file would leave a paper out.',
    hi: 'सूची के एक अनुलग्नक की फ़ाइल नहीं है, इसलिए जुड़ी फ़ाइल में एक काग़ज़ छूट जाएगा।',
  },
  'pdf_join.check.unmatched_file': {
    en: 'A file names an annexure this draft does not have.',
    hi: 'एक फ़ाइल ऐसे अनुलग्नक का नाम लेती है जो इस मसौदे में नहीं है।',
  },
  'pdf_join.check.encrypted': {
    en: 'A file needs a password, so it cannot be read.',
    hi: 'एक फ़ाइल के लिए पासवर्ड चाहिए, इसलिए उसे पढ़ा नहीं जा सकता।',
  },
  'pdf_join.check.damaged': { en: 'A file is damaged and could not be read to the end.', hi: 'एक फ़ाइल ख़राब है और पूरी नहीं पढ़ी जा सकी।' },
  'pdf_join.check.over_limit': {
    en: 'The total is larger than the size limit you set.',
    hi: 'कुल आकार आपकी तय सीमा से बड़ा है।',
  },
  'pdf_join.check.too_large_for_device': {
    en: 'The total is more than this device can hold in memory while joining.',
    hi: 'कुल आकार उतना है जितना यह डिवाइस जोड़ते समय स्मृति में नहीं रख सकता।',
  },
  'pdf_join.check.paper_unchecked': {
    en: 'The size of a page could not be measured, so the sizes were not all compared.',
    hi: 'किसी पृष्ठ का आकार मापा नहीं जा सका, इसलिए सब आकारों की तुलना नहीं हो सकी।',
  },
  'pdf_join.check.paper_differs': {
    en: 'Some pages are a different size from the first page. They are joined as they are.',
    hi: 'कुछ पृष्ठ पहले पृष्ठ से भिन्न आकार के हैं। उन्हें जैसा है वैसा ही जोड़ा जाता है।',
  },
  'pdf_join.check.no_text': {
    en: 'Some pages have no searchable text, which is usual for a scan. No text is read from a picture and no OCR is done here.',
    hi: 'कुछ पृष्ठों में खोजा जा सकने वाला पाठ नहीं है, जो स्कैन में सामान्य है। यहाँ चित्र से पाठ नहीं पढ़ा जाता और ओसीआर नहीं होती।',
  },
  'pdf_join.check.text_unknown': {
    en: 'The text of some pages could not be checked here, so it is unknown whether they can be searched.',
    hi: 'कुछ पृष्ठों का पाठ यहाँ जाँचा नहीं जा सका, इसलिए पता नहीं कि उनमें खोज हो सकती है या नहीं।',
  },
  'pdf_join.check.rotated': { en: 'Some pages are turned. They are joined turned as they are.', hi: 'कुछ पृष्ठ घुमे हुए हैं। उन्हें घुमा हुआ ही जोड़ा जाता है।' },
  'pdf_join.check.signature_lost': {
    en: 'A file holds a digital signature. Joining the pages into a new file does not carry that signature, so it will not be valid after this. File the signed copy separately if the signature must stand.',
    hi: 'एक फ़ाइल में डिजिटल हस्ताक्षर है। पृष्ठों को नई फ़ाइल में जोड़ने से वह हस्ताक्षर नहीं जाता, इसलिए इसके बाद वह मान्य नहीं रहेगा। हस्ताक्षर बने रहना ज़रूरी हो तो हस्ताक्षर वाली प्रति अलग से दायर करें।',
  },
  'pdf_join.check.form_fields_lost': {
    en: 'A file holds a form field with something filled in. Joining the pages into a new file does not carry the form, so what is filled in will not show after this. Write the details into the page itself before adding the file.',
    hi: 'एक फ़ाइल में भरा हुआ फ़ॉर्म फ़ील्ड है। पृष्ठों को नई फ़ाइल में जोड़ने से फ़ॉर्म नहीं जाता, इसलिए इसके बाद भरा हुआ हिस्सा नहीं दिखेगा। फ़ाइल जोड़ने से पहले वे विवरण पृष्ठ पर ही लिख लें।',
  },
}
