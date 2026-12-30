// Interface words added by the final polish of stage 6 piece Q. Every key holds English and Hindi.
// The Hindi is a proposal and waits for a check by a practising advocate before release.
import type { UiCatalogue } from '../signaturesNext'

export const polishQWords: UiCatalogue = {
  // Authorities: one check button for the whole list, and a plain helper under the judgment.
  'polish_q.check_all_citations': { en: 'Check all citations', hi: 'सभी हवालों की जाँच करें' },
  'polish_q.mark_helper': {
    en: 'Select words in the judgment, then press Mark passage.',
    hi: 'निर्णय में शब्द चुनें, फिर "अंश चिह्नित करें" दबाएँ।',
  },
  // Above the judgment when it was opened from a citation: the section and paragraph to go back to.
  'polish_q.back_to': { en: 'Back to {section} ¶{n}', hi: '{section} ¶{n} पर वापस' },
  // The name of the navigation to the authorities' citations.
  'polish_q.view_citations': { en: 'View citations', hi: 'हवाले देखें' },

  // Sign-in: the one line above the button, and the small masking note under it.
  // translator: check
  'polish_q.signin_intro': {
    en: 'Arzi drafts court papers from your order and facts. You check every line, then download the Word file.',
    hi: 'आदेश और तथ्य दीजिए। अर्ज़ी मसौदा तैयार करेगी। हर पंक्ति आप जाँचिए, फिर Word फ़ाइल डाउनलोड कीजिए।',
  },
  // translator: check
  'polish_q.signin_mask_line': {
    en: 'The party names you enter are hidden before anything goes to the AI. Arzi asks about other names it notices.',
    hi: 'आपके दर्ज किए पक्षकारों के नाम AI को भेजने से पहले छिपाए जाते हैं। दूसरे नाम दिखें तो अर्ज़ी आपसे पूछती है।',
  },
}
