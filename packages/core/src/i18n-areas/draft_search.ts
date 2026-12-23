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
  'draft_search.none': {
    en: 'No draft matches the search and the filters.',
    hi: 'इस खोज और इन छन्नियों से कोई ड्राफ्ट नहीं मिला।',
  },
  // One key for one draft and one for many: the number carries its own agreement. {count} is filled in by the list.
  // translator: check
  'draft_search.unreadable_one': {
    en: '{count} draft on this device could not be read, so it is not listed. It is still stored here. Do not clear this browser\'s data.',
    hi: 'इस डिवाइस पर {count} मसौदा पढ़ा नहीं जा सका, इसलिए वह सूची में नहीं है। वह अब भी यहाँ सहेजा है। इस ब्राउज़र का डेटा साफ़ न करें।',
  },
  // translator: check
  'draft_search.unreadable_many': {
    en: '{count} drafts on this device could not be read, so they are not listed. They are still stored here. Do not clear this browser\'s data.',
    hi: 'इस डिवाइस पर {count} मसौदे पढ़े नहीं जा सके, इसलिए वे सूची में नहीं हैं। वे अब भी यहाँ सहेजे हैं। इस ब्राउज़र का डेटा साफ़ न करें।',
  },
}
