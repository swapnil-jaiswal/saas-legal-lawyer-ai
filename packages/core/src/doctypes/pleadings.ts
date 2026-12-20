// Replication, rejoinder and the evidence affidavit (piece N-4-doctype-notices-pleadings). Data only.
// Each one is filed in a court, so it opens with a cause title and closes with the advocate's block. A pleading
// verifies its reply; an evidence affidavit swears every section it carries. Nothing here is worded or computed.
import type { DocTypeDefinition } from '../doctype'

export const PLEADING_DEFINITIONS: readonly DocTypeDefinition[] = [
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
    ],
    dateFields: [
      { key: 'reply_served_date', label: 'Date the reply was served', required: true },
    ],
    limitationCheck: false,
    numbering: {
      reply: { group: 'reply', style: 'arabic' },
      verification: { group: 'verification', style: 'arabic' },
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
      { kind: 'part', part: 'advocate_block', sectionId: null },
    ],
    questions: [
      { key: 'reply_being_answered', label: 'Which reply this answers', interviewKey: null },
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
    id: 'counter_affidavit',
    title: 'Counter affidavit',
    family: 'affidavit', forum: 'high_court', confirmed: false, parent: null,
    parties: [{ role: 'petitioner', label: 'Petitioner' }, { role: 'respondent', label: 'Respondent' },
      { role: 'deponent', label: 'Respondent or authorised officer' }],
    sections: [
      { key: 'preliminary_submissions', title: 'Preliminary submissions', source: 'model', sworn: false,
        required: true, requiresFacts: true, contextFrom: [] },
      { key: 'para_wise_reply', title: 'Para-wise reply to the writ petition', source: 'model', sworn: false,
        required: true, requiresFacts: true, contextFrom: ['preliminary_submissions'] },
      { key: 'verification', title: 'Verification', source: 'model', sworn: true, required: true,
        requiresFacts: false, contextFrom: ['preliminary_submissions', 'para_wise_reply'] },
    ],
    layout: [
      { kind: 'part', part: 'cause_title', sectionId: null },
      { kind: 'model', section: 'preliminary_submissions' },
      { kind: 'model', section: 'para_wise_reply' },
      { kind: 'part', part: 'verification_block', sectionId: 'verification' },
      { kind: 'part', part: 'advocate_block', sectionId: null },
    ],
    questions: [
      { key: 'writ_petition_being_answered', label: 'Which writ petition this answers', interviewKey: null },
      { key: 'deponent_authority', label: 'Authority of the deponent to swear this counter affidavit',
        interviewKey: 'deponent_authority' },
    ],
    dateFields: [],
    limitationCheck: false,
    numbering: {
      preliminary_submissions: { group: 'preliminary_submissions', style: 'arabic' },
      para_wise_reply: { group: 'para_wise_reply', style: 'arabic' },
      verification: { group: 'verification', style: 'arabic' },
    },
  },
  {
    kind: 'arzi-doctype', version: 1,
    id: 'evidence_affidavit',
    title: 'Evidence affidavit',
    family: 'affidavit', forum: 'district_court', confirmed: false, parent: null,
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
      { kind: 'part', part: 'advocate_block', sectionId: null },
    ],
    questions: [
      { key: 'deponent_knowledge', label: 'How the deponent knows the facts', interviewKey: null },
    ],
    dateFields: [],
    limitationCheck: false,
    numbering: {
      deponent_particulars: { group: 'deponent_particulars', style: 'arabic' },
      statement_of_facts: { group: 'statement_of_facts', style: 'arabic' },
      documents_relied_on: { group: 'documents_relied_on', style: 'arabic' },
      affidavit_closing: { group: 'affidavit_closing', style: 'arabic' },
    },
  },
]
