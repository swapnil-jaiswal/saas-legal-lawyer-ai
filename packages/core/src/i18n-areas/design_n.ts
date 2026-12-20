// Interface words added by design piece N (stages 3 to 6). Every key holds English and Hindi.
// The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const designNWords: UiCatalogue = {
  // Follow-ups after the phone round: a Confirm-and-send answer dropped because its preview went away.
  'design_n.preview_replaced_nothing_sent': {
    en: 'That preview was replaced, so nothing was sent.',
    hi: 'वह पूर्वावलोकन बदल दिया गया था, इसलिए कुछ भेजा नहीं गया।',
  },
  'design_n.preview_cancelled_nothing_sent': {
    en: 'That preview was cancelled, so nothing was sent.',
    hi: 'वह पूर्वावलोकन रद्द कर दिया गया था, इसलिए कुछ भेजा नहीं गया।',
  },
  // An open paragraph box is read-only while its section is being drafted.
  'design_n.drafting_section_type_again': {
    en: 'Arzi is drafting this section. You can type again when it finishes.',
    hi: 'Arzi इस खंड का मसौदा लिख रहा है। उसके पूरा होने पर आप फिर से टाइप कर सकते हैं।',
  },
  // A second guarded action came while the unsaved-words question was still open: the first is kept.
  'design_n.answer_open_question_first': {
    en: 'Answer the open question first.',
    hi: 'पहले खुले प्रश्न का उत्तर दें।',
  },
  // Follow-ups after the phone round: the Continue card names the stage the draft opens on, because this device keeps
  // the stage each draft was last on (never in the draft's saved meta).
  'design_n.continue_stage': { en: 'Continue · {stage}', hi: 'जारी रखें · {stage}' },
}
