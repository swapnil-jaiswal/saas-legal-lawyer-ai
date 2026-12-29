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

  // Sign-in: one quiet line about masking before anything leaves the computer.
  'polish_q.signin_mask_line': {
    en: 'Party names you enter are masked before your text is sent to the AI model.',
    hi: 'आपका पाठ एआई मॉडल को भेजने से पहले, आपके लिखे पक्षकारों के नाम छिपाए जाते हैं।',
  },
}
