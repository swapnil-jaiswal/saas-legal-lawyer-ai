// A paragraph that prints nothing once the export clean-up has run is empty for numbering, references, the screen, the
// gate and the Word file alike; real words, bracketed words and placeholders still print exactly as before.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildSectionRequest } from './sections'
import { exportGate } from './exportGate'
import { printedTexts } from './printedTexts'
import { paragraphLabels } from './paragraphLabels'
import { resolveExportRefs } from './exportRefs'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { Basis, DocumentId, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import type { ExportGateInput } from './export'

const AT = '2099-01-01T00:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string, basis: Basis | null = 'records'): Paragraph => ({ id, text, factIds: [], basis })
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }],
})
const baseMatter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(),
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented No. 1',
    advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', counselFor: 'petitioner',
    deponent: 'Zorvan Quillfeather', place: 'Invented Town', date: '2030-01-10' },
  ...over,
})
const gateOf = (m: MatterBodyV1, document: DocumentId) => exportGate({
  matter: m, documentId: document, template: tpl(), unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
  importPending: false, defects: [],
} as ExportGateInput)
const gateItem = (g: ReturnType<typeof exportGate>, id: string) => g.items.find((one) => one.id === id)
const build = (m: MatterBodyV1, document: DocumentId): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: paragraphLabels(m, document, tpl().numbering), values: {
      advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', place: 'Invented Town',
      date: '2030-01-10', caseNumber: 'Invented No. 1', deponent: 'Zorvan Quillfeather',
    }, now: AT, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const textOf = (b: DocBlock): string =>
  b.kind === 'table' || b.kind === 'pageBreak' ? '' : b.runs.map((run) => run.text).join('')
const blocksOf = (doc: CaseDocument): DocBlock[] => doc.sections.flatMap((s) => s.blocks)

describe('a paragraph empty once the export clean-up has run', () => {
  it.each(['[[ ]]', '[[]]', '\u200B'])('takes no number and a reference to it is reported like one to a deleted paragraph (%j)', (blank) => {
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
    expect(gateItem(g, 'refs_missing')?.status).toBe('block')
    expect(gateItem(g, 'refs_missing')?.detail).toEqual(['Para-wise reply to the writ petition: 1 reference'])
    const doc = build(m, 'counter_affidavit')
    const printed = blocksOf(doc).flatMap((b) => (b.kind === 'paragraph' && b.label !== null
      ? [`${b.label}:${b.runs.map((r) => r.text).join('')}`] : []))
    // An old draft prints the bare number, as 1.57.0 did; a new draft prints the definition's dotted number.
    expect(printed).toContain('1:Invented first paragraph.')
    expect(printed).toContain('2:Invented third paragraph.')
    expect(printed).toContain('3:See __________ and 2.')
    expect(printed.some((line) => line.startsWith('3:See') && line.includes(blank))).toBe(false)
    const fresh = build({ ...m, paperLayout: 2 }, 'counter_affidavit')
    const freshPrinted = blocksOf(fresh).flatMap((b) => (b.kind === 'paragraph' && b.label !== null
      ? [`${b.label}:${b.runs.map((r) => r.text).join('')}`] : []))
    expect(freshPrinted).toContain('1.:Invented first paragraph.')
    expect(freshPrinted).toContain('2.:Invented third paragraph.')
    expect(freshPrinted).toContain('3.:See __________ and 2.')
    expect(freshPrinted.some((line) => line.startsWith('3.:See') && line.includes(blank))).toBe(false)
  })

  it.each(['[[ ]]', '[[]]', '\u200B'])('prints no verification heading, Place and Date, or index row for %j alone', (blank) => {
    const facts = sec('facts', [para('f1', 'Invented fact.')])
    const m = baseMatter({ docTypeId: 'petition', sections: { facts, verification: sec('verification', [para('v1', blank)]) } })
    const without = baseMatter({ docTypeId: 'petition', sections: { facts } })
    const doc = build(m, 'petition')
    expect(doc.sections.some((s) => s.part === 'verification_block')).toBe(false)
    const texts = blocksOf(doc).map(textOf)
    expect(texts).not.toContain('VERIFICATION')
    // The whole file is the file built with no verification section at all: its Place and Date and heading are gone.
    expect(texts).toEqual(blocksOf(build(without, 'petition')).map(textOf))
    expect(printedTexts(m, 'petition', tpl()).some((one) => one.place.includes('Verification'))).toBe(false)
  })

  it('still prints text with real words, bracketed words and a placeholder', () => {
    for (const text of ['[[Invented words]].', 'See [date] for details.', 'Invented {{place}} words.']) {
      const m = baseMatter({ docTypeId: 'counter_affidavit', sections: {
        preliminary_submissions: sec('preliminary_submissions', [para('ps1', text)]),
      } })
      expect(paragraphLabels(m, 'counter_affidavit', tpl().numbering).get('ps1')).toBe('1')
      expect(blocksOf(build(m, 'counter_affidavit')).map(textOf).join(' ')).not.toBe('')
    }
  })
})

describe('a blank paragraph of a sworn section', () => {
  it.each(['   ', '\u200B', '[[ ]]'])('does not stop the drafting request for a basis (%j)', (blank) => {
    const m = baseMatter({ sections: {
      verification: sec('verification', [para('v1', blank, null)]),
    } })
    const request = () => buildSectionRequest({ m, matterId: 'mat-1', sectionId: 'verification', instruction: null,
      requestId: 'req-1', passageText: () => null })
    expect(request).not.toThrow()
  })

  it('still stops a printed paragraph without a basis', () => {
    const m = baseMatter({ sections: {
      verification: sec('verification', [para('v1', 'Invented sworn text.', null)]),
    } })
    const request = () => buildSectionRequest({ m, matterId: 'mat-1', sectionId: 'verification', instruction: null,
      requestId: 'req-1', passageText: () => null })
    expect(request).toThrow(/needs a basis/)
  })
})

describe('the deponent named in the party register', () => {
  it.each(['', ' ', '\u200B'])('is not named as a missing detail when the typed deponent is %j', (blank) => {
    const m = baseMatter({ docTypeId: 'petition', caseDetails: {
      court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented No. 1',
      advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', counselFor: 'petitioner',
      deponent: blank, place: 'Invented Town', date: '2030-01-10',
    }, parties: [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
      { id: 'd1', role: 'deponent', order: 3, name: 'Olvane Drustikar', aliases: [], description: '' },
    ], sections: { facts: sec('facts', [para('f1', 'Invented fact.')]) } })
    expect(gateItem(gateOf(m, 'petition'), 'details_missing')?.detail).not.toContain('deponent')
  })

  it('is still named when the register has no deponent', () => {
    const m = baseMatter({ docTypeId: 'petition', caseDetails: {
      court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented No. 1',
      advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', counselFor: 'petitioner',
      deponent: '', place: 'Invented Town', date: '2030-01-10',
    }, sections: { facts: sec('facts', [para('f1', 'Invented fact.')]) } })
    expect(gateItem(gateOf(m, 'petition'), 'details_missing')?.detail).toContain('deponent')
  })
})
