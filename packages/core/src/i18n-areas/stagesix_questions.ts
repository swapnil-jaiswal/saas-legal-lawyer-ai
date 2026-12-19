// Interface words added by design stage 6 piece Q. Every key holds English and Hindi.
// The Hindi is a proposal and waits for a check by a practising advocate before release.
import type { UiCatalogue } from '../signaturesNext'

export const design6QWords: UiCatalogue = {
  // Questions as a panel inside Draft: the heading button carries the count of open questions.
  'stagesix_questions.questions_head': { en: 'Questions ({count})', hi: 'प्रश्न ({count})' },

  // The interview asks real questions, one per interview key, in place of a bare topic label.
  'stagesix_questions.question.territorial_jurisdiction': {
    en: 'Where did the events in this case take place?',
    hi: 'इस मामले की घटनाएँ कहाँ हुईं?',
  },
  'stagesix_questions.question.maintainability_alternative_remedy': {
    en: 'Is any other remedy open to the petitioner, and why is this petition proper?',
    hi: 'क्या याची के पास कोई दूसरा उपचार खुला है, और यह याचिका क्यों उचित है?',
  },
  'stagesix_questions.question.delay': {
    en: 'Why is the petition being filed now and not earlier?',
    hi: 'यह याचिका अभी क्यों दायर की जा रही है, पहले क्यों नहीं?',
  },
  'stagesix_questions.question.earlier_proceedings': {
    en: 'Has the order been challenged in any earlier proceeding?',
    hi: 'क्या इस आदेश को किसी पूर्व कार्यवाही में चुनौती दी गई है?',
  },
  'stagesix_questions.question.necessary_parties': {
    en: 'Is any person who should be a party left out of this case?',
    hi: 'क्या इस मामले में कोई ऐसा व्यक्ति छूट गया है जो पक्षकार होना चाहिए?',
  },
  'stagesix_questions.question.urgency': {
    en: "Is there any urgency that needs the court's early attention?",
    hi: 'क्या कोई ऐसी तात्कालिकता है जिस पर न्यायालय का शीघ्र ध्यान चाहिए?',
  },
  'stagesix_questions.question.deponent_authority': {
    en: 'How does the deponent know the facts stated in the affidavit?',
    hi: 'शपथकर्ता को शपथ-पत्र में दिए तथ्यों का ज्ञान कैसे है?',
  },

  // The two ways out under an answer box, and the topic walk on a wide screen.
  'stagesix_questions.answer_later': { en: 'Answer later', hi: 'बाद में उत्तर दें' },
  'stagesix_questions.previous_topic': { en: 'Previous topic', hi: 'पिछला विषय' },
  'stagesix_questions.next_topic': { en: 'Next topic', hi: 'अगला विषय' },
  'stagesix_questions.topics_label': { en: 'Topics', hi: 'विषय' },
}
