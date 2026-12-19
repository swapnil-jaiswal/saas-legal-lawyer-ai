// Interface words added by the final design polish of Due and Drafts. Every key holds English and Hindi.
// The Hindi is a proposal and waits for a check by a practising advocate before release.
import type { UiCatalogue } from '../signaturesNext'

export const polishDueDraftsWords: UiCatalogue = {
  // Due answers "When?": the leading line names the next event.
  'polish_due_drafts.due.event_due': { en: 'Due', hi: 'अंतिम तारीख' },
  'polish_due_drafts.due.event_next': { en: 'Next hearing', hi: 'अगली पेशी' },
  // A draft with no date at all waits under this heading, with a way to give it one.
  'polish_due_drafts.due.no_date': { en: 'No date set', hi: 'कोई तारीख तय नहीं' },
  'polish_due_drafts.due.add_date': { en: 'Add date', hi: 'तारीख जोड़ें' },
  // Drafts list: the quiet link at the right of a row opens its dates.
  'polish_due_drafts.drafts.dates': { en: 'Dates', hi: 'तारीखें' },
  // New draft opens as a panel of its own.
  'polish_due_drafts.form.panel': { en: 'New draft', hi: 'नया मसौदा' },
  'polish_due_drafts.form.case_title': { en: 'Case title', hi: 'मुकदमे का शीर्षक' },
  'polish_due_drafts.form.more_choices': { en: 'More choices', hi: 'अधिक विकल्प' },
  'polish_due_drafts.form.cancel': { en: 'Cancel', hi: 'रद्द करें' },
}
