// Word takes the weight and slant of Devanagari from w:bCs and w:iCs: w:b and w:i alone leave a Hindi heading
// plain on the page. Every word here is invented.
import { describe, expect, it } from 'vitest'
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import type { CaseDocument } from '@arzi/core/document'
import { buildDocxParts } from './docxXml'

const template = { ...structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1,
  emphasis: { bold: ['heading'], italic: ['extract'], neverItalic: [] } } as CourtTemplateV1

const runsOf = (text: string, use: 'heading' | 'extract'): string => {
  const doc: CaseDocument = { kind: 'case-document', version: 1, document: 'petition', title: 'Made-up', templateId: 'made-up',
    templateRevision: 1, paperSize: 'A4', builtAt: '2030-01-01T00:00:00Z', warnings: [], bookmarks: [],
    sections: [{ id: 's', sectionId: 'facts', part: null, startOnNewPage: false, blocks: [
      { kind: 'heading', id: 'h', label: null, runs: [{ text, use, bold: use === 'heading', italic: use === 'extract' }],
        align: 'center', keepWithNext: true, bookmark: null }] }] }
  const xml = buildDocxParts(doc, template).get('word/document.xml') as string
  return /<w:r>.*?<\/w:r>/u.exec(xml)?.[0] ?? ''
}

describe('bold and italic on Devanagari', () => {
  it('marks a bold Hindi run for complex script as well', () => {
    expect(runsOf('काल्पनिक तथ्य', 'heading')).toContain('<w:rPr><w:b/><w:bCs/></w:rPr>')
  })
  it('marks an italic Hindi run for complex script as well', () => {
    expect(runsOf('काल्पनिक तथ्य', 'extract')).toContain('<w:rPr><w:i/><w:iCs/></w:rPr>')
  })
  it('leaves an English run as it was', () => {
    expect(runsOf('MADE-UP FACTS', 'heading')).toContain('<w:rPr><w:b/></w:rPr>')
  })
})
