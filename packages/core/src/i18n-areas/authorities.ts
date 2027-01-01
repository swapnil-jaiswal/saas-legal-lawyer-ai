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
  'authorities.search.empty_query': { en: 'Type words to search.', hi: 'खोजने के लिए शब्द लिखें।' },
  'authorities.search.searching': { en: 'Searching…', hi: 'खोज हो रही है…' },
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
  'authorities.link.added': { en: 'Authority added.', hi: 'नज़ीर जोड़ दी गई।' },
  'authorities.link.duplicate': { en: 'This judgment is already on the list.', hi: 'यह निर्णय पहले से सूची में है।' },
  'authorities.link.failed': { en: 'The link could not be read. Try again.', hi: 'लिंक पढ़ा नहीं जा सका। दोबारा कोशिश करें।' },

  // The list of the matter's authorities.
  'authorities.title': { en: 'Authorities', hi: 'नज़ीरें' },
  'authorities.empty': { en: 'No authorities yet.', hi: 'अभी कोई नज़ीर नहीं है।' },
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
  'authorities.passage_marked': { en: 'Passage marked', hi: 'अंश चिह्नित है' }, // translator: check
  // Judgments in the petition: only marked passages are used, and a passage marked after the Grounds is not in yet.
  'authorities.passage_offer': {
    en: 'Only passages you mark are used. Select the words, then press Mark passage.',
    hi: 'केवल आपके चिह्नित अंश ही उपयोग होते हैं। शब्द चुनें, फिर "अंश चिह्नित करें" दबाएँ।',
  },
  'authorities.petition.marked_not_in_petition': {
    en: 'Marked, but not yet in your petition.',
    hi: 'चिह्नित है, पर अभी आपकी याचिका में नहीं।',
  },
  'authorities.petition.revise_grounds': {
    en: 'Revise Grounds using this passage',
    hi: 'इस अंश का उपयोग करके आधार फिर से तैयार करें',
  },
  'authorities.petition.revise_instruction': {
    en: 'Use the marked passage from {title}.',
    hi: '{title} के चिह्नित अंश का उपयोग करें।',
  },
  'authorities.petition.revise_instruction_passage': {
    en: 'Use the marked passage from {title}: “{passage}”',
    hi: '{title} के चिह्नित अंश का उपयोग करें: “{passage}”',
  },
  'authorities.offer.heading': { en: 'Judgments before the Grounds', hi: 'आधार से पहले निर्णय' },
  'authorities.offer.add': {
    en: 'Next: add the judgments you rely on, then draft the Grounds.',
    hi: 'आगे: जिन निर्णयों पर आप भरोसा करते हैं उन्हें जोड़ें, फिर आधार तैयार करें।',
  },
  'authorities.offer.mark_one': {
    en: 'Next: mark the passage you rely on in 1 judgment, then draft the Grounds.',
    hi: 'आगे: 1 निर्णय में जिस अंश पर आप भरोसा करते हैं उसे चिह्नित करें, फिर आधार तैयार करें।',
  },
  'authorities.offer.mark_many': {
    en: 'Next: mark the passage you rely on in {n} judgments, then draft the Grounds.',
    hi: 'आगे: {n} निर्णयों में जिस अंश पर आप भरोसा करते हैं उसे चिह्नित करें, फिर आधार तैयार करें।',
  },
  'authorities.offer.go': { en: 'Go to Authorities', hi: 'नज़ीरें पर जाएँ' },
  'authorities.offer.without': { en: 'Draft without judgments', hi: 'निर्णयों के बिना तैयार करें' },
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

  // Q5 manual confirmation for a judgment that is not on Indian Kanoon.
  'authorities.manual.open': { en: 'Confirm a judgment manually', hi: 'निर्णय की स्वयं पुष्टि करें' },
  'authorities.manual.heading': {
    en: 'Confirm a judgment that is not on Indian Kanoon',
    hi: 'उस निर्णय की पुष्टि करें जो इंडियन कानून पर नहीं है',
  },
  'authorities.manual.citation': { en: 'Citation', hi: 'हवाला' },
  'authorities.manual.passage': { en: 'Supporting passage', hi: 'समर्थक अंश' },
  'authorities.manual.passage_hint': {
    en: 'Paste the passage from the judgment. At most 4000 characters. It stays in this browser and is not sent to the server.',
    hi: 'निर्णय से अंश चिपकाएँ। अधिकतम 4000 अक्षर। यह इसी ब्राउज़र में रहता है और सर्वर को नहीं भेजा जाता।',
  },
  'authorities.manual.passage_count': { en: '{count} of 4000 characters', hi: '4000 में से {count} अक्षर' },
  'authorities.manual.paragraph': { en: 'Paragraph number', hi: 'अनुच्छेद संख्या' },
  'authorities.manual.source': { en: 'Source link (https)', hi: 'स्रोत लिंक (एचटीटीपीएस)' },
  'authorities.manual.source_hint': {
    en: 'An https link to the page where you read the passage, for example an SCC Online or LiveLaw page.',
    hi: 'जिस पृष्ठ पर आपने अंश पढ़ा उसका एचटीटीपीएस लिंक, जैसे किसी विधि रिपोर्ट या वेबसाइट का पृष्ठ।',
  },
  'authorities.manual.affirm': {
    en: "I have read this passage in the judgment and it states the point as the court's own view",
    hi: 'मैंने यह अंश निर्णय में पढ़ा है और यह बात न्यायालय के अपने मत के रूप में कहता है',
  },
  'authorities.manual.save': { en: 'Save confirmation', hi: 'पुष्टि सहेजें' },
  'authorities.manual.cancel': { en: 'Cancel', hi: 'रद्द करें' },
  'authorities.manual.problem.citation': { en: 'Write the citation.', hi: 'हवाला लिखें।' },
  'authorities.manual.problem.passage': { en: 'Paste the supporting passage.', hi: 'समर्थक अंश चिपकाएँ।' },
  'authorities.manual.problem.passage_too_long': {
    en: 'The passage may be at most 4000 characters.',
    hi: 'अंश अधिकतम 4000 अक्षरों का हो सकता है।',
  },
  'authorities.manual.problem.paragraph': { en: 'Write the paragraph number.', hi: 'अनुच्छेद संख्या लिखें।' },
  'authorities.manual.problem.source_url': { en: 'Enter an https source link.', hi: 'एचटीटीपीएस स्रोत लिंक डालें।' },
  'authorities.manual.problem.not_affirmed': {
    en: 'Tick the box to say what you are confirming.',
    hi: 'आप क्या पुष्टि कर रहे हैं, यह बताने के लिए बॉक्स पर निशान लगाएँ।',
  },
  'authorities.manual.problem.ik_listed': {
    en: 'This judgment is already on your Indian Kanoon list. Use that entry instead.',
    hi: 'यह निर्णय आपकी इंडियन कानून सूची में पहले से है। उसी प्रविष्टि का उपयोग करें।',
  },
  'authorities.manual.problem.failed': {
    en: 'The confirmation could not be saved. Try again.',
    hi: 'पुष्टि सहेजी नहीं जा सकी। फिर से कोशिश करें।',
  },
  'authorities.manual.badge_confirmed': { en: 'Confirmed by advocate', hi: 'वकील द्वारा पुष्ट' },
  'authorities.manual.not_app_checked': {
    en: 'The advocate confirmed this judgment. The app did not check it.',
    hi: 'वकील ने इस निर्णय की पुष्टि की। ऐप ने इसे नहीं जाँचा।',
  },
  'authorities.manual.paragraph_line': { en: 'Paragraph {paragraph}', hi: 'अनुच्छेद {paragraph}' },
  'authorities.manual.source_open': { en: 'Open source', hi: 'स्रोत खोलें' },
}
