// Interface words added by the final design check. Every key holds English and Hindi.
// The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const designPWords: UiCatalogue = {
  // Final design check, reading view on a phone: the short words of the two-part view switch in the one 48 px row
  // above the paper. The buttons keep their full names for a screen reader ("Reading view", "Edit sections").
  'design_p.reading': { en: 'Reading', hi: 'पढ़ना' },
  'design_p.edit': { en: 'Edit', hi: 'संपादन' },
  // The Brief order step keeps the Hindi typing switch to one line; its help (the hint, the example, the shortcut and
  // the sound key) sits behind this one disclosure.
  'design_p.hindi_how_it_works': { en: 'How it works', hi: 'यह कैसे काम करता है' },
  // The party register row: the small brass chip beside every party's name.
  'design_p.masked': { en: 'Masked', hi: 'छिपाया गया' },
  // The Reading | Edit switch's group name (review 28): its own words, so a screen reader hears the group once and
  // not the first button's name twice.
  'design_p.draft_view': { en: 'Draft view', hi: 'ड्राफ़्ट का रूप' },
}
