// Piece N-10-hindi-document. The docx writer takes optional draft-language settings, and only a Hindi draft changes
// the bytes. Every name, font and value here is made up for the test.
import { describe, expect, it } from 'vitest'
import { buildDocxParts } from './docxXml'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import type { CaseDocument, DocBlock } from '@arzi/core/document'
import type { DraftLanguageSettings } from '@arzi/core/signaturesNext'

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

// The shipped Hindi shape, copied here so the writer is tested without the parser.
function settings(over: Partial<DraftLanguageSettings> = {}): DraftLanguageSettings {
  return {
    kind: 'arzi-language', version: 1, language: 'hi', fontFamily: 'Quillface Serif', complexScriptFont: 'Mangal',
    numeralScript: 'latin', legacyFont: { name: 'Shusha', enabled: false, warningKey: 'settings.legacy_font_warning' },
    confirmed: false, ...over,
  }
}

const parse = (xml: string): Document => {
  const d = new DOMParser().parseFromString(xml, 'application/xml')
  expect(d.getElementsByTagName('parsererror').length, 'well-formed XML').toBe(0)
  return d
}
const els = (n: Document | Element, tag: string): Element[] => Array.from(n.getElementsByTagName(tag))
const stylesOf = (p: ReadonlyMap<string, string>): Document => parse(p.get('word/styles.xml') as string)
const parts = (p: ReadonlyMap<string, string>): [string, string][] => [...p.entries()]

describe('buildDocxParts: draft language', () => {
  it('writes exactly the same parts with no settings and with English settings', () => {
    const today = buildDocxParts(doc(), template())
    const en = buildDocxParts(doc(), template(), settings({ language: 'en' }))
    expect([...en.keys()]).toEqual([...today.keys()])
    expect(parts(en)).toEqual(parts(today))
    // The complex-script mark is in an English file too: it never changes the Latin text.
    expect(els(stylesOf(en), 'w:lang').length, 'the bidi language is marked').toBeGreaterThan(0)
  })

  it('keeps the body, the settings part and the file name unchanged for Hindi: only the language of the core part moves', () => {
    const today = buildDocxParts(doc(), template())
    const hi = buildDocxParts(doc(), template(), settings())
    expect([...hi.keys()]).toEqual([...today.keys()])
    for (const name of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/settings.xml',
      'word/_rels/document.xml.rels', 'word/styles.xml', 'docProps/app.xml']) {
      expect(hi.get(name), name).toBe(today.get(name))
    }
    // The file's own language is the one thing the draft language changes in the properties part.
    expect(today.get('docProps/core.xml')).toContain('<dc:language>en-IN</dc:language>')
    expect(hi.get('docProps/core.xml')).toContain('<dc:language>hi-IN</dc:language>')
  })

  it('sets the complex-script font to Mangal and leaves the Latin font as the template body font', () => {
    for (const written of [buildDocxParts(doc(), template(), settings()), buildDocxParts(doc(), template())]) {
      const styles = stylesOf(written)
      const fonts = els(styles, 'w:rFonts')
      expect(fonts.length).toBeGreaterThan(0)
      for (const f of fonts) {
        expect(f.getAttribute('w:cs'), 'the Devanagari font').toBe('Mangal')
        expect(f.getAttribute('w:ascii'), 'the Latin font').toBe('Quillface Serif')
        expect(f.getAttribute('w:hAnsi')).toBe('Quillface Serif')
        expect(f.getAttribute('w:eastAsia')).toBe('Quillface Serif')
      }
    }
  })

  it('marks the bidi language on every run property block in the styles, English files too', () => {
    for (const written of [buildDocxParts(doc(), template(), settings()), buildDocxParts(doc(), template())]) {
      const styles = stylesOf(written)
      const props = els(styles, 'w:rPr')
      expect(props.length).toBeGreaterThan(0)
      for (const rPr of props) {
        const lang = els(rPr, 'w:lang')
        expect(lang.length, 'one language mark').toBe(1)
        expect(lang[0]?.getAttribute('w:bidi')).toBe('hi-IN')
      }
      // The mark sits after the size elements, as ECMA-376 orders the run properties.
      for (const rPr of props) {
        const tags = Array.from(rPr.children).map((c) => c.tagName)
        expect(tags.indexOf('w:lang')).toBeGreaterThan(tags.indexOf('w:szCs'))
      }
    }
  })

  it('escapes a complex-script font name that holds an ampersand or quotes', () => {
    const made = settings({ complexScriptFont: 'Mangal & "Co"' })
    const p = buildDocxParts(doc(), template(), made)
    const raw = p.get('word/styles.xml') as string
    expect(raw).toContain('w:cs="Mangal &amp; &quot;Co&quot;"')
    expect(raw).not.toContain('w:cs="Mangal & "Co""')
    for (const f of els(parse(raw), 'w:rFonts')) expect(f.getAttribute('w:cs')).toBe('Mangal & "Co"')
  })

  it('does not touch labels, run text or paragraph numbering', () => {
    const today = doc()
    const before = buildDocxParts(today, template()).get('word/document.xml')
    const after = buildDocxParts(today, template(), settings({ numeralScript: 'devanagari' })).get('word/document.xml')
    // Numeral conversion is the caller's step; the writer only writes what the document holds.
    expect(after).toBe(before)
  })
})
