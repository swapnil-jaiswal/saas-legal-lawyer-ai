// One draft's page settings: the interface words of this area in English and Hindi. Every key starts with "pages_draft.".
// Owner: piece PG5-WEB-DRAFT. The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const pagesDraftWords: UiCatalogue = {
  // The choice of a set. Set names are data and are never translated.
  'pages_draft.summary': { en: 'Page settings of this draft', hi: 'इस मसौदे की पृष्ठ सेटिंग' },
  'pages_draft.set': { en: 'Set of page values', hi: 'पेज के मानों का सेट' },
  'pages_draft.standard': { en: 'Standard values', hi: 'मानक मान' },

  // Where the draft stands to its set: one line, always on screen.
  'pages_draft.using_standard': {
    en: 'This draft prints with the standard values.',
    hi: 'यह मसौदा मानक मानों के साथ छपता है।',
  },
  'pages_draft.own_values': {
    en: 'This draft prints with the standard values and the changes made here.',
    hi: 'इस मसौदे पर मानक मान लागू हैं, साथ में यहाँ किए गए बदलाव भी।',
  },
  'pages_draft.using_set': {
    en: 'This draft prints with the values of {name}.',
    hi: 'यह मसौदा {name} के मानों के साथ छपता है।',
  },
  'pages_draft.set_changed': {
    en: 'The set {name} was changed after this draft took a copy of its values.',
    hi: '{name} के मान इस मसौदे की प्रतिलिपि बनने के बाद बदल गए हैं।',
  },
  'pages_draft.set_missing': {
    en: 'The set {name} is not on this device. This draft keeps printing with its own copy of the values.',
    hi: 'इस डिवाइस पर {name} नाम का सेट नहीं है। यह मसौदा अपनी प्रतिलिपि के मानों से छपता रहेगा।',
  },
  'pages_draft.take_new': { en: "Take the set's new values", hi: 'सेट के नए मान लें' },

  // What the file really prints with, beside the export panel, when that panel alone would say something else.
  'pages_draft.custom_paper': {
    en: 'The file prints on your own paper size, {width} × {height} mm, not on the paper size chosen below.',
    hi: 'फ़ाइल आपके अपने काग़ज़ के आकार {width} × {height} mm पर छपेगी, नीचे चुने आकार पर नहीं।',
  },
  'pages_draft.values_dropped': {
    en: 'Some of your page values do not fit this paper, so the file prints with the standard ones instead. Check the page settings of this draft.',
    hi: 'आपके कुछ पेज मान इस काग़ज़ पर नहीं बैठते, इसलिए फ़ाइल उनकी जगह मानक मानों से छपेगी। इस मसौदे की पृष्ठ सेटिंग जाँचें।',
  },
  'pages_draft.hindi_font': {
    en: 'The font you chose applies to English letters. Hindi text prints in {font}.',
    hi: 'आपका चुना फ़ॉन्ट अंग्रेज़ी अक्षरों पर लागू होता है। हिंदी पाठ {font} में छपता है।',
  },

  // What a page change does and does not do.
  'pages_draft.text_unchanged': {
    en: 'Changing the page never changes approved text.',
    hi: 'पेज बदलने से स्वीकृत पाठ कभी नहीं बदलता।',
  },

  // The values of this one draft, and the two ways back.
  'pages_draft.values_legend': { en: 'Values for this draft', hi: 'इस मसौदे के लिए मान' },
  'pages_draft.back_to_set': { en: "Back to the set's values", hi: 'सेट के मानों पर वापस जाएँ' },
}
