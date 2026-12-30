// Citation check: the interface words of this area in English and Hindi. Every key starts with "citations.".
// The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const citationsWords: UiCatalogue = {
  // The heading and the one action for the whole list.
  'citations.title': { en: 'Citations', hi: 'हवाले' },
  'citations.check_all': { en: 'Check all', hi: 'सभी जाँचें' },
  'citations.none': {
    en: 'This draft cites no judgment on the authorities list.',
    hi: 'यह मसौदा नज़ीरों की सूची के किसी निर्णय का हवाला नहीं देता।',
  },
  'citations.list_label': { en: 'Citation checks', hi: 'हवालों की जाँचें' },
  // The joining word between two differing field names, with a space on each side. Hindi waits for a native speaker.
  'citations.list_and': { en: ' and ', hi: ' और ' },

  // One citation: what the draft says, and the passage it points to.
  'citations.proposition': { en: 'Proposition', hi: 'प्रतिपाद्य' },
  'citations.passage': { en: 'Passage', hi: 'अंश' },
  'citations.passage_unread': { en: 'This passage could not be read in this session.', hi: 'यह अंश इस सत्र में पढ़ा नहीं जा सका।' },
  'citations.passage_missing': { en: 'Passage not available', hi: 'अंश उपलब्ध नहीं है' },

  // The four checks, one row each.
  'citations.table_caption': { en: 'Checks for this citation', hi: 'इस हवाले की जाँचें' },
  'citations.col_check': { en: 'Check', hi: 'जाँच' },
  'citations.col_result': { en: 'Result', hi: 'नतीजा' },
  'citations.row_identity': { en: 'Identity', hi: 'पहचान' },
  'citations.row_quotation': { en: 'Exact quotation', hi: 'अक्षरशः उद्धरण' },
  'citations.row_support': { en: 'Support for the point', hi: 'प्रतिपाद्य का समर्थन' },
  'citations.row_later': { en: 'Later judicial treatment', hi: 'बाद के निर्णयों का रुख' },
  'citations.later_not_checked': { en: 'Not checked by the app', hi: 'ऐप ने जाँचा नहीं' },

  'citations.identity.found': { en: 'Found', hi: 'मिला' },
  'citations.identity.details_differ': { en: 'Found but details differ', hi: 'मिला पर ब्यौरा अलग है' },
  'citations.identity.not_found': { en: 'Not found', hi: 'नहीं मिला' },
  'citations.identity.lookup_failed': { en: 'Lookup failed', hi: 'खोज विफल रही' },
  'citations.identity.not_checked': { en: 'Not checked yet', hi: 'अभी जाँचा नहीं गया' },

  'citations.quotation.exact': { en: 'Matches', hi: 'मिलता है' },
  'citations.quotation.differs': { en: 'Does not match', hi: 'नहीं मिलता' },
  'citations.quotation.not_checked': { en: 'Not checked (source text unavailable)', hi: 'जाँचा नहीं गया (स्रोत का पाठ उपलब्ध नहीं)' },
  'citations.quotation.not_applicable': { en: 'Not applicable (no quotation)', hi: 'लागू नहीं (कोई उद्धरण नहीं)' },

  'citations.support.supported': { en: 'Supports', hi: 'समर्थन देता है' },
  'citations.support.unsupported': { en: 'Does not support', hi: 'समर्थन नहीं देता' },
  // translator: check
  'citations.support.unclear': { en: 'Partly supports', hi: 'आंशिक समर्थन देता है' },
  'citations.support.not_checked': { en: 'Not checked yet', hi: 'अभी जाँचा नहीं गया' },

  'citations.status.found': { en: 'Found', hi: 'मिला' },
  'citations.status.found_details_differ': { en: 'Found but details differ', hi: 'मिला पर ब्यौरा अलग है' },
  'citations.status.found_passage_unsupported': { en: 'Found, passage does not support', hi: 'मिला, पर अंश समर्थन नहीं देता' },
  // translator: check
  'citations.status.found_passage_unclear': { en: 'Found, passage only partly supports', hi: 'मिला, पर अंश केवल आंशिक समर्थन देता है' },
  'citations.status.not_found': { en: 'Not found', hi: 'नहीं मिला' },
  'citations.status.lookup_failed': { en: 'Lookup failed', hi: 'खोज विफल रही' },
  'citations.status.not_checked': { en: 'Not checked yet', hi: 'अभी जाँचा नहीं गया' },
  'citations.overall': { en: 'Overall: {status}', hi: 'कुल मिलाकर: {status}' },

  // The advocate's confirmation.
  'citations.badge.confirmed': { en: 'Confirmed', hi: 'पुष्ट' },
  'citations.confirmed_note': {
    en: 'You confirmed this proposition against the passage above.',
    hi: 'आपने ऊपर के अंश के सामने इस प्रतिपाद्य की पुष्टि की है।',
  },
  'citations.badge.lapsed': { en: 'Lapsed', hi: 'पुष्टि टूट गई' },
  'citations.lapsed_note': {
    en: 'The text changed since you confirmed. Read the passage again and confirm once more.',
    hi: 'पुष्टि के बाद पाठ बदल गया है। अंश दोबारा पढ़ें और फिर से पुष्टि करें।',
  },

  // Why a check could not be made, each naming the step that clears it.
  'citations.hint.lookup_failed': {
    en: 'The lookup failed, so the app cannot check identity or quotation yet. Recheck the citation.',
    hi: 'खोज विफल रही, इसलिए ऐप अभी पहचान या उद्धरण की जाँच नहीं कर सकता। हवाले की दोबारा जाँच करें।',
  },
  'citations.hint.passage_changed': {
    en: 'The passage in the judgment text changed after it was marked, so the app cannot use it for this citation. Read it again and confirm once more.',
    hi: 'चिह्नित करने के बाद निर्णय के पाठ में यह अंश बदल गया, इसलिए ऐप इस हवाले के लिए उसका इस्तेमाल नहीं कर सकता। इसे दोबारा पढ़ें और फिर से पुष्टि करें।',
  },
  'citations.hint.passage_unread': {
    en: 'This passage could not be read in this session, so it is not shown and the download stays blocked until it is read again. Recheck the citation.',
    hi: 'यह अंश इस सत्र में पढ़ा नहीं जा सका, इसलिए यह नहीं दिख रहा और जब तक इसे दोबारा न पढ़ा जाए, डाउनलोड रुका रहेगा। हवाले की दोबारा जाँच करें।',
  },
  'citations.hint.unlocatable': {
    en: 'The app cannot locate this passage in the fetched text, so it cannot confirm this citation. Recheck the citation, or replace it.',
    hi: 'ऐप लाए गए पाठ में यह अंश नहीं खोज पाता, इसलिए यह हवाले की पुष्टि नहीं कर सकता। हवाले की दोबारा जाँच करें, या उसे बदल दें।',
  },
  'citations.hint.confirm_blocked': {
    en: 'Correct this problem before you can confirm.',
    hi: 'पुष्टि से पहले इस गड़बड़ी को ठीक करें।',
  },

  // The buttons of one citation and the paid check.
  'citations.confirm': { en: 'Confirm', hi: 'पुष्टि करें' },
  'citations.recheck': { en: 'Recheck', hi: 'दोबारा जाँचें' },
  'citations.check_support': { en: 'Check support', hi: 'समर्थन जाँचें' },
  'citations.see_sent': { en: 'See what is sent', hi: 'देखें क्या भेजा जाता है' },
  'citations.support.held_name_one': {
    en: "Part of a party's name is still visible in the claim: {word}. Tick below to send it as typed.",
    hi: 'दावे में किसी पक्ष के नाम का एक हिस्सा अभी दिख रहा है: {word}। उसे वैसे ही भेजने के लिए नीचे निशान लगाएँ।',
  },
  'citations.support.held_name_many': {
    en: "Parts of a party's names are still visible in the claim: {words}. Tick below to send them as typed.",
    hi: 'दावे में किसी पक्ष के नामों के कुछ हिस्से अभी दिख रहे हैं: {words}। उन्हें वैसे ही भेजने के लिए नीचे निशान लगाएँ।',
  },
  'citations.support.skipped_one': {
    en: 'Check all did not send 1 held check because part of a name or a number is still visible in its claim: {citations}. Tick it and press Check support.',
    hi: 'सभी जाँचों ने 1 रुकी हुई जाँच नहीं भेजी क्योंकि उसके दावे में किसी नाम का हिस्सा या कोई नंबर अभी दिख रहा है: {citations}। उस पर निशान लगाकर समर्थन जाँचें दबाएँ।',
  },
  'citations.support.skipped_many': {
    en: 'Check all did not send {count} held checks because part of a name or a number is still visible in their claims: {citations}. Tick each and press Check support.',
    hi: 'सभी जाँचों ने {count} रुकी हुई जाँचें नहीं भेजीं क्योंकि उनके दावों में किसी नाम का हिस्सा या कोई नंबर अभी दिख रहा है: {citations}। हर एक पर निशान लगाकर समर्थन जाँचें दबाएँ।',
  },

  // The gate on the download.
  'citations.gate': { en: 'Download check', hi: 'डाउनलोड की जाँच' },
  'citations.gate_allowed': { en: 'Download allowed', hi: 'डाउनलोड की अनुमति है' },
  // Nothing is cited, so nothing was passed either: the panel must not read like a clearance.
  'citations.gate_nothing': { en: 'No citations to check in the drafted sections', hi: 'तैयार किए गए खंडों में जाँचने के लिए कोई हवाला नहीं' },
  'citations.gate_export_note': {
    en: 'This covers the citations in the drafted sections only. The Check and download stage also checks citations elsewhere in the file and shows the other checks.',
    hi: 'यह केवल तैयार किए गए खंडों के हवालों के बारे में है। जाँच और डाउनलोड चरण फ़ाइल में अन्य जगहों के हवालों की भी जाँच करता है और बाकी जाँचें दिखाता है।',
  },
  'citations.gate_blocked': { en: 'Download blocked', hi: 'डाउनलोड रुका हुआ है' },
  'citations.attention.none': { en: 'No citation needs attention', hi: 'किसी हवाले पर ध्यान देने की ज़रूरत नहीं' },
  'citations.attention.one': { en: '1 citation needs attention', hi: '1 हवाले पर ध्यान देना है' },
  'citations.attention.many': { en: '{count} citations need attention', hi: '{count} हवालों पर ध्यान देना है' },
  'citations.unlisted.none': { en: 'No unlisted citations', hi: 'ऐसा कोई हवाला नहीं जो सूची में न हो' },
  'citations.unlisted.one': {
    en: '1 unlisted citation in the text. Remove it, or cite a marked passage of a listed judgment instead.',
    hi: 'पाठ में 1 ऐसा हवाला है जो सूची में नहीं है। उसे हटाएँ, या सूची में शामिल निर्णय के चिह्नित अंश का हवाला दें।',
  },
  'citations.unlisted.many': {
    en: '{count} unlisted citations in the text. Remove each, or cite a marked passage of a listed judgment instead.',
    hi: 'पाठ में {count} ऐसे हवाले हैं जो सूची में नहीं हैं। इन्हें हटाएँ, या सूची में शामिल निर्णय के चिह्नित अंश का हवाला दें।',
  },
  'citations.gate_allowed_note': {
    en: 'Every citation in the text is on the authorities list and confirmed.',
    hi: 'पाठ में हर हवाला नज़ीरों की सूची में है और पुष्ट है।',
  },
  'citations.gate_allowed_self_note': {
    en: 'Every citation in the text is confirmed or was checked by you. The app did not check the ones you checked yourself.',
    hi: 'पाठ का हर हवाला पुष्ट है या आपने स्वयं जाँचा है। जिन्हें आपने जाँचा, उन्हें ऐप ने नहीं जाँचा।',
  },
  // A citation the advocate confirmed while the app's support check did not pass: a warning, never "passed".
  // translator: check
  'citations.gate_support_unsupported_one': {
    en: "1 citation confirmed by you; the app's check says the passage does not support it",
    hi: '1 हवाले की पुष्टि आपने की है; ऐप की जाँच कहती है कि अंश इसका समर्थन नहीं करता',
  },
  // translator: check
  'citations.gate_support_unsupported_many': {
    en: "{count} citations confirmed by you; the app's check says the passages do not support them",
    hi: '{count} हवालों की पुष्टि आपने की है; ऐप की जाँच कहती है कि अंश उनका समर्थन नहीं करते',
  },
  // translator: check
  'citations.gate_support_unclear_one': {
    en: "1 citation confirmed by you; the app's check says the passage only partly supports it",
    hi: '1 हवाले की पुष्टि आपने की है; ऐप की जाँच कहती है कि अंश इसका केवल आंशिक समर्थन करता है',
  },
  // translator: check
  'citations.gate_support_unclear_many': {
    en: "{count} citations confirmed by you; the app's check says the passages only partly support them",
    hi: '{count} हवालों की पुष्टि आपने की है; ऐप की जाँच कहती है कि अंश उनका केवल आंशिक समर्थन करते हैं',
  },
  // translator: check
  'citations.gate_support_not_checked_one': {
    en: '1 citation confirmed by you; the app could not check whether the passage supports it',
    hi: '1 हवाले की पुष्टि आपने की है; ऐप यह जाँच नहीं सका कि अंश उसका समर्थन करता है या नहीं',
  },
  // translator: check
  'citations.gate_support_not_checked_many': {
    en: '{count} citations confirmed by you; the app could not check whether the passages support them',
    hi: '{count} हवालों की पुष्टि आपने की है; ऐप यह जाँच नहीं सका कि अंश उनका समर्थन करते हैं या नहीं',
  },
  'citations.gate_blocked_note': {
    en: 'Download stays blocked until each citation is confirmed against a passage from the identified judgment.',
    hi: 'जब तक हर हवाले की पुष्टि पहचाने गए निर्णय के किसी अंश के सामने नहीं हो जाती, डाउनलोड रुका रहेगा।',
  },
  // The reasons a support check did not run, as runChecks words them: the panel finds them by their English line.
  'citations.not_checked.judgment_missing': {
    en: 'The judgment could not be found, so support was not checked.',
    hi: 'निर्णय नहीं मिला, इसलिए समर्थन नहीं जाँचा गया।',
  },
  'citations.not_checked.passage_changed': {
    en: 'The passage has changed since it was marked, so support was not checked.',
    hi: 'चिह्नित किए जाने के बाद से अंश बदल गया है, इसलिए समर्थन नहीं जाँचा गया।',
  },
  'citations.not_checked.no_permission': {
    en: 'The service permissions do not allow sending this passage to the model, so support was not checked.',
    hi: 'सेवा की अनुमतियाँ यह अंश मॉडल को भेजने नहीं देतीं, इसलिए समर्थन नहीं जाँचा गया।',
  },
  'citations.not_checked.names_changed': {
    en: 'The names of the matter changed while this check was waiting, so support was not checked. Check support again.',
    hi: 'यह जाँच रुकी हुई थी तभी मामले के नाम बदल गए, इसलिए समर्थन नहीं जाँचा गया। समर्थन फिर से जाँचें।',
  },
  'citations.not_checked.held': {
    en: "Part of a party's name or a number is still visible in the claim or the passage, so support was not checked. Tick the box and check support again.",
    hi: 'दावे या अंश में किसी पक्ष के नाम का हिस्सा या कोई नंबर अभी दिख रहा है, इसलिए समर्थन नहीं जाँचा गया। बॉक्स पर निशान लगाएँ और समर्थन फिर से जाँचें।',
  },
  'citations.not_checked.not_prepared': {
    en: 'The claim could not be prepared to send, so support was not checked.',
    hi: 'दावा भेजने के लिए तैयार नहीं किया जा सका, इसलिए समर्थन नहीं जाँचा गया।',
  },
  'citations.not_checked.register_unread': {
    en: 'The register of this case could not be read, so support was not checked. Try again.',
    hi: 'इस मुकदमे का रजिस्टर पढ़ा नहीं जा सका, इसलिए समर्थन नहीं जाँचा गया। फिर कोशिश करें।',
  },
  'citations.not_checked.cut_off': {
    en: 'The answer was cut off before it was complete, so support was not checked. Check support again.',
    hi: 'जवाब पूरा होने से पहले कट गया, इसलिए समर्थन नहीं जाँचा गया। समर्थन फिर से जाँचें।',
  },
  'citations.not_checked.other_answer': {
    en: 'The answer did not belong to this check, so support was not checked. Check support again.',
    hi: 'जवाब इस जाँच का नहीं था, इसलिए समर्थन नहीं जाँचा गया। समर्थन फिर से जाँचें।',
  },
}
