// A pasted text of a NEW draft (paperLayout 2) reaches the Word file through the same clean-up as the document
// model: no invisible sign, plain spaces and quotes, and the Devanagari joiner kept. An OLD draft (no paperLayout)
// keeps the Word text it had at the live build: only the Word list bullet is mapped, nothing else is folded.
// Every name and word here is invented for the test.
import { describe, expect, it } from 'vitest'
import { buildDocxParts } from './docxXml'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import type { CaseDocument, DocBlock } from '@arzi/core/document'

const block = { heading: null, lines: ['Ondra Vellwick'], align: 'left' as const }

function template(): CourtTemplateV1 {
  return {
    kind: 'court-template', version: 1, id: 'made-up-paste', name: 'Made-up paste format', revision: 3,
    paper: { options: [{ size: 'A4', widthMm: 203, heightMm: 289 }], defaultSize: 'A4' },
    margins: { topMm: 31, bottomMm: 22, leftMm: 37.5, rightMm: 19, headerMm: 11, footerMm: 9 },
    body: { fontFamily: 'Quillface Serif', fontSizePt: 11.5, lineSpacingMultiple: 1.5, spaceAfterPt: 6, firstLineIndentMm: 12, alignment: 'justify' },
    headings: { fontSizePt: 14, align: 'center' },
    emphasis: { bold: ['heading'], italic: ['extract'], neverItalic: [] },
    header: null, footer: null,
    pageNumbers: { show: false, place: 'footer_center', startAt: 1, numberIndexPages: true },
    index: { title: 'Contents', columns: [{ key: 'serial', label: 'No', widthPct: 20, align: 'center' }], pageSource: 'field' },
    listOfDates: { title: 'Dates', columns: [{ key: 'serial', label: 'No', widthPct: 20, align: 'center' }] },
    annexures: { labelPattern: 'Exhibit {n}', style: 'upper-alpha', placement: 'top_right', separatePage: true },
    numbering: {}, sectionTitles: {},
    causeTitle: { courtLines: ['Made-up Court'], caseNumberLine: '{{case_number}}', versus: 'v.', petitionerLabel: 'Asker',
      respondentLabel: 'Answerer', proformaLabel: 'Proforma', align: 'center' },
    parts: { memoOfParties: block, earlierProceedings: block, alternativeRemedy: block, advocateBlock: block, verification: block, stayTitle: block },
    components: { index: true, memoOfParties: true, listOfDates: true }, provenance: {},
  }
}

type MarkedDoc = CaseDocument & { paperLayout?: number }

function xmlOf(text: string, newLayout: boolean): string {
  const extra: DocBlock = { kind: 'paragraph', id: 'p3', label: null,
    runs: [{ text, use: null, bold: false, italic: false }], align: 'left', keepWithNext: false, bookmark: null }
  const base: MarkedDoc = {
    kind: 'case-document', version: 1, document: 'petition', title: 'Made-up draft', templateId: 'made-up-paste',
    templateRevision: 3, paperSize: 'A4', builtAt: '2026-02-03T04:05:06Z', warnings: [], bookmarks: ['sec_facts'],
    sections: [{ id: 's1', sectionId: 'facts', part: null, startOnNewPage: false, blocks: [
      { kind: 'paragraph', id: 'p2', label: '1.', runs: [{ text: 'Made-up text.', use: null, bold: false, italic: false }],
        align: 'left', keepWithNext: false, bookmark: null },
      extra,
    ] }],
  }
  const marked: MarkedDoc = newLayout ? { ...base, paperLayout: 2 } : base
  const doc: CaseDocument = marked
  const bytes = buildDocxParts(doc, template()).get('word/document.xml') as string | Uint8Array
  return typeof bytes === 'string' ? bytes : new TextDecoder().decode(bytes)
}

describe('buildDocxParts: pasted text', () => {
  it('writes no invisible sign and keeps the Hindi joiner', () => {
    const xml = xmlOf('The \u201Corder\u201D of 15\u00A0March\u200B 2031\u00AD\n\u0915\u094D\u200D\u0937\u0947\u0924\u094D\u0930', true)
    expect(xml).toContain('The &quot;order&quot; of 15 March 2031')
    expect(xml).toContain('\u0915\u094D\u200D\u0937\u0947\u0924\u094D\u0930')
    expect(xml).not.toMatch(/[\u200B\u00AD\u00A0\uFEFF]/u)
  })

  it('writes a vertical tab, a form feed and a paragraph separator as a line break between two words', () => {
    for (const brk of ['\u000B', '\u000C', '\u2028', '\u2029']) {
      const xml = xmlOf(`alpha${brk}beta`, true)
      expect(xml, JSON.stringify(brk)).toContain('<w:t>alpha</w:t>')
      expect(xml, JSON.stringify(brk)).toContain('<w:br/>')
      expect(xml, JSON.stringify(brk)).toContain('<w:t>beta</w:t>')
      expect(xml, JSON.stringify(brk)).not.toContain('alphabeta')
    }
  })

  it('an old draft keeps smart quotes, special spaces and invisible signs exactly as stored', () => {
    const stored = 'The \u201Corder\u201D of 15\u00A0March\u200B 2031\u00AD'
    const xml = xmlOf(stored, false)
    expect(xml).toContain(`<w:t>${stored}</w:t>`)
  })

  it('an old draft still prints a Devanagari joiner as stored', () => {
    const stored = '\u0915\u094D\u200D\u0937\u0947\u0924\u094D\u0930'
    const xml = xmlOf(stored, false)
    expect(xml).toContain(`<w:t>${stored}</w:t>`)
  })

  it('an old draft maps a Word list bullet to a plain bullet and folds nothing else', () => {
    const xml = xmlOf('Item \uF0B7 \u201Cone\u201D', false)
    expect(xml).toContain('<w:t>Item \u2022 \u201Cone\u201D</w:t>')
  })

  it('an old draft joins the words of a vertical tab as XML forbids it, never making a line break', () => {
    const xml = xmlOf('alpha\u000Bbeta', false)
    expect(xml).toContain('<w:t>alphabeta</w:t>')
    expect(xml).not.toContain('<w:br/>')
  })
})
