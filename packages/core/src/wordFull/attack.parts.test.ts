// Attack tests of the full final Word check, parts side: packages built by hand whose extra parts or alternate
// element spellings could hide a change, show "No differences" wrongly, or put a difference in the wrong place.
// Every name, place, date, amount and sentence is invented. Duplicate zip names are tested with the web side's
// reader, in apps/web/src/features/finalWord/unzipAll.test.ts.
import { describe, expect, it } from 'vitest'
import { readWordParts } from './reader'
import { check, words } from './proofKit'
import { doc, para, writeDoc } from './testKit'
import type { PackageParts } from './types'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

const xmlOf = (parts: PackageParts, path: string): string => decoder.decode(parts.get(path) as Uint8Array)
const setBytes = (parts: PackageParts, path: string, bytes: Uint8Array): Map<string, Uint8Array> =>
  new Map<string, Uint8Array>([
    ...[...parts].map(([key, value]): [string, Uint8Array] => [key, value as Uint8Array]),
    [path, bytes],
  ])
const setXml = (parts: PackageParts, path: string, xml: string): Map<string, Uint8Array> =>
  setBytes(parts, path, encoder.encode(xml))

const MARKER_RUN = '<w:r><w:t>MARKER</w:t></w:r>'

// A two-paragraph paper whose second paragraph holds the given markup in place of the marker run.
const bodyWith = (markup: string): Map<string, Uint8Array> => {
  const parts = writeDoc(doc(para('The heading line.'), para('MARKER', ' stands here.')))
  return setXml(parts, 'word/document.xml', xmlOf(parts, 'word/document.xml').replace(MARKER_RUN, markup))
}

const REL_BASE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/'

const addRel = (parts: PackageParts, id: string, kind: string, target: string): Map<string, Uint8Array> => {
  const path = 'word/_rels/document.xml.rels'
  const xml = xmlOf(parts, path).replace('</Relationships>',
    `<Relationship Id="${id}" Type="${REL_BASE}${kind}" Target="${target}"/></Relationships>`)
  return setXml(parts, path, xml)
}

const WML = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'

// ---------------------------------------------------------------------------------------------------------------
// Ruby and VML text inside w:pict.

const rubyRun = (rt: string, base: string): string =>
  '<w:r><w:ruby><w:rubyPr><w:rubyAlign w:val="distributeSpace"/><w:hps w:val="14"/>' +
  '<w:hpsRaise w:val="10"/><w:hpsBaseText w:val="14"/></w:rubyPr>' +
  `<w:rt><w:r><w:t>${rt}</w:t></w:r></w:rt>` +
  `<w:rubyBase><w:r><w:t>${base}</w:t></w:r></w:rubyBase></w:ruby></w:r>`

const vmlTextboxRun = (text: string): string =>
  '<w:r><w:pict><v:shape id="box1" style="width:80pt;height:30pt"><v:textbox><w:txbxContent>' +
  `<w:p><w:r><w:t${/^\s|\s$|^\s\s/.test(text) ? ' xml:space="preserve"' : ''}>${text}</w:t></w:r></w:p>` +
  '</w:txbxContent></v:textbox></v:shape></w:pict></w:r>'

const vmlTextpathRun = (text: string): string =>
  '<w:r><w:pict><v:shape id="path1" style="width:60pt;height:20pt">' +
  `<v:textpath string="${text}" style="font-size:1pt" trim="1"/>` +
  '</v:shape></w:pict></w:r>'

describe('ruby and VML text in w:pict', () => {
  it('a changed ruby base text is shown with its new word in its paragraph', () => {
    const result = check(bodyWith(rubyRun('Kestrov', 'Tamsipur')), bodyWith(rubyRun('Kestrov', 'Quillon')))
    expect(result.state).toBe('differences')
    expect(result.items).toHaveLength(1)
    const item = result.items[0]!
    expect(item.part).toBe('body')
    expect(item.paragraph).toEqual({ draft: 2, file: 2 })
    expect(words(item.draft)).toContain('Tamsipur')
    expect(words(item.file)).toContain('Quillon')
  })

  it('a changed ruby guide text (w:rt) is shown with its new word in its paragraph', () => {
    const result = check(bodyWith(rubyRun('Kestrov', 'Tamsipur')), bodyWith(rubyRun('Ostrelia', 'Tamsipur')))
    expect(result.state).toBe('differences')
    expect(result.items).toHaveLength(1)
    const item = result.items[0]!
    expect(item.part).toBe('body')
    expect(item.paragraph).toEqual({ draft: 2, file: 2 })
    expect(words(item.draft)).toContain('Kestrov')
    expect(words(item.file)).toContain('Ostrelia')
  })

  it('changed VML text in a v:textbox is shown inside the box', () => {
    const result = check(bodyWith(vmlTextboxRun('Tamsipur')), bodyWith(vmlTextboxRun('Quillon')))
    expect(result.state).toBe('differences')
    expect(result.items).toHaveLength(1)
    const item = result.items[0]!
    expect(item.part).toBe('body')
    expect(item.inside?.kind).toBe('box')
    expect(words(item.file)).toContain('Quillon')
  })

  it('a changed v:textpath string cannot be passed over in silence', () => {
    const draft = bodyWith(vmlTextpathRun('Tamsipur'))
    const file = bodyWith(vmlTextpathRun('Quillon'))
    const result = check(draft, file)
    expect(result.couldNot).toContainEqual({
      reason: 'unknown_element', where: 'word/document.xml, v:textpath', side: 'file',
    })
    expect(result.state).toBe('could_not')
  })
})

// ---------------------------------------------------------------------------------------------------------------
// Parts present only in the file, and the same parts with changed text on both sides.

const GLOSSARY = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:glossaryDocument xmlns:w="${WML}"><w:docParts><w:docPart><w:docPartBody>` +
  `<w:p><w:r><w:t>GLOSSARY_WORDS clause</w:t></w:r></w:p>` +
  '</w:docPartBody></w:docPart></w:docParts></w:glossaryDocument>'

const CHART = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" ' +
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><c:chart><c:title><c:tx><c:rich><a:bodyPr/>' +
  '<a:p><a:r><a:t>CHART_WORDS label</a:t></a:r></a:p></c:rich></c:tx></c:title><c:plotArea><c:ser><c:tx>' +
  '<c:strRef><c:strCache><c:pt idx="0"><c:v>CHART_WORDS</c:v></c:pt></c:strCache></c:strRef></c:tx></c:ser>' +
  '</c:plotArea></c:chart></c:chartSpace>'

const DIAGRAM = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<dgm:dataModel xmlns:dgm="http://schemas.openxmlformats.org/drawingml/2006/diagram" ' +
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><dgm:ptLst><dgm:pt modelId="1"><dgm:t>' +
  '<a:bodyPr/><a:p><a:r><a:t>DIAGRAM_WORDS label</a:t></a:r></a:p></dgm:t></dgm:pt></dgm:ptLst></dgm:dataModel>'

const SUBDOC = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:subDoc xmlns:w="${WML}"><w:body><w:p><w:r><w:t>SUBDOC_WORDS clause</w:t></w:r></w:p></w:body></w:subDoc>`

const chunkHtml = (text: string): string =>
  `<!DOCTYPE html><html><body><p>${text} chunk words</p></body></html>`

interface UnknownCase {
  label: string
  path: string
  relKind: string
  relTarget: string
  xml: (text: string) => string
  altChunk?: boolean
}

const unknownCases: UnknownCase[] = [
  {
    label: 'a glossary document part',
    path: 'word/glossary/document.xml',
    relKind: 'glossaryDocument',
    relTarget: 'glossary/document.xml',
    xml: (text) => GLOSSARY.replace(/GLOSSARY_WORDS/g, text),
  },
  {
    label: 'an altChunk HTML part',
    path: 'word/afchunk.html',
    relKind: 'aFChunk',
    relTarget: 'afchunk.html',
    xml: (text) => chunkHtml(text),
    altChunk: true,
  },
  {
    label: 'a chart part with cached values',
    path: 'word/charts/chart1.xml',
    relKind: 'chart',
    relTarget: 'charts/chart1.xml',
    xml: (text) => CHART.replace(/CHART_WORDS/g, text),
  },
  {
    label: 'a SmartArt diagram data part',
    path: 'word/diagrams/data1.xml',
    relKind: 'diagramData',
    relTarget: 'diagrams/data1.xml',
    xml: (text) => DIAGRAM.replace(/DIAGRAM_WORDS/g, text),
  },
  {
    label: 'a sub-document part',
    path: 'word/subdoc1.xml',
    relKind: 'subDocument',
    relTarget: 'subdoc1.xml',
    xml: (text) => SUBDOC.replace(/SUBDOC_WORDS/g, text),
  },
]

const withUnknownPart = (base: Map<string, Uint8Array>, c: UnknownCase, text: string): Map<string, Uint8Array> => {
  let parts: Map<string, Uint8Array> = addRel(base, 'rIdAttack1', c.relKind, c.relTarget)
  parts = setXml(parts, c.path, c.xml(text))
  if (c.altChunk) {
    parts = setXml(parts, 'word/document.xml',
      xmlOf(parts, 'word/document.xml').replace('</w:body>', '<w:altChunk r:id="rIdAttack1"/></w:body>'))
  }
  return parts
}

const plainPaper = (): Map<string, Uint8Array> => writeDoc(doc(para('The heading line.'), para('The order stands here.')))

describe('parts that hold text and the check does not read', () => {
  for (const c of unknownCases) {
    it(`${c.label}, only in the file, gives could_not with unknown_part`, () => {
      const draft = plainPaper()
      const file = withUnknownPart(plainPaper(), c, 'Tamsipur')
      const result = check(draft, file)
      expect(result.couldNot).toContainEqual({ reason: 'unknown_part', where: c.path, side: 'file' })
      expect(result.state).toBe('could_not')
    })

    it(`${c.label} with changed text in both files gives could_not, never none`, () => {
      const draft = withUnknownPart(plainPaper(), c, 'Tamsipur')
      const file = withUnknownPart(plainPaper(), c, 'Quillon')
      const result = check(draft, file)
      expect(result.state).toBe('could_not')
      expect(result.couldNot.length).toBeGreaterThan(0)
    })
  }
})

// The embedded paper's own words, as a stored (not deflated) zip would hold them: the check reads no embedded
// package, so the bytes only need to hold the words.
const innerPackage = (text: string): Uint8Array =>
  encoder.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${WML}">` +
    `<w:body><w:p><w:r><w:t>${text} inside the embedded paper</w:t></w:r></w:p></w:body></w:document>`)

const embeddedCases = [
  { label: 'an OLE object (.bin)', path: 'word/embeddings/oleObject1.bin', kind: 'oleObject', target: 'embeddings/oleObject1.bin' },
  { label: 'an embedded .docx package', path: 'word/embeddings/WordDocument1.docx', kind: 'package', target: 'embeddings/WordDocument1.docx' },
  { label: 'an embedded .xlsx package', path: 'word/embeddings/Sheet1.xlsx', kind: 'package', target: 'embeddings/Sheet1.xlsx' },
]

describe('embedded documents and sheets', () => {
  for (const c of embeddedCases) {
    it(`${c.label}, only in the file, cannot be passed over in silence`, () => {
      const base = plainPaper()
      let file: Map<string, Uint8Array> = addRel(base, 'rIdEmb1', c.kind, c.target)
      file = setBytes(file, c.path, innerPackage('Tamsipur'))
      const result = check(plainPaper(), file)
      expect(result.couldNot.some((entry) => entry.where === c.path)).toBe(true)
      expect(result.state).toBe('could_not')
    })

    it(`${c.label} with changed text in both files is not silently equal`, () => {
      let draft: Map<string, Uint8Array> = addRel(plainPaper(), 'rIdEmb1', c.kind, c.target)
      draft = setBytes(draft, c.path, innerPackage('Tamsipur'))
      let file: Map<string, Uint8Array> = addRel(plainPaper(), 'rIdEmb1', c.kind, c.target)
      file = setBytes(file, c.path, innerPackage('Quillon'))
      const result = check(draft, file)
      expect(result.state).toBe('could_not')
      expect(result.couldNot.length).toBeGreaterThan(0)
    })
  }
})

// ---------------------------------------------------------------------------------------------------------------
// Strict namespaces, written with renamed prefixes so the reader must match by address.

const strictPart = (xml: string): string => xml
  .replaceAll('http://schemas.openxmlformats.org/wordprocessingml/2006/main', 'http://purl.oclc.org/ooxml/wordprocessingml/main')
  .replaceAll('http://schemas.openxmlformats.org/package/2006/relationships', 'http://purl.oclc.org/ooxml/officeDocument/relationships')
  .replaceAll('http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing', 'http://purl.oclc.org/ooxml/drawingml/wordprocessingDrawing')
  .replaceAll('http://schemas.openxmlformats.org/drawingml/2006/main', 'http://purl.oclc.org/ooxml/drawingml/main')
  .replaceAll('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'http://purl.oclc.org/ooxml/officeDocument/relationships')
  .replaceAll('http://schemas.openxmlformats.org/drawingml/2006/math', 'http://purl.oclc.org/ooxml/officeDocument/math')
  .replaceAll('xmlns:w=', 'xmlns:s=')
  .replaceAll(' xmlns:r=', ' xmlns:x=')
  .replaceAll(' xmlns:a=', ' xmlns:d=')
  .replace(/\bw:/g, 's:')
  .replace(/\br:/g, 'x:')
  .replace(/\ba:/g, 'd:')

const toStrict = (parts: PackageParts): Map<string, Uint8Array> => {
  const out = new Map<string, Uint8Array>()
  for (const [path, bytes] of parts) {
    out.set(path, path.endsWith('.xml') || path.endsWith('.rels') ? encoder.encode(strictPart(decoder.decode(bytes as Uint8Array))) : (bytes as Uint8Array))
  }
  return out
}

describe('strict namespaces on the file', () => {
  it('finds a body change and a header change by address, not by prefix', () => {
    const strictSpec = (word: string, head: string): Map<string, Uint8Array> => writeDoc({
      sections: [{
        blocks: [
          para('First line.'),
          para(`The order of ${word} stands.`),
          para('See', { box: [para('Receipt of Vintara')], fallback: 'same' }, { math: 'x+1' }),
        ],
        header: { default: [para(`Head of ${head}`)] },
      }],
    })
    const draft = toStrict(strictSpec('Kestrov', 'Tamsipur'))
    const file = toStrict(strictSpec('Quillon', 'Ostrelia'))
    const result = check(draft, file)
    expect(result.couldNot).toEqual([])
    expect(result.state).toBe('differences')
    const bodyItem = result.items.find((item) => item.part === 'body')
    expect(bodyItem).toBeDefined()
    expect(bodyItem!.paragraph).toEqual({ draft: 2, file: 2 })
    expect(words(bodyItem!.file)).toContain('Quillon')
    const headItem = result.items.find((item) => item.part === 'header:1:default')
    expect(headItem).toBeDefined()
    expect(words(headItem!.file)).toContain('Ostrelia')
  })
})

// ---------------------------------------------------------------------------------------------------------------
// Encodings, references and CDATA in w:t.

const utf16le = (text: string, bom: boolean): Uint8Array => {
  const out = new Uint8Array((bom ? 2 : 0) + text.length * 2)
  let at = 0
  if (bom) { out[at++] = 0xff; out[at++] = 0xfe }
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    out[at++] = code & 0xff
    out[at++] = code >> 8
  }
  return out
}

const rawTextParts = (raw: string, cdata: boolean): Map<string, Uint8Array> => bodyWith(
  cdata ? `<w:r><w:t><![CDATA[${raw}]]></w:t></w:r>` : `<w:r><w:t>${raw}</w:t></w:r>`,
)

describe('encodings, references and CDATA', () => {
  it('reads a UTF-16 document.xml with a BOM and shows the changed word', () => {
    const draft = writeDoc(doc(para('The heading line.'), para('The order of Kestrov stands.')))
    const fileParts = writeDoc(doc(para('The heading line.'), para('The order of Quillon stands.')))
    const xml = xmlOf(fileParts, 'word/document.xml').replace('encoding="UTF-8"', 'encoding="UTF-16"')
    const file = setBytes(fileParts, 'word/document.xml', utf16le(xml, true))
    const result = check(draft, file)
    expect(result.state).toBe('differences')
    expect(result.items).toHaveLength(1)
    expect(words(result.items[0]!.file)).toContain('Quillon')
  })

  it('refuses a UTF-16 document.xml with no BOM as damaged, never reads it as UTF-8 noise', () => {
    const parts = writeDoc(doc(para('The order of Kestrov stands.')))
    const xml = xmlOf(parts, 'word/document.xml').replace('encoding="UTF-8"', 'encoding="UTF-16"')
    const file = setBytes(parts, 'word/document.xml', utf16le(xml, false))
    expect(readWordParts(file)).toEqual({ ok: false, reason: 'damaged' })
  })

  it('shows a change written with entities (&#x915; &amp; &#8217;) as the changed words', () => {
    const draft = rawTextParts('Kestrov &amp; Tamsipur &#8217; &#x915;', false)
    const file = rawTextParts('Kestrov &amp; Quillon &#8217; &#x915;', false)
    const result = check(draft, file)
    expect(result.state).toBe('differences')
    expect(result.items).toHaveLength(1)
    expect(words(result.items[0]!.file)).toContain('Quillon')
    expect(words(result.items[0]!.draft)).toContain('Tamsipur')
  })

  it('treats a named, a decimal and a literal reference to the same characters as equal', () => {
    const draft = rawTextParts('Kestrov &amp; Tamsipur &#8217; &#x915;', false)
    const file = rawTextParts('Kestrov &#38; Tamsipur \u2019 \u0915', false)
    expect(check(draft, file).state).toBe('none')
  })

  it('shows a change inside CDATA and treats CDATA and escaped text as equal', () => {
    const changed = check(
      rawTextParts('Kestrov & Tamsipur < 7', true),
      rawTextParts('Kestrov & Quillon < 7', true))
    expect(changed.state).toBe('differences')
    expect(changed.items).toHaveLength(1)
    expect(words(changed.items[0]!.file)).toContain('Quillon')

    const same = check(
      rawTextParts('Kestrov & Tamsipur < 7', true),
      rawTextParts('Kestrov &amp; Tamsipur &lt; 7', false))
    expect(same.state).toBe('none')
  })
})
