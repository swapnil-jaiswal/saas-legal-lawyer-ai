// The counter affidavit filed by a respondent in the High Court in reply to a writ petition (piece n21/q1-counter-affidavit).
// Data only: neutral placeholder labels, no court-specific format value, no legal wording and no prompt text.
import type { DocTypeDefinition } from '../doctype'

export const COUNTER_AFFIDAVIT_DEFINITIONS: readonly DocTypeDefinition[] = [
  {
    kind: 'arzi-doctype', version: 1,
    id: 'counter_affidavit',
    title: 'Counter affidavit',
    family: 'pleading', forum: 'high_court', confirmed: false, parent: null,
    parties: [{ role: 'petitioner', label: 'Petitioner' }, { role: 'respondent', label: 'Respondent' }],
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
      { key: 'reply_being_answered', label: 'Which writ petition this answers', interviewKey: null },
      { key: 'deponent_authority',
        label: 'Whether the deponent is the respondent or an officer authorised by the respondent',
        interviewKey: 'deponent_authority' },
    ],
    dateFields: [
      { key: 'filing_date', label: 'Date of filing', required: true },
    ],
    limitationCheck: false,
    numbering: {
      // One continuous run through the two narrative sections: the verification speaks of "paragraph 1" and must
      // name one paragraph, not the first paragraph of each section. The verification keeps its own run.
      preliminary_submissions: { group: 'counter_affidavit', style: 'arabic', prefix: '', suffix: '.' },
      para_wise_reply: { group: 'counter_affidavit', style: 'arabic', prefix: '', suffix: '.' },
      verification: { group: 'verification', style: 'arabic', prefix: '', suffix: '.' },
    },
  },
]
