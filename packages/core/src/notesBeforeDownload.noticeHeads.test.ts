// A second paper of a notice type must not warn about a state of its own fixed section headings.
import { describe, expect, it } from 'vitest'
import { emptyMatter } from './matterOps'
import { notesBeforeDownload } from './notesBeforeDownload'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, SectionDraft } from './matter'

const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const sec = (sectionId: 'notice_subject' | 'notice_body', text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: '2030-01-10T10:00:00.000Z', instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-1`, text, factIds: [], basis: 'records' }] }],
})
const notice = (lang: 'en' | 'hi'): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'notice_tpa_106', draftLanguage: lang,
  sections: {
    notice_subject: sec('notice_subject', lang === 'hi' ? 'दुकान छोड़ने के लिए कहा जाता है।' : 'You are asked to vacate the shop.'),
    notice_body: sec('notice_body', lang === 'hi' ? 'दुकान किराए पर ली गई थी।' : 'The shop was taken on rent.'),
  },
  parties: [{ id: 'p', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' }],
  caseDetails: { court: 'Invented Court', bench: 'Bench One', caseNumber: 'Invented 1', advocateName: 'Advocate Example',
    advocateEnrolment: 'ENR-0-0', place: 'Invented Town', date: '2030-01-10' },
})

describe('notesBeforeDownload on a notice paper', () => {
  it.each(['en', 'hi'] as const)('does not read its own section headings as an undefined reference (%s)', (lang) => {
    const list = notesBeforeDownload({ matter: notice(lang), document: 'notice_tpa_106', template: tpl(), left: [] })
    expect(list.filter((one) => one.kind === 'reference_undefined')).toEqual([])
  })
})
