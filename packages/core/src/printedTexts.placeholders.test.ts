// Placeholder-like text the advocate can type: the builder and the checks read the same forms. A known template
// placeholder with spaces inside is filled exactly like one without spaces. An unknown placeholder or a single-brace
// placeholder that the builder prints as it stands is reported by the existing placeholder message. Ordinary
// bracketed text ("[sic]", "(1)", "{" alone) is not reported.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { exportGate } from './exportGate'
import { leftoverPlaceholders } from './exportRefs'
import { printedTexts } from './printedTexts'
import { buildPart, BLANK_DETAIL } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { withStayTitleOverride, applyStayTitleOverride, readStayTitleOverride } from './stayTitle'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { ExportGateInput, PartContext, PartValues } from './export'
import type { MatterBodyV1, SectionDraft, SectionId, DocumentId } from './matter'

const AT = '2099-01-01T00:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const VALUES: PartValues = { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', place: 'Invented Town',
  date: '2030-01-10', caseNumber: 'Zq 1', deponent: 'Invented Deponent' }
const sec = (sectionId: SectionId, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-1`, text, factIds: [], basis: 'records' }] }],
})
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '', paperLayout: 2,
  stay: { sought: true, interimRelief: '' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Zq 1', advocateName: 'Invented Advocate',
    advocateEnrolment: 'ENR-1', counselFor: 'petitioner', deponent: 'Invented Deponent', place: 'Invented Town',
    date: '2030-01-10', applicationNumber: 'Zq-App-7' },
  ...over,
})
const gate = (m: MatterBodyV1, document: DocumentId = 'stay', template: CourtTemplateV1 = tpl()) => exportGate({
  matter: m, template, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: { items: [], complete: true }, importPending: false, defects: [], documentId: document,
} as ExportGateInput)
const item = (g: ReturnType<typeof gate>, id: string) => g.items.find((one) => one.id === id)
const stayTitleTexts = (m: MatterBodyV1, t: CourtTemplateV1 = tpl()): string[] => {
  let n = 0
  const ctx: PartContext = { matter: m, template: applyStayTitleOverride(t, readStayTitleOverride(m)),
    labels: new Map(), values: VALUES }
  const built = buildPart('stay_title', ctx, () => `id-${++n}`)
  return built.blocks.flatMap((b) => (b.kind === 'paragraph' || b.kind === 'heading'
    ? [b.runs.map((r) => r.text).join('')] : []))
}
const build = (m: MatterBodyV1, t: CourtTemplateV1, document: DocumentId = 'stay'): string[] => {
  let n = 0
  const doc = buildCaseDocument({
    matter: m, document, template: t, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: new Map(), values: VALUES, now: AT, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
  return doc.sections.flatMap((section) => section.blocks.flatMap((b) => {
    if (b.kind === 'pageBreak') return []
    if (b.kind === 'table') return b.rows.flatMap((row) => row.cells.flatMap((cell) => ('text' in cell.value ? [cell.value.text] : [])))
    return b.runs.map((run) => run.text)
  }))
}

describe('placeholder forms in the builder and the checks', () => {
  it('fills a known placeholder written with spaces inside, as the builder fills one without spaces', () => {
    const m = withStayTitleOverride(matter(), ['{{ court }}', '{{parties}}'])
    expect(stayTitleTexts(m)).toEqual(expect.arrayContaining(['Invented Court', '1. Zorvan Quillfeather', '1. Mirel Tandakar']))
    expect(item(gate(m), 'placeholder_left')?.status).toBe('pass')
  })

  it('reports an unknown placeholder with spaces inside by the existing placeholder message', () => {
    const m = withStayTitleOverride(matter(), ['In re {{ petitioner }}'])
    expect(stayTitleTexts(m)).toEqual([`In re ${BLANK_DETAIL}`])
    expect(item(gate(m), 'placeholder_left')).toEqual({ id: 'placeholder_left', status: 'block',
      detail: ['Stay title, line 1: a placeholder is still in the text here. Write the words out, or remove it.'] })
  })

  it('reports a single-brace placeholder-like text that would print as it stands', () => {
    const m = withStayTitleOverride(matter(), ['In re { court }'])
    expect(stayTitleTexts(m)).toEqual(['In re { court }'])
    expect(item(gate(m), 'placeholder_left')?.status).toBe('block')
    for (const text of ['[sic]', '(1)', '{', 'Plain words and [sic] at (1) with a { alone.'])
      expect(leftoverPlaceholders(text), text).toEqual([])
  })

  it('reads placeholders in headings, which the builder prints as they stand', () => {
    const t = tpl(); t.sectionTitles = { ...t.sectionTitles, facts: '{{ court }} FACTS' }
    const m = matter({ docTypeId: 'petition', sections: { facts: sec('facts', 'Invented fact.') } })
    expect(build(m, t, 'petition')).toContain('{{ court }} FACTS')
    expect(printedTexts(m, 'petition', t).some((one) => one.text === '{{ court }} FACTS')).toBe(true)
    expect(item(gate(m, 'petition', t), 'placeholder_left')?.status).toBe('block')
    const fine = tpl(); fine.sectionTitles = { ...fine.sectionTitles, facts: 'FACTS [sic]' }
    expect(item(gate(m, 'petition', fine), 'placeholder_left')?.status).toBe('pass')
  })

  it('reads typed custom texts of a cause title and reports a placeholder in them', () => {
    const m = matter({ docTypeId: 'injunction_application',
      docAnswers: { court: '{{ court }}', suit_number: 'Suit No. { court }' } })
    expect(item(gate(m, 'injunction_application'), 'placeholder_left')?.status).toBe('block')
    expect(printedTexts(m, 'injunction_application', tpl()).map((one) => one.text))
      .toEqual(expect.arrayContaining(['BEFORE THE COURT OF {{ court }}', 'Suit No. { court }']))
  })

  it('reports a placeholder-like text in a paragraph of a drafted section', () => {
    for (const text of ['See {{ petitioner }} here.', 'See { court } here.']) {
      const m = matter({ docTypeId: 'petition', sections: { facts: sec('facts', text) } })
      expect(item(gate(m, 'petition'), 'placeholder_left')?.status, text).toBe('block')
    }
  })

  it('handles a hostile long text fast and without throwing', () => {
    const text = `${'a '.repeat(60000)}{{ petitioner }}{ court }`
    const m = matter({ docTypeId: 'stay', sections: { stay_application: sec('stay_application', text) } })
    const started = Date.now()
    expect(leftoverPlaceholders(text)).toEqual(['marker'])
    expect(item(gate(m), 'placeholder_left')?.status).toBe('block')
    expect(Date.now() - started).toBeLessThan(2000)
  })

  it('does not count a paragraph or a printOnlyWithText section that holds only leftover marks', () => {
    const twoParagraphs: SectionDraft = {
      sectionId: 'stay_affidavit', status: 'approved', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: [
          { id: 'a1', text: 'The deponent states the facts.', factIds: [], basis: 'records' },
          { id: 'a2', text: '}}', factIds: [], basis: 'records' },
        ] }],
    }
    const m = matter({ sections: { stay_affidavit: twoParagraphs, brief_facts: sec('brief_facts', '[[]]') } })
    const stay = printedTexts(m, 'stay', tpl())
    expect(stay.some((one) => one.itemId === 'a1')).toBe(true)
    expect(stay.some((one) => one.itemId === 'a2')).toBe(false)
    expect(printedTexts(m, 'injunction_application', tpl()).some((one) => one.sectionId === 'brief_facts')).toBe(false)
  })
})
