// Authorities and the judgment viewer: the interface words of this area in English and Hindi. Every key starts with "authorities.".
// The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const authoritiesWords: UiCatalogue = {
  // The search of the Indian Kanoon service. Its name is written in Devanagari here so nothing in the Hindi screen stays in Latin letters.
  'authorities.search.heading': { en: 'Search Indian Kanoon', hi: 'इंडियन कानून में खोजें' },
  'authorities.search.placeholder': { en: 'Case name, section or words', hi: 'मुकदमे का नाम, धारा या शब्द' },
  'authorities.search.submit': { en: 'Search', hi: 'खोजें' },
  'authorities.search.results': { en: 'Search results', hi: 'खोज के परिणाम' },
  'authorities.search.no_results': { en: 'No results on this page.', hi: 'इस पेज पर कोई परिणाम नहीं है।' },
  'authorities.search.no_results_first': {
    en: 'No judgment was found. Try fewer or other words.',
    hi: 'कोई निर्णय नहीं मिला। कम या दूसरे शब्द आज़माएँ।',
  },
  'authorities.search.next_page': { en: 'Next page', hi: 'अगला पेज' },
  'authorities.search.add': { en: 'Add', hi: 'जोड़ें' },
  'authorities.search.model_blocked': { en: 'Text may not be sent to the model', hi: 'पाठ मॉडल को नहीं भेजा जा सकता' },
  'authorities.search.not_cached': { en: 'Results are not kept after this session', hi: 'इस सत्र के बाद परिणाम नहीं रखे जाते' },
  'authorities.search.remove_names': { en: 'Remove party names from the search', hi: 'खोज से पक्षकारों के नाम हटाएँ' },
  'authorities.search.failed': { en: 'The search could not run. Try again.', hi: 'खोज नहीं चल सकी। दोबारा कोशिश करें।' },
  'authorities.search.held_name_one': {
    en: "Part of a party's name is still visible in the search: {word}. Tick below to search with it as typed.",
    hi: 'खोज में किसी पक्ष के नाम का एक हिस्सा अभी दिख रहा है: {word}। उसे वैसे ही लेकर खोजने के लिए नीचे निशान लगाएँ।',
  },
  'authorities.search.held_name_many': {
    en: "Parts of a party's names are still visible in the search: {words}. Tick below to search with them as typed.",
    hi: 'खोज में किसी पक्ष के नामों के कुछ हिस्से अभी दिख रहे हैं: {words}। उन्हें वैसे ही लेकर खोजने के लिए नीचे निशान लगाएँ।',
  },

  // Adding one authority by its address.
  'authorities.link.heading': { en: 'Add from a link', hi: 'लिंक से जोड़ें' },
  'authorities.link.label': { en: 'Indian Kanoon link', hi: 'इंडियन कानून लिंक' },
  'authorities.link.submit': { en: 'Add link', hi: 'लिंक जोड़ें' },
  'authorities.link.empty': { en: 'Paste an Indian Kanoon link first.', hi: 'पहले इंडियन कानून लिंक चिपकाएँ।' },
  'authorities.link.added': { en: 'Authority added.', hi: 'प्राधिकार जोड़ दिया गया।' },
  'authorities.link.duplicate': { en: 'This judgment is already on the list.', hi: 'यह निर्णय पहले से सूची में है।' },
  'authorities.link.failed': { en: 'The link could not be read. Try again.', hi: 'लिंक पढ़ा नहीं जा सका। दोबारा कोशिश करें।' },

  // The list of the matter's authorities.
  'authorities.title': { en: 'Authorities', hi: 'प्राधिकार' },
  'authorities.empty': { en: 'No authorities yet.', hi: 'अभी कोई प्राधिकार नहीं है।' },
  'authorities.open': { en: 'Open', hi: 'खोलें' },
  'authorities.remove': { en: 'Remove', hi: 'हटाएँ' },
  'authorities.retry': { en: 'Retry', hi: 'दोबारा कोशिश करें' },

  // Where one authority stands: the identity badge beside it.
  'authorities.identity.pending': { en: 'Checking', hi: 'जाँच हो रही है' },
  'authorities.identity.found': { en: 'Found', hi: 'मिल गया' },
  'authorities.identity.details_differ': { en: 'Details differ', hi: 'विवरण मेल नहीं खाते' },
  'authorities.identity.not_found': { en: 'Not found', hi: 'नहीं मिला' },
  'authorities.identity.lookup_failed': { en: 'Lookup failed', hi: 'जाँच विफल रही' },
  'authorities.identity.not_checked': { en: 'Not checked yet', hi: 'अभी जाँचा नहीं गया' },

  // The judgment viewer. The judgment, its title, its citation and the attribution are data and are never translated.
  'authorities.viewer.text': { en: 'Judgment text', hi: 'निर्णय का पाठ' },
  'authorities.viewer.loading': { en: 'Loading judgment', hi: 'निर्णय लोड हो रहा है' },
  'authorities.viewer.lookup_failed': { en: 'Lookup failed', hi: 'जाँच विफल रही' },
  'authorities.viewer.not_found': { en: 'Not found', hi: 'नहीं मिला' },
  'authorities.viewer.not_permitted': {
    en: 'The terms do not permit showing this text',
    hi: 'शर्तें यह पाठ दिखाने की अनुमति नहीं देतीं',
  },
  'authorities.viewer.retry': { en: 'Retry', hi: 'दोबारा कोशिश करें' },
  'authorities.viewer.mark': { en: 'Mark passage', hi: 'अंश चिह्नित करें' },
  'authorities.viewer.mark_hint': {
    en: 'Select a passage in the judgment text, then choose {action}. The text can take the focus: Tab to it and use the arrow keys with Shift to select a passage, then {action}.',
    hi: 'निर्णय के पाठ में कोई अंश चुनें, फिर {action}। पाठ पर फ़ोकस जा सकता है: टैब दबाकर उस पर जाएँ, फिर शिफ़्ट के साथ तीर कुंजियाँ दबाकर अंश चुनें और {action}।',
  },
  'authorities.viewer.marked': { en: 'Marked passages', hi: 'चिह्नित अंश' },
  'authorities.viewer.remove': { en: 'Remove passage', hi: 'अंश हटाएँ' },
  // The limit is a number, so one and many have their own sentence.
  'authorities.viewer.limit.one': {
    en: 'The limit of {max} marked passage is reached.',
    hi: '{max} चिह्नित अंश की सीमा पूरी हो गई है।',
  },
  'authorities.viewer.limit.many': {
    en: 'The limit of {max} marked passages is reached.',
    hi: '{max} चिह्नित अंशों की सीमा पूरी हो गई है।',
  },
  'authorities.viewer.not_found_hint': {
    en: 'Check the citation or add the judgment by link.',
    hi: 'हवाला जाँचें या निर्णय को लिंक से जोड़ें।',
  },
  'authorities.viewer.permitted_hint': {
    en: 'Only the citation and the details above are shown.',
    hi: 'केवल ऊपर दिया हवाला और विवरण दिखाए गए हैं।',
  },
}
