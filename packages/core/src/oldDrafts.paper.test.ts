// ONE RULE: the paper of an old draft (no paperLayout 2) prints, for all 23 paper types in English and Hindi, exactly
// the text, order and numbers that 50aecd18 printed. The pin was made once by building these same drafts with the code
// of 50aecd18 (git worktree of that commit). The joined build also prints the next-side full stops, the party block
// once in the memo, appeal dates and heading, and the replication's named signature, so the pin combines both sides.
import { describe, expect, it } from 'vitest'
import { ALL_DEFINITIONS } from './doctypes'
import { buildCaseDocument } from './buildDocument'
import { paragraphLabels } from './paragraphLabels'
import { resolveExportRefs } from './exportRefs'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { COURT_TEMPLATE_DATA } from './templateData'
import expectedJson from './oldDrafts.paper.pin.json'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { DocTypeDefinition } from './doctype'
import type { DocumentId, MatterBodyV1, Paragraph, SectionDraft } from './matter'

const AT = '2099-01-01T00:00:00.000Z'
const expected = expectedJson as unknown as Record<string, string[]>
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const blockLines = (block: DocBlock): string[] => {
  if (block.kind === 'pageBreak') return []
  if (block.kind === 'table') {
    return block.rows.flatMap((row) => row.cells.flatMap((cell) => ('text' in cell.value ? [cell.value.text] : [])))
  }
  return [[block.label ?? '', ...block.runs.map((run) => run.text)].filter((text) => text !== '').join(' ')]
}
const printedLines = (doc: CaseDocument): string[] => doc.sections.flatMap((section) =>
  section.blocks.flatMap((block) => blockLines(block).map((line) =>
    `${String(section.sectionId ?? section.part ?? '')}|${block.kind}|${line}`)))
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const sec = (sectionId: string, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null, paragraphs }],
})
// An old draft of one type in one language: bench, parties, dates, a link to the verification paragraph and a typed
// court (the typed court answers where the type asks for them, the court detail elsewhere).
const oldDraftOf = (definition: DocTypeDefinition, lang: 'en' | 'hi'): MatterBodyV1 => {
  const hasVerification = definition.sections.some((section) => section.key === 'verification')
  const sections: Record<string, SectionDraft> = {}
  let linked = false
  for (const section of definition.sections) {
    let paragraphs: Paragraph[]
    if (section.key === 'verification') {
      paragraphs = [para('verification-1', 'Invented verification of the factual contents.')]
    } else if (hasVerification && !linked) {
      linked = true
      paragraphs = [para(`${section.key}-1`, 'Invented first paragraph.'),
        para(`${section.key}-link`, 'As sworn in paragraph {{para:verification-1}} of the verification.')]
    } else {
      paragraphs = [para(`${section.key}-1`, `Invented text of ${section.key}.`)]
    }
    sections[section.key] = sec(section.key, paragraphs)
  }
  const docAnswers: Record<string, string> = {}
  if (definition.causeTitleQuestions !== undefined) {
    docAnswers.court = 'Civil Judge, Fablepur'
    docAnswers.suit_number = 'Invented Suit No. 7 of 2030'
  }
  const dateValues: Record<string, string> = {}
  for (const field of definition.dateFields) dateValues[field.key] = '2030-01-10'
  return {
    kind: 'matter', version: 1, entryMode: 'full_form', docTypeId: definition.id, draftLanguage: lang,
    impugnedOrder: { text: 'Invented impugned order text.', date: '2030-01-01', authority: 'Invented Authority', reference: 'INV-1' },
    bareFacts: 'Invented bare facts.', reliefSought: 'Invented relief.', stay: { sought: false, interimRelief: '' },
    parties: [
      { id: 'p-1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'p-2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
    ],
    facts: [{ id: 'f-1', text: 'Invented fact.', source: 'bare_facts', status: 'confirmed', quote: null, createdAt: AT }],
    chronology: [],
    annexures: [{ id: 'an-1', label: 'Annexure A', description: 'Invented impugned order', date: null, attached: true,
      scanned: false, impugned: true }],
    interview: [], sections, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
    caseDetails: { court: 'Invented High Court', bench: 'Fablepur Special Bench', caseNumber: 'Inv. No. 42 of 2030',
      advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', counselFor: 'petitioner',
      deponent: 'Mirel Tandakar', place: 'Invented Town', date: '2030-01-10' },
    docAnswers, fieldValues: {}, dateValues,
  } as unknown as MatterBodyV1
}
const buildOldMatrix = (m: MatterBodyV1, document: DocumentId): string[] => {
  let n = 0
  const t = template()
  return printedLines(buildCaseDocument({
    matter: m, document, template: t, usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented filing',
    labels: paragraphLabels(m, document, t.numbering),
    values: { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', place: 'Invented Town',
      date: '2030-01-10', caseNumber: 'Inv. No. 42 of 2030', deponent: 'Mirel Tandakar' },
    now: AT, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan }))
}

describe('an old draft prints what 50aecd18 printed, for every paper type in both languages', () => {
  it('all 23 types match the text made once with the code of 50aecd18', () => {
    expect(ALL_DEFINITIONS).toHaveLength(23)
    const wrong: string[] = []
    for (const definition of ALL_DEFINITIONS) {
      for (const lang of ['en', 'hi'] as const) {
        const key = `${definition.id}|${lang}`
        const lines = buildOldMatrix(oldDraftOf(definition, lang), definition.id as DocumentId)
        const want = expected[key]
        if (want === undefined) { wrong.push(`${key}: no pinned text`); continue }
        if (JSON.stringify(lines) !== JSON.stringify(want)) {
          const at = lines.findIndex((line, i) => line !== want[i])
          const i = at < 0 ? Math.min(lines.length, want.length) : at
          wrong.push(`${key}: first difference at line ${String(i + 1)}: got ${JSON.stringify(lines[i])}, wanted ${JSON.stringify(want[i])}`)
        }
      }
    }
    expect(wrong).toEqual([])
  })
})
