// Interface words added by the final design polish of the Brief (Overview, rail, order and facts, parties).
// Every key holds English and Hindi. The Hindi is a proposal and waits for a check by a practising advocate.
import type { UiCatalogue } from '../signaturesNext'

export const polishEntryWords: UiCatalogue = {
  'polish_entry.overview.add_order': { en: 'Add order and facts', hi: 'आदेश और तथ्य जोड़ें' },
  'polish_entry.overview.add_document': { en: 'Add document and facts', hi: 'दस्तावेज़ और तथ्य जोड़ें' },
  'polish_entry.overview.add_order_reply': { en: 'Add petition and facts', hi: 'याचिका और तथ्य जोड़ें' },
  'polish_entry.overview.facts_waiting': { en: 'Facts drafted · Awaiting review', hi: 'तथ्य तैयार · जाँच बाकी' },
  'polish_entry.overview.review_facts': { en: 'Review Facts', hi: 'तथ्य जाँचें' },
  'polish_entry.status.needed': { en: 'Needed for drafting', hi: 'मसौदे के लिए ज़रूरी' },
  'polish_entry.status.optional': { en: 'Optional', hi: 'वैकल्पिक' },
  'polish_entry.status.questions_required': { en: 'Answer the required questions', hi: 'ज़रूरी प्रश्नों के उत्तर भरें' },
  'polish_entry.step.facts': { en: 'Check facts and dates', hi: 'तथ्य और तारीखें जाँचें' },
  'polish_entry.continue_to': { en: 'Continue to {step}', hi: '{step} पर आगे बढ़ें' },
  'polish_entry.upload_order': { en: 'Upload the order', hi: 'आदेश अपलोड करें' },
  'polish_entry.check_sent': { en: 'Check what will be sent', hi: 'जो भेजा जाएगा उसे जाँचें' },
  'polish_entry.nothing_sent': { en: 'Nothing is sent until you confirm.', hi: 'आपकी पुष्टि से पहले कुछ नहीं भेजा जाता।' },
  'polish_entry.masked': { en: 'masked', hi: 'छिपाया गया' },
  'polish_entry.mask_code': { en: 'Sent as {code}', hi: '{code} के रूप में भेजा जाता है' },
  'polish_entry.order_in_list': { en: 'Place in the list', hi: 'सूची में स्थान' },
  // The confirm step in the party sheet before a party is removed (final polish).
  'polish_entry.remove_party_confirm': { en: 'Remove this party?', hi: 'यह पक्षकार हटाएँ?' },
}
