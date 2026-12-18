// Dictation: the personal words box in settings. Every key starts with "dictation_words_box.". The Hindi text
// waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const dictationWordsBoxWords: UiCatalogue = {
  'dictation_words_box.title': { en: 'Words you dictate', hi: 'बोलकर लिखे जाने वाले शब्द' },
  'dictation_words_box.label': { en: 'Personal words', hi: 'व्यक्तिगत शब्द' },
  'dictation_words_box.help': {
    en: 'Words the speech service should expect: local courts, places, your surname. One per line, up to 40 words and 400 characters. Kept in this browser for this account and sent with each dictated piece to help the speech service in English and Hindi.',
    hi: 'वे शब्द जिनकी आपकी बोली में अपेक्षा है: स्थानीय न्यायालय, स्थान, आपका उपनाम। हर पंक्ति में एक, अधिकतम ४० शब्द और ४०० अक्षर। इसी ब्राउज़र में इस खाते के लिए रखे जाते हैं और अंग्रेज़ी और हिंदी में वाणी सेवा की सहायता के लिए बोलकर लिखे गए हर हिस्से के साथ भेजे जाते हैं।',
  },
  'dictation_words_box.clear': { en: 'Clear', hi: 'साफ़ करें' },
}
