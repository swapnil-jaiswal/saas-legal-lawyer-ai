// "Check my final Word file". Every key starts with "final_word.".
import type { UiCatalogue } from '../signaturesNext'

export const finalWordWords: UiCatalogue = {
  // translator: check
  'final_word.open': { en: 'Check my final Word file', hi: 'मेरी अंतिम Word फ़ाइल जाँचें' },
  // translator: check
  'final_word.intro': { en: 'Choose the Word file you edited. It is read in this browser and set beside this draft. It is not sent anywhere and not kept.', hi: 'वह Word फ़ाइल चुनें जिसमें आपने बदलाव किए। वह इसी ब्राउज़र में पढ़ी जाती है और इस मसौदे से मिलाई जाती है। वह कहीं भेजी या रखी नहीं जाती।' },
  // translator: check
  'final_word.compares_with': { en: 'This file is set beside the draft document “{name}”.', hi: 'यह फ़ाइल मसौदे के दस्तावेज़ “{name}” से मिलाई जाती है।' },
  // translator: check
  'final_word.limits': { en: 'Finding nothing is no proof that the file is right. Accept or reject tracked changes in Word first: words marked as deleted are not read, and comments and footnotes may be missed. Changed names, other changed words and removed paragraphs are not listed. A value moved between table cells, or two values exchanged between lines that were also reworded, may not be found, because the Word reader puts each cell on its own line. A changed reference to a paragraph that exists is found only if the rest of its line is the same. A reference that still exists after renumbering is not found. Signing lines and lines with only signs are not reported. Sums written in words, such as “five thousand rupees”, are compared; other numbers written in words may not be read. Headers and footers are not read.', hi: 'कुछ न मिलना इस बात का प्रमाण नहीं है कि फ़ाइल सही है। पहले Word में ट्रैक किए गए बदलाव स्वीकार या अस्वीकार करें: हटाए गए के रूप में चिह्नित शब्द नहीं पढ़े जाते, और टिप्पणियाँ और फ़ुटनोट छूट सकते हैं। बदले हुए नाम, अन्य बदले हुए शब्द और हटाए गए पैरा नहीं बताए जाते। टेबल के खानों के बीच गया मान, या ऐसी दो पंक्तियों के बीच आपस में बदले मान जिनके शब्द भी बदले गए हों, शायद न मिलें, क्योंकि Word पढ़ने वाला हर खाने को अपनी अलग पंक्ति में रखता है। जो पैरा मौजूद है, उसका बदला हुआ संदर्भ तभी मिलता है जब उसकी पंक्ति का बाकी हिस्सा वही रहे। पैरा संख्या बदलने के बाद भी बना संदर्भ नहीं मिलता। हस्ताक्षर वाली पंक्तियाँ और केवल चिह्नों वाली पंक्तियाँ नहीं बताई जाती हैं। शब्दों में लिखी राशियाँ, जैसे “पाँच हजार रुपये”, मिलाई जाती हैं; अन्य शब्दों में लिखी संख्याएँ शायद न पढ़ी जाएँ। हैडर और फ़ुटर नहीं पढ़े जाते।' },
  // translator: check
  'final_word.file': { en: 'Word file (.docx)', hi: 'Word फ़ाइल (.docx)' },
  // translator: check
  'final_word.reading': { en: 'Reading the file', hi: 'फ़ाइल पढ़ी जा रही है' },
  // translator: check
  'final_word.not_docx': { en: 'Choose a file that ends in .docx.', hi: 'ऐसी फ़ाइल चुनें जो .docx पर समाप्त होती हो।' },
  // translator: check
  'final_word.not_read': { en: 'This file could not be read. Save it again in Word as .docx and choose it again.', hi: 'यह फ़ाइल पढ़ी नहीं जा सकी। इसे Word में फिर से .docx के रूप में सहेजें और दोबारा चुनें।' },
  // translator: check
  // translator: check
  'final_word.too_long': { en: 'This file is too long to compare here, so nothing was checked. No finding does not mean no change.', hi: 'यह फ़ाइल यहाँ मिलान के लिए बहुत लंबी है, इसलिए कुछ भी नहीं जाँचा गया। कोई परिणाम न दिखना यह नहीं बताता कि कोई बदलाव नहीं है।' },
  'final_word.too_large': { en: 'This file is over the 20 MB limit. Choose a smaller Word file.', hi: 'यह फ़ाइल 20 MB की सीमा से बड़ी है। छोटी Word फ़ाइल चुनें।' },
  // translator: check
  'final_word.locked': { en: 'This file is locked with a password. Save a copy without the password and choose that.', hi: 'यह फ़ाइल पासवर्ड से बंद है। बिना पासवर्ड की प्रति सहेजें और उसे चुनें।' },
  // The Hindi text waits for a check by a native speaker.
  // translator: check
  'final_word.old_doc': { en: 'This is an old .doc file. Open it in Word, save it as .docx and choose it again.', hi: 'यह पुरानी .doc फ़ाइल है। इसे Word में खोलें, .docx के रूप में सहेजें और दोबारा चुनें।' },
  // translator: check
  'final_word.no_template': { en: 'This draft has no valid court template, so its own file cannot be prepared to compare with.', hi: 'इस मसौदे का कोई मान्य न्यायालय टेम्पलेट नहीं है, इसलिए तुलना के लिए इसकी अपनी फ़ाइल तैयार नहीं हो सकती।' },
  // translator: check
  'final_word.no_draft': { en: 'The draft could not be prepared for the comparison. Try again.', hi: 'मिलान के लिए मसौदा तैयार नहीं हो सका। दोबारा कोशिश करें।' },
  // The Hindi text waits for a check by a native speaker.
  // The Hindi text waits for a check by a native speaker.
  // translator: check
  'final_word.hidden_name': { en: 'A masked name in the draft was never put back, so the draft cannot be prepared. Write the name out in that place and check again.', hi: 'मसौदे में एक छिपाया गया नाम वापस नहीं रखा गया, इसलिए मसौदा तैयार नहीं हो सकता। उस स्थान पर नाम लिखें और दोबारा जाँचें।' },
  // translator: check
  'final_word.check_again': { en: 'The draft changed. Check the file again.', hi: 'मसौदा बदल गया है। फ़ाइल को दोबारा जाँचें।' },
  // translator: check
  'final_word.unlike': { en: 'This file does not look like this draft. Check that you chose the right file.', hi: 'यह फ़ाइल इस मसौदे जैसी नहीं लगती। देख लें कि आपने सही फ़ाइल चुनी है।' },
  // translator: check
  'final_word.found': { en: 'Look at these places ({count})', hi: 'इन जगहों को देखें ({count})' },
  // translator: check
  'final_word.none': { en: 'No changed citation, date, amount or other number and no blank was found. A value moved between table cells, or two values exchanged between lines that were also reworded, may not be found. A changed reference to a paragraph that exists is found only if the rest of its line is the same. A reference that still exists after renumbering is not found. Sums written in words, such as “five thousand rupees”, are compared; other numbers written in words may not be found. Signing lines and lines with only signs are not reported. Headers and footers are not read.', hi: 'कोई बदला हुआ उद्धरण, तारीख, राशि या अन्य संख्या और कोई खाली जगह नहीं मिली। टेबल के खानों के बीच गया मान, या ऐसी दो पंक्तियों के बीच आपस में बदले मान जिनके शब्द भी बदले गए हों, शायद न मिलें। जो पैरा मौजूद है, उसका बदला हुआ संदर्भ तभी मिलता है जब उसकी पंक्ति का बाकी हिस्सा वही रहे। पैरा संख्या बदलने के बाद भी बना संदर्भ नहीं मिलता। शब्दों में लिखी राशियाँ, जैसे “पाँच हजार रुपये”, मिलाई जाती हैं; अन्य शब्दों में लिखी संख्याएँ शायद न मिलें। हस्ताक्षर वाली पंक्तियाँ और केवल चिह्नों वाली पंक्तियाँ नहीं बताई जाती हैं। हैडर और फ़ुटर नहीं पढ़े जाते।' },
  // translator: check
  'final_word.references_unchecked': { en: 'References to paragraph numbers were not checked, because the paragraphs of this file have no typed numbers.', hi: 'पैरा संख्याओं के संदर्भ नहीं जाँचे गए, क्योंकि इस फ़ाइल के पैरा में टाइप की हुई संख्याएँ नहीं हैं।' },
  // translator: check
  'final_word.citation_added': { en: 'Citation not in the draft: {words}', hi: 'उद्धरण जो मसौदे में नहीं है: {words}' },
  // translator: check
  'final_word.citation_gone': { en: 'Citation no longer in the file: {words}', hi: 'उद्धरण जो अब फ़ाइल में नहीं है: {words}' },
  // translator: check
  'final_word.date_added': { en: 'Date not in the draft: {words}', hi: 'तारीख जो मसौदे में नहीं है: {words}' },
  // translator: check
  'final_word.date_gone': { en: 'Date no longer in the file: {words}', hi: 'तारीख जो अब फ़ाइल में नहीं है: {words}' },
  // translator: check
  'final_word.amount_added': { en: 'Amount not in the draft: {words}', hi: 'राशि जो मसौदे में नहीं है: {words}' },
  // translator: check
  'final_word.amount_gone': { en: 'Amount no longer in the file: {words}', hi: 'राशि जो अब फ़ाइल में नहीं है: {words}' },
  // translator: check
  'final_word.number_added': { en: 'Number not in the draft: {words}', hi: 'संख्या जो मसौदे में नहीं है: {words}' },
  // translator: check
  'final_word.number_gone': { en: 'Number no longer in the file: {words}', hi: 'संख्या जो अब फ़ाइल में नहीं है: {words}' },
  // translator: check
  'final_word.more_often': { en: 'Stands more often than in the draft: {words}', hi: 'मसौदे से अधिक बार आया है: {words}' },
  // translator: check
  'final_word.less_often': { en: 'Stands less often than in the draft: {words}', hi: 'मसौदे से कम बार आया है: {words}' },
  // translator: check
  'final_word.blank': { en: 'Blank left to fill: {words}', hi: 'भरने के लिए छूटी जगह: {words}' },
  // translator: check
  'final_word.reference_check': { en: 'Check this paragraph reference: {words}', hi: 'इस पैरा संदर्भ को देखें: {words}' },
  // translator: check
  'final_word.reference_question': { en: 'Is this paragraph in this paper? {words}', hi: 'क्या यह पैरा इसी दस्तावेज़ का है? {words}' },
  // translator: check
  'final_word.in_draft': { en: 'In the draft', hi: 'मसौदे में' },
  // translator: check
  'final_word.in_file': { en: 'In the file', hi: 'फ़ाइल में' },
  // translator: check
  'final_word.close': { en: 'Close the check', hi: 'जाँच बंद करें' },
  // The screen of the full final Word check (1.64.0): both files read side by side; every difference, in order.
  // translator: check
  'final_word.full.reading': { en: 'Reading both files…', hi: 'दोनों फ़ाइलें पढ़ी जा रही हैं…' },
  // translator: check
  'final_word.full.stop': { en: 'Stop', hi: 'रोकें' },
  // translator: check
  'final_word.full.again': { en: 'Check again', hi: 'फिर से जाँचें' },
  // translator: check
  'final_word.full.stopped': { en: 'The check was stopped.', hi: 'जाँच रोक दी गई।' },
  // translator: check
  'final_word.full.compared': { en: 'Compared with this draft as the app would write it now', hi: 'इस ड्राफ़्ट से मिलाया गया, जैसा ऐप इसे अभी लिखेगा' },
  // translator: check
  'final_word.full.count': { en: '{n} differences, {s} of them small (spaces or quote marks)', hi: '{n} अंतर, इनमें {s} छोटे (रिक्त स्थान या उद्धरण चिह्न)' },
  // translator: check
  'final_word.full.none': { en: 'No differences: both texts are identical and every part could be read.', hi: 'कोई अंतर नहीं: दोनों पाठ एक जैसे हैं और हर भाग पढ़ा जा सका।' },
  // translator: check
  'final_word.full.old': { en: 'In the draft', hi: 'ड्राफ़्ट में' },
  // translator: check
  'final_word.full.new': { en: 'In your file', hi: 'आपकी फ़ाइल में' },
  // translator: check
  'final_word.full.removed': { en: 'removed', hi: 'हटाया गया' },
  // translator: check
  'final_word.full.added': { en: 'added', hi: 'जोड़ा गया' },
  // translator: check
  'final_word.full.next': { en: 'Next difference', hi: 'अगला अंतर' },
  // translator: check
  'final_word.full.previous': { en: 'Previous difference', hi: 'पिछला अंतर' },
  // translator: check
  'final_word.full.position': { en: '{i} of {n}', hi: '{n} में से {i}' },
  // translator: check
  'final_word.full.body': { en: 'Body, paragraph {p}', hi: 'मुख्य पाठ, अनुच्छेद {p}' },
  // translator: check
  'final_word.full.header': { en: 'Header {h}', hi: 'शीर्षलेख {h}' },
  // translator: check
  'final_word.full.footer': { en: 'Footer {f}', hi: 'पादलेख {f}' },
  // translator: check
  'final_word.full.footnote': { en: 'Footnote {n}', hi: 'पाद-टिप्पणी {n}' },
  // translator: check
  'final_word.full.endnote': { en: 'Endnote {n}', hi: 'अंत-टिप्पणी {n}' },
  // translator: check
  'final_word.full.numbering_label': { en: 'Words of the automatic numbers, label {n}', hi: 'स्वचालित क्रमांक के शब्द, लेबल {n}' },
  // translator: check
  'final_word.full.comment': { en: 'Comment {n}', hi: 'टिप्पणी {n}' },
  // translator: check
  'final_word.full.box': { en: 'Text box {n}', hi: 'टेक्स्ट बॉक्स {n}' },
  // translator: check
  'final_word.full.inserted': { en: 'inserted in Word (tracked)', hi: 'Word में जोड़ा गया (ट्रैक)' },
  // translator: check
  'final_word.full.deleted': { en: 'marked as deleted in Word', hi: 'Word में हटाने के लिए चिह्नित' },
  // translator: check
  'final_word.full.hidden': { en: 'hidden in Word', hi: 'Word में छिपा हुआ' },
  // translator: check
  'final_word.full.number_added': { en: 'automatic number added', hi: 'स्वचालित संख्या जोड़ी गई' },
  // translator: check
  'final_word.full.number_removed': { en: 'automatic number removed', hi: 'स्वचालित संख्या हटाई गई' },
  // translator: check
  'final_word.full.field_changed': { en: 'field changed: {old} → {new}', hi: 'फ़ील्ड बदली: {old} → {new}' },
  // translator: check
  'final_word.full.part_added': { en: 'part added', hi: 'भाग जोड़ा गया' },
  // translator: check
  'final_word.full.part_removed': { en: 'part removed', hi: 'भाग हटाया गया' },
  // translator: check
  'final_word.full.comment_on': { en: 'comment on “{words}”', hi: '“{words}” पर टिप्पणी' },
  // translator: check
  'final_word.full.comment_plain': { en: 'comment on no marked words', hi: 'बिना चिह्नित शब्दों वाली टिप्पणी' },
  // translator: check
  'final_word.full.page_number': { en: '{page number}', hi: '{पृष्ठ संख्या}' },
  // translator: check
  'final_word.full.number_of_pages': { en: '{number of pages}', hi: '{कुल पृष्ठ}' },
  // translator: check
  'final_word.full.date': { en: '{date field}', hi: '{तारीख़ फ़ील्ड}' },
  // translator: check
  'final_word.full.time': { en: '{time field}', hi: '{समय फ़ील्ड}' },
  // translator: check
  'final_word.full.field': { en: '{field {code}}', hi: '{फ़ील्ड {code}}' },
  // translator: check
  'final_word.full.mark_date': { en: 'date', hi: 'तारीख' },
  // translator: check
  'final_word.full.mark_amount': { en: 'amount', hi: 'राशि' },
  // translator: check
  'final_word.full.mark_citation': { en: 'citation', hi: 'उद्धरण' },
  // translator: check
  'final_word.full.mark_number': { en: 'number', hi: 'संख्या' },
  // translator: check
  'final_word.full.mark_small': { en: 'small', hi: 'छोटा' },
  // translator: check
  'final_word.full.mark_hidden': { en: 'hidden', hi: 'छिपा' },
  // translator: check
  'final_word.full.not_checked': { en: 'Not checked: changes of formatting and pictures.', hi: 'जाँचा नहीं गया: फ़ॉर्मैटिंग और चित्रों के बदलाव।' },
  // translator: check
  'final_word.full.moved': { en: 'A paragraph that was moved shows as removed in one place and added in another.', hi: 'जो अनुच्छेद खिसकाया गया, वह एक जगह हटाया और दूसरी जगह जोड़ा दिखेगा।' },
  // translator: check
  'final_word.full.could_not': { en: 'Could not be checked: {where}', hi: 'जाँचा नहीं जा सका: {where}' },
  // translator: check
  'final_word.full.in_file': { en: '(in your file)', hi: '(आपकी फ़ाइल में)' },
  // translator: check
  'final_word.full.in_draft': { en: '(in the draft)', hi: '(ड्राफ़्ट में)' },
  // translator: check
  'final_word.full.read': { en: 'Read in full: {part}, characters: {n}', hi: 'पूरा पढ़ा गया: {part}, अक्षर: {n}' },
  // translator: check
  'final_word.full.read_title': { en: 'What was read', hi: 'क्या पढ़ा गया' },
  // translator: check
  'final_word.full.unused': { en: '{path}: not used in the document', hi: '{path}: दस्तावेज़ में उपयोग नहीं हुआ' },
  // translator: check
  'final_word.full.not_text': { en: 'Not text of the paper (not compared): {list}', hi: 'पेपर का पाठ नहीं (मिलाया नहीं गया): {list}' },
  // translator: check
  'final_word.full.numbering': { en: 'The automatic numbers of {n} paragraphs are not compared.', hi: '{n} अनुच्छेदों की स्वचालित संख्याएँ नहीं मिलाई गईं।' },
  // translator: check
  'final_word.full.old_font': { en: 'Text in the old Hindi font {font} is compared letter by letter as typed, not as Hindi.', hi: 'पुराने हिंदी फ़ॉन्ट {font} का पाठ टाइप किए अक्षरों के रूप में मिलाया गया, हिंदी के रूप में नहीं।' },
  // translator: check
  'final_word.full.calculated': { en: '{n} page numbers, dates and other calculated fields were read, not compared.', hi: '{n} पृष्ठ संख्याएँ, तारीखें और अन्य गणना वाले फ़ील्ड पढ़े गए, मिलाए नहीं गए।' },
  // translator: check
  'final_word.full.changed_since': { en: 'The draft changed in the app after the download of {time}; those changes show as differences too.', hi: '{time} के डाउनलोड के बाद ऐप में ड्राफ़्ट बदला गया; वे बदलाव भी अंतर के रूप में दिखेंगे।' },
  // translator: check
  'final_word.full.no_record': { en: "The app has no record of a download since this page was opened, so it can't tell whether the draft changed afterwards.", hi: 'इस पेज के खुलने के बाद से ऐप के पास किसी डाउनलोड का रिकॉर्ड नहीं है, इसलिए वह नहीं बता सकता कि ड्राफ़्ट बाद में बदला या नहीं।' },
  // translator: check
  'final_word.full.unlike': { en: "This file doesn't look like this draft's paper: only {n}% of the words match.", hi: 'यह फ़ाइल इस ड्राफ़्ट का पेपर नहीं लगती: केवल {n}% शब्द मिलते हैं।' },
  // translator: check
  'final_word.full.show_anyway': { en: 'Show the differences anyway', hi: 'फिर भी अंतर दिखाएँ' },
  // translator: check
  'final_word.full.pdf': { en: 'The check needs the .docx file, not a PDF.', hi: 'जाँच के लिए .docx फ़ाइल चाहिए, PDF नहीं।' },
  // translator: check
  'final_word.full.damaged': { en: 'The file is damaged and could not be read.', hi: 'फ़ाइल खराब है और पढ़ी नहीं जा सकी।' },
  // translator: check
  'final_word.full.no_document': { en: 'This file has no Word document in it.', hi: 'इस फ़ाइल में कोई Word दस्तावेज़ नहीं है।' },
  // translator: check
  'final_word.full.empty': { en: 'The file has no text.', hi: 'फ़ाइल में कोई पाठ नहीं है।' },
  // translator: check
  'final_word.full.too_long': { en: 'Too long to compare here.', hi: 'यहाँ मिलाने के लिए बहुत लंबी।' },
  // translator: check
  'final_word.full.internal': { en: 'Could not be checked: the check stopped with an error. Nothing is claimed.', hi: 'जाँचा नहीं जा सका: जाँच एक त्रुटि से रुक गई। कुछ भी दावा नहीं किया गया।' },
  // translator: check
  'final_word.full.hidden_name': { en: "A hidden name in the draft was never put back, so the draft's own file cannot be written.", hi: 'ड्राफ़्ट में छिपा नाम वापस नहीं रखा गया, इसलिए ड्राफ़्ट की अपनी फ़ाइल नहीं बन सकती।' },
  // translator: check
  'final_word.full.tab': { en: '[tab]', hi: '[टैब]' },
  // translator: check
  'final_word.full.line_break': { en: '[line break]', hi: '[पंक्ति विराम]' },
  // translator: check
  'final_word.full.page_break': { en: '[page break]', hi: '[पृष्ठ विराम]' },
  // translator: check
  'final_word.full.nbsp': { en: '[no-break space]', hi: '[अटूट रिक्त]' },
  // translator: check
  'final_word.full.joiner': { en: '[joiner]', hi: '[जोड़क]' },
  // translator: check
  'final_word.full.space': { en: '[space]', hi: '[रिक्त]' },
}
