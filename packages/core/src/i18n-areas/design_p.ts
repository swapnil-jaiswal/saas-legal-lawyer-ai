// Interface words added by design piece P (stages 3 to 6). Every key holds English and Hindi.
// The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const designPWords: UiCatalogue = {
  // Final design check, reading view on a phone: the short words of the two-part view switch in the one 48 px row
  // above the paper. The buttons keep their full names for a screen reader ("Reading view", "Edit sections").
  'design_p.reading': { en: 'Reading', hi: 'पढ़ना' },
  'design_p.edit': { en: 'Edit', hi: 'संपादन' },
}
