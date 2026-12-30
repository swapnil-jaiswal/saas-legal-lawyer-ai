// Replication, rejoinder and the evidence affidavit (piece N-4-doctype-notices-pleadings). Data only.
// Each one is filed in a court, so it opens with a cause title and closes with the advocate's block. A pleading
// verifies its reply; an evidence affidavit swears every section it carries. Nothing here is worded or computed.
import type { DocTypeDefinition, DocSectionDef } from '../doctype'
import { isNewPaperLayout } from '../paperLayout'

// One rule for all three papers: a required section that holds only whitespace prints no bare heading and blocks the
// download, exactly as an empty one does.
export const withRequiredSectionsHoldingText = (definition: DocTypeDefinition): DocTypeDefinition => ({
  ...definition,
  sections: definition.sections.map((section) => section.required && section.source === 'model'
    ? { ...section, blocksWhenEmpty: true, printOnlyWithText: true } : section),
})

// The papers whose required sections were first marked printOnlyWithText by the rule above. An old draft keeps the
// 50aecd18 reading there: its required sections printed their heading even with no paragraph under it.
const LATER_TEXT_RULE_IDS: ReadonlySet<string> = new Set(['replication', 'rejoinder', 'evidence_affidavit'])
export const sectionPrintsOnlyWithText = (definition: DocTypeDefinition | null, section: DocSectionDef,
  matter: { paperLayout?: unknown }): boolean =>
  section.printOnlyWithText === true
  && (isNewPaperLayout(matter) || definition === null || !LATER_TEXT_RULE_IDS.has(definition.id))

export const PLEADING_DEFINITIONS: readonly DocTypeDefinition[] = ([ 
  {
    kind: 'arzi-doctype', version: 1,
    id: 'replication',
    title: 'Replication to a written statement',
    family: 'pleading', forum: 'district_court', confirmed: false, parent: null,
    parties: [{ role: 'petitioner', label: 'Plaintiff' }, { role: 'respondent', label: 'Defendant' }],
    sections: [
      { key: 'reply', title: 'Reply to the written statement', source: 'model', sworn: false, required: true,
        requiresFacts: true, contextFrom: [] },
      { key: 'verification', title: 'Verification', source: 'model', sworn: true, required: true,
        requiresFacts: false, contextFrom: ['reply'] },
    ],
    layout: [
      { kind: 'part', part: 'cause_title', sectionId: null },
      { kind: 'model', section: 'reply' },
      { kind: 'part', part: 'verification_block', sectionId: 'verification' },
      { kind: 'part', part: 'advocate_block', sectionId: null },
    ],
    questions: [
      { key: 'reply_being_answered', label: 'Which reply this answers', interviewKey: null },
      { key: 'delay', label: 'Is this reply being filed late? If so, why?', interviewKey: 'delay' },
      { key: 'new_facts', label: 'Which new facts in the reply must be answered?', interviewKey: null,
        guidance: 'Explain or deny them. Do not start a new case here.' },
      { key: 'leave_of_court', label: 'Has the court allowed this paper? Give the order and its date.',
        interviewKey: null,
        guidance: "The court's leave is needed, except to answer a set-off or counter-claim." },
    ],
    dateFields: [
      { key: 'reply_served_date', label: 'Date the reply was served', required: true },
    ],
    limitationCheck: false,
    numbering: {
      // The verification is a clause, not a numbered paragraph, so it takes no number and prints none.
      reply: { group: 'reply', style: 'arabic', prefix: '', suffix: '.' },
    },
  },
  {
    kind: 'arzi-doctype', version: 1,
    id: 'rejoinder',
    title: 'Rejoinder to a replication',
    family: 'pleading', forum: 'high_court', confirmed: false, parent: null,
    parties: [{ role: 'petitioner', label: 'Petitioner' }, { role: 'respondent', label: 'Respondent' }],
    sections: [
      { key: 'reply', title: 'Reply to the replication', source: 'model', sworn: false, required: true,
        requiresFacts: true, contextFrom: [] },
      { key: 'rejoinder_affidavit', title: 'Affidavit in support of the rejoinder', source: 'model', sworn: true,
        required: true, requiresFacts: true, contextFrom: ['reply'] },
    ],
    layout: [
      { kind: 'part', part: 'cause_title', sectionId: null },
      { kind: 'model', section: 'reply' },
      { kind: 'model', section: 'rejoinder_affidavit' },
      { kind: 'part', part: 'verification_block', sectionId: null, closes: 'rejoinder_affidavit' },
      { kind: 'part', part: 'advocate_block', sectionId: null },
    ],
    questions: [
      { key: 'reply_being_answered', label: 'Which reply this answers', interviewKey: null },
      { key: 'delay', label: 'Is this reply being filed late? If so, why?', interviewKey: 'delay' },
      { key: 'new_facts', label: 'Which new facts in the reply must be answered?', interviewKey: null,
        guidance: 'Explain or deny them. Do not start a new case here.' },
      { key: 'leave_of_court', label: 'Has the court allowed this paper? Give the order and its date.',
        interviewKey: null,
        guidance: "The court's leave is needed, except to answer a set-off or counter-claim." },
    ],
    dateFields: [
      { key: 'reply_served_date', label: 'Date the reply was served', required: true },
    ],
    limitationCheck: false,
    numbering: {
      reply: { group: 'reply', style: 'arabic' },
      rejoinder_affidavit: { group: 'rejoinder_affidavit', style: 'arabic' },
    },
  },
  {
    kind: 'arzi-doctype', version: 1,
    id: 'evidence_affidavit',
    title: 'EVIDENCE AFFIDAVIT',
    family: 'affidavit', forum: 'district_court', confirmed: false, parent: null, titleHeading: true,
    // A suit paper, as the injunction application is: the cause title prints the court and the suit number the
    // advocate types into the paper's own questions, and no bench line (a district court has no bench).
    causeTitleQuestions: { court: 'court', suitNumber: 'suit_number' },
    parties: [{ role: 'petitioner', label: 'Plaintiff' }, { role: 'respondent', label: 'Defendant' },
      { role: 'deponent', label: 'Witness' }],
    sections: [
      { key: 'deponent_particulars', title: 'The deponent and their particulars', source: 'model', sworn: true,
        required: true, requiresFacts: false, contextFrom: [] },
      { key: 'statement_of_facts', title: 'Statement of the deponent', source: 'model', sworn: true, required: true,
        requiresFacts: true, contextFrom: ['deponent_particulars'] },
      { key: 'documents_relied_on', title: 'Documents relied on', source: 'model', sworn: true, required: false,
        requiresFacts: true, contextFrom: ['statement_of_facts'] },
      { key: 'affidavit_closing', title: 'Closing of the affidavit', source: 'model', sworn: true, required: true,
        requiresFacts: false, contextFrom: ['statement_of_facts'] },
    ],
    layout: [
      { kind: 'part', part: 'cause_title', sectionId: null },
      { kind: 'model', section: 'deponent_particulars' },
      { kind: 'model', section: 'statement_of_facts' },
      { kind: 'model', section: 'documents_relied_on' },
      { kind: 'model', section: 'affidavit_closing' },
      { kind: 'part', part: 'verification_block', sectionId: null, closes: 'affidavit_closing' },
      { kind: 'part', part: 'advocate_block', sectionId: null },
    ],
    questions: [
      { key: 'court', label: 'Court', interviewKey: null },
      { key: 'suit_number', label: 'Suit number and date of filing', interviewKey: null },
      { key: 'deponent_knowledge', label: 'How the deponent knows the facts', interviewKey: null },
    ],
    dateFields: [],
    limitationCheck: false,
    numbering: {
      // One continuous run for the whole sworn statement: the closing verification names "paragraphs 1 to N" and
      // every sworn section shares the same sequence, so each paragraph has one unambiguous number across sections.
      deponent_particulars: { group: 'affidavit', style: 'arabic' },
      statement_of_facts: { group: 'affidavit', style: 'arabic' },
      documents_relied_on: { group: 'affidavit', style: 'arabic' },
      affidavit_closing: { group: 'affidavit', style: 'arabic' },
    },
  },
] as DocTypeDefinition[]).map(withRequiredSectionsHoldingText)
