// Gate references, printed headings and the shared visible-text rule: the gate, the labels and the builder agree.
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import { printedTexts } from './printedTexts'
import { paragraphLabels } from './paragraphLabels'
import { buildCaseDocument } from './buildDocument'
import { resolveExportRefs } from './exportRefs'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { ALL_DEFINITIONS } from './doctypes'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import type { ExportGateInput } from './export'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { Basis, DocumentId, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const AT = '2099-01-01T00:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string, basis: Basis | null = 'records'): Paragraph =>
  ({ id, text, factIds: [], basis })
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }],
})
const baseMatter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(),
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', address: 'Invented Address One', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', address: 'Invented Address Two', aliases: [], description: '' },
  ],
  caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented No. 1',
    advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', counselFor: 'petitioner',
    deponent: 'Zorvan Quillfeather', place: 'Invented Town', date: '2030-01-10' },
  ...over,
})
const gateOf = (m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1 = tpl()) => exportGate({
  matter: m, documentId: document, template, unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
  importPending: false, defects: [],
} as ExportGateInput)
const item = (g: ReturnType<typeof exportGate>, id: string) => g.items.find((one) => one.id === id)
const build = (m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1 = tpl()): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: paragraphLabels(m, document, template.numbering), values: {
      advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', place: 'Invented Town',
      date: '2030-01-10', caseNumber: 'Invented No. 1', deponent: 'Zorvan Quillfeather',
    }, now: AT, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const textOf = (b: DocBlock): string =>
  b.kind === 'table' || b.kind === 'pageBreak' ? '' : b.runs.map((run) => run.text).join('')
const printedHeadings = (doc: CaseDocument): string[] =>
  doc.sections.flatMap((s) => s.blocks).filter((b) => b.kind === 'heading').map(textOf)

describe('a broken paragraph reference', () => {
  it('prints the blank the file prints, so the section is not missing text and the download blocks under refs_missing', () => {
    const m = baseMatter({ docTypeId: 'petition', sections: {
      facts: sec('facts', [para('f1', '{{para:gone}}')]),
    } })
    const g = gateOf(m, 'petition')
    expect(item(g, 'sections_missing')?.detail ?? []).not.toContain('facts')
    expect(item(g, 'refs_missing')?.status).toBe('block')
    expect(item(g, 'refs_missing')?.detail).toEqual(['Facts: 1 reference'])
    expect(g.canExport).toBe(false)
  })

  it('treats a reference to a paragraph that does not print as broken and gives it no label', () => {
    for (const blank of ['   ', '\u200B', '\u200D']) {
      const m = baseMatter({ docTypeId: 'counter_affidavit', sections: {
        preliminary_submissions: sec('preliminary_submissions', [
          para('ps1', 'Invented first paragraph.'),
          para('ps2', blank),
          para('ps3', 'Invented third paragraph.'),
        ]),
        para_wise_reply: sec('para_wise_reply', [para('pr1', 'See {{para:ps2}} and {{para:ps3}}.')]),
      } })
      const labels = paragraphLabels(m, 'counter_affidavit', tpl().numbering)
      expect(labels.has('ps2')).toBe(false)
      expect(labels.get('ps1')).toBe('1')
      expect(labels.get('ps3')).toBe('2')
      expect(labels.get('pr1')).toBe('3')
      const g = gateOf(m, 'counter_affidavit')
      expect(item(g, 'refs_missing')?.status).toBe('block')
      expect(item(g, 'refs_missing')?.detail).toEqual(['Para-wise reply to the writ petition: 1 reference'])
      const doc = build(m, 'counter_affidavit')
      const printed = doc.sections.flatMap((s) => s.blocks)
        .flatMap((b) => (b.kind === 'paragraph' && b.label !== null
          ? [`${b.label}:${b.runs.map((r) => r.text).join('')}`] : []))
      // An old draft prints the bare number, as 1.57.0 did; a new draft prints the definition's dotted number.
      expect(printed).toContain('1:Invented first paragraph.')
      expect(printed).toContain('2:Invented third paragraph.')
      expect(printed).toContain('3:See __________ and 2.')
      const fresh = build({ ...m, paperLayout: 2 }, 'counter_affidavit')
      const freshPrinted = fresh.sections.flatMap((s) => s.blocks)
        .flatMap((b) => (b.kind === 'paragraph' && b.label !== null
          ? [`${b.label}:${b.runs.map((r) => r.text).join('')}`] : []))
      expect(freshPrinted).toContain('1.:Invented first paragraph.')
      expect(freshPrinted).toContain('2.:Invented third paragraph.')
      expect(freshPrinted).toContain('3.:See __________ and 2.')
    }
  })
})

describe('headings of empty sections that do not print', () => {
  it('does not report a placeholder in the heading of an empty optional section', () => {
    const t = tpl()
    t.sectionTitles = { ...t.sectionTitles,
      urgency_and_ex_parte_relief: '{{ court }} URGENCY' } as CourtTemplateV1['sectionTitles']
    const m = baseMatter({ docTypeId: 'injunction_application',
      docAnswers: { filed_under: 'Order XXXIX Rules 1 and 2', court: 'Invented Court', suit_number: 'Invented Suit',
        subject_matter: 'Invented plot 5', act_restrained: 'Invented demolition' },
      sections: {
        brief_facts: sec('brief_facts', [para('bf1', 'Invented brief facts.')]),
        prima_facie_case: sec('prima_facie_case', [para('pf1', 'Invented prima facie case.')]),
        balance_of_convenience: sec('balance_of_convenience', [para('bc1', 'Invented balance.')]),
        irreparable_injury: sec('irreparable_injury', [para('ii1', 'Invented injury.')]),
        urgency_and_ex_parte_relief: sec('urgency_and_ex_parte_relief', [para('u1', '   ')]),
        injunction_prayer: sec('injunction_prayer', [para('ip1', 'Invented prayer.')]),
        application_affidavit: sec('application_affidavit', [para('aa1', 'Invented affidavit.')]),
      } })
    expect(printedHeadings(build(m, 'injunction_application', t))).not.toContain('{{ court }} URGENCY')
    expect(printedTexts(m, 'injunction_application', t).some((one) => one.text === '{{ court }} URGENCY')).toBe(false)
    const g = gateOf(m, 'injunction_application', t)
    expect(item(g, 'placeholder_left')?.status).toBe('pass')
    expect(g.canExport).toBe(true)
  })
})

describe('the shared visible-text rule in printedTexts', () => {
  it('ignores a case detail and deponent that hold only invisible characters, as the builder does', () => {
    for (const blank of ['\u200B', '\u200D', '\u00A0']) {
      const m = baseMatter({ docTypeId: 'petition', caseDetails: {
        ...baseMatter().caseDetails, date: blank, deponent: blank,
      }, sections: { facts: sec('facts', [para('f1', 'Invented facts.')]) } })
      const texts = printedTexts(m, 'petition', tpl())
      expect(texts.some((one) => one.sectionId === 'cause_title' && one.itemId === 'date')).toBe(false)
      expect(texts.some((one) => one.place.startsWith('Affidavit opening') && one.text === blank)).toBe(false)
    }
  })
})

describe('every document type with a correct invented draft is not newly blocked', () => {
  it('allows the download for every definition', () => {
    expect(ALL_DEFINITIONS).toHaveLength(23)
    for (const definition of ALL_DEFINITIONS) {
      const sections: Record<string, SectionDraft> = {}
      for (const section of definition.sections) {
        if (section.source !== 'model') continue
        sections[section.key] = sec(section.key, [para(`${section.key}-1`, `Invented ${section.key} text.`, 'records')])
      }
      const docAnswers: Record<string, string | boolean> = {}
      for (const q of definition.questions) {
        if (q.required === true) docAnswers[q.key] = q.kind === 'yes_no' ? true : `Invented ${q.label}`
      }
      if (definition.causeTitleQuestions !== undefined) {
        docAnswers[definition.causeTitleQuestions.court] = 'In the Court of the Civil Judge, Lucknow'
        docAnswers[definition.causeTitleQuestions.suitNumber] = 'Invented Suit No. 17 of 2031'
      }
      if (definition.id === 'injunction_application') {
        docAnswers.filed_under = 'Order XXXIX Rules 1 and 2 read with Section 151'
        docAnswers.ex_parte_ad_interim = false
      }
      const dateValues: Record<string, string> = {}
      for (const field of definition.dateFields) dateValues[field.key] = '2030-01-10'
      const m = baseMatter({
        docTypeId: definition.id,
        sections,
        docAnswers: docAnswers as MatterBodyV1['docAnswers'],
        interview: [{ key: 'filed_under', answer: 'Section 1 of the Invented Act', notApplicable: false, answeredAt: AT }],
        fieldValues: definition.family === 'appeal' ? { court_fee: 'Rs 5,000' } : {},
        dateValues,
        annexures: definition.family === 'appeal'
          ? [{ id: 'an-1', label: 'A-1', description: 'Invented impugned order', date: null, attached: true, scanned: false, impugned: true }]
          : [],
      })
      const g = gateOf(m, definition.id)
      expect(g.blockedBy, definition.id).toEqual([])
      expect(g.canExport, definition.id).toBe(true)
    }
  })
})
