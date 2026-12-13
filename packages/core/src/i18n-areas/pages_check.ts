// Page values that cannot be used: the problem messages: the interface words of this area in English and Hindi. Every key starts with "pages_check.".
// Owner: piece PG1-CORE-PAGES. The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const pagesCheckWords: UiCatalogue = {
  // A value that is not a number at all. No range is named: nothing was written that could be compared.
  'pages_check.not_a_number': {
    en: 'Write a number here.',
    hi: 'यहाँ कोई संख्या लिखें।',
  },
  'pages_check.too_small': {
    en: 'Use a number from {min} to {max} {unit}.',
    hi: '{min} से {max} {unit} तक की संख्या लिखें।',
  },
  'pages_check.too_large': {
    en: 'Use a number from {min} to {max} {unit}.',
    hi: '{min} से {max} {unit} तक की संख्या लिखें।',
  },
  // A choice that is not one the form offers: the paper size, the alignment, the page number place.
  'pages_check.unknown_choice': {
    en: 'Choose one of the values offered.',
    hi: 'दिए गए मानों में से एक चुनें।',
  },
  // A font name that is not a plain name: see FONT_NAME_PATTERN in pageFormat.ts.
  'pages_check.font_name': {
    en: 'Use only letters, digits, spaces or hyphens in the font name.',
    hi: 'फ़ॉन्ट के नाम में केवल अक्षर, अंक, स्पेस या हाइफ़न लिखें।',
  },
  // The margins leave too little of the page for the text.
  'pages_check.text_too_narrow': {
    en: 'The margins leave {room} mm across for the text. At least {need} mm is needed.',
    hi: 'हाशियों के बाद पाठ के लिए {room} mm चौड़ाई बचती है। कम से कम {need} mm चाहिए।',
  },
  'pages_check.text_too_short': {
    en: 'The margins leave {room} mm down for the text. At least {need} mm is needed.',
    hi: 'हाशियों के बाद पाठ के लिए {room} mm ऊँचाई बचती है। कम से कम {need} mm चाहिए।',
  },
}
