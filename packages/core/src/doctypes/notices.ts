// Notices under section 106 of the Transfer of Property Act and section 138 of the Negotiable Instruments Act
// (piece N-4-doctype-notices-pleadings). Data only: nothing is filed, nothing is sworn and nothing is computed.
// Titles name the Act and its section as plain titles and stop there; every other label is a plain description.
import type { DocQuestion, DocTypeDefinition } from '../doctype'
import { docAnswerOf } from '../docAnswers'
import type { DocAnswers } from '../docAnswers'
import { hasVisibleText } from '../visibleText'

// The provision each notice is issued under, asked on every notice, offered in the box for a new draft as its
// editable starting answer, and printed under the opening heading once saved on the draft.
const FILED_UNDER_LABEL = 'Filed under (section, order or rule, and the Act)'
const filedUnderQuestion = (screenDefault: string): DocQuestion =>
  ({ key: 'filed_under', label: FILED_UNDER_LABEL, interviewKey: null, required: true, screenDefault, notAName: true })
const TPA_106_FILED_UNDER = 'Section 106 of the Transfer of Property Act, 1882'
const NI_138_FILED_UNDER = 'Section 138 of the Negotiable Instruments Act, 1881'
// A notice names its section in its own type and title: the answer is filled from the type for a new draft,
// never asked. An old draft keeps its empty UNDER line.
const FILED_UNDER_106: DocQuestion = { ...filedUnderQuestion(TPA_106_FILED_UNDER),
  defaultAnswer: 'Section 106 of the Transfer of Property Act', defaultAnswerInNewDraftsOnly: true }
const FILED_UNDER_138: DocQuestion = { ...filedUnderQuestion(NI_138_FILED_UNDER),
  defaultAnswer: 'Section 138 of the Negotiable Instruments Act' }
// The line the section 106 notice shows the advocate on screen only; guidance is never printed in the paper.
const TPA_NOTICE_MODE: DocQuestion = { key: 'notice_mode', label: 'How the notice is sent', interviewKey: null,
  guidance: 'Check which tenancy law applies to this property before you send the notice.', notAName: true }

// What the notice calls the side that sends it. The advocate may edit or clear it; an empty answer still means
// Sender, and the field is optional so it never holds the download. It is a free-text answer like the other
// document-type answers and travels with the matter in docAnswers.
export const SENDER_LABEL_KEY = 'sender_label'
export const SENDER_LABEL_DEFAULT = 'Sender'
// Neutral words the drafting request carries for both notice sections, so the model leaves the lines the builder
// prints (date, addressees, opening, signature) to the builder and writes only the section's own text.
export const NOTICE_SECTION_NOTE = 'The notice prints its date line, addressee block, opening sentence and signature block itself. Do not write those lines again in this section.'

// The address the notice goes to, asked on the section 106 notice and printed under the addressee's name.
export const NOTICE_ADDRESS_KEY = 'notice_address'
const senderLabelQuestion = (examples: string): DocQuestion => ({
  key: SENDER_LABEL_KEY,
  label: "The sender's label",
  interviewKey: null,
  defaultAnswer: SENDER_LABEL_DEFAULT,
  guidance: `What the notice calls the sender, for example ${examples}.`,
})

/** The label a notice uses for the side that sends it: the typed answer, else the default Sender. */
export const noticeSenderLabel = (answers: DocAnswers | undefined): string => {
  const raw = docAnswerOf(answers, SENDER_LABEL_KEY)
  return typeof raw === 'string' && hasVisibleText(raw) ? raw.trim() : SENDER_LABEL_DEFAULT
}

// A notice leaves the sender and reaches the addressee, so it has no court but keeps the advocate's block. The
// sections are model written, the dates are typed by the advocate and no period is worked out from them.
export const NOTICE_DEFINITIONS: readonly DocTypeDefinition[] = [
  {
    kind: 'arzi-doctype', version: 1,
    id: 'notice_tpa_106',
    title: 'LEGAL NOTICE',
    titleHeading: true,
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
      FILED_UNDER_106,
      senderLabelQuestion('Landlord or Lessor'),
      TPA_NOTICE_MODE,
      { key: NOTICE_ADDRESS_KEY, label: 'The address the notice goes to', interviewKey: null, notAName: true },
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
    title: 'LEGAL NOTICE',
    titleHeading: true,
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
      FILED_UNDER_138,
      senderLabelQuestion('Payee or Holder in due course'),
      { key: 'notice_mode', label: 'How the notice is sent', interviewKey: null, hidden: true },
      { key: 'cheque_number', label: 'The cheque number', interviewKey: null },
      { key: 'cheque_bank', label: 'The bank the cheque is drawn on', interviewKey: null },
      { key: 'cheque_branch', label: 'The branch of the bank', interviewKey: null },
      { key: 'cheque_particulars', label: 'The particulars of the cheque', interviewKey: null, hidden: true,
        showStored: true },
      { key: 'cheque_amount', label: 'The amount of the cheque', interviewKey: null,
        required: true, requiredInNewDraftsOnly: true,
        guidance: 'The figure written on the cheque.' },
      { key: 'demand_amount', label: 'The amount demanded in the notice', interviewKey: null,
        defaultFromAnswer: 'cheque_amount',
        guidance: 'Demand exactly the cheque amount. State interest or costs apart from it.' },
      { key: 'return_reason', label: 'Why the cheque was returned', interviewKey: null,
        guidance: 'The reason the bank gave, for example Funds insufficient.' },
    ],
    dateFields: [
      { key: 'cheque_date', label: 'Date on the cheque', required: true },
      { key: 'presentation_date', label: 'Date the cheque was presented', required: false, group: 'more_details' },
      { key: 'return_memo_date', label: "Date of the bank's return memo", required: true },
      { key: 'notice_date', label: 'Date of the notice', required: true },
    ],
    limitationCheck: true,
    numbering: {
      notice_subject: { group: 'notice_subject', style: 'arabic' },
      notice_body: { group: 'notice_body', style: 'arabic' },
    },
  },
]
