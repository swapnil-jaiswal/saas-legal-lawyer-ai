// Interface words added by design stage 6 piece C. Every key holds English and Hindi.
// The Hindi is a proposal and waits for a check by a practising advocate before release.
import type { UiCatalogue } from '../signaturesNext'

export const design6CWords: UiCatalogue = {
  'stagesix_check.verdict.ready': { en: 'Ready to download', hi: 'डाउनलोड के लिए तैयार' },
  'stagesix_check.verdict.fix_one': {
    en: 'Not ready. 1 thing to fix before download',
    hi: 'तैयार नहीं। डाउनलोड से पहले 1 बात ठीक करनी है',
  },
  'stagesix_check.verdict.fix_many': {
    en: 'Not ready. {count} things to fix before download',
    hi: 'तैयार नहीं। डाउनलोड से पहले {count} बातें ठीक करनी हैं',
  },
  'stagesix_check.passed_fold_one': { en: 'Show 1 passed check', hi: '1 पूरी हुई जाँच दिखाएँ' },
  'stagesix_check.passed_fold_many': { en: 'Show {count} passed checks', hi: '{count} पूरी हुई जाँचें दिखाएँ' },
  'stagesix_check.download_button': { en: 'Download Word file', hi: 'Word फ़ाइल डाउनलोड करें' },
  'stagesix_check.receipt.started': {
    en: 'Download started. Look in Downloads.',
    hi: 'डाउनलोड शुरू हो गया है। फ़ाइल Downloads में देखें।',
  },
  'stagesix_check.receipt.not_filed': {
    en: 'This document has not been filed in court.',
    hi: 'यह दस्तावेज़ न्यायालय में दाख़िल नहीं हुआ है।',
  },
  // translator: check
  'stagesix_check.receipt.f9': {
    en: 'In Word, press Ctrl+A, then F9 to update the page numbers.',
    hi: 'Word में Ctrl+A दबाएँ, फिर पेज नंबर भरने के लिए F9 दबाएँ।',
  },
  'stagesix_check.receipt.word_steps': {
    en: 'Open it in Word, press Ctrl+A and then F9, and read it through.',
    hi: 'इसे Word में खोलें, Ctrl+A और फिर F9 दबाएँ, और पूरा पढ़ें।',
  },
}
