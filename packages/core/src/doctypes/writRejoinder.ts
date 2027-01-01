// The petitioner's rejoinder affidavit in reply to a counter affidavit in a writ petition.
// Data only: neutral placeholder labels, no court-specific format value, no legal wording and no prompt text.
import type { DocTypeDefinition } from '../doctype'

export const WRIT_REJOINDER_DEFINITIONS: readonly DocTypeDefinition[] = [
  {
    kind: 'arzi-doctype', version: 1,
    id: 'writ_rejoinder_affidavit',
    title: 'Rejoinder affidavit',
    family: 'pleading', forum: 'high_court', confirmed: false, parent: null,
    titleHeading: true,
    trial: true,
    parties: [{ role: 'petitioner', label: 'Petitioner' }, { role: 'respondent', label: 'Respondent' }],
    sections: [
      // Replies to the preliminary submissions only when the advocate has typed any, so it prints only with text.
      { key: 'rejoinder_preliminary', title: 'Reply to the preliminary submissions', source: 'model', sworn: false,
        required: false, requiresFacts: true, contextFrom: [], printOnlyWithText: true },
      { key: 'rejoinder_para_wise', title: 'Para-wise reply to the counter affidavit', source: 'model', sworn: false,
        required: true, requiresFacts: true, contextFrom: ['rejoinder_preliminary'], blocksWhenEmpty: true },
      { key: 'verification', title: 'Verification', source: 'model', sworn: true, required: true,
        requiresFacts: false, contextFrom: ['rejoinder_preliminary', 'rejoinder_para_wise'] },
    ],
    layout: [
      { kind: 'part', part: 'cause_title', sectionId: null },
      { kind: 'model', section: 'rejoinder_preliminary' },
      { kind: 'model', section: 'rejoinder_para_wise' },
      { kind: 'part', part: 'verification_block', sectionId: 'verification' },
      { kind: 'part', part: 'advocate_block', sectionId: null },
    ],
    questions: [
      { key: 'reply_being_answered', label: 'Whose counter affidavit does this answer?', interviewKey: null,
        required: true },
      { key: 'deponent_authority',
        label: 'Is the deponent the petitioner or a person authorised by the petitioner?',
        interviewKey: 'deponent_authority' },
      { key: 'delay', label: 'Is this reply being filed late? If so, why?', interviewKey: 'delay' },
      { key: 'new_facts', label: 'Does the counter affidavit raise any new fact that must be answered?',
        interviewKey: null },
    ],
    dateFields: [
      { key: 'counter_received_date', label: 'Date the counter affidavit was received', required: false },
      { key: 'filing_date', label: 'Date of filing', required: true },
    ],
    limitationCheck: false,
    numbering: {
      // One continuous run through the two narrative sections, so the verification's "paragraph 1" names one paragraph.
      // The verification is a clause, not a numbered paragraph, so it takes no number and prints none.
      rejoinder_preliminary: { group: 'writ_rejoinder', style: 'arabic' },
      rejoinder_para_wise: { group: 'writ_rejoinder', style: 'arabic' },
    },
  },
]
