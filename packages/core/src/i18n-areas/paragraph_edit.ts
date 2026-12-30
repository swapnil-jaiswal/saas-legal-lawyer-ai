// The advocate's own words in one drafted paragraph (piece N1): the words of the box, its three buttons, the mark it
// leaves and the question asked before a model draft replaces those words. Every key starts with "paragraph_edit.".
// The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const paragraphEditWords: UiCatalogue = {
  'paragraph_edit.edit': { en: 'Edit', hi: 'संपादित करें' },
  'paragraph_edit.save': { en: 'Save', hi: 'सहेजें' },
  'paragraph_edit.cancel': { en: 'Cancel', hi: 'रद्द करें' },
  'paragraph_edit.changed_since': {
    en: 'This paragraph was changed after you began to edit it. Save replaces its present words with yours. They are:',
    hi: 'आपके संपादन शुरू करने के बाद यह अनुच्छेद बदला गया है। सहेजने पर आपके शब्द इसके अभी के शब्दों की जगह ले लेंगे। वे शब्द ये हैं:', // translator: check
  },
  'paragraph_edit.undo': { en: 'Undo', hi: 'पूर्ववत करें' },
  // The mark on words the advocate wrote or changed in this app, so the card never shows a model text as its own.
  'paragraph_edit.edited_by_you': { en: 'Edited by you', hi: 'आपने संपादित किया' },
  // The box holds the draft's own text, marks and all, so it is named as the paragraph's text and nothing else.
  'paragraph_edit.text_label': { en: 'Paragraph text', hi: 'अनुच्छेद का पाठ' },
  // Piece PB1: the Dictate bar's name for a paragraph's text box, numbered as the paragraph is shown in the draft.
  'paragraph_edit.dictation_label': { en: 'Paragraph {label}', hi: 'अनुच्छेद {label}' },
  // Piece Q2 (Opus M1 / DeepSeek M2): the section title joins the label so two open editors on one Draft screen tell
  // their boxes apart (Facts 1 and Affidavit 1). An unnumbered paragraph uses its position or its closing role.
  'paragraph_edit.dictation_section_label': {
    en: '{section}: paragraph {label}',
    hi: '{section}: अनुच्छेद {label}',
  },
  'paragraph_edit.dictation_position_label': {
    en: '{section}: paragraph {position}',
    hi: '{section}: अनुच्छेद {position}',
  },
  'paragraph_edit.dictation_closing_label': {
    en: '{section}: closing paragraph',
    hi: '{section}: अंतिम अनुच्छेद',
  },
  // Under the box: a blank line starts a new numbered paragraph when the edit is saved.
  'paragraph_edit.new_paragraph_note': {
    en: 'A blank line starts a new numbered paragraph.',
    hi: 'खाली पंक्ति से नया क्रमांकित अनुच्छेद शुरू होता है।',
  },
  'paragraph_edit.blank': {
    en: 'Write the paragraph. An empty paragraph cannot be saved.',
    hi: 'अनुच्छेद लिखें। खाली अनुच्छेद सहेजा नहीं जा सकता।',
  },
  // What the box keeps of the text as the draft stores it.
  'paragraph_edit.marks_kept': {
    en: 'Marks of an authority and of a paragraph stay in the text.',
    hi: 'नज़ीर और अनुच्छेद के चिह्न पाठ में बने रहते हैं।',
  },
  // Said beside the box once the words change while the paragraph has a basis: saving clears the basis.
  'paragraph_edit.basis_reset': {
    en: 'The words changed; choose the basis again.',
    hi: 'शब्द बदल गए हैं; आधार फिर से चुनें।', // translator: check
  },
  // Said before saving, because saving new words is what lapses the checks.
  'paragraph_edit.lapse_note': {
    en: 'New words lapse the approval and the citation checks made on this paragraph.',
    hi: 'नए शब्द इस अनुच्छेद पर दी गई स्वीकृति और हवाले की जाँच को समाप्त कर देते हैं।',
  },
  // Asked once, before a model draft replaces the advocate's own words. Nothing is replaced until the answer.
  'paragraph_edit.ask_heading': { en: 'This section holds your own words', hi: 'इस खंड में आपके अपने शब्द हैं' },
  'paragraph_edit.ask_body': {
    en: 'A new draft by the model will replace the paragraphs you wrote. Do you want to go ahead?',
    hi: 'मॉडल का नया मसौदा आपके लिखे अनुच्छेदों को बदल देगा। क्या आप आगे बढ़ना चाहें?',
  },
  'paragraph_edit.ask_go': { en: 'Go ahead', hi: 'आगे बढ़ें' },
  'paragraph_edit.ask_stay': { en: 'Keep my words', hi: 'मेरे शब्द रहने दें' },
}
