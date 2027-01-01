// Interface words added by design stage 6 piece P. Every key holds English and Hindi.
// The Hindi is a proposal and waits for a check by a practising advocate before release.
import type { UiCatalogue } from '../signaturesNext'

export const design6PWords: UiCatalogue = {
  'stagesix_paper.reading_label': { en: 'Reading view, not the final Word layout', hi: 'पढ़ने का रूप, अंतिम Word प्रारूप नहीं' },
  'stagesix_paper.view_reading': { en: 'Reading view', hi: 'पढ़ने का रूप' },
  'stagesix_paper.view_edit': { en: 'Edit sections', hi: 'खंड संपादित करें' },
  'stagesix_paper.outline': { en: 'Outline', hi: 'रूपरेखा' },
  'stagesix_paper.check_facts': { en: 'Check the facts', hi: 'तथ्यों की जाँच करें' },
  'stagesix_paper.draft_section': { en: 'Draft this section', hi: 'यह खंड तैयार करें' },
  'stagesix_paper.not_drafted_yet': { en: 'Not drafted yet', hi: 'अभी तैयार नहीं' },
  'stagesix_paper.status_drafted': { en: 'Drafted', hi: 'तैयार' },
  'stagesix_paper.status_not_drafted': { en: 'Not drafted', hi: 'तैयार नहीं' },
  // A part the app builds itself (cause title, list of dates) is filled from the Brief, never "Not drafted".
  // translator: check
  'stagesix_paper.filled_from_brief': { en: 'Filled from the Brief', hi: 'सार से भरा जाता है' },
  'stagesix_paper.edit_paragraph': { en: 'Edit paragraph', hi: 'अनुच्छेद संपादित करें' },
  'stagesix_paper.edit_paragraph_named': { en: 'Edit paragraph {label}', hi: 'अनुच्छेद {label} संपादित करें' },
  'stagesix_paper.code_section_note': {
    en: 'The app fills this in when the file is made.',
    hi: 'ऐप इसे फ़ाइल बनाते समय भर देता है।',
  },
  // translator: check
  'stagesix_paper.draft_again_ask': {
    en: 'Nothing has changed since this draft. Draft it again? This uses AI credit.',
    hi: 'इस मसौदे के बाद कुछ नहीं बदला है। फिर से तैयार करें? इसमें AI क्रेडिट लगेगा।',
  },
  // translator: check
  'stagesix_paper.draft_again_go': { en: 'Draft again', hi: 'फिर से तैयार करें' },
}
