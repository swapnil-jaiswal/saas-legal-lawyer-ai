// The rejoinder affidavit built from its own definition: a draft opens, prints its title once and passes the export gate
// when filled, in English and in Hindi. Set-up copied from doctypeBuild.test.ts and exportGate.doctypes.test.ts.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { exportGate } from './exportGate'
import { hindiDocumentTitle } from './hindiPrint'
import { emptyMatter } from './matterOps'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { ExportGateInput, PartValues } from './export'
import type { CaseDocument } from './document'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const NOW = '2031-04-05T09:00:00.000Z'
const DOC = 'writ_rejoinder_affidavit'
const TITLE = 'Rejoinder affidavit'
const SECTIONS = ['rejoinder_preliminary', 'rejoinder_para_wise', 'verification'] as const
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }

const sec = (sectionId: SectionId, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-p1`, text, factIds: [], basis: 'records' } as Paragraph] }],
})
// Every section written in its own invented words, in the draft's language.
const filled = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: DOC, docAnswers: { reply_being_answered: 'Invented counter affidavit.' },
  dateValues: { filing_date: '2026-02-02' },
  sections: Object.fromEntries(SECTIONS.map((key) => [key, sec(key, `Invented ${key} text.`)])),
  ...over,
})

function build(m: MatterBodyV1): CaseDocument {
  let n = 0
  return buildCaseDocument({
    matter: m, document: DOC, template: template(), usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'Invented filing', labels: new Map(), values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

const printedSections = (doc: CaseDocument): (string | null)[] =>
  doc.sections.filter((s) => s.sectionId !== null).map((s) => s.sectionId)
const printedLines = (doc: CaseDocument): string[] => doc.sections.flatMap((s) => s.blocks.flatMap((b) => {
  if (b.kind === 'pageBreak') return []
  if (b.kind === 'table') return b.rows.flatMap((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')))
  return [b.runs.map((r) => r.text).join('')]
}))
const titleCount = (doc: CaseDocument): number => JSON.stringify(doc).split(TITLE).length - 1
const gate = (m: MatterBodyV1) => exportGate({
  matter: m, template: template(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: { items: [], complete: true }, importPending: false, defects: [], documentId: DOC,
} as ExportGateInput)

describe('the rejoinder affidavit in a writ petition, built from its definition', () => {
  it('prints its sections in order and its title once, in English', () => {
    const doc = build(filled())
    expect(doc.document).toBe(DOC)
    expect(printedSections(doc)).toEqual([...SECTIONS])
    expect(titleCount(doc)).toBe(1)
  })

  it('prints its title once in a Hindi draft too, in English, until a translator gives a Hindi title without brackets', () => {
    const doc = build(filled({ draftLanguage: 'hi', draftNumerals: 'devanagari' }))
    expect(printedSections(doc)).toEqual([...SECTIONS])
    expect(hindiDocumentTitle(DOC)).toBeNull()
    expect(titleCount(doc)).toBe(1)
  })

  it('leaves out the preliminary reply when it has no text, and the rest still prints', () => {
    const m = filled()
    delete m.sections.rejoinder_preliminary
    expect(printedSections(build(m))).toEqual(['rejoinder_para_wise', 'verification'])
  })

  it('passes the export gate when filled, and blocks while the para-wise reply is empty', () => {
    const g = gate(filled())
    expect(g.canExport).toBe(true)
    expect(g.blockedBy).not.toContain('verification_numbers')
    const empty = filled()
    delete empty.sections.rejoinder_para_wise
    const blocked = gate(empty)
    expect(blocked.canExport).toBe(false)
    expect(JSON.stringify(blocked)).toContain('Para-wise reply to the counter affidavit')
  })

  it('prints the typed answers to its questions in English and Hindi', () => {
    const answers = {
      reply_being_answered: 'Invented counter affidavit of 2026',
      deponent_authority: 'The deponent is the petitioner and knows the facts from the record.',
      delay: 'No delay',
      new_facts: 'Invented new fact raised in the counter affidavit',
    }
    const en = printedLines(build(filled({ docAnswers: answers })))
    expect(en).toContain('Whose counter affidavit does this answer?')
    expect(en).toContain('Invented counter affidavit of 2026')
    expect(en).toContain('Invented new fact raised in the counter affidavit')
    expect(en).toContain('The deponent is the petitioner and knows the facts from the record.')
    const hi = printedLines(build(filled({ docAnswers: answers, draftLanguage: 'hi', draftNumerals: 'devanagari' })))
    expect(hi.join('\n')).toContain('Invented counter affidavit of 2026')
    expect(hi.join('\n')).toContain('यह किसके प्रति शपथपत्र का उत्तर है')
  })

  it('keeps the typed answers out of the printed paper, in English and in Hindi', () => {
    const answers = {
      reply_being_answered: 'Invented counter affidavit of 2026',
      deponent_authority: 'The deponent is the petitioner and knows the facts from the record.',
      new_facts: 'Invented new fact raised in the counter affidavit',
    }
    const en = printedLines(build(filled({ docAnswers: answers }))).join('\n')
    expect(en).not.toContain('Invented counter affidavit of 2026')
    expect(en).not.toContain('The deponent is the petitioner and knows the facts from the record.')
    expect(en).not.toContain('Invented new fact raised in the counter affidavit')
    expect(en).not.toContain('Whose counter affidavit does this answer?')
    const hi = printedLines(build(filled({ docAnswers: answers, draftLanguage: 'hi', draftNumerals: 'devanagari' }))).join('\n')
    expect(hi).not.toContain('Invented counter affidavit of 2026')
    expect(hi).not.toContain('यह किसके प्रति शपथपत्र का उत्तर है')
  })

  it('prints no row for a question the advocate left empty', () => {
    const one = printedLines(build(filled({ docAnswers: { reply_being_answered: 'Invented counter affidavit of 2026' } })))
    expect(one).not.toContain('Is the deponent the petitioner or a person authorised by the petitioner?')
    expect(one).not.toContain('Is this reply being filed late? If so, why?')
    expect(one).not.toContain('Does the counter affidavit raise any new fact that must be answered?')
    const none = printedLines(build(filled({ docAnswers: {} }))).join('\n')
    expect(none).not.toContain('Whose counter affidavit does this answer?')
    expect(none).not.toContain('Is the deponent the petitioner or a person authorised by the petitioner?')
    expect(none).not.toContain('Is this reply being filed late? If so, why?')
    expect(none).not.toContain('Does the counter affidavit raise any new fact that must be answered?')
  })

  it('prints the required date of filing in the paper, in English and Hindi', () => {
    const m = filled({ dateValues: { filing_date: '2026-12-01' } })
    const en = printedLines(build(m)).join('\n')
    expect(en).toContain('Date of filing: 1 December 2026')
    const hi = printedLines(build({ ...m, draftLanguage: 'hi', draftNumerals: 'devanagari' })).join('\n')
    expect(hi).toContain('दाख़िले की तिथि:')
  })
})
