// Sections and the send preview: the interface words of this area in English and Hindi. Every key starts with "sections.".
// The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const sectionsWords: UiCatalogue = {
  // The document tabs. The workspace may send its own labels, which are data and are never translated.
  'sections.doc.petition': { en: 'Petition', hi: 'याचिका' },
  'sections.doc.stay': { en: 'Stay application', hi: 'स्थगन आवेदन' },
  'sections.documents_label': { en: 'Document', hi: 'दस्तावेज़' },

  // The toolbar and an empty document.
  'sections.check_contradictions': { en: 'Check for contradictions', hi: 'अंतर्विरोध जाँचें' },
  'sections.no_sections': { en: 'No sections in this document', hi: 'इस दस्तावेज़ में कोई खंड नहीं है' },

  // One section card. A section is a खंड, a draft of one is a मसौदा, and a revision is a संस्करण.
  'sections.no_draft': { en: 'No draft yet', hi: 'अभी कोई मसौदा नहीं' },
  'sections.stale': { en: 'Stale', hi: 'पुराना' },
  'sections.generate': { en: 'Generate', hi: 'तैयार करें' },
  'sections.revision': { en: 'Revision', hi: 'संस्करण' },
  // The number is the record's own and is written as it is.
  'sections.revision_number': { en: 'Revision {rev}', hi: 'संस्करण {rev}' },
  'sections.revision_instruction': { en: 'Revision instruction', hi: 'संस्करण के लिए निर्देश' },
  'sections.revise': { en: 'Revise', hi: 'संशोधित करें' },
  'sections.approve': { en: 'Approve', hi: 'स्वीकृत करें' },
  'sections.approved': { en: 'Approved', hi: 'स्वीकृत' },

  // The basis of a paragraph on oath. The stored values never change with the language.
  'sections.basis': { en: 'Basis', hi: 'आधार' },
  'sections.basis_not_set': { en: 'Not set', hi: 'तय नहीं' },
  'sections.basis.personal_knowledge': { en: 'Personal knowledge', hi: 'निजी जानकारी' },
  'sections.basis.records': { en: 'Records', hi: 'अभिलेख' },
  'sections.basis.legal_advice': { en: 'Legal advice', hi: 'कानूनी सलाह' },
  'sections.basis_choose': { en: 'Choose a basis', hi: 'आधार चुनें' },
  'sections.basis_set_all': { en: 'Set every paragraph that has no basis to', hi: 'जिन पैराग्राफ़ों का आधार तय नहीं है, उन सबका आधार रखें' },
  'sections.facts_basis_hint': {
    en: 'The verification is sworn on these paragraphs. Choose a basis for each before you generate it.',
    hi: 'सत्यापन की शपथ इन्हीं पैराग्राफ़ों पर ली जाती है। उसे तैयार करने से पहले हर पैराग्राफ़ का आधार चुनें।',
  },

  // The send preview. The masked body, the reason a send waits and the omitted passages come from elsewhere.
  'sections.preview.heading': { en: 'What will be sent', hi: 'क्या भेजा जाएगा' },
  'sections.preview.masked_note': {
    en: 'Party names are masked. Nothing is sent until you press Confirm and send.',
    hi: 'पक्षकारों के नाम छिपे हुए हैं। जब तक आप पुष्टि करके भेजें न दबाएँ, कुछ नहीं भेजा जाता।',
  },
  'sections.preview.out_of_date': {
    en: 'The matter changed after this preview was made. Make the preview again before sending.',
    hi: 'यह पूर्वावलोकन बनने के बाद मामला बदल गया। भेजने से पहले पूर्वावलोकन फिर से बनाएँ।',
  },
  'sections.preview.body': { en: 'Body to be sent', hi: 'भेजा जाने वाला पाठ' },
  'sections.preview.confirm': { en: 'Confirm and send', hi: 'पुष्टि करके भेजें' },
  'sections.preview.make_again': { en: 'Make the preview again', hi: 'पूर्वावलोकन फिर बनाएँ' },
  'sections.cancel': { en: 'Cancel', hi: 'रद्द करें' },
}
