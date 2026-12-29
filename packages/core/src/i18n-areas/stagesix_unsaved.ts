// Interface words added by design stage 6 piece K. Every key holds English and Hindi.
// The Hindi is a proposal and waits for a check by a practising advocate before release.
import type { UiCatalogue } from '../signaturesNext'

export const design6KWords: UiCatalogue = {
  // The inline choice shown instead of losing an unfinished edit when the advocate leaves or closes (decision 6.6).
  // The sentence names the choice for assistive technology, so the buttons read without a separate heading.
  'stagesix_unsaved.unfinished': { en: 'You have an unfinished edit.', hi: 'आपका बदलाव अभी सहेजा नहीं गया है।' },
  'stagesix_unsaved.save': { en: 'Save changes', hi: 'बदलाव सहेजें' },
  'stagesix_unsaved.keep': { en: 'Keep editing', hi: 'लिखना जारी रखें' },
  'stagesix_unsaved.discard': { en: 'Discard changes', hi: 'बदलाव छोड़ें' },
  // Which edit the choice is about (review 6b): the registration's own label, or the kind of edit when it has none,
  // and with several pending, how many, plus actions that answer all of them at once.
  'stagesix_unsaved.about_label': { en: 'Unsaved: {label}', hi: 'सहेजा नहीं गया: {label}' },
  'stagesix_unsaved.kind.paragraph': { en: 'Unsaved: a paragraph', hi: 'सहेजा नहीं गया: एक अनुच्छेद' },
  'stagesix_unsaved.kind.question': { en: 'Unsaved: an answer to a question', hi: 'सहेजा नहीं गया: एक प्रश्न का उत्तर' },
  'stagesix_unsaved.kind.instruction': { en: 'Unsaved: a revision instruction', hi: 'सहेजा नहीं गया: एक संशोधन निर्देश' },
  'stagesix_unsaved.kind.edit': { en: 'Unsaved: an edit', hi: 'सहेजा नहीं गया: एक बदलाव' },
  'stagesix_unsaved.count': { en: '{count} unfinished edits. This choice is about the first; the others follow.', hi: '{count} बदलाव अभी सहेजे नहीं गए हैं। यह विकल्प पहले के बारे में है; बाकी इसके बाद पूछे जाएँगे।' },
  'stagesix_unsaved.save_all': { en: 'Save all {count} edits', hi: 'सभी {count} बदलाव सहेजें' },
  'stagesix_unsaved.discard_all': { en: 'Discard all {count} edits', hi: 'सभी {count} बदलाव छोड़ें' },
  // Leaving while a section is being drafted: the paid answer would be dropped.
  'stagesix_unsaved.drafting': { en: 'A section is still being drafted. If you leave this draft, the answer is lost.', hi: 'एक भाग अभी तैयार हो रहा है। यह ड्राफ़्ट छोड़ने पर उसका उत्तर खो जाएगा।' }, // translator: check
  'stagesix_unsaved.reading': { en: 'The facts are still being read. If you leave this draft, the answer is lost.', hi: 'तथ्य अभी पढ़े जा रहे हैं। यह ड्राफ़्ट छोड़ने पर उसका उत्तर खो जाएगा।' }, // translator: check
  'stagesix_unsaved.stay': { en: 'Stay here', hi: 'यहीं रहें' }, // translator: check
  'stagesix_unsaved.leave': { en: 'Leave and lose the answer', hi: 'छोड़ें, उत्तर खो जाएगा' }, // translator: check
  // Leaving while a document is still being read (a summary, a review or a question asked of it): the paid answer would be dropped.
  'stagesix_unsaved.docreading': { en: 'The document is still being read. If you leave this draft, the answer is lost.', hi: 'दस्तावेज़ अभी पढ़ा जा रहा है। यह ड्राफ़्ट छोड़ने पर उत्तर खो जाएगा।' }, // translator: check
  // Why Save changes is not offered for a question typed in the reading box and not sent: it is kept nowhere until sent.
  'stagesix_unsaved.question_unsent': { en: 'A question typed in the reading box is not saved until it is sent. Send it, or discard it.', hi: 'पढ़ने वाले बॉक्स में लिखा प्रश्न भेजे जाने तक सहेजा नहीं जाता। उसे भेजें, या छोड़ दें।' }, // translator: check
}
