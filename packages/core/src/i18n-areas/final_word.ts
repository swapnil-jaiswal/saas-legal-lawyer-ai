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
  'final_word.limits': { en: 'Finding nothing is no proof that the file is right. Accept or reject tracked changes in Word first: words marked as deleted are not read, and comments and footnotes may be missed. The file is compared paragraph by paragraph, not word by word: every changed, added or removed paragraph is listed; spacing, line breaks, smart quotes and dash kinds are not counted. The Word reader puts each table cell on its own line, so a change moved between cells is shown on its own line. Sums written in words, such as “five thousand rupees”, are compared; other numbers written in words may not be read. Only the body of the file is read; headers, footers and page numbers are not read.', hi: 'कुछ न मिलना इस बात का प्रमाण नहीं है कि फ़ाइल सही है। पहले Word में ट्रैक किए गए बदलाव स्वीकार या अस्वीकार करें: हटाए गए के रूप में चिह्नित शब्द नहीं पढ़े जाते, और टिप्पणियाँ और फ़ुटनोट छूट सकते हैं। फ़ाइल की तुलना अनुच्छेद-दर-अनुच्छेद होती है, शब्दों की अलग-अलग तुलना से नहीं: बदला, जोड़ा या हटाया हर अनुच्छेद बताया जाता है; खाली जगह, पंक्ति विच्छेद, स्मार्ट उद्धरण और डैश के प्रकार नहीं गिने जाते। Word पढ़ने वाला हर टेबल खाने को अलग पंक्ति में रखता है, इसलिए खानों के बीच गया बदलाव अपनी पंक्ति पर दिखता है। शब्दों में लिखी राशियाँ, जैसे “पाँच हजार रुपये”, मिलाई जाती हैं; अन्य शब्दों में लिखी संख्याएँ शायद न पढ़ी जाएँ। केवल फ़ाइल का मुख्य भाग पढ़ा जाता है; पृष्ठ संख्याएँ नहीं पढ़ी जातीं। हैडर और फ़ुटर नहीं पढ़े जाते।' },
  // translator: check
  'final_word.file': { en: 'Choose the Word file', hi: 'Word फ़ाइल चुनें' },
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
  'final_word.found': { en: 'Look at these places ({count})', hi: 'इन जगहों को देखें ({count})' },
  // translator: check
  'final_word.close': { en: 'Close the check', hi: 'जाँच बंद करें' },
  // translator: check
  'final_word.diff_no_draft': { en: 'This file was not made by the app, so there is nothing to compare it with.', hi: 'यह फ़ाइल ऐप ने नहीं बनाई, इसलिए इससे मिलान करने के लिए कुछ नहीं है।' },
  // translator: check
  'final_word.diff_changed': { en: 'Changed: “{gone}” → “{added}”', hi: 'बदला: “{gone}” → “{added}”' },
  // translator: check
  'final_word.diff_removed': { en: 'Removed: “{gone}”', hi: 'हटाया: “{gone}”' },
  // translator: check
  'final_word.diff_added': { en: 'Added: “{added}”', hi: 'जोड़ा: “{added}”' },
  // translator: check
  'final_word.diff_not_in_facts': { en: 'Not in your confirmed facts', hi: 'आपके पुष्ट तथ्यों में नहीं' },
  // translator: check
  'final_word.diff_other_folded': { en: 'Other changes ({count})', hi: 'अन्य बदलाव ({count})' },
  // translator: check
  'final_word.diff_page_folded': { en: 'May be page lines ({count})', hi: 'शायद पृष्ठ पंक्तियाँ ({count})' },
  // translator: check
  'final_word.diff_none': { en: 'No difference between the draft and the Word file was found.', hi: 'मसौदे और Word फ़ाइल में कोई अंतर नहीं मिला।' },
}
