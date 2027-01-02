// A bail application in the High Court: regular or before arrest, with its answers laid out as a table of particulars.
// Data only: the provisions are named in guidance the advocate reads, and no period, stage or punishment is worked out.
// A trial paper: offered for a new draft only where the switch for trial papers is on.
import type { DocAnswersTable, DocQuestion, DocTypeDefinition } from '../doctype'

// The same three sections, numbering and closing parts as the other two applications.
const SECTIONS = [
  { key: 'application', title: 'Application', source: 'model', sworn: false, required: true, requiresFacts: true,
    contextFrom: [], blocksWhenEmpty: true },
  { key: 'application_prayer', title: 'Prayer', source: 'model', sworn: false, required: true, requiresFacts: true,
    contextFrom: ['application'], blocksWhenEmpty: true },
  { key: 'application_affidavit', title: 'Affidavit in support', source: 'model', sworn: true, required: true,
    requiresFacts: true, contextFrom: ['application', 'application_prayer'], blocksWhenEmpty: true },
] as const
const NUMBERING = {
  application: { group: 'application', style: 'arabic' },
  application_prayer: { group: 'application_prayer', style: 'arabic' },
  application_affidavit: { group: 'application_affidavit', style: 'arabic' },
}
const LAYOUT = [
  { kind: 'part', part: 'cause_title', sectionId: null },
  { kind: 'answers_table' },
  { kind: 'model', section: 'application' },
  { kind: 'model', section: 'application_prayer' },
  { kind: 'model', section: 'application_affidavit' },
  { kind: 'part', part: 'verification_block', sectionId: null, closes: 'application_affidavit' },
  { kind: 'part', part: 'advocate_block', sectionId: null },
] as const

const FILED_UNDER: DocQuestion = { key: 'filed_under', label: 'Filed under (section, order or rule, and the Act)', interviewKey: null, required: true,
  guidance: 'Regular bail: section 483 of the BNSS (earlier section 439 of the CrPC). Anticipatory bail: section 482 of the BNSS (earlier section 438).' }

const BAIL_QUESTIONS: readonly DocQuestion[] = [FILED_UNDER,
  { key: 'before_arrest', label: 'Is this an application for bail before arrest (anticipatory bail)?', interviewKey: null, kind: 'yes_no' },
  { key: 'which_application', label: 'Is this the first, second or a later bail application for this FIR?', interviewKey: null, required: true },
  { key: 'fir_number_date', label: 'FIR number and date', interviewKey: null, required: true },
  { key: 'police_station', label: 'Police station, district and State', interviewKey: null, required: true },
  { key: 'offence_sections', label: 'Sections invoked', interviewKey: null, required: true },
  { key: 'maximum_punishment', label: 'Maximum punishment prescribed', interviewKey: null },
  { key: 'arrest_date', label: 'Date of arrest (write Not arrested if there was no arrest)', interviewKey: null },
  { key: 'custody_period', label: 'Total period of custody undergone', interviewKey: null },
  { key: 'trial_stage', label: 'Stage of proceedings (investigation, chargesheet, cognizance, framing of charges or trial)', interviewKey: null },
  { key: 'witnesses_cited', label: 'Total number of witnesses cited in the chargesheet', interviewKey: null },
  { key: 'witnesses_examined', label: 'Number of prosecution witnesses examined', interviewKey: null },
  { key: 'other_cases', label: 'Other criminal cases: FIR number and police station, sections, and status', interviewKey: null,
    required: true, guidance: 'One case on each line. Status: pending, acquitted or convicted. Write None if there are none.' },
  { key: 'earlier_bail', label: 'Earlier bail applications: court, case number and outcome', interviewKey: null, required: true,
    guidance: 'One application on each line, in every court. Write None if there are none.' },
  { key: 'pending_bail', label: 'Is any other bail application pending for this FIR, in any court?', interviewKey: null, required: true,
    guidance: 'Give the court and case number, or write None.' },
  { key: 'warrant_issued', label: 'Was any non-bailable warrant issued? Give the details', interviewKey: null },
  { key: 'proclaimed', label: 'Was the applicant declared a proclaimed offender? Give the details', interviewKey: null },
  { key: 'co_accused_bail', label: 'Has any co-accused been given bail? Give the court, case number and date', interviewKey: null },
  { key: 'grounds_for_bail', label: 'Why should bail be granted?', interviewKey: null },
  { key: 'affidavit_by', label: 'Who swears the affidavit, and how is this person related to the applicant?', interviewKey: null,
    required: true, requiredInNewDraftsOnly: true,
    guidance: 'If the applicant is in custody, the affidavit is sworn by an authorised representative.' },
  { key: 'special_act', label: 'Is a special Act invoked? Name the Act, the provision and the bail condition it places',
    interviewKey: null, askedInNewDraftsOnly: true,
    guidance: 'Special Acts with stricter bail conditions: NDPS Act 1985 s.37; UAPA 1967 s.43D(5); PMLA 2002 s.45(1); SC/ST (Prevention of Atrocities) Act 1989 ss.14A, 15A and 18.' },
  { key: 'notice_served', label: 'Notice to the Public Prosecutor, informant or victim: date and how served',
    interviewKey: null, askedInNewDraftsOnly: true,
    guidance: 'BNSS 2023 s.483(1) and (2); SC/ST Act s.15A(3) and (5).' },
]

// The headings the Supreme Court recommended for the disclosure in every bail application in February 2026,
// with what it asks about other bail applications. A court may use its own form.
export const BAIL_TABLE: DocAnswersTable = {
  rows: [
    { kind: 'heading', label: 'A. Case details', labelHi: 'क. मामले का विवरण' },
    { kind: 'answer', question: 'which_application', label: 'Whether first, second or later bail application for this FIR',
      labelHi: 'इस एफ.आई.आर. के लिए पहला, दूसरा या बाद का ज़मानत आवेदन' },
    { kind: 'answer', question: 'fir_number_date', label: 'FIR number and date', labelHi: 'एफ.आई.आर. संख्या और तिथि' },
    { kind: 'answer', question: 'police_station', label: 'Police station, district and State', labelHi: 'थाना, ज़िला और राज्य' },
    { kind: 'answer', question: 'offence_sections', label: 'Sections invoked', labelHi: 'लगाई गई धाराएँ' },
    { kind: 'answer', question: 'maximum_punishment', label: 'Maximum punishment prescribed', labelHi: 'निर्धारित अधिकतम दंड' },
    { kind: 'heading', label: 'B. Custody', labelHi: 'ख. हिरासत' },
    { kind: 'answer', question: 'arrest_date', label: 'Date of arrest', labelHi: 'गिरफ़्तारी की तिथि' },
    { kind: 'answer', question: 'custody_period', label: 'Total period of custody undergone', labelHi: 'हिरासत में बिताई गई कुल अवधि' },
    { kind: 'heading', label: 'C. Status of the trial', labelHi: 'ग. विचारण की स्थिति' },
    { kind: 'answer', question: 'trial_stage', label: 'Stage of proceedings', labelHi: 'कार्यवाही का चरण' },
    { kind: 'answer', question: 'witnesses_cited', label: 'Total number of witnesses cited in the chargesheet',
      labelHi: 'आरोप-पत्र में उद्धृत कुल गवाहों की संख्या' },
    { kind: 'answer', question: 'witnesses_examined', label: 'Number of prosecution witnesses examined',
      labelHi: 'परीक्षित अभियोजन गवाहों की संख्या' },
    { kind: 'heading', label: 'D. Criminal antecedents', labelHi: 'घ. आपराधिक पूर्ववृत्त' },
    { kind: 'answer', question: 'other_cases', label: 'Other criminal cases', labelHi: 'अन्य आपराधिक मामले' },
    { kind: 'heading', label: 'E. Bail applications', labelHi: 'ङ. ज़मानत आवेदन' },
    { kind: 'answer', question: 'earlier_bail', label: 'Earlier bail applications', labelHi: 'पूर्व ज़मानत आवेदन' },
    { kind: 'answer', question: 'pending_bail', label: 'Other bail application pending for this FIR, in any court',
      labelHi: 'इस एफ.आई.आर. में किसी भी न्यायालय में लंबित अन्य ज़मानत आवेदन' },
    { kind: 'answer', question: 'co_accused_bail', label: 'Co-accused granted bail',
      labelHi: 'सह-अभियुक्त को दी गई ज़मानत' },
    { kind: 'heading', label: 'F. Coercive processes', labelHi: 'च. बाध्यकारी प्रक्रियाएँ' },
    { kind: 'answer', question: 'warrant_issued', label: 'Whether any non-bailable warrant was issued',
      labelHi: 'क्या कोई अजमानतीय वारंट जारी हुआ था' },
    { kind: 'answer', question: 'proclaimed', label: 'Whether declared a proclaimed offender', labelHi: 'क्या उद्घोषित अपराधी घोषित किया गया था' },
    { kind: 'heading', label: 'G. Special Act, notice and affidavit', labelHi: 'छ. विशेष अधिनियम, नोटिस और शपथपत्र', newLayoutOnly: true },
    { kind: 'answer', question: 'special_act', label: 'Special Act invoked and the bail condition it places',
      labelHi: 'लागू विशेष अधिनियम और उसकी ज़मानत शर्त', newLayoutOnly: true },
    { kind: 'answer', question: 'notice_served', label: 'Notice to Public Prosecutor / informant / victim served on (date)',
      labelHi: 'लोक अभियोजक / सूचनाकर्ता / पीड़ित को दिया गया नोटिस (तिथि)', newLayoutOnly: true },
    { kind: 'answer', question: 'affidavit_by', label: 'Affidavit sworn by (relation and authority)',
      labelHi: 'शपथपत्र किसने दिया (संबंध और अधिकार)', newLayoutOnly: true },
  ],
}

export const BAIL_APPLICATION_DEFINITIONS: readonly DocTypeDefinition[] = [
  {
    kind: 'arzi-doctype', version: 1, id: 'criminal_application', title: 'Bail application',
    titleVariants: [{ question: 'before_arrest', answer: true, title: 'Application for anticipatory bail' }],
    family: 'application', forum: 'high_court', confirmed: false, parent: null, trial: true, titleHeading: true, // the id is plain: a stored id may use only words the hidden-word check knows
    parties: [{ role: 'petitioner', label: 'Applicant' }, { role: 'respondent', label: 'Opposite party' }],
    sections: SECTIONS, layout: LAYOUT, questions: BAIL_QUESTIONS,
    dateFields: [], limitationCheck: false, numbering: NUMBERING, answersTable: BAIL_TABLE,
  },
]
