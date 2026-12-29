// Interface words added by the final design polish, piece Q2: the check and download screen. Every key holds English
// and Hindi. The Hindi is a proposal and waits for a check by a practising advocate before release.
import type { UiCatalogue } from '../signaturesNext'

export const polishQ2Words: UiCatalogue = {
  'polish_q2.verdict.ready': { en: 'Ready to download.', hi: 'डाउनलोड के लिए तैयार।' },
  'polish_q2.verdict.things_one': {
    en: 'Ready to download. 1 thing to look at first.',
    hi: 'डाउनलोड के लिए तैयार। पहले 1 बात देख लें।',
  },
  'polish_q2.verdict.things_many': {
    en: 'Ready to download. {count} things to look at first.',
    hi: 'डाउनलोड के लिए तैयार। पहले {count} बातें देख लें।',
  },
  'polish_q2.verdict.empty_parts': {
    en: 'It can be downloaded, but these parts are empty: {parts}.',
    hi: 'डाउनलोड हो सकता है, पर ये भाग खाली हैं: {parts}।',
  },
  'polish_q2.verdict.no_party': {
    en: 'It can be downloaded, but no party is entered.',
    hi: 'डाउनलोड हो सकता है, पर कोई पक्षकार दर्ज नहीं है।',
  },
  'polish_q2.verdict.no_party_empty': {
    en: 'It can be downloaded, but no party is entered and these parts are empty: {parts}.',
    hi: 'डाउनलोड हो सकता है, पर कोई पक्षकार दर्ज नहीं है और ये भाग खाली हैं: {parts}।',
  },
  // Said after the sentence on empty parts or no party.
  'polish_q2.verdict.also_one': { en: '1 thing to look at first.', hi: 'पहले 1 बात देख लें।' },
  'polish_q2.verdict.also_many': { en: '{count} things to look at first.', hi: 'पहले {count} बातें देख लें।' },
  'polish_q2.button_paper': { en: 'This button downloads: {paper}.', hi: 'इस बटन से डाउनलोड होगा: {paper}।' },
  'polish_q2.notes.heading_one': {
    en: '1 item to review · You can still download',
    hi: 'जाँचने के लिए 1 बात · आप फिर भी डाउनलोड कर सकते हैं',
  },
  'polish_q2.notes.heading_many': {
    en: '{count} items to review · You can still download',
    hi: 'जाँचने के लिए {count} बातें · आप फिर भी डाउनलोड कर सकते हैं',
  },
  'polish_q2.notes.edit': { en: 'Edit {target}', hi: '{target} संपादित करें' },
  'polish_q2.notes.leave_blank': { en: 'Leave blank', hi: 'खाली छोड़ें' },
  'polish_q2.backup_line': {
    en: 'Saved in this browser only',
    hi: 'केवल इसी ब्राउज़र में सहेजा है',
  },
  'polish_q2.backup_action': { en: 'Back up', hi: 'बैकअप लें' },
}
