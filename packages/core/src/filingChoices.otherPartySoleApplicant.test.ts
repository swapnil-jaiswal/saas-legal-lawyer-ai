// On the impleadment application answered No, the sole petitioner is the applicant who swears the affidavit, so the
// opening line names that petitioner and the notes and gate point at that register entry. Invented words only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { deponentOnRegisterFor } from './filingChoices'
import { definitionFor } from './buildDocument'
import { exportGate } from './exportGate'
import { notesBeforeDownload } from './notesBeforeDownload'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument } from './document'
import type { MatterBodyV1, Party, SectionDraft, SectionId } from './matter'
import type { ExportGateInput } from './export'

const AT = '2099-01-01T00:00:00.000Z'
const sec = (sectionId: SectionId, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs: [{ id: `${sectionId}-1`, text, factIds: [], basis: null }],
    instruction: null, model: null, promptVersion: null }],
})
const party = (over: Partial<Party> & Pick<Party, 'id' | 'role' | 'order' | 'name'>): Party =>
  ({ aliases: [], description: '', ...over })
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

const matter = (): MatterBodyV1 => ({
  ...emptyMatter(), paperLayout: 2, docTypeId: 'other_party_application', draftLanguage: 'en',
  docAnswers: { made_by_new_party: false },
  parties: [
    party({ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', age: '50',
      parentage: 'S of P', address: 'Lane 2' }),
    party({ id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar' }),
  ],
  caseDetails: { court: 'Invented High Court', bench: 'Invented Bench', caseNumber: 'Invented Writ Petition No. 12 of 2030',
    advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-0-0', counselFor: 'Invented Side',
    place: 'Invented Town', date: '1 June 2030' },
  sections: {
    application: sec('application', 'Invented application text.'),
    application_prayer: sec('application_prayer', 'Invented prayer text.'),
    application_affidavit: sec('application_affidavit', 'Invented affidavit text.'),
  } as MatterBodyV1['sections'],
})

const build = (m: MatterBodyV1): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document: 'other_party_application', template: template(),
    usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented filing', labels: new Map(),
    values: { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-0-0', place: 'Invented Town',
      date: '1 June 2030', caseNumber: 'Invented Writ Petition No. 12 of 2030', deponent: '' },
    now: AT, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

const lines = (doc: CaseDocument): string[] => doc.sections.flatMap((section) => section.blocks.flatMap((block) => {
  if (block.kind === 'pageBreak') return []
  if (block.kind === 'table') return block.rows.flatMap((row) => row.cells.map((cell) => ('text' in cell.value ? cell.value.text : '')))
  return [block.runs.map((run) => run.text).join('')]
}))

describe('the sole petitioner swears the impleadment affidavit when the added person is not the applicant', () => {
  it('prints the petitioner and particulars in the opening line', () => {
    const all = lines(build(matter()))
    expect(all.some((line) => line.includes('I, Zorvan Quillfeather, aged about 50 years, S of P, resident of Lane 2, the deponent'))).toBe(true)
  })

  it('names the petitioner as the register deponent and leaves no deponent detail warning', () => {
    const m = matter()
    expect(deponentOnRegisterFor(m, definitionFor('other_party_application'))?.id).toBe('p1')
    const gate = exportGate({
      matter: m, documentId: 'other_party_application', template: template(), unconfirmed: [], importAllowed: true,
      citationGate: { allowed: true, blocking: [], unlisted: 0 },
      annexures: { items: [], complete: true }, importPending: false, defects: [],
    } as ExportGateInput)
    const detail = gate.items.find((item) => item.id === 'details_missing')?.detail ?? []
    expect(detail).not.toContain('deponent')
  })

  it('has no deponent particulars notes when the petitioner entry holds them all', () => {
    const notes = notesBeforeDownload({ matter: matter(), document: 'other_party_application', template: template(), left: [] })
    expect(notes.filter((note) => note.kind === 'deponent_particulars')).toEqual([])
  })

  it('keeps the 1.57.1 lookup on an old draft: the sole petitioner is not the deponent and three notes stand', () => {
    const old = matter() as MatterBodyV1 & { paperLayout?: number }
    delete old.paperLayout
    const notes = notesBeforeDownload({ matter: old, document: 'other_party_application', template: template(), left: [] })
    expect(notes.filter((note) => note.kind === 'deponent_particulars').map((note) => note.detail))
      .toEqual(['age', 'parentage', 'address'])
    expect(notes.filter((note) => note.kind === 'deponent_particulars').map((note) => note.place))
      .toEqual(['Party register', 'Party register', 'Party register'])
  })
})
