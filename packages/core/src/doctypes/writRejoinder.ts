// The petitioner's rejoinder affidavit in reply to a counter affidavit in a writ petition.
// Data only: neutral placeholder labels, no court-specific format value, no legal wording and no prompt text.
import type { DocAnswersTable, DocTypeDefinition } from '../doctype'

// The rejoinder prints its own typed answers, so the paper states whose counter affidavit it answers and what the
// declarant says about authority, delay and new facts.
const WRIT_REJOINDER_ANSWERS: DocAnswersTable = {
  rows: [
    { kind: 'answer', question: 'reply_being_answered', label: 'Whose counter affidavit does this answer?',
      labelHi: 'यह किसके प्रति शपथपत्र का उत्तर है' },
    { kind: 'answer', question: 'deponent_authority',
      label: 'Is the deponent the petitioner or a person authorised by the petitioner?',
      labelHi: 'क्या शपथकर्ता याचिकाकर्ता है या याचिकाकर्ता द्वारा अधिकृत व्यक्ति है' },
    { kind: 'answer', question: 'delay', label: 'Is this reply being filed late? If so, why?',
      labelHi: 'क्या यह जवाब देर से दाख़िल हो रहा है? यदि हाँ, तो क्यों?' },
    { kind: 'answer', question: 'new_facts',
      label: 'Does the counter affidavit raise any new fact that must be answered?',
      labelHi: 'क्या प्रति शपथपत्र में कोई नया तथ्य उठाया गया है जिसका उत्तर देना आवश्यक है' },
  ],
}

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
      { kind: 'answers_table' },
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
    answersTable: WRIT_REJOINDER_ANSWERS,
    numbering: {
      // One continuous run through the two narrative sections, so the verification's "paragraph 1" names one paragraph.
      rejoinder_preliminary: { group: 'writ_rejoinder', style: 'arabic' },
      rejoinder_para_wise: { group: 'writ_rejoinder', style: 'arabic' },
      verification: { group: 'verification', style: 'arabic' },
    },
  },
]
