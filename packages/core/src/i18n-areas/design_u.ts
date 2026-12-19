// Interface words added by design piece U (stages 3 to 6). Every key holds English and Hindi.
// The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const designUWords: UiCatalogue = {
  'design_u.save.saving': { en: 'Saving', hi: 'सहेजा जा रहा है' },
  'design_u.save.saved': { en: 'Saved', hi: 'सहेजा गया' },
  'design_u.save.saved_at': { en: 'Saved {time}', hi: '{time} पर सहेजा गया' },
  'design_u.save.not_saved': { en: 'Not saved', hi: 'सहेजा नहीं गया' },
  'design_u.save.not_saved_why': { en: 'Not saved, see why', hi: 'सहेजा नहीं गया, कारण देखें' },
  // Check's backup line when Google Drive is granted: the grant is no proof that this draft has reached Drive, so the
  // line says where the draft surely is and how Drive copies come about, without claiming one.
  'design_u.backup_line_drive_granted': {
    en: 'Saved in this browser. Drive copies are kept when Arzi syncs.',
    hi: 'इसी ब्राउज़र में सहेजा है। जब Arzi सिंक करता है, Drive में भी प्रतियाँ रहती हैं।',
  },
}
