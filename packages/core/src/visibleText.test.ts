// Text that shows nothing on paper is empty everywhere: filedUnder, the export gate and the built document agree.
// Real text is kept exactly as typed, including invisible marks inside it (Hindi needs ZWJ and ZWNJ).
import { describe, expect, it } from 'vitest'
import { hasVisibleText } from './visibleText'
import { filedUnderAnswer } from './filedUnder'
import { exportGate } from './exportGate'
import { buildCaseDocument } from './buildDocument'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { buildPart, BLANK_DETAIL } from './parts'
import { paragraphLabels } from './paragraphLabels'
import { ALL_DEFINITIONS } from './doctypes'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { Basis, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import type { DocTypeDefinition } from './doctype'
import type { AnnexureReport, PartValues } from './export'

const NOW = '2031-04-05T09:00:00.000Z'
const ID = 'injunction_application'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const values: PartValues = { advocateName: 'Zorvan Quillfeather', advocateEnrolment: 'UP/0000/2099',
  place: 'Lucknow', date: '2031-04-05', caseNumber: 'Invented Suit No. 1 of 2031', deponent: 'Zorvan Quillfeather' }
const completeAnnexures: AnnexureReport = { items: [], complete: true }
const def = (id: string): DocTypeDefinition => {
  const found = ALL_DEFINITIONS.find((d) => d.id === id)
  if (found === undefined) throw new Error(`no definition ${id}`)
  return found
}
const para = (id: string, text: string, basis: Basis | null = 'records'): Paragraph =>
  ({ id, text, factIds: [], basis })
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft =>
  ({ sectionId, status: 'approved', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, paragraphs, instruction: null, model: null, promptVersion: null }] })
const filled = (d: DocTypeDefinition, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => {
  const sections: Record<string, SectionDraft> = {}
  for (const section of d.sections) {
    sections[section.key] = sec(section.key, [para(`${section.key}-1`, `Invented ${section.key} text.`)])
  }
  return { ...emptyMatter(), docTypeId: d.id, sections, parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ], caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented Case 1' }, ...over }
}
const injSections = (over: Record<string, SectionDraft> = {}): Record<string, SectionDraft> => {
  const keys: SectionId[] = ['brief_facts', 'prima_facie_case', 'balance_of_convenience', 'irreparable_injury',
    'urgency_and_ex_parte_relief', 'injunction_prayer', 'application_affidavit']
  const out: Record<string, SectionDraft> = {}
  for (const key of keys) {
    out[key] = over[key] ?? sec(key, [para(`${key}-1`, `Invented ${key} paragraph.`)])
  }
  return out
}
const injectMatter = (over: Partial<MatterBodyV1> = {}, sections: Record<string, SectionDraft> = injSections()): MatterBodyV1 => {
  const base = filled(def(ID))
  return {
    ...base, sections,
    // A new draft (paperLayout 2): the brief facts block for empty text came with this release (ff109d0a); an old
    // draft only warns there (exportGate.ts OLD_BLOCKING_SECTION_KEYS, b75b730d).
    paperLayout: 2,
    // The deponent's particulars the sworn opening line prints, so this fixture does not count as a blank opening.
    parties: [...base.parties, { id: 'd1', role: 'deponent', order: 2, name: 'Kavren Solwick', age: '40',
      parentage: 'son of Invented Father', address: 'Invented Address', aliases: [], description: '' }],
    docAnswers: { filed_under: 'Order XXXIX Rules 1 and 2 of the Invented Code, 1908',
      court: 'In the Court of the Civil Judge, Lucknow', suit_number: 'Invented Suit No. 17 of 2031',
      subject_matter: 'Invented plot 5', act_restrained: 'Invented demolition of the boundary wall' },
    ...over,
  }
}
function build(m: MatterBodyV1, document: string): CaseDocument {
  let n = 0
  const t = template()
  return buildCaseDocument({
    matter: m, document, template: t, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: paragraphLabels(m, document, t.numbering), values, now: NOW,
    newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const gateOf = (m: MatterBodyV1, document: string) => exportGate({
  matter: m, documentId: document, template: template(), unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: completeAnnexures,
  importPending: false, defects: [],
})
const gateItem = (g: ReturnType<typeof exportGate>, id: string) =>
  g.items.find((item) => item.id === id)
const blocksOf = (doc: CaseDocument): DocBlock[] => doc.sections.flatMap((section) => section.blocks)
const textOf = (block: DocBlock): string =>
  block.kind === 'table' || block.kind === 'pageBreak' ? '' : block.runs.map((run) => run.text).join('')
const parasOf = (doc: CaseDocument) => blocksOf(doc).filter((b) => b.kind === 'paragraph' || b.kind === 'heading')
const texts = (doc: CaseDocument): string[] => parasOf(doc).map(textOf)
const headings = (doc: CaseDocument): string[] => blocksOf(doc)
  .filter((block) => block.kind === 'heading').map(textOf)

// Every blank character named in the brief, plain whitespace, mixes, and a combining mark with no base.
const BLANKS: readonly string[] = [
  '\u200B', '\u200C', '\u200D', '\u2060', '\uFEFF', '\u00AD', '\u180E', '\u034F', '\u2800', '\u3164',
  '\uFE0F', '\uFFA0', '\u115F', '\u00A0', '\u3000', ' ', '   ', '\t', '\n', '\r\n',
  '\u200B\u200C\u200D\u2060', ' \u200B\t\n\u00A0\u3000', '\u200D\uFE0F\u2800', '\u0301', '\u0301\u0302',
]

describe('hasVisibleText', () => {
  it('is false for every blank character and every non-string, and never throws', () => {
    for (const blank of BLANKS) {
      expect(hasVisibleText(blank), JSON.stringify(blank)).toBe(false)
    }
    for (const value of [null, undefined, 0, 1, true, false, {}, [], Symbol('x'), () => ''] as unknown[]) {
      expect(() => hasVisibleText(value)).not.toThrow()
      expect(hasVisibleText(value)).toBe(false)
    }
  })

  it('is true for one visible letter, digit or punctuation mark, alone or among blanks', () => {
    for (const visible of ['A', 'a', '1', 'ध', '-', '।', 'a\u0301']) {
      expect(hasVisibleText(visible), visible).toBe(true)
      for (const blank of BLANKS) {
        expect(hasVisibleText(`${blank}${visible}${blank}`), `${JSON.stringify(blank)} + ${visible}`).toBe(true)
      }
    }
    // Hindi with ZWJ and ZWNJ is real text.
    expect(hasVisibleText('न्यायालय क्\u200Dषेत्र')).toBe(true)
    expect(hasVisibleText('न्यायालय क्\u200Cषेत्र')).toBe(true)
  })
})

describe('filedUnder, the gate and the built document agree on empty text', () => {
  it.each(BLANKS)('treats %j as no Filed under answer in the reading, the gate and the file', (blank) => {
    const d = def('misc_application')
    const m = filled(d, { docAnswers: { filed_under: blank } })
    expect(filedUnderAnswer(m, d)).toBe('')
    const g = gateOf(m, d.id)
    expect(gateItem(g, 'filed_under_missing')?.status).toBe('block')
    expect(g.blockedBy).toContain('filed_under_missing')
    const doc = build(m, d.id)
    expect(texts(doc)).toContain(`UNDER ${BLANK_DETAIL}`)
    if (blank !== '') expect(texts(doc)).not.toContain(`UNDER ${blank}`)
    expect(doc.warnings.some((w) => w.code === 'placeholder_missing' && w.detail === 'filed_under')).toBe(true)
  })

  it.each(BLANKS)('keeps the older filled answer when a newer answer is %j', (blank) => {
    const d = def('first_appeal')
    const older = 'Section 5 of the Invented Limitation Act'
    const m = filled(d, {
      interview: [
        { key: 'filed_under', answer: older, notApplicable: false, answeredAt: NOW },
        { key: 'filed_under', answer: blank, notApplicable: false, answeredAt: NOW },
      ],
    })
    expect(filedUnderAnswer(m, d)).toBe(older)
    const blankFirst = filled(d, {
      interview: [
        { key: 'filed_under', answer: blank, notApplicable: false, answeredAt: NOW },
        { key: 'filed_under', answer: older, notApplicable: false, answeredAt: NOW },
      ],
    })
    expect(filedUnderAnswer(blankFirst, d)).toBe(older)
    const misc = def('misc_application')
    const fromPanel = filled(misc, {
      docAnswers: { filed_under: blank },
      interview: [{ key: 'filed_under', answer: older, notApplicable: false, answeredAt: NOW }],
    })
    expect(filedUnderAnswer(fromPanel, misc)).toBe(older)
  })

  it.each(BLANKS)('keeps a visible answer with %j inside, exactly as typed, through all three', (blank) => {
    const d = def('misc_application')
    const answer = `Section${blank}151 of the Invented Act`
    const m = filled(d, { docAnswers: { filed_under: answer } })
    expect(filedUnderAnswer(m, d)).toBe(answer)
    const g = gateOf(m, d.id)
    expect(gateItem(g, 'filed_under_missing')?.status).toBe('pass')
    expect(build(m, d.id).sections.length).toBeGreaterThan(0)
    expect(texts(build(m, d.id))).toContain(`UNDER ${answer}`)
  })

  it('prints one visible letter among blanks as text, and Hindi with ZWJ, digits and punctuation', () => {
    const d = def('misc_application')
    const answers = ['\u200B-\u200C', '\u200B1\u2060', '\u200Bधारा 151\u200D',
      'न्यायालय क्\u200Dषेत्र \u200Cमें याचिका 2031']
    for (const answer of answers) {
      const m = filled(d, { docAnswers: { filed_under: answer } })
      expect(filedUnderAnswer(m, d)).toBe(answer)
      expect(gateItem(gateOf(m, d.id), 'filed_under_missing')?.status).toBe('pass')
      expect(texts(build(m, d.id))).toContain(`UNDER ${answer}`)
    }
  })

  it.each(BLANKS)('a section holding only %j is empty in the gate and prints no heading or paragraph', (blank) => {
    // Optional urgency section: the gate calls it empty and passes; the builder drops the heading and paragraph.
    const urgency = injSections({ urgency_and_ex_parte_relief: sec('urgency_and_ex_parte_relief', [para('u1', blank)]) })
    const m = injectMatter({}, urgency)
    const g = gateOf(m, ID)
    expect(gateItem(g, 'sections_missing')?.status).toBe('pass')
    expect(g.canExport).toBe(true)
    const doc = build(m, ID)
    expect(headings(doc)).not.toContain('Urgency and ex parte relief')
    expect(texts(doc)).not.toContain(blank)
    // Brief facts is required too: the gate blocks with its heading named; the builder prints no heading or paragraph.
    const brief = injSections({ brief_facts: sec('brief_facts', [para('b1', blank)]) })
    const mb = injectMatter({}, brief)
    const gb = gateOf(mb, ID)
    expect(gateItem(gb, 'sections_missing')?.status).toBe('block')
    expect(gateItem(gb, 'sections_missing')?.detail).toContain('Brief facts')
    expect(gb.canExport).toBe(false)
    const docb = build(mb, ID)
    expect(headings(docb)).not.toContain('Brief facts')
    expect(texts(docb)).not.toContain(blank)
    // A blocking section: the gate blocks and the builder prints no heading and no paragraph.
    const prima = injSections({ prima_facie_case: sec('prima_facie_case', [para('p1', blank)]) })
    const mp = injectMatter({}, prima)
    const gp = gateOf(mp, ID)
    expect(gateItem(gp, 'sections_missing')?.status).toBe('block')
    expect(gateItem(gp, 'sections_missing')?.detail).toContain('Prima facie case')
    expect(gp.canExport).toBe(false)
    const docp = build(mp, ID)
    expect(headings(docp)).not.toContain('Prima facie case')
    expect(texts(docp)).not.toContain(blank)
  })

  it.each(BLANKS)('a required Court or Suit number of only %j blocks and prints the blank', (blank) => {
    const courtM = injectMatter({ docAnswers: { filed_under: 'Order XXXIX Rules 1 and 2',
      court: blank, suit_number: 'Invented Suit No. 17 of 2031', subject_matter: 'Invented plot 5',
      act_restrained: 'Invented demolition' } })
    const cg = gateOf(courtM, ID)
    expect(gateItem(cg, 'required_answer_missing')?.status).toBe('block')
    expect(gateItem(cg, 'required_answer_missing')?.detail).toContain('Court')
    expect(texts(build(courtM, ID))).toContain(BLANK_DETAIL)
    if (blank !== '') expect(texts(build(courtM, ID))).not.toContain(blank)
    const suitM = injectMatter({ docAnswers: { filed_under: 'Order XXXIX Rules 1 and 2',
      court: 'In the Court of the Civil Judge, Lucknow', suit_number: blank, subject_matter: 'Invented plot 5',
      act_restrained: 'Invented demolition' } })
    const sg = gateOf(suitM, ID)
    expect(gateItem(sg, 'required_answer_missing')?.status).toBe('block')
    expect(gateItem(sg, 'required_answer_missing')?.detail).toContain('Suit number and date of filing')
    expect(texts(build(suitM, ID))).toContain(BLANK_DETAIL)
  })
})
