// The screen words of the bail application. Every key starts with "doctype.".
// The Hindi keeps the English in brackets, as doctypes.ts does: until a translator confirms it, a Hindi draft prints
// the English title (hindiPrint.ts refuses a bracketed word for print).
import type { UiCatalogue } from '../signaturesNext'

export const bailApplicationWords: UiCatalogue = {
  // The side words of the cause title, the same words the vakalatnama prints.
  // translator: check
  'doctype.side.criminal_application.applicant': { en: 'Applicant', hi: 'आवेदक' },
  // translator: check
  'doctype.side.criminal_application.opposite_party': { en: 'Opposite party', hi: 'प्रत्यर्थी' },
  // translator: check
  'doctype.title.criminal_application': { en: 'Bail application', hi: 'ज़मानत आवेदन (Bail application)' },
  // translator: check
  'doctype.short.criminal_application': { en: 'Bail', hi: 'ज़मानत (Bail)' },
  // A title the document takes when a yes/no answer selects it.
  // translator: check
  'doctype.title_variant.criminal_application.before_arrest.yes': {
    en: 'Application for anticipatory bail',
    hi: 'अग्रिम ज़मानत हेतु आवेदन (Application for anticipatory bail)',
  },
  // translator: check
  'doctype.guidance.criminal_application.filed_under': {
    en: 'Regular bail: section 483 of the BNSS (earlier section 439 of the CrPC). Anticipatory bail: section 482 of the BNSS (earlier section 438).',
    hi: 'नियमित ज़मानत: BNSS की धारा 483 (पूर्व में CrPC की धारा 439)। अग्रिम ज़मानत: BNSS की धारा 482 (पूर्व में धारा 438)। (Regular bail: section 483 of the BNSS (earlier section 439 of the CrPC). Anticipatory bail: section 482 of the BNSS (earlier section 438).)',
  },
  // translator: check
  'doctype.question.criminal_application.before_arrest': {
    en: 'Is this an application for bail before arrest (anticipatory bail)?',
    hi: 'क्या यह गिरफ़्तारी से पहले ज़मानत (अग्रिम ज़मानत) का आवेदन है? (Is this an application for bail before arrest (anticipatory bail)?)',
  },
  // translator: check
  'doctype.question.criminal_application.which_application': {
    en: 'Is this the first, second or a later bail application for this FIR?',
    hi: 'क्या इस FIR के लिए यह पहला, दूसरा या बाद का ज़मानत आवेदन है? (Is this the first, second or a later bail application for this FIR?)',
  },
  // translator: check
  'doctype.question.criminal_application.fir_number_date': {
    en: 'FIR number and date',
    hi: 'FIR संख्या और तिथि (FIR number and date)',
  },
  // translator: check
  'doctype.question.criminal_application.police_station': {
    en: 'Police station, district and State',
    hi: 'थाना, ज़िला और राज्य (Police station, district and State)',
  },
  // translator: check
  'doctype.question.criminal_application.offence_sections': {
    en: 'Sections invoked',
    hi: 'लगाई गई धाराएँ (Sections invoked)',
  },
  // translator: check
  'doctype.question.criminal_application.maximum_punishment': {
    en: 'Maximum punishment prescribed',
    hi: 'निर्धारित अधिकतम दंड (Maximum punishment prescribed)',
  },
  // translator: check
  'doctype.question.criminal_application.arrest_date': {
    en: 'Date of arrest (write Not arrested if there was no arrest)',
    hi: 'गिरफ़्तारी की तिथि (यदि गिरफ़्तारी नहीं हुई तो Not arrested लिखें) (Date of arrest (write Not arrested if there was no arrest))',
  },
  // translator: check
  'doctype.question.criminal_application.custody_period': {
    en: 'Total period of custody undergone',
    hi: 'कुल हिरासत की अवधि (Total period of custody undergone)',
  },
  // translator: check
  'doctype.question.criminal_application.trial_stage': {
    en: 'Stage of proceedings (investigation, chargesheet, cognizance, framing of charges or trial)',
    hi: 'कार्यवाही का चरण (जाँच, आरोप-पत्र, संज्ञान, आरोप तय करना या विचारण) (Stage of proceedings (investigation, chargesheet, cognizance, framing of charges or trial))',
  },
  // translator: check
  'doctype.question.criminal_application.witnesses_cited': {
    en: 'Total number of witnesses cited in the chargesheet',
    hi: 'आरोप-पत्र में उद्धृत कुल गवाहों की संख्या (Total number of witnesses cited in the chargesheet)',
  },
  // translator: check
  'doctype.question.criminal_application.witnesses_examined': {
    en: 'Number of prosecution witnesses examined',
    hi: 'अभियोजन के परीक्षित गवाहों की संख्या (Number of prosecution witnesses examined)',
  },
  // translator: check
  'doctype.question.criminal_application.other_cases': {
    en: 'Other criminal cases: FIR number and police station, sections, and status',
    hi: 'अन्य आपराधिक मामले: FIR संख्या और थाना, धाराएँ, और स्थिति (Other criminal cases: FIR number and police station, sections, and status)',
  },
  // translator: check
  'doctype.guidance.criminal_application.other_cases': {
    en: 'One case on each line. Status: pending, acquitted or convicted. Write None if there are none.',
    hi: 'हर पंक्ति में एक मामला। स्थिति: लंबित, दोषमुक्त या दोषसिद्ध। कोई न हो तो None लिखें। (One case on each line. Status: pending, acquitted or convicted. Write None if there are none.)',
  },
  // translator: check
  'doctype.question.criminal_application.earlier_bail': {
    en: 'Earlier bail applications: court, case number and outcome',
    hi: 'पूर्व ज़मानत आवेदन: न्यायालय, प्रकरण संख्या और परिणाम (Earlier bail applications: court, case number and outcome)',
  },
  // translator: check
  'doctype.guidance.criminal_application.earlier_bail': {
    en: 'One application on each line, in every court. Write None if there are none.',
    hi: 'हर पंक्ति में एक आवेदन, हर न्यायालय का। कोई न हो तो None लिखें। (One application on each line, in every court. Write None if there are none.)',
  },
  // translator: check
  'doctype.question.criminal_application.pending_bail': {
    en: 'Is any other bail application pending for this FIR, in any court?',
    hi: 'क्या इस FIR में किसी भी न्यायालय में कोई अन्य ज़मानत आवेदन लंबित है? (Is any other bail application pending for this FIR, in any court?)',
  },
  // translator: check
  'doctype.guidance.criminal_application.pending_bail': {
    en: 'Give the court and case number, or write None.',
    hi: 'न्यायालय और प्रकरण संख्या दें, या None लिखें। (Give the court and case number, or write None.)',
  },
  // translator: check
  'doctype.question.criminal_application.warrant_issued': {
    en: 'Was any non-bailable warrant issued? Give the details',
    hi: 'क्या कोई अजमानतीय वारंट जारी हुआ था? विवरण दें (Was any non-bailable warrant issued? Give the details)',
  },
  // translator: check
  'doctype.question.criminal_application.proclaimed': {
    en: 'Was the applicant declared a proclaimed offender? Give the details',
    hi: 'क्या आवेदक को उद्घोषित अपराधी घोषित किया गया था? विवरण दें (Was the applicant declared a proclaimed offender? Give the details)',
  },
  // translator: check
  'doctype.question.criminal_application.co_accused_bail': {
    en: 'Has any co-accused been given bail? Give the court, case number and date',
    hi: 'क्या किसी सह-अभियुक्त को ज़मानत दी गई है? न्यायालय, प्रकरण संख्या और तिथि दें (Has any co-accused been given bail? Give the court, case number and date)',
  },
  // translator: check
  'doctype.question.criminal_application.grounds_for_bail': {
    en: 'Why should bail be granted?',
    hi: 'ज़मानत क्यों दी जानी चाहिए? (Why should bail be granted?)',
  },
  // translator: check
  'doctype.question.criminal_application.affidavit_by': {
    en: 'Who swears the affidavit, and how is this person related to the applicant?',
    hi: 'शपथपत्र कौन देता है, और इस व्यक्ति का आवेदक से क्या संबंध है? (Who swears the affidavit, and how is this person related to the applicant?)',
  },
  // translator: check
  'doctype.guidance.criminal_application.affidavit_by': {
    en: 'If the applicant is in custody, the affidavit is sworn by an authorised representative.',
    hi: 'यदि आवेदक हिरासत में है, तो शपथपत्र अधिकृत प्रतिनिधि द्वारा दिया जाता है (If the applicant is in custody, the affidavit is sworn by an authorised representative.)',
  },
  // The frame and the short names an answer to one of these questions takes as a fact in a Hindi draft.
  // translator: check
  'doctype.answer_fact.stated': {
    en: '{name}, as the advocate states: {answer}',
    hi: '{name}, अधिवक्ता के कथनानुसार: {answer}',
  },
  // translator: check
  'doctype.question_short.criminal_application.filed_under': {
    en: 'Filed under', hi: 'किसके अंतर्गत दायर (Filed under)',
  },
  // translator: check
  'doctype.question_short.criminal_application.before_arrest': {
    en: 'Bail before arrest', hi: 'गिरफ़्तारी से पहले ज़मानत (Bail before arrest)',
  },
  // translator: check
  'doctype.question_short.criminal_application.which_application': {
    en: 'This bail application', hi: 'यह ज़मानत आवेदन (This bail application)',
  },
  // translator: check
  'doctype.question_short.criminal_application.fir_number_date': {
    en: 'FIR number and date', hi: 'एफ.आई.आर. संख्या और तिथि (FIR number and date)',
  },
  // translator: check
  'doctype.question_short.criminal_application.police_station': {
    en: 'Police station, district and State', hi: 'थाना, ज़िला और राज्य (Police station, district and State)',
  },
  // translator: check
  'doctype.question_short.criminal_application.offence_sections': {
    en: 'Sections invoked', hi: 'लगाई गई धाराएँ (Sections invoked)',
  },
  // translator: check
  'doctype.question_short.criminal_application.maximum_punishment': {
    en: 'Maximum punishment prescribed', hi: 'निर्धारित अधिकतम दंड (Maximum punishment prescribed)',
  },
  // translator: check
  'doctype.question_short.criminal_application.arrest_date': {
    en: 'Date of arrest', hi: 'गिरफ़्तारी की तिथि (Date of arrest)',
  },
  // translator: check
  'doctype.question_short.criminal_application.custody_period': {
    en: 'Custody undergone', hi: 'हिरासत में बिताई गई कुल अवधि (Custody undergone)',
  },
  // translator: check
  'doctype.question_short.criminal_application.trial_stage': {
    en: 'Stage of proceedings', hi: 'कार्यवाही का चरण (Stage of proceedings)',
  },
  // translator: check
  'doctype.question_short.criminal_application.witnesses_cited': {
    en: 'Witnesses cited in the chargesheet', hi: 'आरोप-पत्र में उद्धृत गवाह (Witnesses cited in the chargesheet)',
  },
  // translator: check
  'doctype.question_short.criminal_application.witnesses_examined': {
    en: 'Prosecution witnesses examined', hi: 'अभियोजन के परीक्षित गवाह (Prosecution witnesses examined)',
  },
  // translator: check
  'doctype.question_short.criminal_application.other_cases': {
    en: 'Other criminal cases', hi: 'अन्य आपराधिक मामले (Other criminal cases)',
  },
  // translator: check
  'doctype.question_short.criminal_application.earlier_bail': {
    en: 'Earlier bail applications', hi: 'पूर्व ज़मानत आवेदन (Earlier bail applications)',
  },
  // translator: check
  'doctype.question_short.criminal_application.pending_bail': {
    en: 'Other bail application pending', hi: 'लंबित अन्य ज़मानत आवेदन (Other bail application pending)',
  },
  // translator: check
  'doctype.question_short.criminal_application.warrant_issued': {
    en: 'Non-bailable warrant', hi: 'अजमानतीय वारंट (Non-bailable warrant)',
  },
  // translator: check
  'doctype.question_short.criminal_application.proclaimed': {
    en: 'Proclaimed offender', hi: 'उद्घोषित अपराधी (Proclaimed offender)',
  },
  // translator: check
  'doctype.question_short.criminal_application.co_accused_bail': {
    en: 'Co-accused granted bail', hi: 'सह-अभियुक्त को ज़मानत (Co-accused granted bail)',
  },
  // translator: check
  'doctype.question_short.criminal_application.grounds_for_bail': {
    en: 'Grounds for bail', hi: 'ज़मानत के आधार (Grounds for bail)',
  },
  // translator: check
  'doctype.question_short.criminal_application.affidavit_by': {
    en: 'Who swears the affidavit', hi: 'शपथपत्र कौन देता है (Who swears the affidavit)',
  },
}
