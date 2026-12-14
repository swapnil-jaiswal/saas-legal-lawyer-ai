// S3A-6-SETTINGS words: the settings screen of one court's annexure checks, in English and Hindi. Every key starts with
// "annexure_rules.settings.". Plain words, " and" rather than ", and". The Hindi waits for a check by a native speaker,
// as every other area does.
//
// This file is separate from annexure_rules.ts because that file has one owner and it is not this piece. The wiring
// piece merges this catalogue into the one the screens read, in one line, beside annexureRulesWords (i18n-areas/index.ts).
import type { UiCatalogue } from '../signaturesNext'

export const annexureRuleSettingsWords: UiCatalogue = {
  // The heading of the screen. The name of the court is data and goes in as written.
  'annexure_rules.settings.heading': {
    en: 'Checks for {court}',
    hi: '{court} के लिए जाँचें',
  },
  // The label of the one number box, beside the rule that takes a value.
  'annexure_rules.settings.value': {
    en: 'Missing numbers allowed',
    hi: 'छूटे हुए अंकों की अनुमति',
  },
  'annexure_rules.settings.save': {
    en: 'Save these checks',
    hi: 'ये जाँचें सहेजें',
  },
  'annexure_rules.settings.reset': {
    en: 'Back to the standard values',
    hi: 'मानक मानों पर वापस जाएँ',
  },
  // Said once, under the list: what the shipped defaults are, and what the checks count.
  'annexure_rules.settings.note': {
    en: 'These defaults are not confirmed by a lawyer. Each check counts only what you entered.',
    hi: 'ये मानक किसी वकील से पुष्ट नहीं हैं। हर जाँच केवल वही गिनती करती है जो आपने दर्ज की है।',
  },
  // Shown when the number box does not hold a whole number inside the rule's limits, and nothing is saved.
  'annexure_rules.settings.value_out_of_range': {
    en: 'A missing numbers allowed value is out of range.',
    hi: 'छूटे हुए अंकों की अनुमति का मान सीमा से बाहर है।',
  },
}
