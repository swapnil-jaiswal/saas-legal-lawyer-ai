// The search field and the filters of the drafts list (piece N6). Every key starts with "draft_search.". The words are
// plain: no dashes, " and" rather than ", and".
import type { UiCatalogue } from '../signaturesNext'

export const draftSearchWords: UiCatalogue = {
  'draft_search.label': { en: 'Search', hi: 'खोज' },
  'draft_search.hint': {
    en: 'Title, party names, case number, court, type of document or a diary note. Numbers may be typed in either script.',
    hi: 'शीर्षक, पक्षकारों के नाम, वाद संख्या, न्यायालय, दस्तावेज़ का प्रकार या डायरी की टिप्पणी। अंक किसी भी लिपि में लिखे जा सकते हैं।',
  },
  'draft_search.placeholder': { en: 'Type one or more words', hi: 'एक या अधिक शब्द लिखें' },
  // Not the words of the document type picker (doctype.label): the two controls stand on one screen, so a screen
  // reader must be able to tell them apart.
  'draft_search.type': { en: 'What kind of document', hi: 'किस प्रकार का दस्तावेज़' },
  'draft_search.any': { en: 'Any', hi: 'कोई भी' },
  // Not the words of a list row's own "Next date" field, which stands beside these filters.
  'draft_search.next_date': { en: 'When is the next date', hi: 'अगली तारीख कब है' },
  'draft_search.next.week': { en: 'This week', hi: 'इस सप्ताह' },
  'draft_search.next.month': { en: 'This month', hi: 'इस महीने' },
  'draft_search.next.past': { en: 'Past', hi: 'बीत चुकी' },
  'draft_search.next.none': { en: 'No next date', hi: 'अगली तारीख नहीं' },
  'draft_search.state': { en: 'Finished or not', hi: 'पूरा हुआ या नहीं' },
  'draft_search.state.open': { en: 'Not finished', hi: 'पूरा नहीं हुआ' },
  'draft_search.state.finished': { en: 'Finished', hi: 'पूरा हुआ' },
  'draft_search.clear': { en: 'Clear search and filters', hi: 'खोज और छन्नी हटाएँ' },
  'draft_search.count': { en: '{shown} of {total} drafts', hi: '{total} में से {shown} ड्राफ्ट' },
  // One draft in all: the English noun is singular, the Hindi word does not change.
  'draft_search.count_one': { en: '{shown} of {total} draft', hi: '{total} में से {shown} ड्राफ्ट' },
  'draft_search.none': {
    en: 'No draft matches the search and the filters.',
    hi: 'इस खोज और इन छन्नियों से कोई ड्राफ्ट नहीं मिला।',
  },
  // translator: check
  'draft_search.damaged_intro': {
    en: 'These drafts on this device are damaged and can\'t be opened. Their words are still stored here. Save each one as a file. Do not clear this browser\'s data.',
    hi: 'इस डिवाइस पर ये मसौदे खराब हो गए हैं और खुल नहीं सकते। इनके शब्द अब भी यहाँ सहेजे हैं। हर एक को फ़ाइल के रूप में सहेजें। इस ब्राउज़र का डेटा साफ़ न करें।',
  },
  // translator: check
  'draft_search.damaged_untitled': {
    en: 'Draft without a title',
    hi: 'बिना शीर्षक का मसौदा',
  },
  // translator: check
  'draft_search.damaged_save': {
    en: 'Save its words as a file',
    hi: 'इसके शब्द फ़ाइल में सहेजें',
  },
  // translator: check
  'draft_search.damaged_kept': {
    en: 'I have the file: stop showing this',
    hi: 'फ़ाइल मेरे पास है: इसे दिखाना बंद करें',
  },
  // translator: check
  'draft_search.damaged_save_failed': {
    en: 'The file could not be saved. Try again.',
    hi: 'फ़ाइल सहेजी नहीं जा सकी। फिर कोशिश करें।',
  },
  // translator: check
  'draft_search.damaged_keep_failed': {
    en: 'This could not be changed. Try again.',
    hi: 'यह बदला नहीं जा सका। फिर कोशिश करें।',
  },
  // translator: check
  'draft_search.damaged_unknown': {
    en: 'Arzi couldn\'t check for damaged drafts on this device.',
    hi: 'Arzi इस डिवाइस पर खराब मसौदों की जाँच नहीं कर सका।',
  },
}
