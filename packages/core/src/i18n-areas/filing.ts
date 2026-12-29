// Filing checklist: the interface words of this area in English and Hindi. Every key starts with "filing.".
// The Hindi text waits for a check by a native speaker. No line holds a count, a fee, a period or a provision: the
// list is a reminder the advocate adjusts, not advice.
import type { UiCatalogue } from '../signaturesNext'

export const filingWords: UiCatalogue = {
  // The panel itself.
  'filing.heading': { en: 'Before filing', hi: 'दायर करने से पहले' },
  // The same heading on a notice, which goes to the other side and to no court.
  'filing.heading_notice': { en: 'Before sending', hi: 'भेजने से पहले' },
  // The tag on a reminder the advocate added in Settings, shown after the built-in points.
  'filing.own_tag': { en: 'Your own check', hi: 'आपकी अपनी जाँच' },
  // The file these ticks belong to, shown where one draft prints two files.
  'filing.for_document': { en: 'Document: {document}', hi: 'दस्तावेज़: {document}' },
  'filing.not_checked': {
    en: 'This list is only a reminder. A lawyer has not checked it yet, so go through each point yourself.',
    hi: 'यह सूची केवल एक स्मरण है। किसी वकील ने इसे अभी जाँचा नहीं है, इसलिए हर बिंदु स्वयं देख लें।',
  },

  // The points of the list, one line each. The key of a point is `filing.item.<id>`.
  'filing.item.signed_by_advocate': { en: 'Signed by the advocate', hi: 'अधिवक्ता के हस्ताक्षर लगे' },
  'filing.item.affidavit_sworn': { en: 'Affidavit sworn', hi: 'शपथपत्र शपथ के साथ बना' },
  'filing.item.copies_for_other_side': { en: 'Copies for the other side', hi: 'दूसरे पक्ष के लिए प्रतियाँ' },
  'filing.item.annexures_paginated': { en: 'Annexures paginated', hi: 'अनुलग्नकों पर पृष्ठ संख्या लगी' },
  'filing.item.court_fee_checked': { en: 'Court fee checked', hi: 'न्यायालय शुल्क जाँचा गया' },
  'filing.item.limitation_checked_by_advocate': {
    en: 'Limitation checked by the advocate',
    hi: 'परिसीमा अधिवक्ता ने जाँची',
  },
  'filing.item.names_checked': { en: 'Names and addresses checked', hi: 'नाम और पते जाँचे गए' },
  'filing.item.page_numbers_checked': { en: 'Page numbers checked', hi: 'पृष्ठ संख्याएँ जाँची गईं' },
  'filing.item.documents_attached': {
    en: 'Documents the draft refers to are attached',
    hi: 'मसौदे में जिन दस्तावेज़ों का उल्लेख है वे संलग्न हैं',
  },
  'filing.item.dispatch_proof_kept': { en: 'Proof of dispatch kept', hi: 'प्रेषण का प्रमाण रखा गया' },
  'filing.item.earlier_pleading_attached': {
    en: 'Copy of the pleading being answered attached',
    hi: 'जिस अभिवचन का उत्तर दिया गया है उसकी प्रति संलग्न है',
  },
  'filing.item.order_copy_attached': {
    en: 'Copy of the order under appeal attached',
    hi: 'जिस आदेश के विरुद्ध अपील है उसकी प्रति संलग्न है',
  },
  'filing.item.pdf_signed_digital_signature': {
    en: "Each PDF signed with the advocate's digital signature (e-filing)",
    hi: 'हर पीडीएफ पर अधिवक्ता के डिजिटल हस्ताक्षर हैं (ई-फाइलिंग)',
  },
  'filing.item.court_fee_paid': {
    en: 'Court fee worked out and paid',
    hi: 'न्यायालय शुल्क निकाल कर भुगतान किया गया',
  },
  'filing.item.ex_parte_rule_3_notice_reasons_checked': {
    en: 'Reasons for not giving notice first checked by the advocate where an ex parte order is sought',
    hi: 'एकपक्षीय आदेश माँगे जाने पर पहले नोटिस न देने के कारण अधिवक्ता ने जाँचे',
  },
}
