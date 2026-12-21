// Notices under section 106 of the Transfer of Property Act and section 138 of the Negotiable Instruments Act
// (piece N-4-doctype-notices-pleadings). Data only: nothing is filed, nothing is sworn and nothing is computed.
// Titles name the Act and its section as plain titles and stop there; every other label is a plain description.
import type { DocQuestion, DocTypeDefinition } from '../doctype'

// The provision each notice is issued under, asked on every notice and printed under the opening heading.
const FILED_UNDER: DocQuestion = { key: 'filed_under', label: 'Filed under (section, order or rule, and the Act)', interviewKey: null }

// A notice leaves the sender and reaches the addressee, so it has no court but keeps the advocate's block. The
// sections are model written, the dates are typed by the advocate and no period is worked out from them.
export const NOTICE_DEFINITIONS: readonly DocTypeDefinition[] = [
  {
    kind: 'arzi-doctype', version: 1,
    id: 'notice_tpa_106',
    title: 'Notice under section 106 of the Transfer of Property Act',
    family: 'notice', forum: 'no_forum', confirmed: false, parent: null,
    parties: [{ role: 'petitioner', label: 'Sender' }, { role: 'respondent', label: 'Addressee' }],
    sections: [
      { key: 'notice_subject', title: 'Subject of the notice', source: 'model', sworn: false, required: true,
        requiresFacts: false, contextFrom: [] },
      { key: 'notice_body', title: 'Body of the notice', source: 'model', sworn: false, required: true,
        requiresFacts: true, contextFrom: ['notice_subject'] },
    ],
    layout: [
      { kind: 'model', section: 'notice_subject' },
      { kind: 'model', section: 'notice_body' },
      { kind: 'part', part: 'advocate_block', sectionId: null },
    ],
    questions: [
      FILED_UNDER,
      { key: 'notice_mode', label: 'How the notice is sent', interviewKey: null },
      { key: 'notice_address', label: 'The address the notice goes to', interviewKey: null },
    ],
    dateFields: [
      { key: 'tenancy_start_date', label: 'Date the tenancy began', required: false },
      { key: 'notice_date', label: 'Date of the notice', required: true },
    ],
    limitationCheck: true,
    numbering: {
      notice_subject: { group: 'notice_subject', style: 'arabic' },
      notice_body: { group: 'notice_body', style: 'arabic' },
    },
  },
  {
    kind: 'arzi-doctype', version: 1,
    id: 'notice_ni_138',
    title: 'Notice under section 138 of the Negotiable Instruments Act',
    family: 'notice', forum: 'no_forum', confirmed: false, parent: null,
    parties: [{ role: 'petitioner', label: 'Sender' }, { role: 'respondent', label: 'Addressee' }],
    sections: [
      { key: 'notice_subject', title: 'Subject of the notice', source: 'model', sworn: false, required: true,
        requiresFacts: false, contextFrom: [] },
      { key: 'notice_body', title: 'Body of the notice', source: 'model', sworn: false, required: true,
        requiresFacts: true, contextFrom: ['notice_subject'] },
    ],
    layout: [
      { kind: 'model', section: 'notice_subject' },
      { kind: 'model', section: 'notice_body' },
      { kind: 'part', part: 'advocate_block', sectionId: null },
    ],
    questions: [
      FILED_UNDER,
      { key: 'notice_mode', label: 'How the notice is sent', interviewKey: null },
      { key: 'cheque_particulars', label: 'The particulars of the cheque', interviewKey: null },
    ],
    dateFields: [
      { key: 'cheque_date', label: 'Date on the cheque', required: true },
      { key: 'presentation_date', label: 'Date the cheque was presented', required: false },
      { key: 'return_memo_date', label: 'Date of the return memo', required: true },
      { key: 'notice_date', label: 'Date of the notice', required: true },
    ],
    limitationCheck: true,
    numbering: {
      notice_subject: { group: 'notice_subject', style: 'arabic' },
      notice_body: { group: 'notice_body', style: 'arabic' },
    },
  },
]
