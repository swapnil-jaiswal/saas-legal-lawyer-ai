// Registry defect checks settings: the screen where the advocate adds, edits, switches off and deletes their own
// defect checks and switches off built-in ones. Every key starts with "defect_checks.". Plain English, " and"
// rather than ", and". The Hindi waits for a check by a native speaker, as every other area does.
import type { UiCatalogue } from '../signaturesNext'

export const defectChecksWords: UiCatalogue = {
  'defect_checks.heading': { en: 'Registry defect checks', hi: 'रजिस्ट्री दोषों की जाँचें' },
  'defect_checks.note': {
    en: 'Built-in checks come with the app and you can switch any of them off. Your own checks are reminders you tick yourself in the checklist before download.',
    hi: 'अंतर्निहित जाँचें ऐप के साथ आती हैं और आप उनमें से कोई भी बंद कर सकते हैं। आपकी अपनी जाँचें केवल अनुस्मारक हैं, जिन्हें आप डाउनलोड से पहले जाँच सूची में स्वयं निशान लगाते हैं।',
  },
  'defect_checks.built_in_heading': { en: 'Built-in checks', hi: 'अंतर्निहित जाँचें' },
  'defect_checks.built_in_empty': { en: 'This version has no built-in checks.', hi: 'इस संस्करण में कोई अंतर्निहित जाँच नहीं है।' },
  'defect_checks.built_in_toggle': { en: 'Show this check: {title}', hi: 'यह जाँच दिखाएँ: {title}' },
  'defect_checks.own_heading': { en: 'Your own checks', hi: 'आपकी अपनी जाँचें' },
  'defect_checks.own_empty': { en: 'You have not added any checks.', hi: 'आपने कोई जाँच नहीं जोड़ी है।' },
  'defect_checks.title_label': { en: 'Short title', hi: 'छोटा शीर्षक' },
  'defect_checks.description_label': { en: 'Description', hi: 'विवरण' },
  'defect_checks.add': { en: 'Add check', hi: 'जाँच जोड़ें' },
  'defect_checks.add_heading': { en: 'Add a check', hi: 'एक जाँच जोड़ें' },
  'defect_checks.save': { en: 'Save', hi: 'सहेजें' },
  'defect_checks.cancel': { en: 'Cancel', hi: 'रद्द करें' },
  'defect_checks.edit': { en: 'Edit', hi: 'संपादित करें' },
  'defect_checks.delete': { en: 'Delete', hi: 'हटाएँ' },
  'defect_checks.edit_title': { en: 'Edit {title}', hi: '{title} को संपादित करें' },
  'defect_checks.delete_title': { en: 'Delete {title}', hi: '{title} को हटाएँ' },
  'defect_checks.enabled': { en: 'Show in the checklist', hi: 'सूची में दिखाएँ' },
  'defect_checks.title_required': { en: 'Enter a short title first.', hi: 'पहले एक छोटा शीर्षक लिखें।' },
  'defect_checks.list_label': { en: 'Registry defect checks', hi: 'रजिस्ट्री दोषों की जाँचें' },
  'defect_checks.own_list_label': { en: 'Your own defect checks', hi: 'आपकी अपनी दोषों की जाँचें' },
}
