// The interface words of the comparison screen: one area, English and Hindi, every key starting with "compare.".
// Owner: piece N3. The Hindi text waits for a check by a native speaker. No section title, paragraph, draft title or
// copy title is translated: those are the advocate's data and travel as they are.
import type { UiCatalogue } from '../signaturesNext'

export const compareWords: UiCatalogue = {
  // The screen itself, and how the marks are read. The marks are not a colour alone: a removed word is struck
  // through and an added word is underlined, which this line says in words as well.
  'compare.heading': { en: 'Compare', hi: 'तुलना' },
  'compare.intro': {
    en: 'Removed words are struck through and added words are underlined. Nothing here changes the draft.',
    hi: 'हटाए गए शब्द काटकर दिखाए जाते हैं और जोड़े गए शब्द रेखांकित दिखाए जाते हैं। यहाँ से मसौदे में कुछ नहीं बदलता।',
  },
  'compare.legend_removed': { en: 'Removed', hi: 'हटाया गया' },
  'compare.legend_added': { en: 'Added', hi: 'जोड़ा गया' },

  // What is compared with what.
  'compare.section': { en: 'Section', hi: 'खंड' },
  'compare.against': { en: 'Compare against', hi: 'इसके सामने तुलना करें' },
  'compare.against_revision': { en: 'The revision before the chosen one', hi: 'चुने हुए संस्करण से पहले का संस्करण' },
  'compare.against_copy': { en: 'A conflict copy of this draft', hi: 'इस मसौदे की टकराव प्रति' },
  'compare.revision': { en: 'Revision', hi: 'संस्करण' },
  'compare.copy': { en: 'Conflict copy', hi: 'टकराव प्रति' },

  // What a screen says when there is nothing to compare.
  'compare.no_sections': { en: 'No section has a draft yet, so there is nothing to compare.', hi: 'अभी किसी खंड का मसौदा नहीं है, इसलिए तुलना के लिए कुछ नहीं है।' },
  'compare.first_revision': {
    en: 'This is the first revision of the section. There is nothing before it.',
    hi: 'यह खंड का पहला संस्करण है। इससे पहले कुछ नहीं है।',
  },
  'compare.no_copies': {
    en: 'This draft has no conflict copy. A copy appears when the same draft is saved on two devices and both texts differ.',
    hi: 'इस मसौदे की कोई टकराव प्रति नहीं है। जब एक ही मसौदा दो उपकरणों पर सहेजा जाता है और दोनों का पाठ अलग होता है, तब प्रति बनती है।',
  },

  // The counts over the compared text, and the line under a paragraph that did not change.
  'compare.counts': { en: '{added} words added, {removed} words removed', hi: 'जोड़े गए शब्द: {added}, हटाए गए शब्द: {removed}' },
  'compare.no_change': { en: 'No word changed here.', hi: 'यहाँ कोई शब्द नहीं बदला।' },
  'compare.moved': { en: 'This paragraph moved to another place.', hi: 'यह अनुच्छेद दूसरी जगह चला गया है।' },
  'compare.moved_only': {
    en: 'This paragraph moved to another place. No word changed here.',
    hi: 'यह अनुच्छेद दूसरी जगह चला गया है। यहाँ कोई शब्द नहीं बदला।',
  },
  'compare.no_paragraphs': { en: 'This section has no paragraphs on one side yet.', hi: 'इस खंड में अभी एक ओर कोई अनुच्छेद नहीं है।' },

  // Taking one paragraph of a copy into the draft. The copy is read, never written, and every revision stays.
  'compare.take': { en: 'Take this paragraph into the draft', hi: 'यह अनुच्छेद मसौदे में लें' },
  'compare.taken': { en: 'The paragraph was added to the draft as a new revision.', hi: 'अनुच्छेद मसौदे में नए संस्करण के रूप में जोड़ दिया गया।' },
  'compare.copy_stays': {
    en: 'The copy stays as it is and every earlier revision is kept. Taking adds the paragraph, it deletes nothing.',
    hi: 'प्रति जैसी है वैसी रहती है और हर पुराना संस्करण बना रहता है। लेने से अनुच्छेद जुड़ता है, कुछ हटता नहीं।',
  },
  'compare.in_draft': { en: 'This paragraph is already in the draft.', hi: 'यह अनुच्छेद मसौदे में पहले से है।' },
  'compare.load_failed': {
    en: 'The copies of this draft could not be read. The draft is as it was.',
    hi: 'इस मसौदे की प्रतियाँ पढ़ी नहीं जा सकीं। मसौदा जैसा था वैसा है।',
  },
}
