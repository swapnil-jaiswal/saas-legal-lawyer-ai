// The paper title heads the cause title: in every appeal, every saved paper order and both languages, the title
// stands directly with the cause title on the paper and in the Word file, and the index page field points at it.
// Invented names, dates and lines only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from '@arzi/core/buildDocument'
import { buildIndexPlan } from '@arzi/core/indexPlan'
import { buildPart } from '@arzi/core/parts'
import { resolveExportRefs } from '@arzi/core/exportRefs'
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData'
import { paragraphLabels } from '@arzi/core/paragraphLabels'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import type { CaseDocument, DocBlock } from '@arzi/core/document'
import type { DocumentId, MatterBodyV1, Paragraph, SectionDraft } from '@arzi/core/matter'
import type { PartValues } from '@arzi/core/export'
import { buildDocxParts } from './docxXml'

const AT = '2030-01-10T10:00:00.000Z'
const VALUES: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null,
  caseNumber: null, deponent: null }
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const sec = (sectionId: string, texts: string[]): SectionDraft => ({
  sectionId: sectionId as SectionDraft['sectionId'], status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs: texts.map((text, at) => para(`${sectionId}-${String(at + 1)}`, text)),
    instruction: null, model: null, promptVersion: null }],
})
const APPEALS: readonly { id: DocumentId; extra: readonly string[] }[] = [
  { id: 'first_appeal', extra: [] },
  { id: 'second_appeal', extra: ['questions_of_law'] },
  { id: 'fafo', extra: [] },
  { id: 'special_appeal', extra: [] },
]
const ORDERS: readonly (readonly string[] | undefined)[] = [
  undefined,
  ['index', 'memo_of_parties', 'cause_title'],
  ['index', 'cause_title', 'memo_of_parties'],
  ['memo_of_parties', 'index', 'cause_title'],
  ['memo_of_parties', 'cause_title', 'index'],
  ['cause_title', 'index', 'memo_of_parties'],
  ['cause_title', 'memo_of_parties', 'index'],
  ['cause_title'],
  ['memo_of_parties'],
]

const matter = (id: DocumentId, extra: readonly string[], order: readonly string[] | undefined,
  lang: 'en' | 'hi'): MatterBodyV1 => {
  const sections: Record<string, SectionDraft> = {
    facts: sec('facts', ['Invented fact one.', 'Invented fact two.']),
    grounds_of_appeal: sec('grounds_of_appeal', ['Invented ground one.']),
    prayer: sec('prayer', ['Invented prayer.']),
  }
  for (const key of extra) sections[key] = sec(key, [`Invented ${key} text.`])
  const choices = order === undefined ? {} : { order }
  return {
    kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
    paperLayout: 2,
    stay: { sought: false, interimRelief: '' }, docTypeId: id, draftLanguage: lang,
    parties: [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
    ],
    facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [], authorities: [],
    confirmations: [], caseDetails: { deponent: 'Mirel Tandakar', place: 'Invented Town', date: '2030-01-10' },
    docAnswers: { filed_under: 'Section 1 of the Invented Act' },
    sections: sections as MatterBodyV1['sections'],
    ...(Object.keys(choices).length === 0 ? {} : { paperChoices: order === undefined ? {} : { order } }),
  } as unknown as MatterBodyV1
}

const build = (id: DocumentId, extra: readonly string[], order: readonly string[] | undefined,
  lang: 'en' | 'hi'): CaseDocument => {
  const m = matter(id, extra, order, lang)
  const t = tpl()
  let n = 0
  return buildCaseDocument({
    matter: m, document: id, template: t, usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented',
    labels: paragraphLabels(m, id, t.numbering), values: VALUES, now: AT, newId: () => `id-${String(++n)}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

const blockText = (b: DocBlock): string => b.kind === 'paragraph' || b.kind === 'heading'
  ? b.runs.map((r) => r.text).join('') : ''
const sectionTexts = (s: CaseDocument['sections'][number]): string[] =>
  s.blocks.map(blockText).filter((text) => text.trim() !== '')
const titleText = (lang: 'en' | 'hi'): string => lang === 'hi' ? 'अपील का ज्ञापन' : 'MEMO OF APPEAL'

describe('the appeal index follows the printed order of the parts', () => {
  it('lists the memo of parties and the memo of appeal in the order the paper prints them', () => {
    for (const order of ORDERS) {
      const label = order === undefined ? 'default' : order.join('>')
      const doc = build('first_appeal', [], order, 'en')
      const headingOf = (section: CaseDocument['sections'][number]): string | null => {
        const heading = section.blocks.find((block) => block.kind === 'heading')
        return heading === undefined || heading.kind === 'pageBreak' ? null : blockText(heading)
      }
      const printed = doc.sections.map(headingOf)
      const memoAt = printed.indexOf('MEMO OF PARTIES')
      const appealAt = printed.indexOf('MEMO OF APPEAL')
      expect(memoAt, `${label} memo prints`).toBeGreaterThanOrEqual(0)
      expect(appealAt, `${label} appeal title prints`).toBeGreaterThanOrEqual(0)
      const index = doc.sections.find((section) => section.part === 'index')
      const table = index?.blocks.find((block) => block.kind === 'table')
      expect(table?.kind, `${label} index table`).toBe('table')
      if (table?.kind !== 'table') continue
      const rows = table.rows.slice(1).map((row) => {
        const cell = row.cells[1]?.value
        return cell !== undefined && 'text' in cell ? cell.text : ''
      })
      const rowMemo = rows.indexOf('MEMO OF PARTIES')
      const rowAppeal = rows.indexOf('MEMO OF APPEAL')
      expect(rowMemo, `${label} memo row`).toBeGreaterThanOrEqual(0)
      expect(rowAppeal, `${label} appeal row`).toBeGreaterThanOrEqual(0)
      expect(rowMemo < rowAppeal, `${label} index order`).toBe(memoAt < appealAt)
    }
  })
})

describe('the appeal title moves with the cause title', () => {
  for (const { id, extra } of APPEALS) {
    for (const order of ORDERS) {
      for (const lang of ['en', 'hi'] as const) {
        const label = `${id} ${lang} ${order === undefined ? 'default' : order.join('>')}`
        it(`prints the title directly with the cause title on the paper (${label})`, () => {
          const doc = build(id, extra, order, lang)
          const title = titleText(lang)
          const causeAt = doc.sections.findIndex((s) => s.part === 'cause_title')
          expect(causeAt, 'cause title prints').toBeGreaterThanOrEqual(0)
          const titleAt = doc.sections.findIndex((s) => sectionTexts(s).includes(title))
          expect(titleAt, 'title prints').toBeGreaterThanOrEqual(0)
          expect(doc.sections[titleAt]?.part, 'title is its own heading section').toBeNull()
          expect(titleAt, 'title stands directly after the cause title').toBe(causeAt + 1)
          const titleSection = doc.sections[titleAt]
          expect(titleSection?.startOnNewPage, 'title starts on the cause title page').toBe(false)
          // No section of the paper is stranded between the cause title and its title.
          const before = sectionTexts(doc.sections[causeAt] as CaseDocument['sections'][number])
          expect(before.length).toBeGreaterThan(0)
          const flat = doc.sections.flatMap((s) => s.blocks.map(blockText)).filter((text) => text.trim() !== '')
          const at = flat.indexOf(title)
          expect(flat[at - 1], 'the title follows the last line of the cause title').toBe(
            before[before.length - 1])
        })

        it(`writes the title directly after the cause title in Word, kept with what follows (${label})`, () => {
          const doc = build(id, extra, order, lang)
          const title = titleText(lang)
          const parts = buildDocxParts(doc, tpl())
          const xml = parts.get('word/document.xml') ?? ''
          const parsed = new DOMParser().parseFromString(xml, 'application/xml')
          expect(parsed.getElementsByTagName('parsererror').length, 'well-formed XML').toBe(0)
          const paras = Array.from(parsed.getElementsByTagName('w:p')).filter((p) => p.parentElement?.tagName !== 'w:tc')
          const textOf = (p: Element): string => Array.from(p.getElementsByTagName('w:t')).map((t) => t.textContent ?? '').join('')
          const lines = paras.map(textOf)
          const titleAt = lines.indexOf(title)
          expect(titleAt, 'title paragraph prints').toBeGreaterThanOrEqual(0)
          const causeAt = doc.sections.findIndex((s) => s.part === 'cause_title')
          const causeLines = sectionTexts(doc.sections[causeAt] as CaseDocument['sections'][number])
          const lastCause = causeLines[causeLines.length - 1] as string
          // The last non-empty line before the title is the cause title's last line: no memo line or blank stands between.
          let prev = titleAt - 1
          while (prev >= 0 && lines[prev] === '') prev -= 1
          expect(lines[prev], 'title follows the cause title in document.xml').toBe(lastCause)
          const titlePara = paras[titleAt] as Element
          expect(titlePara.getElementsByTagName('w:keepNext').length, 'title keeps with the next line').toBeGreaterThan(0)
          expect(titlePara.getElementsByTagName('w:pageBreakBefore').length, 'no page break above the title').toBe(0)
          const marks = Array.from(titlePara.getElementsByTagName('w:bookmarkStart'))
            .map((m) => m.getAttribute('w:name'))
          expect(marks).toContain('document_title_heading')
          // The index names the title and its page field points at the bookmark the title really carries.
          expect(xml).toContain('PAGEREF document_title_heading')
          const rows = Array.from(parsed.getElementsByTagName('w:tr'))
          const titleRow = rows.find((row) => textOf(row).includes(title))
          expect(titleRow, 'index row names the title').toBeDefined()
          const instr = Array.from((titleRow as Element).getElementsByTagName('w:fldSimple'))
            .map((t) => t.getAttribute('w:instr') ?? '').join(' ')
          expect(instr).toContain('PAGEREF document_title_heading')
        })
      }
    }
  }
})
