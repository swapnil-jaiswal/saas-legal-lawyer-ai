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
  'pdf_join.not_accepted_kept': {
    en: 'The file {refused} was refused because it is not a PDF, a JPEG or a PNG. {kept} is still used. Press Keep this file to go on with it, or choose another file.',
    hi: '{refused} फ़ाइल स्वीकार नहीं हुई क्योंकि वह पीडीएफ, जेपीईजी या पीएनजी नहीं है। {kept} ही अब भी उपयोग में है। इसी फ़ाइल के साथ आगे बढ़ने के लिए यही फ़ाइल रखने का बटन दबाएँ, या दूसरी फ़ाइल चुनें।',
  },
  'pdf_join.keep_old': { en: 'Keep this file', hi: 'यही फ़ाइल रखें' },
  'pdf_join.device_refused': {
    en: 'The chosen files would be more than {mb} MB in all, so this device cannot hold them in memory. That file was not read.',
    hi: 'चुनी गई फ़ाइलें मिलकर {mb} एमबी से अधिक हो जातीं, इसलिए यह डिवाइस उन्हें स्मृति में नहीं रख सकता। वह फ़ाइल पढ़ी नहीं गई।',
  },
  'pdf_join.device_refused_kept': {
    en: 'The file {refused} was refused because the chosen files would be more than {mb} MB in all, so this device cannot hold them in memory. {kept} is still used. Press Keep this file to go on with it, or choose another file.',
    hi: '{refused} फ़ाइल स्वीकार नहीं हुई क्योंकि चुनी गई फ़ाइलें मिलकर {mb} एमबी से अधिक हो जातीं, इसलिए यह डिवाइस उन्हें स्मृति में नहीं रख सकता। {kept} ही अब भी उपयोग में है। इसी फ़ाइल के साथ आगे बढ़ने के लिए यही फ़ाइल रखने का बटन दबाएँ, या दूसरी फ़ाइल चुनें।',
  },

  // The application each filing part belongs to (Q15).
  'pdf_join.filed_with': { en: 'Filed with', hi: 'किसके साथ दायर' },
  'pdf_join.main_petition': { en: 'Main petition', hi: 'मुख्य याचिका' },
  'pdf_join.application.stay': { en: 'Stay application', hi: 'स्थगन आवेदन' },
  'pdf_join.application.misc_application': { en: 'Miscellaneous application', hi: 'विविध आवेदन' },
  'pdf_join.application.condonation_application': { en: 'Condonation of delay', hi: 'विलंब की क्षमा' },
  'pdf_join.application.early_hearing_application': { en: 'Early hearing application', hi: 'शीघ्र सुनवाई आवेदन' },
  'pdf_join.application.amendment_application': { en: 'Amendment application', hi: 'संशोधन आवेदन' },
  'pdf_join.application.substitution_application': { en: 'Substitution application', hi: 'प्रतिस्थापन आवेदन' },
  'pdf_join.application.interim_relief_application': { en: 'Interim relief application', hi: 'अंतरिम राहत आवेदन' },
  'pdf_join.application.injunction_application': { en: 'Application for temporary injunction', hi: 'अस्थायी निषेधाज्ञा आवेदन' },

  // The order, by drag or by the keyboard, and the two ways it can be wrong.
  'pdf_join.order': { en: 'Order in the joined file', hi: 'जुड़ी फ़ाइल में क्रम' },
  'pdf_join.order_note': {
    en: 'The paper is always first, then the annexures in this order. Drag an annexure, or use the buttons to move it.',
    hi: 'मुख्य दस्तावेज़ सदा पहले रहता है, फिर अनुलग्नक इसी क्रम में। किसी अनुलग्नक को खींचें, या उसे ऊपर या नीचे ले जाने के लिए बटन दबाएँ।',
  },
  'pdf_join.move_up': { en: 'Move up', hi: 'ऊपर ले जाएँ' },
  'pdf_join.move_down': { en: 'Move down', hi: 'नीचे ले जाएँ' },
  'pdf_join.impugned_first': { en: 'Impugned order or decree: filed first.', hi: 'आक्षेपित आदेश या डिक्री: सबसे पहले दायर।' },
  'pdf_join.impugned_missing': { en: 'No annexure is ticked as the impugned order or decree. Tick it in the annexure list; the appeal cannot be exported until you do.', hi: 'किसी अनुलग्नक पर आक्षेपित आदेश या डिक्री का टिक नहीं है। उसे अनुलग्नक सूची में टिक करें; जब तक आप ऐसा नहीं करते, अपील निर्यात नहीं होगी।' },
  'pdf_join.impugned_elsewhere': {
    en: 'The impugned order or decree {list} is filed with another application. In one PDF per application, change Filed with for it to the application of the appeal\'s main paper.',
    hi: 'आक्षेपित आदेश या डिक्री {list} किसी दूसरे आवेदन के साथ दायर है। हर आवेदन के लिए एक पीडीएफ़ में, उसका किसके साथ दायर विकल्प अपील के मुख्य काग़ज़ वाले आवेदन पर बदलें।',
  },
  'pdf_join.missing': { en: 'No file is added for {label}.', hi: '{label} के लिए कोई फ़ाइल नहीं जोड़ी गई।' },
  'pdf_join.unmatched': {
    en: 'A file was added for an annexure this draft no longer has, so it is left out.',
    hi: 'ऐसे अनुलग्नक के लिए फ़ाइल जोड़ी गई जो अब इस मसौदे में नहीं है, इसलिए उसे छोड़ दिया गया है।',
  },

  // The settings for one court's filing.
  'pdf_join.settings': { en: 'Settings for this filing', hi: 'इस फाइलिंग की सेटिंग' },
  'pdf_join.one_file': { en: 'One file for the whole filing', hi: 'पूरी फाइलिंग के लिए एक ही फ़ाइल' },
  'pdf_join.one_per_application': { en: 'One PDF per application', hi: 'हर आवेदन के लिए एक पीडीएफ' },
  'pdf_join.principal_file': {
    en: 'The principal paper of the {application}, saved as PDF',
    hi: '{application} का मुख्य काग़ज़, पीडीएफ में सहेजा हुआ',
  },
  'pdf_join.add_application_paper': { en: 'Add an application paper', hi: 'आवेदन का काग़ज़ जोड़ें' },
  'pdf_join.add_application_placeholder': { en: 'Choose an application', hi: 'आवेदन चुनें' },
  'pdf_join.remove_paper': { en: 'Remove the {application} paper', hi: '{application} का काग़ज़ हटाएँ' },
  'pdf_join.without_paper': {
    en: 'The {list} has annexures filed with it but no principal paper, so those annexures go with the main petition PDF. Add its principal paper to make its own PDF.',
    hi: '{list} के साथ अनुलग्नक दर्ज हैं पर उसका मुख्य काग़ज़ नहीं है, इसलिए वे अनुलग्नक मुख्य याचिका की पीडीएफ़ के साथ जाएँगे। उसकी अपनी पीडीएफ़ के लिए उसका मुख्य काग़ज़ जोड़ें।',
  },
  'pdf_join.without_paper_main_paper': {
    en: 'The {list} has annexures filed with it but no principal paper, so those annexures go with the main paper PDF. Add its principal paper to make its own PDF.',
    hi: '{list} के साथ अनुलग्नक दर्ज हैं पर उसका मुख्य काग़ज़ नहीं है, इसलिए वे अनुलग्नक मुख्य काग़ज़ की पीडीएफ़ के साथ जाएँगे। उसकी अपनी पीडीएफ़ के लिए उसका मुख्य काग़ज़ जोड़ें।',
  },
  'pdf_join.make_missing': {
    en: 'The PDF is not made yet: choose the file of every annexure and of the main paper first.',
    hi: 'पीडीएफ़ अभी नहीं बनी: पहले हर अनुलग्नक और मुख्य काग़ज़ की फ़ाइल चुनें।',
  },
  'pdf_join.make_reading': {
    en: 'The PDF is not made yet: a file is still being read.',
    hi: 'पीडीएफ़ अभी नहीं बनी: एक फ़ाइल अभी पढ़ी जा रही है।',
  },
  'pdf_join.make_refused': {
    en: 'The PDF is not made yet: a file was refused. Keep the old file or choose another.',
    hi: 'पीडीएफ़ अभी नहीं बनी: एक फ़ाइल अस्वीकार हुई। पुरानी फ़ाइल रखें या दूसरी चुनें।',
  },
  'pdf_join.unassigned_warning': {
    en: 'These annexures have no application of their own, so they go with the main petition PDF. Assign each one to an application: {list}',
    hi: 'इन अनुलग्नकों का अपना कोई आवेदन नहीं है, इसलिए ये मुख्य याचिका की पीडीएफ़ के साथ जाएँगे। हर एक को किसी आवेदन को सौंपें: {list}',
  },
  'pdf_join.unassigned_warning_main_paper': {
    en: 'These annexures have no application of their own, so they go with the main paper PDF. Assign each one to an application: {list}',
    hi: 'इन अनुलग्नकों का अपना कोई आवेदन नहीं है, इसलिए ये मुख्य काग़ज़ की पीडीएफ़ के साथ जाएँगे। हर एक को किसी आवेदन को सौंपें: {list}',
  },
  'pdf_join.no_principal_paper': {
    en: 'This filing would make a PDF with annexures and no principal paper: {list}. Assign each one to an application that has a paper, or open the petition and make its PDF there, or turn off One PDF per application.',
    hi: 'इस फ़ाइलिंग से अनुलग्नकों की एक पीडीएफ़ बनेगी जिसका कोई मुख्य काग़ज़ नहीं होगा: {list}। हर एक को ऐसे आवेदन को सौंपें जिसका काग़ज़ मौजूद है, या याचिका खोलें और वहाँ उसकी पीडीएफ़ बनाएँ, या हर आवेदन के लिए एक पीडीएफ़ बंद करें।',
  },
  'pdf_join.no_principal_paper_main_paper': {
    en: 'This filing would make a PDF with annexures and no principal paper: {list}. Assign each one to an application that has a paper, or open the main paper and make its PDF there, or turn off One PDF per application.',
    hi: 'इस फ़ाइलिंग से अनुलग्नकों की एक पीडीएफ़ बनेगी जिसका कोई मुख्य काग़ज़ नहीं होगा: {list}। हर एक को ऐसे आवेदन को सौंपें जिसका काग़ज़ मौजूद है, या मुख्य काग़ज़ खोलें और वहाँ उसकी पीडीएफ़ बनाएँ, या हर आवेदन के लिए एक पीडीएफ़ बंद करें।',
  },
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
  'pdf_join.waiting': {
    en: 'The app is waiting for the previous read of this part to finish before it reads this file.',
    hi: 'ऐप इस हिस्से की पिछली फ़ाइल पढ़े जाने की प्रतीक्षा कर रहा है, उसके बाद यह फ़ाइल पढ़ी जाएगी।',
  },
  'pdf_join.changed_while_making': {
    en: 'The settings or the files changed while the file was being made, so nothing was saved. Press Make the PDF again.',
    hi: 'फ़ाइल बनते समय सेटिंग या फ़ाइलें बदल गईं, इसलिए कुछ भी सहेजा नहीं गया। पीडीएफ बनाएँ फिर से दबाएँ।',
  },
  'pdf_join.error': {
    en: 'The file could not be made. Add the files again and try once more.',
    hi: 'फ़ाइल नहीं बन सकी। फ़ाइलें दोबारा जोड़कर एक बार और कोशिश करें।',
  },
  'pdf_join.made_too_large': {
    en: 'The made file for {part} is {over} bytes larger than the {limit} MB size limit.',
    hi: '{part} की बनी फ़ाइल {limit} एमबी की आकार सीमा से {over} बाइट बड़ी है।',
  },
  'pdf_join.made_too_large_one': {
    en: 'The made file for {part} is 1 byte larger than the {limit} MB size limit.',
    hi: '{part} की बनी फ़ाइल {limit} एमबी की आकार सीमा से 1 बाइट बड़ी है।',
  },
  'pdf_join.made_nothing_saved': {
    en: 'Nothing was saved. Change the files or the size limit and try again.',
    hi: 'कुछ भी सहेजा नहीं गया। फ़ाइलें या आकार की सीमा बदलकर फिर कोशिश करें।',
  },
  'pdf_join.whole_filing': { en: 'the whole filing', hi: 'पूरी फाइलिंग' },
  'pdf_join.saved': { en: 'Files made: {count}', hi: 'बनी फ़ाइलें: {count}' },
  'pdf_join.sign_notice': {
    en: 'Sign each PDF with your own digital signature before e-filing. Arzi does not sign files.',
    hi: 'ई-फाइलिंग से पहले हर पीडीएफ पर अपने डिजिटल हस्ताक्षर लगाएँ। आरज़ी फ़ाइलों पर हस्ताक्षर नहीं करता है।',
  },
  // Said plainly, in both languages, before the file is made: the finished PDF is the advocate's own to look through.
  'pdf_join.read_before': {
    en: 'Look through the finished PDF page by page before you file it. Check every page, every label and every signature yourself. The app cannot check them for you.',
    hi: 'दायर करने से पहले बनी पीडीएफ को पन्ना दर पन्ना देख लें। हर पृष्ठ, हर लेबल और हर हस्ताक्षर स्वयं जाँच लें। ऐप उन्हें आपके लिए जाँच नहीं सकता।',
  },

  // A label or page number left off a page, either because it did not fit the visible part of the page or because
  // the label has letters or signs that the standard font cannot show. Hindi waits for a native speaker, like the
  // rest of this area. translator: check
  'pdf_join.warning.marks_left_off': {
    en: 'On pages {pages} the label or the page number was left off. Either it did not fit in the visible part of the page, or the label has letters or signs that the font cannot show.',
    hi: 'पृष्ठ {pages} पर लेबल या पृष्ठ संख्या छोड़ दी गई। या तो वह पृष्ठ के दिखने वाले हिस्से में नहीं समाई, या लेबल में ऐसे अक्षर या चिह्न हैं जो फ़ॉन्ट नहीं दिखा सकता।',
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
  'pdf_join.cannot_open.encrypted': { en: 'It is locked with a password.', hi: 'यह पासवर्ड से लॉक है।' },
  'pdf_join.cannot_open.damaged': {
    en: 'It is damaged, or it is not really a PDF.',
    hi: 'यह ख़राब है, या यह असल में पीडीएफ नहीं है।',
  },
  // A sound PDF that holds no page: not damaged, and not opened as a failure of the reader.
  'pdf_join.cannot_open.no_pages': {
    en: 'This file has no pages. Choose the file again or take it out.',
    hi: 'इस फ़ाइल में कोई पृष्ठ नहीं है। फ़ाइल फिर से चुनें या उसे हटा दें।', // translator: check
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
  'pdf_join.check.no_principal_paper': {
    en: 'An application has annexures but no principal paper, so its PDF would hold annexures alone.',
    hi: 'एक आवेदन के साथ अनुलग्नक हैं पर उसका मुख्य काग़ज़ नहीं है, इसलिए उसकी पीडीएफ़ में अकेले अनुलग्नक होंगे।',
  },
  'pdf_join.check.impugned_elsewhere': {
    en: 'The ticked impugned order or decree is filed with another application, not with the appeal.',
    hi: 'आक्षेपित आदेश या डिक्री को टिक किया गया है और वह अपील के साथ नहीं, किसी दूसरे आवेदन के साथ दायर है।',
  },
  'pdf_join.check.encrypted': {
    en: 'A file is locked with a password, so it cannot be read.',
    hi: 'एक फ़ाइल पासवर्ड से लॉक है, इसलिए उसे पढ़ा नहीं जा सकता।',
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
  // The same checks when nothing was found to fix: a passed check says what was found, never the problem sentence
  // that belongs to its failure. One key for every id the core reports, so no passed row can fall back to a fault.
  'pdf_join.check_ok.no_files': { en: 'At least one file is added.', hi: 'कम से कम एक फ़ाइल जोड़ी गई है।' },
  'pdf_join.check_ok.missing_file': { en: 'Every annexure of the list has a file.', hi: 'सूची के हर अनुलग्नक की फ़ाइल है।' },
  'pdf_join.check_ok.unmatched_file': {
    en: 'Every file names an annexure of this draft.',
    hi: 'हर फ़ाइल इस मसौदे के किसी अनुलग्नक का नाम लेती है।',
  },
  'pdf_join.check_ok.no_principal_paper': {
    en: 'Every application PDF has its principal paper.',
    hi: 'हर आवेदन की पीडीएफ़ में उसका मुख्य काग़ज़ है।',
  },
  'pdf_join.check_ok.impugned_elsewhere': {
    en: 'The ticked impugned order or decree is filed with the appeal.',
    hi: 'आक्षेपित आदेश या डिक्री अपील के साथ दायर है।',
  },
  'pdf_join.check_ok.encrypted': { en: 'No file needs a password.', hi: 'किसी फ़ाइल को पासवर्ड नहीं चाहिए।' },
  'pdf_join.check_ok.damaged': { en: 'No file is damaged.', hi: 'कोई फ़ाइल ख़राब नहीं है।' },
  'pdf_join.check_ok.over_limit': {
    en: 'The total is within the size limit you set.',
    hi: 'कुल आकार आपकी तय सीमा के भीतर है।',
  },
  'pdf_join.check_ok.too_large_for_device': {
    en: 'The total fits in the memory of this device.',
    hi: 'कुल आकार इस डिवाइस की स्मृति में आ जाता है।',
  },
  'pdf_join.check_ok.paper_unchecked': {
    en: 'Every page was measured, so all sizes were compared.',
    hi: 'हर पृष्ठ मापा गया, इसलिए सभी आकारों की तुलना हुई।',
  },
  'pdf_join.check_ok.paper_differs': {
    en: 'Every page is the size of the first page.',
    hi: 'हर पृष्ठ पहले पृष्ठ के आकार का है।',
  },
  'pdf_join.check_ok.no_text': {
    en: 'Every checked page has searchable text.',
    hi: 'जाँचे गए हर पृष्ठ में खोजा जा सकने वाला पाठ है।',
  },
  'pdf_join.check_ok.text_unknown': {
    en: 'The text of every page was checked.',
    hi: 'हर पृष्ठ का पाठ जाँचा गया।',
  },
  'pdf_join.check_ok.rotated': { en: 'No page is turned.', hi: 'कोई पृष्ठ घुमा हुआ नहीं है।' },
  'pdf_join.check_ok.signature_lost': {
    en: 'No file holds a digital signature.',
    hi: 'किसी फ़ाइल में डिजिटल हस्ताक्षर नहीं हैं।',
  },
  'pdf_join.check_ok.form_fields_lost': {
    en: 'No file holds a filled form field.',
    hi: 'किसी फ़ाइल में भरा हुआ फ़ॉर्म फ़ील्ड नहीं है।',
  },
}
