// The stay application title editor: the interface words of this area in English and Hindi. Every key starts with
// "stay_title.". Owner: piece p6-stay-title.
import type { UiCatalogue } from '../signaturesNext'

export const stayTitleWords: UiCatalogue = {
  'stay_title.heading': { en: 'Title of the stay application', hi: 'स्थगन आवेदन का शीर्षक' },
  'stay_title.intro': {
    en: 'These lines print at the top of the stay application. Change, add or remove a line as this court needs.',
    hi: 'ये पंक्तियाँ स्थगन आवेदन के ऊपर छपती हैं। इस न्यायालय की ज़रूरत के अनुसार कोई पंक्ति बदलें, जोड़ें या हटाएँ।',
  },
  'stay_title.using_default': {
    en: 'This draft prints the court default title.',
    hi: 'यह मसौदा न्यायालय का मानक शीर्षक छापता है।',
  },
  'stay_title.own': {
    en: 'This draft prints the title edited here.',
    hi: 'यह मसौदा यहाँ संपादित शीर्षक छापता है।',
  },
  'stay_title.line': { en: 'Line {number}', hi: 'पंक्ति {number}' },
  'stay_title.change': { en: 'Change title', hi: 'शीर्षक बदलें' }, // translator: check
  'stay_title.missing': {
    en: 'This title cannot be filled yet. Missing: {items}.',
    hi: 'यह शीर्षक अभी भरा नहीं जा सकता। कमी: {items}।', // translator: check
  },
  'stay_title.remove': { en: 'Remove line {number}', hi: 'पंक्ति {number} हटाएँ' },
  'stay_title.add': { en: 'Add a line', hi: 'एक पंक्ति जोड़ें' },
  'stay_title.reset': { en: 'Reset to court default', hi: 'न्यायालय के मानक पर लौटें' },
  'stay_title.placeholders_heading': {
    en: 'Placeholders you can use in a line',
    hi: 'पंक्ति में आपके पास उपलब्ध प्लेसहोल्डर',
  },
  'stay_title.ph_court': { en: 'Name of the court', hi: 'न्यायालय का नाम' },
  'stay_title.ph_bench': { en: 'Name of the bench', hi: 'पीठ का नाम' },
  'stay_title.ph_application_number': {
    en: 'The stay application\'s own number',
    hi: 'स्थगन आवेदन की अपनी संख्या',
  },
  'stay_title.ph_case_number': {
    en: 'The case number of the main case',
    hi: 'मुख्य वाद की संख्या',
  },
  'stay_title.ph_parties': {
    en: 'The numbered parties of both sides, each on its own line',
    hi: 'दोनों पक्षों के क्रमांकित पक्षकार, हर एक अपनी पंक्ति में',
  },
  'stay_title.ph_petitioners': {
    en: 'The petitioners, each on its own line',
    hi: 'याचिकाकर्ता, हर एक अपनी पंक्ति में',
  },
  'stay_title.ph_respondents': {
    en: 'The respondents, each on its own line',
    hi: 'प्रतिवादी, हर एक अपनी पंक्ति में',
  },
  'stay_title.lines_limit': {
    en: 'You can keep up to {max} lines. Remove a line to add another.',
    hi: 'आप अधिकतम {max} पंक्तियाँ रख सकते हैं। दूसरी जोड़ने के लिए एक पंक्ति हटाएँ।',
  },
  'stay_title.unknown_placeholder': {
    en: 'This title does not fill {token}. It will print as a row of underscores for you to fill by hand.',
    hi: 'यह शीर्षक {token} को नहीं भरता। वह अंडरस्कोर (____) की पंक्ति के रूप में छपेगा, जिसे आप हाथ से भरेंगे।',
  },
}
