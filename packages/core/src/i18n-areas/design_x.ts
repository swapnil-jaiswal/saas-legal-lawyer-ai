// Interface words added by design piece X (stages 3 to 6). Every key holds English and Hindi.
// The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const designXWords: UiCatalogue = {
  'design_x.export.fix_in': { en: 'Fix this in {tab}', hi: '{tab} में ठीक करें' },
  'design_x.export.details_fold_one': {
    en: 'Show 1 empty case detail field', hi: '1 खाली मुकदमे की जानकारी फ़ील्ड दिखाएँ',
  },
  'design_x.export.details_fold_many': {
    en: 'Show {count} empty case detail fields', hi: '{count} खाली मुकदमे की जानकारी फ़ील्ड दिखाएँ',
  },
  // The paper: the one step of Undo beside a paragraph's "Edit paragraph" after a save, named by the paragraph.
  'design_x.undo_paragraph_named': { en: 'Undo paragraph {label}', hi: 'अनुच्छेद {label} पूर्ववत करें' },
}
