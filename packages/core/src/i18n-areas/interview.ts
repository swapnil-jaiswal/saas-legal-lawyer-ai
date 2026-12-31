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
  // translator: check
  'interview.topic.delay': { en: 'Delay', hi: 'देरी' },
  // translator: check
  'interview.topic.earlier_proceedings': { en: 'Earlier proceedings', hi: 'पूर्व कार्यवाहियाँ' },
  // translator: check
  'interview.topic.necessary_parties': { en: 'Necessary parties', hi: 'आवश्यक पक्षकार' },
  // translator: check
  'interview.topic.urgency': { en: 'Urgency', hi: 'तात्कालिकता' },
  // translator: check
  'interview.topic.deponent_authority': { en: "Deponent's authority", hi: 'शपथकर्ता का अधिकार' },

  // A paper for which every topic is left out says so in place of the topic row and the question.
  // translator: check
  'interview.no_topics': { en: 'Nothing is asked here for this paper.', hi: 'इस दस्तावेज़ के लिए यहाँ कुछ नहीं पूछा जाता।' },

  // Stay and the relief asked for with it.
  // translator: check
  'interview.stay': { en: 'Stay', hi: 'स्थगन' },
  // translator: check
  'interview.stay_sought': { en: 'Stay sought', hi: 'स्थगन माँगा गया' },
  // translator: check
  'interview.interim_relief': { en: 'Interim relief', hi: 'अंतरिम राहत' },

  // The questions panel: its lists, the one question and the two actions, and the count against the limit.
  'interview.questions_label': { en: 'Questions', hi: 'प्रश्न' },
  // The panel's head: all open questions counted once each; optional ones stop nothing, needed ones stop a download.
  'interview.questions_head_optional': { en: 'Questions ({count}), optional', hi: 'प्रश्न ({count}), वैकल्पिक' }, // translator: check
  'interview.questions_head_needed': {
    en: 'Questions ({count}): {needed} needed, {optional} optional',
    hi: 'प्रश्न ({count}): {needed} ज़रूरी, {optional} वैकल्पिक',
  }, // translator: check
  // The rest of the questions, folded by the section of the paper that asks them, with the button that dismisses all of
  // one section and the Undo beside it.
  'interview.section_questions': { en: '{section} ({count})', hi: '{section} के प्रश्न ({count})' }, // translator: check
  'interview.other_section_questions': { en: 'Other questions ({count})', hi: 'अन्य प्रश्न ({count})' }, // translator: check
  'interview.other_section_label': { en: 'Other questions', hi: 'अन्य प्रश्न' }, // translator: check
  'interview.dismiss_all_in_section': { en: 'Dismiss all in this section', hi: 'इस खंड में सभी खारिज करें' }, // translator: check
  'interview.undo_dismiss_section': { en: 'Undo', hi: 'वापस लाएँ' }, // translator: check
  'interview.dismissed_section_note': { en: 'Dismissed {count} in {section}.', hi: '{section} में {count} खारिज किए गए।' }, // translator: check
  // The same note when some questions stayed open because they hold typed words that are not saved: one, and more
  // than one, with the verb matching.
  'interview.dismissed_section_note_one_held': {
    en: 'Dismissed {count} in {section}. {held} with unsaved words stays open.',
    hi: '{section} में {count} खारिज किए गए। {held} में बिना सहेजे शब्द हैं, वह खुला रहता है।',
  }, // translator: check
  'interview.dismissed_section_note_many_held': {
    en: 'Dismissed {count} in {section}. {held} with unsaved words stay open.',
    hi: '{section} में {count} खारिज किए गए। {held} में बिना सहेजे शब्द हैं, वे खुले रहते हैं।',
  }, // translator: check
  // Dismissed questions stay reachable, folded with their number, and never stop a download.
  'interview.dismissed_questions': { en: 'Dismissed ({count})', hi: 'खारिज किए गए ({count})' }, // translator: check
  'interview.dismissed_questions_label': { en: 'Dismissed questions', hi: 'खारिज किए गए प्रश्न' }, // translator: check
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
