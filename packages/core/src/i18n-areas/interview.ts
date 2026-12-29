// Interview and questions: the interface words of this area in English and Hindi. Every key starts with "interview.".
// The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const interviewWords: UiCatalogue = {
  // The interview screen: its heading, the switch between the two ways of filling it, and the walk from topic to topic.
  'interview.heading': { en: 'The interview', hi: 'प्रश्नोत्तर' },
  'interview.mode.full_form': { en: 'Show full form', hi: 'पूरा फ़ॉर्म दिखाएँ' },
  'interview.mode.interview': { en: 'Show interview', hi: 'प्रश्नोत्तर दिखाएँ' },
  'interview.topic_of': { en: 'Topic {current} of {total}', hi: 'विषय {current} / {total}' },
  'interview.previous': { en: 'Previous', hi: 'पिछला' },
  'interview.next': { en: 'Next', hi: 'अगला' },
  'interview.not_applicable': { en: 'Not applicable', hi: 'लागू नहीं' },

  // The seven topics, in plan order. The topic key stays as it is; only its name changes with the language.
  'interview.topic.territorial_jurisdiction': { en: 'Territorial jurisdiction', hi: 'क्षेत्रीय अधिकारिता' },
  'interview.topic.maintainability_alternative_remedy': {
    en: 'Maintainability and alternative remedy',
    hi: 'ग्राह्यता और वैकल्पिक उपचार',
  },
  'interview.topic.delay': { en: 'Delay', hi: 'देरी' },
  'interview.topic.earlier_proceedings': { en: 'Earlier proceedings', hi: 'पूर्व कार्यवाहियाँ' },
  'interview.topic.necessary_parties': { en: 'Necessary parties', hi: 'आवश्यक पक्षकार' },
  'interview.topic.urgency': { en: 'Urgency', hi: 'तात्कालिकता' },
  'interview.topic.deponent_authority': { en: "Deponent's authority", hi: 'शपथकर्ता का अधिकार' },

  // Stay and the relief asked for with it.
  'interview.stay': { en: 'Stay', hi: 'स्थगन' },
  'interview.stay_sought': { en: 'Stay sought', hi: 'स्थगन माँगा गया' },
  'interview.interim_relief': { en: 'Interim relief', hi: 'अंतरिम राहत' },

  // The questions panel: its lists, the one question and the two actions, and the count against the limit.
  'interview.questions_label': { en: 'Questions', hi: 'प्रश्न' },
  'interview.questions_count': { en: 'Questions: {used} of {total}', hi: 'प्रश्न: {used} / {total}' },
  'interview.questions_left_one': {
    en: '{left} question left before the limit',
    hi: 'सीमा तक {left} प्रश्न बाकी है',
  },
  'interview.questions_left_many': {
    en: '{left} questions left before the limit',
    hi: 'सीमा तक {left} प्रश्न बाकी हैं',
  },
  'interview.no_open_questions': { en: 'No open questions', hi: 'कोई खुला प्रश्न नहीं है' },
  'interview.open_questions_label': { en: 'Open questions', hi: 'खुले प्रश्न' },
  // The sections a grouped question is asked for, named in the section's own catalogue line and separated by commas.
  'interview.needed_in': { en: 'Needed in: {sections}', hi: 'इन खंडों में ज़रूरी: {sections}' },
  'interview.answer': { en: 'Answer', hi: 'उत्तर' },
  'interview.save_answer': { en: 'Save answer', hi: 'उत्तर सहेजें' },
  'interview.dismiss': { en: 'Dismiss', hi: 'खारिज करें' },
  'interview.answered_questions': { en: 'Answered questions', hi: 'उत्तर दिए गए प्रश्न' },
  // The folded questions that do not stop the paper being complete, and the one button that leaves them.
  'interview.more_questions': { en: 'More questions ({count})', hi: 'और प्रश्न ({count})' }, // translator: check
  'interview.more_questions_label': { en: 'More questions', hi: 'और प्रश्न' }, // translator: check
  // A folded question whose words are already held elsewhere: where they are held, named, so it is never hidden.
  'interview.seems_answered_in': { en: 'Seems answered in: {places}', hi: 'इस में उत्तरित लगता है: {places}' }, // translator: check
  'interview.seems_answered_place_parties': { en: 'Parties', hi: 'पक्षकार' }, // translator: check
  'interview.seems_answered_place_dates': { en: 'Dates', hi: 'तारीखें' }, // translator: check
  'interview.seems_answered_place_case_details': { en: 'Case details', hi: 'मुकदमे का विवरण' }, // translator: check
  'interview.seems_answered_place_impugned_order': { en: 'Impugned order', hi: 'आक्षेपित आदेश' }, // translator: check
  'interview.seems_answered_place_facts': { en: 'Facts', hi: 'तथ्य' }, // translator: check
  'interview.seems_answered_place_interview': { en: 'Your interview answers', hi: 'साक्षात्कार में आपके उत्तर' }, // translator: check
  'interview.seems_answered_place_doc_answers': { en: 'Answers to questions', hi: 'प्रश्नों के उत्तर' }, // translator: check
  'interview.seems_answered_place_answered_questions': { en: 'Answered questions', hi: 'उत्तर दिए गए प्रश्न' }, // translator: check
  // An open question whose exact text was answered before: the day it was answered, and the button that uses that
  // answer again.
  'interview.you_answered_on': { en: 'You answered this on {date}', hi: 'आपने इसका उत्तर {date} को दिया था' }, // translator: check
  'interview.use_same_answer': { en: 'Use the same answer', hi: 'वही उत्तर दें' }, // translator: check
  'interview.leave_the_rest': { en: 'Leave the rest', hi: 'बाकी छोड़ दें' }, // translator: check
  'interview.left_the_rest': { en: 'The rest are left out. Nothing is lost.', hi: 'बाकी प्रश्न छोड़ दिए गए। कुछ भी नहीं खोया।' }, // translator: check
  'interview.undo_leave_rest': { en: 'Undo', hi: 'वापस लें' }, // translator: check
  'interview.answer_of': { en: 'Answer: {answer}', hi: 'उत्तर: {answer}' },

  // The contradictions: the heading, the list name and the answer when none was found.
  'interview.contradictions': { en: 'Contradictions', hi: 'अंतर्विरोध' },
  'interview.contradiction_place': { en: '{section}, paragraph {paragraph}', hi: '{section}, पैराग्राफ {paragraph}' },
  'interview.no_contradictions': { en: 'No contradictions found in the drafted paragraphs', hi: 'तैयार किए गए अनुच्छेदों में कोई अंतर्विरोध नहीं मिला' },
}
