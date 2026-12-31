// The writ petition and its stay application as data, ids petition and stay (piece N-2-doctype-v1). Data only.
// Sections and their order copy SECTION_CATALOGUE, the layout copies buildDocument.ts PETITION_SLOTS and STAY_SLOTS
// with `required` moved onto the sections, and the numbering copies the court template's group and style.
import type { DocTypeDefinition } from '../doctype'

const PETITION: DocTypeDefinition = {
  kind: 'arzi-doctype',
  version: 1,
  id: 'petition',
  title: 'Writ petition',
  family: 'petition',
  forum: 'high_court',
  confirmed: true,
  parent: null,
  parties: [
    { role: 'petitioner', label: 'Petitioner' },
    { role: 'respondent', label: 'Respondent' },
    { role: 'proforma_respondent', label: 'Proforma respondent' },
  ],
  sections: [
    { key: 'cause_title', title: 'Cause title', source: 'code', sworn: false, required: false, requiresFacts: false,
      contextFrom: [] },
    { key: 'synopsis', title: 'Synopsis', source: 'model', sworn: false, required: true, requiresFacts: true,
      contextFrom: ['facts', 'grounds', 'prayer'] },
    { key: 'list_of_dates', title: 'List of dates', source: 'code', sworn: false, required: false, requiresFacts: false,
      contextFrom: [] },
    { key: 'facts', title: 'Facts', source: 'model', sworn: false, required: true, requiresFacts: true,
      contextFrom: [] },
    { key: 'grounds', title: 'Grounds', source: 'model', sworn: false, required: true, requiresFacts: true,
      citesJudgments: true, contextFrom: ['facts'] },
    { key: 'prayer', title: 'Prayer', source: 'model', sworn: false, required: true, requiresFacts: true,
      contextFrom: ['facts', 'grounds'] },
    { key: 'affidavit', title: 'Affidavit', source: 'model', sworn: true, required: true, requiresFacts: true,
      contextFrom: ['facts', 'grounds'] },
    { key: 'verification', title: 'Verification', source: 'model', sworn: true, required: false, requiresFacts: false,
      contextFrom: ['facts', 'affidavit'] },
  ],
  layout: [
    { kind: 'part', part: 'index', sectionId: null, component: 'index' },
    { kind: 'list_of_dates' },
    { kind: 'model', section: 'synopsis' },
    { kind: 'part', part: 'memo_of_parties', sectionId: null, component: 'memoOfParties' },
    { kind: 'part', part: 'cause_title', sectionId: 'cause_title' },
    { kind: 'model', section: 'facts' },
    { kind: 'model', section: 'grounds' },
    { kind: 'earlier_proceedings' },
    { kind: 'alternative_remedy' },
    { kind: 'model', section: 'prayer' },
    { kind: 'model', section: 'affidavit' },
    { kind: 'part', part: 'verification_block', sectionId: 'verification' },
    { kind: 'part', part: 'advocate_block', sectionId: null },
  ],
  questions: [
    { key: 'territorial_jurisdiction', label: 'Territorial jurisdiction', interviewKey: 'territorial_jurisdiction' },
    { key: 'maintainability_alternative_remedy', label: 'Maintainability and alternative remedy',
      interviewKey: 'maintainability_alternative_remedy' },
    { key: 'delay', label: 'Delay', interviewKey: 'delay' },
    { key: 'earlier_proceedings', label: 'Earlier proceedings', interviewKey: 'earlier_proceedings' },
    { key: 'necessary_parties', label: 'Necessary parties', interviewKey: 'necessary_parties' },
    { key: 'urgency', label: 'Urgency', interviewKey: 'urgency' },
    { key: 'deponent_authority', label: "Deponent's authority", interviewKey: 'deponent_authority' },
  ],
  dateFields: [],
  limitationCheck: false,
  numbering: {
    facts: { group: 'facts', style: 'arabic' },
    grounds: { group: 'grounds', style: 'upper_alpha' },
    prayer: { group: 'prayer', style: 'lower_alpha' },
    affidavit: { group: 'affidavit', style: 'arabic' },
  },
}

const STAY: DocTypeDefinition = {
  kind: 'arzi-doctype',
  version: 1,
  id: 'stay',
  title: 'Stay application',
  family: 'application',
  forum: 'high_court',
  confirmed: true,
  parent: 'petition',
  parties: [
    { role: 'petitioner', label: 'Petitioner' },
    { role: 'respondent', label: 'Respondent' },
    { role: 'proforma_respondent', label: 'Proforma respondent' },
  ],
  sections: [
    { key: 'stay_application', title: 'Application for stay', source: 'model', sworn: false, required: true,
      requiresFacts: true, contextFrom: ['facts', 'grounds', 'prayer'] },
    { key: 'stay_affidavit', title: 'Affidavit in support of the stay application', source: 'model', sworn: true,
      required: true, requiresFacts: true, contextFrom: ['facts', 'grounds', 'stay_application'] },
  ],
  layout: [
    { kind: 'part', part: 'index', sectionId: null, component: 'index' },
    { kind: 'part', part: 'stay_title', sectionId: null },
    { kind: 'model', section: 'stay_application' },
    { kind: 'model', section: 'stay_affidavit' },
    { kind: 'part', part: 'verification_block', sectionId: null, closes: 'stay_affidavit' },
    { kind: 'part', part: 'advocate_block', sectionId: null },
  ],
  // Lawyer's answer (21 Dec): Filed under is NOT mandatory on a stay application (filed with the writ). The field
  // stays available and prints if filled; empty prints no line and does not block the download.
  questions: [
    { key: 'filed_under', label: 'Filed under (section, order or rule, and the Act)', interviewKey: null },
  ],
  dateFields: [],
  limitationCheck: false,
  numbering: {
    stay_application: { group: 'stay', style: 'arabic' },
    stay_affidavit: { group: 'stay_affidavit', style: 'arabic' },
  },
}

export const V1_DEFINITIONS: readonly DocTypeDefinition[] = [PETITION, STAY]
