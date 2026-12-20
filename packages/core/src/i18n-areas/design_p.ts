// Interface words added by the final design check piece L5. Every key holds English and Hindi.
// The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const designPWords: UiCatalogue = {
  // Item 2: the paragraph box shows each citation as a short numbered token; the list above names each number.
  'design_p.cite_tokens_note': {
    en: 'Each citation shows in the box as a short number, such as {token}, from the list above. Save puts the full citation back.',
    hi: 'बॉक्स में हर उद्धरण एक छोटे क्रमांक के रूप में दिखता है, जैसे {token}, जो ऊपर की सूची से है। सहेजने पर पूरा उद्धरण वापस लग जाता है।',
  },
  // Item 2: Save found a numbered token whose number is not on the list under the box.
  'design_p.cite_problem_unknown_number': {
    en: '“{code}” is not a number on the list of citations in this paragraph.',
    hi: '“{code}” इस अनुच्छेद के उद्धरणों की सूची का कोई क्रमांक नहीं है।',
  },
  // Final design check, reading view on a phone: the short words of the two-part view switch in the one 48 px row
  // above the paper. The buttons keep their full names for a screen reader ("Reading view", "Edit sections").
  'design_p.reading': { en: 'Reading', hi: 'पढ़ना' },
  'design_p.edit': { en: 'Edit', hi: 'संपादन' },
  // The Brief order step keeps the Hindi typing switch to one line; its help (the hint, the example, the shortcut and
  // the sound key) sits behind this one disclosure.
  'design_p.hindi_how_it_works': { en: 'How it works', hi: 'यह कैसे काम करता है' },
}
