// The named page sets on the settings screen: the interface words of this area in English and Hindi. Every key starts with "pages_sets.".
// Owner: piece PG4-WEB-SETS. The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const pagesSetsWords: UiCatalogue = {
  // The screen and its list of sets.
  'pages_sets.heading': { en: 'Page settings for courts and forums', hi: 'न्यायालयों और अधिकरणों के लिए पृष्ठ सेटिंग' },
  'pages_sets.none_yet': { en: 'No sets yet. Make one above.', hi: 'अभी कोई सेट नहीं है। ऊपर एक बनाएँ।' },

  // Making a set.
  'pages_sets.new_name': { en: 'Name of the new set', hi: 'नए सेट का नाम' },
  'pages_sets.create': { en: 'Make set', hi: 'सेट बनाएँ' },

  // One set.
  'pages_sets.edit': { en: 'Change values', hi: 'मान बदलें' },
  'pages_sets.values_legend': { en: 'Page values of {name}', hi: '{name} के पृष्ठ मान' },
  'pages_sets.rename': { en: 'Rename', hi: 'नाम बदलें' },
  'pages_sets.rename_label': { en: 'New name for {name}', hi: '{name} का नया नाम' },
  'pages_sets.rename_confirm': { en: 'Save the name', hi: 'नाम सहेजें' },
  'pages_sets.copy': { en: 'Copy', hi: 'प्रतिलिपि' },
  'pages_sets.copy_name': { en: '{name} (copy)', hi: '{name} की प्रतिलिपि' },
  'pages_sets.cancel': { en: 'Cancel', hi: 'रद्द करें' },

  // Removing a set: the question first, and what happens to the drafts.
  'pages_sets.remove': { en: 'Remove', hi: 'हटाएँ' },
  'pages_sets.remove_note': {
    en: 'Drafts that took their values from this set keep the values they copied. They do not change.',
    hi: 'जिन मसौदों ने इस सेट से मान लिए थे, उनमें वे मान जैसे थे वैसे ही रहते हैं। उनमें कुछ नहीं बदलता।',
  },
  'pages_sets.remove_confirm': { en: 'Yes, remove it', hi: 'हाँ, हटा दें' },

  // The default set of a document type.
  'pages_sets.defaults_heading': { en: 'Default set for each document type', hi: 'हर दस्तावेज़ प्रकार के लिए डिफ़ॉल्ट सेट' },
  'pages_sets.default_for': { en: 'Default for {doc_type}', hi: '{doc_type} के लिए डिफ़ॉल्ट' },
  'pages_sets.no_default': { en: 'No default', hi: 'कोई डिफ़ॉल्ट नहीं' },

  // A change the library refused, said plainly.
  'pages_sets.name_empty': { en: 'Give the set a name.', hi: 'सेट को एक नाम दें।' },
  'pages_sets.name_too_long': {
    en: 'The name can have at most {max} characters.',
    hi: 'नाम में अधिक से अधिक {max} अक्षर हो सकते हैं।',
  },
  'pages_sets.name_taken': { en: 'A set with this name is already there.', hi: 'इस नाम का सेट पहले से मौजूद है।' },
  'pages_sets.too_many_sets': {
    en: 'There are already {max} sets. Remove one to make another.',
    hi: 'पहले से {max} सेट हैं। नया बनाने के लिए पहले एक हटाएँ।',
  },
  'pages_sets.no_such_set': { en: 'This set is not there any more.', hi: 'यह सेट अब नहीं है।' },
}
