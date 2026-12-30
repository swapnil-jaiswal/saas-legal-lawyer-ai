// gf40 points 5 and 6: the evidence affidavit is a suit paper like the injunction application — it prints the court
// and suit number from its own questions, its own Plaintiff and Defendant labels, and its title EVIDENCE AFFIDAVIT
// (English in Hindi too until a translator confirms the Hindi formula). Invented words only.
import { describe, expect, it } from 'vitest'
import { ALL_DEFINITIONS } from './doctypes'
import { buildCaseDocument } from './buildDocument'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { buildPart } from './parts'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import type { DocTypeDefinition } from './doctype'
import type { PartValues } from './export'

const NOW = '2031-04-05T09:00:00.000Z'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null,
  caseNumber: null, deponent: null }
const def = (id: string): DocTypeDefinition => {
  const found = ALL_DEFINITIONS.find((d) => d.id === id)
  if (found === undefined) throw new Error(`no definition ${id}`)
  return found
}
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: null })
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft =>
  ({ sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, paragraphs, instruction: null, model: null, promptVersion: null }] })
const filled = (d: DocTypeDefinition, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => {
  const sections: Record<string, SectionDraft> = {}
  for (const section of d.sections) {
    sections[section.key] = sec(section.key, [para(`${section.key}-p1`, `Invented ${section.key} text.`)])
  }
  // A new draft (paperLayout 2): the evidence affidavit's own court and suit number questions, its title heading
  // and its Plaintiff and Defendant labels came with this release for a new draft only (3f46c786, 60cd9e2b).
  return { ...emptyMatter(), docTypeId: d.id as MatterBodyV1['docTypeId'], sections, paperLayout: 2,
    caseDetails: { court: 'Invented Court', caseNumber: 'Invented Case 1', advocateName: 'Invented Advocate',
      advocateEnrolment: 'ENR-1', place: 'Invented Town', date: '1 June 2030' }, ...over }
}
function build(m: MatterBodyV1, document: string): CaseDocument {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: template(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: new Map(), values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const blocksOf = (doc: CaseDocument): DocBlock[] => doc.sections.flatMap((section) => section.blocks)
const textOf = (block: DocBlock): string =>
  block.kind === 'table' || block.kind === 'pageBreak' ? '' : block.runs.map((run) => run.text).join('')
const parasOf = (doc: CaseDocument) => blocksOf(doc).filter((b) => b.kind === 'paragraph' || b.kind === 'heading')
const causeTitle = (doc: CaseDocument): readonly string[] => {
  const section = doc.sections.find((s) => s.part === 'cause_title' || s.sectionId === 'cause_title')
  return section === undefined ? [] : section.blocks.filter((b) => b.kind !== 'pageBreak' && b.kind !== 'table')
    .map(textOf)
}

describe('gf40 point 5: the evidence affidavit prints court and suit number only, like the injunction application', () => {
  it('prints the court and suit number answers and its own Plaintiff and Defendant labels', () => {
    const m = filled(def('evidence_affidavit'), { docAnswers: { court: 'Fablepur', suit_number: 'Invented Suit 1' },
      parties: [
        { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
        { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
      ] })
    const cause = causeTitle(build(m, 'evidence_affidavit'))
    // A plain typed court prints after the paper's own words (suitCourtHeading, joined): BEFORE THE COURT OF Fablepur.
    // A typed line holding the word COURT prints as typed (c39a3a0e), which courtHeading.typed.test.ts pins, so the
    // invented answer here names no court of its own.
    expect(cause.slice(0, 2)).toEqual(['BEFORE THE COURT OF Fablepur', 'Invented Suit 1'])
    expect(cause).toContain('Plaintiff')
    expect(cause).toContain('Defendant')
    expect(cause.join('\n')).not.toContain('Petitioner')
  })
})

describe('gf40 point 6: the evidence affidavit prints its title', () => {
  it('prints EVIDENCE AFFIDAVIT in English and the same English words in Hindi until confirmed', () => {
    for (const draftLanguage of ['en', 'hi'] as const) {
      const m = filled(def('evidence_affidavit'), { draftLanguage,
        docAnswers: { court: 'Invented Court', suit_number: 'Invented Suit 1' } })
      expect(parasOf(build(m, 'evidence_affidavit')).map(textOf), draftLanguage).toContain('EVIDENCE AFFIDAVIT')
    }
    expect(def('evidence_affidavit').titleHeading).toBe(true)
  })

  it('prints EVIDENCE AFFIDAVIT for a fresh draft with no answers', () => {
    const m = filled(def('evidence_affidavit'))
    expect(m.docAnswers).toBeUndefined()
    expect(parasOf(build(m, 'evidence_affidavit')).map(textOf)).toContain('EVIDENCE AFFIDAVIT')
  })
})
