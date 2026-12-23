// Interface words added by design stage 6 piece X. Every key holds English and Hindi.
// The Hindi is a proposal and waits for a check by a practising advocate before release.
import type { UiCatalogue } from '../signaturesNext'

export const design6XWords: UiCatalogue = {
  // The confirmation sheet in readable form (decision 6.10).
  'stagesix_sheet.section': { en: 'Section to prepare', hi: 'तैयार किया जाने वाला खंड' },
  'stagesix_sheet.facts': { en: 'Facts being sent', hi: 'भेजे जाने वाले तथ्य' },
  'stagesix_sheet.instructions': { en: 'Your instructions', hi: 'आपके निर्देश' },
  'stagesix_sheet.passages': { en: 'Quoted passages', hi: 'उद्धृत अंश' },
  'stagesix_sheet.exact_body': { en: 'View exact technical text', hi: 'पूरा तकनीकी पाठ देखें' },
  // The other headings of the readable body: every part with words that is sent is shown under one of them.
  'stagesix_sheet.parties': { en: 'Parties as described', hi: 'पक्षकारों का विवरण' },
  'stagesix_sheet.interview': { en: 'Your interview answers', hi: 'साक्षात्कार में आपके उत्तर' },
  'stagesix_sheet.answers': { en: 'Answers to questions', hi: 'प्रश्नों के उत्तर' },
  'stagesix_sheet.order': { en: 'Order under challenge', hi: 'जिस आदेश को चुनौती दी गई है' },
  'stagesix_sheet.relief': { en: 'Relief sought', hi: 'माँगी गई राहत' },
  'stagesix_sheet.interim': { en: 'Interim relief', hi: 'अंतरिम राहत' },
  'stagesix_sheet.annexures': { en: 'Annexures', hi: 'अनुलग्नक' },
  'stagesix_sheet.current': { en: 'Current text of this section', hi: 'इस खंड का वर्तमान पाठ' },
  'stagesix_sheet.context': { en: 'Other section, for context', hi: 'संदर्भ के लिए अन्य खंड' },
  'stagesix_sheet.also': { en: 'Also sent', hi: 'यह भी भेजा जाएगा' },
  // The workspace's document type, shown above the summary when the body itself does not carry it.
  'stagesix_sheet.type_not_sent': { en: 'shown here only, not sent', hi: 'केवल यहाँ दिखाया गया, भेजा नहीं जाता' },
  // The heading over the names the app found in the text and asks the advocate to check.
  'stagesix_sheet.possible_names': { en: 'Possible names, please check', hi: 'संभावित नाम, कृपया जाँचें' },
}
