// Interface words added by design piece G2 (stage 6: Back keeps typed words; the Due dates sheet). Every key holds
// English and Hindi. The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const designG2Words: UiCatalogue = {
  // Due: a row that already has a date or a hearing opens the same Dates sheet as "Add date" does.
  'design_g2.change_dates': { en: 'Change dates', hi: 'तारीखें बदलें' },
  // The Dates sheet writes each change as it is made; a change that could not be stored keeps the sheet open.
  'design_g2.dates_not_saved': {
    en: 'These dates were not saved. They are still in the boxes: try again before you close.',
    hi: 'ये तारीखें सहेजी नहीं गईं। वे अभी भी बॉक्स में हैं: बंद करने से पहले फिर कोशिश करें।',
  },
  'design_g2.dates_try_again': { en: 'Try again', hi: 'फिर कोशिश करें' },
  // Said once every change in the sheet is stored, so the advocate knows Close loses nothing.
  'design_g2.dates_saved': { en: 'Saved', hi: 'सहेजा गया' },
}
