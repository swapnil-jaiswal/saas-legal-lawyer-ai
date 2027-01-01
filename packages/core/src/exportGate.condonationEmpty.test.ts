// A condonation application whose own text or supporting affidavit is missing only warns before the download and
// never stops it (agreed default, gf449): the new-draft stop on an empty required section leaves these two out.
// Invented words only, in English and in Hindi.
import { describe, expect, it } from 'vitest'
import { emptyMatter } from './matterOps'
import { exportGate } from './exportGate'
import { messageIn } from './messages'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { Basis, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import type { AnnexureReport } from './export'

const NOW = '2031-04-05T09:00:00.000Z'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string, basis: Basis | null = null): Paragraph => ({ id, text, factIds: [], basis })
const sec = (sectionId: SectionId, text: string, basis: Basis | null): SectionDraft =>
  ({ sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, paragraphs: [para(`${sectionId}-p1`, text, basis)], instruction: null, model: null, promptVersion: null }] })
const complete: AnnexureReport = { items: [], complete: true }

// draftLanguage is the interface language the advocate chose; the missing sections named are the same in both.
const matter = (lang: 'en' | 'hi', filled: readonly ('application' | 'application_affidavit')[]): MatterBodyV1 => {
  const sections: Record<string, SectionDraft> = {}
  for (const key of filled) {
    // The application is unsworn; the affidavit's paragraph carries its basis so nothing else holds the file back.
    sections[key] = sec(key, lang === 'hi' ? 'काल्पित आवेदन पाठ।' : 'Invented application text.',
      key === 'application_affidavit' ? 'personal_knowledge' : null)
  }
  return { ...emptyMatter(), paperLayout: 2, docTypeId: 'condonation_application', draftLanguage: lang, sections,
    caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented Case 1',
      advocateName: 'Adv. Invented Mira', advocateEnrolment: 'UP 0000/2020', counselFor: 'Counsel for Invented Applicant',
      deponent: 'Zorvan Quillfeather', place: 'Invented Town', date: '2026-12-20' },
    parties: [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', address: 'Invented Address',
        age: '40', parentage: 'son of Invented Father', aliases: [], description: '' },
      { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
    ],
    dateValues: { order_date: '2026-03-10', knowledge_date: '2026-04-02' },
    docAnswers: { filed_under: 'Invented section 5 of the Invented Limitation Act' } }
}
const gateOf = (m: MatterBodyV1) => exportGate({
  matter: m, documentId: 'condonation_application', template: template(), unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: complete, importPending: false, defects: [],
})

describe('a condonation application with no text in its own section or its affidavit', () => {
  it.each([
    ['en', ['application_affidavit']],
    ['hi', ['application_affidavit']],
    ['en', ['application']],
    ['hi', ['application']],
    ['en', []],
    ['hi', []],
  ] as const)('warns and still lets the download go through (%s, filled: %j)', (lang, filled) => {
    const g = gateOf(matter(lang, filled))
    const missing = ['application', 'application_affidavit'].filter((key) => !filled.includes(key as never))
    const sections = g.items.find((one) => one.id === 'sections_missing')
    expect(sections?.status).toBe('warn')
    expect([...(sections?.detail ?? [])].sort()).toEqual([...missing].sort())
    expect(g.blockedBy).not.toContain('sections_missing')
    expect(g.canExport).toBe(true)
  })

  it.each(['en', 'hi'] as const)('has the warning sentence in the advocate\'s language (%s)', (lang) => {
    const text = messageIn(lang, 'sections_missing')
    expect(text.length).toBeGreaterThan(20)
    if (lang === 'hi') expect(text).toMatch(/[\u0900-\u097F]/)
  })
})
