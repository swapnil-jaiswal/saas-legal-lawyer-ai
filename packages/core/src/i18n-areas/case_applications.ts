// The screen words of the impleadment and stay vacation applications. Every key starts with "doctype.".
// The Hindi keeps the English in brackets, as doctypes.ts does: until a translator confirms it, a Hindi draft prints
// the English title (hindiPrint.ts refuses a bracketed word for print).
import type { UiCatalogue } from '../signaturesNext'

export const caseApplicationWords: UiCatalogue = {
  // translator: check
  'doctype.title.other_party_application': {
    en: 'Application for impleadment',
    hi: 'पक्षकार बनाए जाने हेतु आवेदन (Application for impleadment)',
  },
  // translator: check
  'doctype.title.interim_order_application': {
    en: 'Application to vacate the interim order',
    hi: 'अंतरिम आदेश निरस्त करने हेतु आवेदन (Application to vacate the interim order)',
  },
  // translator: check
  'doctype.short.other_party_application': { en: 'Impleadment', hi: 'पक्षकार बनाना (Impleadment)' },
  // translator: check
  'doctype.short.interim_order_application': { en: 'Vacate order', hi: 'आदेश निरस्त (Vacate order)' },
  // The cause-title label of the person to be added in an impleadment application. Hindi waits for a native speaker.
  // translator: check
  'doctype.side.other_person': { en: 'Person to be added', hi: 'जोड़ा जाने वाला व्यक्ति' },
  // translator: check
  'doctype.side.other_person_plural': { en: 'Persons to be added', hi: 'जोड़े जाने वाले व्यक्ति' },
  // translator: check
  'doctype.date.interim_order_date': { en: 'Date of the interim order', hi: 'अंतरिम आदेश की तिथि (Date of the interim order)' },
  // translator: check
  'doctype.date.copy_given_date': {
    en: 'Date a copy of this application was given to the other side',
    hi: 'इस आवेदन की प्रति दूसरे पक्ष को दिए जाने की तिथि (Date a copy of this application was given to the other side)',
  },
  // translator: check
  'doctype.question.other_party_application.made_by_new_party': {
    en: 'Is the person to be added making this application?',
    hi: 'क्या जोड़े जाने वाले व्यक्ति द्वारा यह आवेदन दिया जा रहा है? (Is the person to be added making this application?)',
  },
  // translator: check
  'doctype.question.other_party_application.added_as': {
    en: 'Is the person to be added as a petitioner or as a respondent?',
    hi: 'जोड़े जाने वाले व्यक्ति को याचिकाकर्ता के रूप में जोड़ना है या प्रतिवादी के रूप में? (Is the person to be added as a petitioner or as a respondent?)',
  },
  // translator: check
  'doctype.question.other_party_application.connection': {
    en: 'How is this person connected with the case?',
    hi: 'इस व्यक्ति का मामले से क्या संबंध है? (How is this person connected with the case?)',
  },
  // translator: check
  'doctype.question.other_party_application.why_needed': {
    en: 'Why can the case not be decided fully without this person?',
    hi: 'इस व्यक्ति के बिना मामले का पूर्ण निर्णय क्यों नहीं हो सकता? (Why can the case not be decided fully without this person?)',
  },
  // translator: check
  'doctype.question.interim_order_application.interim_order': {
    en: 'What does the interim order say?',
    hi: 'अंतरिम आदेश में क्या कहा गया है? (What does the interim order say?)',
  },
  // translator: check
  'doctype.question.interim_order_application.copies_received': {
    en: 'Were copies of the petition and its papers given to you before the order?',
    hi: 'क्या आदेश से पहले याचिका और उसके कागज़ातों की प्रतियाँ आपको दी गई थीं? (Were copies of the petition and its papers given to you before the order?)',
  },
  // translator: check
  'doctype.question.interim_order_application.heard_before_order': {
    en: 'Were you heard before the order was made?',
    hi: 'क्या आदेश पारित होने से पहले आपकी सुनवाई हुई थी? (Were you heard before the order was made?)',
  },
  // translator: check
  'doctype.question.interim_order_application.grounds_to_vacate': {
    en: 'Why should the order be vacated or changed?',
    hi: 'आदेश किस आधार पर निरस्त या परिवर्तित किया जाना चाहिए? (Why should the order be vacated or changed?)',
  },
  // translator: check
  'doctype.question.interim_order_application.urgency': {
    en: 'What harm does the order cause while it stands?',
    hi: 'आदेश लागू रहते हुए इससे क्या हानि हो रही है? (What harm does the order cause while it stands?)',
  },
  // The date label as the paper prints it, without the screen's English gloss.
  // translator: check
  'doctype.date_print.interim_order_date': {
    en: 'Date of the interim order',
    hi: 'अंतरिम आदेश की तिथि',
  },
}
