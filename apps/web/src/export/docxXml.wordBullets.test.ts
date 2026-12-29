// Bullets pasted from a Word list are private-use characters that print as empty boxes: the file gets a plain bullet.
// the bytes. Every name, font and value here is made up for the test.
import { describe, expect, it } from 'vitest'
import { buildDocxParts } from './docxXml'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import type { CaseDocument, DocBlock } from '@arzi/core/document'

const block = { heading: null, lines: ['Ondra Vellwick'], align: 'left' as const }

function template(): CourtTemplateV1 {
  return {
    kind: 'court-template', version: 1, id: 'made-up-hindi', name: 'Made-up Hindi format', revision: 3,
    paper: { options: [{ size: 'A4', widthMm: 203, heightMm: 289 }], defaultSize: 'A4' },
    margins: { topMm: 31, bottomMm: 22, leftMm: 37.5, rightMm: 19, headerMm: 11, footerMm: 9 },
    body: { fontFamily: 'Quillface Serif', fontSizePt: 11.5, lineSpacingMultiple: 1.5, spaceAfterPt: 6, firstLineIndentMm: 12, alignment: 'justify' },
    headings: { fontSizePt: 14, align: 'center' },
    emphasis: { bold: ['heading'], italic: ['extract'], neverItalic: [] },
    header: null,
    footer: null,
    pageNumbers: { show: false, place: 'footer_center', startAt: 1, numberIndexPages: true },
    index: { title: 'Contents', columns: [{ key: 'serial', label: 'No', widthPct: 20, align: 'center' }], pageSource: 'field' },
    listOfDates: { title: 'Dates', columns: [{ key: 'serial', label: 'No', widthPct: 20, align: 'center' }] },
    annexures: { labelPattern: 'Exhibit {n}', style: 'upper-alpha', placement: 'top_right', separatePage: true },
    numbering: {}, sectionTitles: {},
    causeTitle: { courtLines: ['Made-up Court'], caseNumberLine: '{{case_number}}', versus: 'v.', petitionerLabel: 'Asker',
      respondentLabel: 'Answerer', proformaLabel: 'Proforma', align: 'center' },
    parts: { memoOfParties: block, earlierProceedings: block, alternativeRemedy: block, advocateBlock: block, verification: block, stayTitle: block },
    components: { index: true, memoOfParties: true, listOfDates: true },
    provenance: {},
  }
}

function doc(extra: DocBlock[] = []): CaseDocument {
  return {
    kind: 'case-document', version: 1, document: 'petition', title: 'Made-up draft', templateId: 'made-up-hindi',
    templateRevision: 3, paperSize: 'A4', builtAt: '2026-02-03T04:05:06Z', warnings: [], bookmarks: ['sec_facts'],
    sections: [
      { id: 's1', sectionId: 'facts', part: null, startOnNewPage: false, blocks: [
        { kind: 'heading', id: 'h1', label: null, runs: [{ text: 'FACTS', use: 'heading', bold: true, italic: false }],
          align: 'center', keepWithNext: true, bookmark: 'sec_facts' },
        { kind: 'paragraph', id: 'p2', label: '2.', runs: [
          { text: 'Made-up text without any court wording.', use: null, bold: false, italic: false },
        ], align: 'justify', keepWithNext: false, bookmark: null },
        ...extra,
      ] },
    ],
  }
}


const xmlOf = (text: string): string => {
  const extra: DocBlock = { kind: 'paragraph', id: 'p3', label: null,
    runs: [{ text, use: null, bold: false, italic: false }], align: 'left', keepWithNext: false, bookmark: null }
  const bytes = buildDocxParts(doc([extra]), template()).get('word/document.xml') as string | Uint8Array
  return typeof bytes === 'string' ? bytes : new TextDecoder().decode(bytes)
}

describe('buildDocxParts: bullets pasted from a Word list', () => {
  it('prints a plain bullet for each, and no private-use character of theirs', () => {
    const xml = xmlOf('\uF0B7\tFirst\n\uF0A7 Second\n\uF0D8 Third \uF0FC Fourth \uF076 Fifth')
    expect(xml.match(/•/g)).toHaveLength(5)
    expect(xml).not.toMatch(/[\uF076\uF0A7\uF0B7\uF0D8\uF0FC]/)
  })
  it('leaves every other private-use character as it was', () => {
    const others = '\uE000\uF020\uF0B6\uF0B8\uF0E0\uF8FF'
    const xml = xmlOf(`a ${others} b`)
    expect(xml).toContain(others)
    expect(xml).not.toContain('•')
  })
})
