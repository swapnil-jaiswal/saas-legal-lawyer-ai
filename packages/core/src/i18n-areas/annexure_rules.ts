// S3A-5-PANEL words: the annexure checks added by stream S3A, in English and Hindi. Every key starts with "annexure_rules.".
// The wiring piece merges this file into the catalogue in one line (i18n-areas/index.ts). Plain words, " and" rather than
// ", and". The Hindi waits for a check by a native speaker, as every other area does.
import type { UiCatalogue } from '../signaturesNext'
import { annexureRuleSettingsWords } from './annexure_rule_settings'

export const annexureRulesWords: UiCatalogue = {
  // The plain name of each rule, as the settings list and the panel show it.
  'annexure_rules.rule.number_duplicate': {
    en: 'Two annexures carry one number',
    hi: 'दो अनुलग्नकों पर एक ही अंक है',
  },
  'annexure_rules.rule.number_skipped': {
    en: 'A number is missing from the list',
    hi: 'सूची में एक अंक छूटा हुआ है',
  },
  'annexure_rules.rule.order_of_mention': {
    en: 'The order of the numbers is not the order of the list',
    hi: 'अंकों का क्रम सूची के क्रम से अलग है',
  },
  'annexure_rules.rule.pages_missing': {
    en: 'Page numbers are not recorded',
    hi: 'पृष्ठ संख्या दर्ज नहीं है',
  },
  'annexure_rules.rule.pages_overlap': {
    en: 'Two annexures are recorded on the same page',
    hi: 'दो अनुलग्नक एक ही पृष्ठ पर दर्ज हैं',
  },
  'annexure_rules.rule.pages_index_step': {
    en: 'Page numbers do not rise with the index',
    hi: 'पृष्ठ संख्याएँ सूची के क्रम में नहीं बढ़तीं',
  },
  'annexure_rules.rule.translation_missing': {
    en: 'A copy in another language has no translation recorded',
    hi: 'दूसरी भाषा की प्रति के साथ अनुवाद दर्ज नहीं है',
  },
  'annexure_rules.rule.true_copy_missing': {
    en: 'A true copy marking is not recorded',
    hi: 'सत्य प्रतिलिपि का अंकन दर्ज नहीं है',
  },
  'annexure_rules.rule.page_illegible': {
    en: 'A page is recorded as illegible or missing',
    hi: 'एक पृष्ठ अपठनीय या अनुपलब्ध दर्ज है',
  },

  // One warning. The label, the other label and the page numbers are data and go in as written.
  'annexure_rules.warn.number_duplicate': {
    en: '{label} and {other} carry the same number.',
    hi: '{label} और {other} पर एक ही अंक है।',
  },
  'annexure_rules.warn.number_skipped': {
    en: '{label} is missing from the list.',
    hi: 'सूची में {label} छूटा हुआ है।',
  },
  'annexure_rules.warn.order_of_mention': {
    en: 'The text first names {label} after {other}, but the list has {label} before it.',
    hi: 'पाठ में {label} का ज़िक्र {other} के बाद है, पर सूची में {label} उससे पहले है।',
  },
  'annexure_rules.warn.pages_missing': {
    en: 'No page numbers are recorded for {label}.',
    hi: '{label} के पृष्ठ दर्ज नहीं हैं।',
  },
  'annexure_rules.warn.pages_overlap': {
    en: '{label} and {other} are both recorded on page {page}.',
    hi: '{label} और {other} दोनों पृष्ठ {page} पर दर्ज हैं।',
  },
  'annexure_rules.warn.pages_index_step': {
    en: 'The pages of {label} start at {page}, which is not after {before} of {other} on the list.',
    hi: '{label} के पृष्ठ {page} से शुरू होते हैं, जो सूची में {other} के {before} के बाद नहीं है।',
  },
  'annexure_rules.warn.translation_missing': {
    en: 'No translation is recorded for {label}. The translation must be made by a certified translator, of the district court or another person certified in the field.',
    hi: '{label} के लिए कोई अनुवाद दर्ज नहीं है। अनुवाद जिला न्यायालय के प्रमाणित अनुवादक से या इस क्षेत्र में प्रमाणित किसी अन्य व्यक्ति से करवाना होगा।',
  },
  'annexure_rules.warn.true_copy_missing': {
    en: 'No true copy marking is recorded for {label}.',
    hi: '{label} पर सत्य प्रतिलिपि का अंकन दर्ज नहीं है।',
  },
  'annexure_rules.warn.page_illegible': {
    en: 'Page {page} of {label} is recorded as illegible or missing.',
    hi: '{label} का पृष्ठ {page} अपठनीय या अनुपलब्ध दर्ज है।',
  },

  // One line for the whole draft while no annexure records the detail at all.
  'annexure_rules.not_recorded.pages': {
    en: 'No page numbers are recorded for any annexure in this draft.',
    hi: 'इस मसौदे के किसी भी अनुलग्नक के पृष्ठ दर्ज नहीं हैं।',
  },
  'annexure_rules.not_recorded.translation': {
    en: 'No language or translation is recorded for any annexure in this draft.',
    hi: 'इस मसौदे के किसी भी अनुलग्नक की भाषा या अनुवाद दर्ज नहीं है।',
  },
  'annexure_rules.not_recorded.true_copy': {
    en: 'No true copy marking is recorded for any annexure in this draft.',
    hi: 'इस मसौदे के किसी भी अनुलग्नक पर सत्य प्रतिलिपि का अंकन दर्ज नहीं है।',
  },

  // The panel: its own chrome only. Labels, warning lines and rule names come from the data above.
  'annexure_rules.panel.heading': { en: 'Annexure warnings', hi: 'अनुलग्नक की चेतावनियाँ' },
  'annexure_rules.panel.show': { en: 'Show annexure warnings', hi: 'अनुलग्नक की चेतावनियाँ दिखाएँ' },
  'annexure_rules.panel.hide': { en: 'Hide annexure warnings', hi: 'अनुलग्नक की चेतावनियाँ छिपाएँ' },
  'annexure_rules.panel.none': {
    en: 'Nothing to warn about in this draft.',
    hi: 'इस मसौदे में चेतावनी देने जैसा कुछ नहीं है।',
  },
  'annexure_rules.panel.not_a_stop': {
    en: 'A warning never stops the download. Read it and correct the draft if it is right.',
    hi: 'चेतावनी डाउनलोड कभी नहीं रोकती। इसे पढ़ें और सही हो तो मसौदा ठीक करें।',
  },
  'annexure_rules.panel.dismiss': { en: 'Dismiss for this draft', hi: 'इस मसौदे के लिए हटाएँ' },
  'annexure_rules.panel.restore': { en: 'Show again', hi: 'फिर दिखाएँ' },
  'annexure_rules.panel.dismissed': { en: 'Dismissed in this draft', hi: 'इस मसौदे में हटाई गई' },
  'annexure_rules.panel.rules_heading': { en: 'Checks that run', hi: 'जो जाँचें चलती हैं' },
  'annexure_rules.panel.open_settings': { en: 'Open the settings for this court', hi: 'इस न्यायालय की सेटिंग खोलें' },
  'annexure_rules.panel.on': { en: 'On', hi: 'चालू' },
  'annexure_rules.panel.off': { en: 'Off', hi: 'बंद' },
  'annexure_rules.panel.not_confirmed': {
    en: 'These defaults are not confirmed by a lawyer. Change them for this court in the settings.',
    hi: 'ये मानक किसी वकील से पुष्ट नहीं हैं। इस न्यायालय के लिए इन्हें सेटिंग में बदलें।',
  },
  'annexure_rules.panel.records_heading': { en: 'Annexure details', hi: 'अनुलग्नक का विवरण' },
  'annexure_rules.panel.records_note': {
    en: 'What you record here is used by these checks only. Nothing is sent anywhere.',
    hi: 'यहाँ दर्ज किया गया केवल इन जाँचों के लिए है। कहीं कुछ नहीं भेजा जाता।',
  },
  'annexure_rules.records.language': { en: 'Language', hi: 'भाषा' },
  'annexure_rules.records.language_en': { en: 'English', hi: 'अंग्रेज़ी' },
  'annexure_rules.records.language_other': { en: 'Another language', hi: 'कोई दूसरी भाषा' },
  'annexure_rules.records.translation': { en: 'Translation attached', hi: 'अनुवाद संलग्न है' },
  'annexure_rules.records.true_copy': { en: 'True copy marked', hi: 'सत्य प्रतिलिपि अंकित है' },
  'annexure_rules.records.pages': { en: 'Pages, such as 12 to 14', hi: 'पृष्ठ, जैसे 12 से 14' },
  // A page range as the box shows it back: the numbers are data, the word between them is the reader's.
  'annexure_rules.records.pages_range': { en: '{from} to {to}', hi: '{from} से {to}' },
  'annexure_rules.records.illegible': { en: 'Illegible or missing pages, such as 3, 5', hi: 'अपठनीय या अनुपलब्ध पृष्ठ, जैसे 3, 5' },
  // The settings screen of one court (annexure_rule_settings.ts), joined here so the stream has one area and every key
  // of it starts with the area's own name, which i18n.test.ts checks.
  ...annexureRuleSettingsWords,
}
