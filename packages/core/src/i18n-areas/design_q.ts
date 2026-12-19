// Interface words added by design piece Q (stages 3 to 6). Every key holds English and Hindi.
// The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const designQWords: UiCatalogue = {
  // The citation gate under the Authorities checks (decision 4). The region and its heading now read "Citation checks";
  // "Download allowed" belongs to Export alone.
  'design_q.citation_checks': { en: 'Citation checks', hi: 'हवालों की जाँचें' },
  'design_q.citation_checks_passed': { en: 'Citation checks passed', hi: 'हवालों की जाँचें पूरी हुईं' },
  // The button on a contradiction that opens Sections at its paragraph (decision 5).
  'design_q.open_paragraph': { en: 'Open the paragraph', hi: 'पैराग्राफ खोलें' },
}
