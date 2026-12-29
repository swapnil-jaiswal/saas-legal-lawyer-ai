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
  'final_word.checks': { en: 'Checks: citations of law reports, dates and amounts written with figures or common number words, and leftover name codes. Figures without Rs. or ₹ are not checked, for example in a table. Dates exchanged between table rows are not checked. It does not check: case numbers, case names, quotations, names, sections, footnotes, headers, or anything else. Read the paper once more yourself.', hi: 'जाँचता है: निर्णय-संदर्भ (रिपोर्ट), तारीखें, अंकों या सामान्य संख्या-शब्दों में लिखी राशियाँ, और बचे हुए नाम कोड। बिना Rs. या ₹ वाले अंक नहीं जाँचे जाते, जैसे टेबल में। टेबल की पंक्तियों के बीच आपस में बदली तारीखें नहीं जाँची जाती हैं। जाँचता नहीं: केस संख्याएँ, केस के नाम, उद्धरण, नाम, धाराएँ, फ़ुटनोट, हेडर या कुछ और। कागज़ को एक बार फिर स्वयं पढ़ें।' },
  // translator: check
  'final_word.notes_unchecked': { en: 'The footnotes and the page header of this file were not checked.', hi: 'इस फ़ाइल के फ़ुटनोट और पृष्ठ का हेडर नहीं जाँचे गए।' },
  // translator: check
  'final_word.limits': { en: 'Finding nothing is no proof that the file is right. Accept or reject tracked changes in Word first: words marked as deleted are not read, and comments and footnotes may be missed. Lost paragraphs, changed names, changed sections and other changed words are not listed. A value moved between table cells, or two values exchanged between lines that were also reworded, may not be found, because the Word reader puts each cell on its own line. A changed reference to a paragraph that exists is found only if the rest of its line is the same. A reference that still exists after renumbering is not found. Signing lines and lines with only signs are not reported. Sums written in words, such as “five thousand rupees”, are compared; other numbers written in words may not be read. Headers and footers are not read.', hi: 'कुछ न मिलना इस बात का प्रमाण नहीं है कि फ़ाइल सही है। पहले Word में ट्रैक किए गए बदलाव स्वीकार या अस्वीकार करें: हटाए गए के रूप में चिह्नित शब्द नहीं पढ़े जाते, और टिप्पणियाँ और फ़ुटनोट छूट सकते हैं। खोए हुए पैरा, बदले हुए नाम, बदली हुई धाराएँ और अन्य बदले हुए शब्द नहीं बताए जाते। टेबल के खानों के बीच गया मान, या ऐसी दो पंक्तियों के बीच आपस में बदले मान जिनके शब्द भी बदले गए हों, शायद न मिलें, क्योंकि Word पढ़ने वाला हर खाने को अपनी अलग पंक्ति में रखता है। जो पैरा मौजूद है, उसका बदला हुआ संदर्भ तभी मिलता है जब उसकी पंक्ति का बाकी हिस्सा वही रहे। पैरा संख्या बदलने के बाद भी बना संदर्भ नहीं मिलता। हस्ताक्षर वाली पंक्तियाँ और केवल चिह्नों वाली पंक्तियाँ नहीं बताई जाती हैं। शब्दों में लिखी राशियाँ, जैसे “पाँच हजार रुपये”, मिलाई जाती हैं; अन्य शब्दों में लिखी संख्याएँ शायद न पढ़ी जाएँ। हैडर और फ़ुटर नहीं पढ़े जाते।' },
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
  'final_word.none': { en: 'No difference found in citations, dates and amounts', hi: 'निर्णय-संदर्भ (रिपोर्ट), तारीखों और राशियों में कोई अंतर नहीं मिला' },
  // translator: check
  'final_word.namecode_added': { en: 'A name code is left in the text: {words}', hi: 'पाठ में एक नाम कोड रह गया है: {words}' },
  // translator: check
  'final_word.references_unchecked': { en: 'References to paragraph numbers were not checked, because the paragraphs of this file have no typed numbers.', hi: 'पैरा संख्याओं के संदर्भ नहीं जाँचे गए, क्योंकि इस फ़ाइल के पैरा में टाइप की हुई संख्याएँ नहीं हैं।' },
  // translator: check
  'final_word.citation_added': { en: 'Citation not in the draft: {words}', hi: 'निर्णय-संदर्भ (रिपोर्ट) जो मसौदे में नहीं है: {words}' },
  // translator: check
  'final_word.citation_gone': { en: 'Citation no longer in the file: {words}', hi: 'निर्णय-संदर्भ (रिपोर्ट) जो अब फ़ाइल में नहीं है: {words}' },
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
}
