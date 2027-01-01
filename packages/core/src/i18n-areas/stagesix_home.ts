// Interface words added by design stage 6 piece H. Every key holds English and Hindi.
// The Hindi is a proposal and waits for a check by a practising advocate before release.
import type { UiCatalogue } from '../signaturesNext'

export const design6HWords: UiCatalogue = {
  // Home (Due): the one thing to do next (decision 6.13, item 13).
  'stagesix_home.continue': { en: 'Continue: {title}', hi: 'जारी रखें: {title}' },
  'stagesix_home.start_first': { en: 'Start your first draft', hi: 'अपना पहला मसौदा बनाएँ' },
  // New draft (item 11): three choices, as 56 px rows.
  // translator: check
  'stagesix_home.type.petition': { en: 'Writ petition', hi: 'रिट याचिका' },
  // translator: check
  'stagesix_home.type.stay': { en: 'Stay application only', hi: 'केवल स्थगन प्रार्थना-पत्र' },
  // translator: check
  'stagesix_home.type.other': { en: 'Other document types', hi: 'अन्य प्रकार के दस्तावेज़' },
  // translator: check
  'stagesix_home.type.other_hint': {
    en: 'Applications to vacate an interim order are under Other document types.',
    hi: 'अंतरिम आदेश निरस्त करने के आवेदन अन्य प्रकार के दस्तावेज़ के अंतर्गत हैं।',
  },
  // translator: check
  'stagesix_home.form.create': { en: 'Create and open draft', hi: 'मसौदा बनाकर खोलें' },
  // Court choice for a new writ petition; the default is the Lucknow Bench template.
  // translator: check
  'stagesix_home.court.label': { en: 'Court', hi: 'न्यायालय' },
  // translator: check
  'stagesix_home.court.format_hint': {
    en: 'Court format. The court’s name is typed in Brief. Lucknow Bench is provisional.',
    hi: 'न्यायालय प्रारूप। न्यायालय का नाम सार में लिखा जाता है। लखनऊ बेंच अनंतिम है।',
  },
  // translator: check
  'stagesix_home.court.lucknow': { en: 'Lucknow Bench', hi: 'लखनऊ बेंच' },
  // translator: check
  'stagesix_home.court.delhi_hc': { en: 'Delhi High Court', hi: 'दिल्ली उच्च न्यायालय' },
  // Lists as a cause list (item 13): when a draft was last edited, in relative words.
  // translator: check
  'stagesix_home.edited.today': { en: 'Edited today', hi: 'आज संपादित' },
  // translator: check
  'stagesix_home.edited.yesterday': { en: 'Edited yesterday', hi: 'कल संपादित' },
  'stagesix_home.edited.days_ago': { en: 'Edited {days} days ago', hi: '{days} दिन पहले संपादित' },
  // Due: the two labelled dates, always in words.
  'stagesix_home.due.work_due_by': { en: 'Work due by {date}', hi: 'काम पूरा करने की तारीख {date}' },
  'stagesix_home.due.next_court_date': { en: 'Next court date: {date}', hi: 'अगली पेशी: {date}' },
}
