// Interface words added by the final design polish of the Brief (Overview, rail, order and facts, parties).
// Every key holds English and Hindi. The Hindi is a proposal and waits for a check by a practising advocate.
import type { UiCatalogue } from '../signaturesNext'

export const polishEntryWords: UiCatalogue = {
  // translator: check
  'polish_entry.overview.add_order': { en: 'Add order and facts', hi: 'आदेश और तथ्य जोड़ें' },
  // translator: check
  'polish_entry.overview.add_document': { en: 'Add document and facts', hi: 'दस्तावेज़ और तथ्य जोड़ें' },
  // translator: check
  'polish_entry.overview.add_order_reply': { en: 'Add petition and facts', hi: 'याचिका और तथ्य जोड़ें' },
  // translator: check
  'polish_entry.overview.facts_waiting': { en: 'Facts drafted · Awaiting review', hi: 'तथ्य तैयार · जाँच बाकी' },
  // translator: check
  'polish_entry.overview.review_facts': { en: 'Review Facts', hi: 'तथ्य जाँचें' },
  // translator: check
  'polish_entry.status.needed': { en: 'Needed for drafting', hi: 'मसौदे के लिए ज़रूरी' },
  // translator: check
  'polish_entry.status.optional': { en: 'Optional', hi: 'वैकल्पिक' },
  // Questions about the case is not called Optional: an answer here (delay, another remedy) can defeat a writ, so it
  // must be checked before filing even though a draft can be written without it.
  // translator: check
  'polish_entry.status.check_before_filing': {
    en: 'Not needed to draft; check before filing',
    hi: 'मसौदे के लिए ज़रूरी नहीं; दायर करने से पहले जाँचें',
  },
  // The Court and counsel step's heading word: the Word file prints the court and counsel, a draft without it can
  // still be written.
  // translator: check
  'polish_entry.status.word_file': { en: 'Needed for the Word file', hi: 'Word फ़ाइल के लिए ज़रूरी' },
  // translator: check
  'polish_entry.status.questions_required': { en: 'Answer the required questions', hi: 'ज़रूरी प्रश्नों के उत्तर भरें' },
  // translator: check
  'polish_entry.step.facts': { en: 'Check facts and dates', hi: 'तथ्य और तारीखें जाँचें' },
  // translator: check
  'polish_entry.continue_to': { en: 'Continue to {step}', hi: '{step} पर आगे बढ़ें' },
  // translator: check
  'polish_entry.upload_order': { en: 'Upload the order', hi: 'आदेश अपलोड करें' },
  // translator: check
  'polish_entry.check_sent': { en: 'Check what will be sent', hi: 'जो भेजा जाएगा उसे जाँचें' },
  // translator: check
  'polish_entry.nothing_sent': { en: 'Nothing is sent until you confirm.', hi: 'आपकी पुष्टि से पहले कुछ नहीं भेजा जाता।' },
  // translator: check
  'polish_entry.masked': { en: 'masked', hi: 'छिपाया गया' },
  'polish_entry.mask_code': { en: 'Sent as {code}', hi: '{code} के रूप में भेजा जाता है' },
  'polish_entry.order_in_list': { en: 'Place in the list', hi: 'सूची में स्थान' },
  // The confirm step in the party sheet before a party is removed (final polish).
  'polish_entry.remove_party_confirm': { en: 'Remove this party?', hi: 'यह पक्षकार हटाएँ?' },
}
