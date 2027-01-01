// Interface words added by design stage 6 piece E. Every key holds English and Hindi.
// The Hindi is a proposal and waits for a check by a practising advocate before release.
import type { UiCatalogue } from '../signaturesNext'

export const design6EWords: UiCatalogue = {
  // The paste step heading and its two ways of giving the order (item 1 step 1, item 15).
  // translator: check
  'stagesix_entry.heading': { en: 'The order and the facts', hi: 'आदेश और तथ्य' },
  // translator: check
  'stagesix_entry.heading_reply': { en: 'The petition and the facts', hi: 'याचिका और तथ्य' },
  // translator: check
  'stagesix_entry.source_group': { en: 'How to give the order', hi: 'आदेश कैसे दें' },
  // translator: check
  'stagesix_entry.choice_type': { en: 'Type or paste', hi: 'लिखें या चिपकाएँ' },
  // translator: check
  'stagesix_entry.choice_file': { en: 'Choose a file', hi: 'फ़ाइल चुनें' },

  // Court and counsel: the headings over the empty fields, and the button that opens a filled line again (item 14).
  // translator: check
  'stagesix_entry.needed': { en: 'Needed for the file', hi: 'फ़ाइल के लिए ज़रूरी' },
  // translator: check
  'stagesix_entry.later': { en: 'Will appear blank in Word', hi: 'Word में खाली छपेगा' },
  'stagesix_entry.unprinted': { en: 'This paper does not print these', hi: 'यह काग़ज़ इन्हें नहीं छापता' },
  'stagesix_entry.change': { en: 'Change', hi: 'बदलें' },

  // The Hindi typing switch (item 15). The example is filled by the component: typing English letters gives Devanagari.
  'stagesix_entry.hindi_switch_label': { en: 'Type Hindi with English letters', hi: 'अंग्रेज़ी अक्षरों से हिन्दी लिखें' },
  'stagesix_entry.hindi_switch_example': { en: 'Example: {typed} → {result}', hi: 'उदाहरण: {typed} → {result}' },
}
