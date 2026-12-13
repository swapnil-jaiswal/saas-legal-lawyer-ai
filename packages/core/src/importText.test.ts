import { describe, expect, it, vi } from 'vitest'
import { classifyImport, extractImportText } from './importText'
import type { ImportInput, UnzipEntryFn } from './export'

const enc = (s: string): Uint8Array => new TextEncoder().encode(s)
const cat = (...parts: (Uint8Array | number[])[]): Uint8Array => {
  const arrs = parts.map((p) => (p instanceof Uint8Array ? p : Uint8Array.from(p)))
  const out = new Uint8Array(arrs.reduce((n, a) => n + a.length, 0))
  let o = 0
  for (const a of arrs) { out.set(a, o); o += a.length }
  return out
}
const file = (fileName: string | null, bytes: Uint8Array, mime: string | null = null): ImportInput =>
  ({ fileName, mime, bytes, pasted: null })
const paste = (pasted: string): ImportInput => ({ fileName: null, mime: null, bytes: null, pasted })

const PK = cat([0x50, 0x4b, 0x03, 0x04], enc('rest-of-zip'))
const OLE = Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0])
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
const PDF_TEXT = enc('%PDF-1.7\n1 0 obj << /Length 44 >> stream\nBT /F1 12 Tf 72 712 Td (Zorvan Quillfeather) Tj ET\nendstream endobj\n%%EOF\n')
const PDF_SCAN = enc('%PDF-1.7\n1 0 obj << /Type /XObject /Subtype /Image /Width 9 /Height 9 >> stream\n\u0001\u0002\u0003\nendstream endobj\n%%EOF\n')

// The WordprocessingML address, bound to `w` here as Word binds it: the reader decides what w:p means by the
// address, not by the prefix.
const DOC_XML = '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
  + '<w:p><w:pPr><w:jc w:val="both"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>Zorvan &amp; Mirel &lt;one&gt;</w:t></w:r></w:p>'
  + '<w:p><w:r><w:t>Second</w:t><w:tab/><w:t xml:space="preserve">tabbed &quot;q&quot; &apos;a&apos; &#8211; end</w:t></w:r></w:p>'
  + '<w:p><w:r><w:t>Mirel Tandakar ✓</w:t></w:r></w:p>'
  + '</w:body></w:document>'
const unzipWith = (xml: string | null): UnzipEntryFn => vi.fn(async (_zip: Uint8Array, entry: string) =>
  (entry === 'word/document.xml' && xml !== null ? enc(xml) : null))
const lines = (t: string): string[] => t.split(/\n+/).map((l) => l.trim()).filter((l) => l.length > 0)

describe('classifyImport', () => {
  it('pasted text is pasted', () => {
    expect(classifyImport(paste('Zorvan Quillfeather filed a petition.'))).toBe('pasted')
  })

  it('PK bytes are docx and %PDF bytes are pdf, whatever the extension says', () => {
    expect(classifyImport(file('notes.txt', PK))).toBe('docx')
    expect(classifyImport(file('notes.txt', PDF_TEXT))).toBe('pdf')
    expect(classifyImport(file(null, PK))).toBe('docx')
    expect(classifyImport(file(null, PDF_TEXT))).toBe('pdf')
  })

  it('plain bytes fall back to the extension: .txt is txt', () => {
    expect(classifyImport(file('order.txt', enc('plain words')))).toBe('txt')
    expect(classifyImport(file('ORDER.TXT', enc('plain words')))).toBe('txt')
  })

  it('.doc files and images are unsupported', () => {
    expect(classifyImport(file('old.doc', OLE))).toBe('unsupported')
    expect(classifyImport(file('scan.png', PNG, 'image/png'))).toBe('unsupported')
    expect(classifyImport(file('photo.jpg', Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]), 'image/jpeg'))).toBe('unsupported')
  })
})

describe('extractImportText', () => {
  const noUnzip: UnzipEntryFn = async () => { throw new Error('unzip must not be called') }

  it('reads pasted text and counts paragraphs', async () => {
    const r = await extractImportText(paste('Zorvan Quillfeather is the petitioner.\n\nMirel Tandakar is the respondent.'), { unzip: noUnzip })
    expect(r.kind).toBe('pasted')
    expect(r.messageKey).toBe('imported')
    expect(lines(r.text)).toEqual(['Zorvan Quillfeather is the petitioner.', 'Mirel Tandakar is the respondent.'])
    expect(r.paragraphCount).toBe(2)
    expect(r.annexure).toBeNull()
  })

  it('an empty or blank paste is empty', async () => {
    for (const p of ['', '   \n\t\n  ']) {
      const r = await extractImportText(paste(p), { unzip: noUnzip })
      expect(r.messageKey).toBe('empty')
      expect(r.paragraphCount).toBe(0)
      expect(r.text.trim()).toBe('')
    }
  })

  it('reads a .txt file as UTF-8 and drops the byte order mark', async () => {
    const r = await extractImportText(file('facts.txt', cat([0xef, 0xbb, 0xbf], enc('Mirel Tandakar — ✓ done\nSecond line'))), { unzip: noUnzip })
    expect(r.kind).toBe('txt')
    expect(r.messageKey).toBe('imported')
    expect(r.text.startsWith('\uFEFF')).toBe(false)
    expect(lines(r.text)).toEqual(['Mirel Tandakar — ✓ done', 'Second line'])
  })

  it('an empty .txt file is empty', async () => {
    const r = await extractImportText(file('blank.txt', new Uint8Array(0)), { unzip: noUnzip })
    expect(r.messageKey).toBe('empty')
    expect(r.paragraphCount).toBe(0)
  })

  it('reads word/document.xml of a .docx through the injected unzip', async () => {
    const unzip = unzipWith(DOC_XML)
    const r = await extractImportText(file('petition.docx', PK), { unzip })
    expect(unzip).toHaveBeenCalledWith(PK, 'word/document.xml')
    expect(r.kind).toBe('docx')
    expect(r.messageKey).toBe('imported')
    expect(r.annexure).toBeNull()
    expect(r.paragraphCount).toBe(3)
  })

  it('docx keeps paragraphs and tabs, decodes entities and drops tags', async () => {
    const r = await extractImportText(file('petition.docx', PK), { unzip: unzipWith(DOC_XML) })
    expect(lines(r.text)).toEqual(['Zorvan & Mirel <one>', 'Second\ttabbed "q" \'a\' \u2013 end', 'Mirel Tandakar ✓'])
    expect(r.text).not.toMatch(/<\/?w:|&amp;|&lt;|&#/)
  })

  it('docx whose document part cannot be read is unreadable, with no annexure', async () => {
    const r = await extractImportText(file('petition.docx', PK), { unzip: unzipWith(null) })
    expect(r.kind).toBe('docx')
    expect(r.messageKey).toBe('unreadable')
    expect(r.annexure).toBeNull()
    expect(r.text).toBe('')
    expect(r.paragraphCount).toBe(0)
  })

  it('a typed PDF is attached as an annexure and never read', async () => {
    const r = await extractImportText(file('order.pdf', PDF_TEXT), { unzip: noUnzip })
    expect(r.kind).toBe('pdf')
    expect(r.messageKey).toBe('pdf_attached_not_read')
    expect(r.text).toBe('')
    expect(r.paragraphCount).toBe(0)
    expect(r.annexure).not.toBeNull()
    expect(r.annexure?.scanned).toBe(false)
    expect(JSON.stringify(r)).not.toContain('Quillfeather')
  })

  it('a PDF with no text operators is marked scanned and still not read', async () => {
    const r = await extractImportText(file('order.pdf', PDF_SCAN), { unzip: noUnzip })
    expect(r.messageKey).toBe('pdf_attached_not_read')
    expect(r.annexure?.scanned).toBe(true)
    expect(r.text).toBe('')
  })

  it('.doc and images are unsupported and give no text', async () => {
    for (const i of [file('old.doc', OLE), file('scan.png', PNG, 'image/png')]) {
      const r = await extractImportText(i, { unzip: noUnzip })
      expect(r.kind).toBe('unsupported')
      expect(r.messageKey).toBe('unsupported')
      expect(r.text).toBe('')
      expect(r.annexure).toBeNull()
    }
  })

  it('the message key never depends on the file name', async () => {
    const names = ['a.txt', 'Zorvan Quillfeather order.txt', 'x'.repeat(200) + '.txt', 'नाम.txt']
    const keys = await Promise.all(names.map(async (n) => (await extractImportText(file(n, enc('same words')), { unzip: noUnzip })).messageKey))
    expect(new Set(keys)).toEqual(new Set(['imported']))
    const bad = await Promise.all(['p.docx', 'Mirel Tandakar.docx'].map(async (n) =>
      (await extractImportText(file(n, PK), { unzip: unzipWith(null) })).messageKey))
    expect(new Set(bad)).toEqual(new Set(['unreadable']))
  })
})

// The WordprocessingML address, the only thing that says which elements carry the text.
const WML = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const docx = (body: string, open = `<w:document xmlns:w="${WML}">`, close = '</w:document>'): string =>
  `<?xml version="1.0" encoding="UTF-8"?>${open}<w:body>${body}</w:body>${close}`
const readDocx = (xml: string) => extractImportText(file('order.docx', PK), { unzip: unzipWith(xml) })

describe('a damaged or hostile document part gives no text, never half of it', () => {
  it('refuses an unclosed paragraph, an unclosed body or document, and a mismatched tag', async () => {
    const damaged = [
      docx('<w:p><w:r><w:t>kept so far</w:t></w:r></w:p><w:p><w:r><w:t>cut off here'),
      docx('<w:p><w:r><w:t>One</w:t></w:r></w:p>', undefined, ''),
      `<w:document xmlns:w="${WML}"><w:body><w:p><w:r><w:t>no end</w:t></w:r></w:p>`,
      docx('<w:p><w:r><w:t>x</w:t></w:p></w:r>'),
      docx('<w:p><w:r><w:t>x</w:t></w:r></w:p></w:body>'),
      docx('<w:p><w:r><w:t>x</w:t>'),                                  // a w:t that never closes
      docx('<w:p><w:r><w:t>x</w:t></w:r></w:p><w:p'),                   // the last tag is not closed at all
    ]
    for (const xml of damaged) {
      const r = await readDocx(xml)
      expect({ xml: xml.slice(-24), key: r.messageKey, text: r.text, count: r.paragraphCount })
        .toEqual({ xml: xml.slice(-24), key: 'unreadable', text: '', count: 0 })
    }
  })

  it('refuses a DOCTYPE or an ENTITY declaration before the walk starts', async () => {
    for (const prolog of [
      '<!DOCTYPE w:document [<!ENTITY x "y">]>',
      '<!DOCTYPE w:document SYSTEM "made-up.dtd">',
      '<!ENTITY x "y">',
      '<!doctype w:document>',
    ]) {
      const r = await readDocx(`<?xml version="1.0"?>${prolog}${docx('<w:p><w:r><w:t>body</w:t></w:r></w:p>')}`)
      expect({ prolog, key: r.messageKey, text: r.text }).toEqual({ prolog, key: 'unreadable', text: '' })
    }
  })

  it('still reads a well-formed document that uses the w prefix bound to the WordprocessingML address', async () => {
    const r = await readDocx(docx('<w:p><w:r><w:t>Read this</w:t></w:r></w:p>'))
    expect(r.messageKey).toBe('imported')
    expect(r.text).toBe('Read this')
  })

  it('an empty w:p is its own empty paragraph and does not take the next paragraph with it', async () => {
    const r = await readDocx(docx('<w:p><w:r><w:t>one</w:t></w:r></w:p><w:p/><w:p><w:r><w:t>two</w:t></w:r></w:p>'))
    expect(r.text.split('\n')).toEqual(['one', '', 'two'])
    expect(r.paragraphCount).toBe(2)
  })

  it('keeps text in an insertion and drops text in a deletion, however the deletion is written', async () => {
    const r = await readDocx(docx(
      '<w:p><w:del w:id="1" w:author="Zorvan Quillfeather"><w:r><w:delText>removed words</w:delText></w:r>'
      + '<w:r><w:t>also removed</w:t></w:r></w:del>'
      + '<w:ins w:id="2" w:author="Zorvan Quillfeather"><w:r><w:t>kept words</w:t></w:r></w:ins></w:p>'
      + '<w:p><w:r><w:t>after the edit</w:t></w:r></w:p>'))
    expect(r.text.split('\n')).toEqual(['kept words', 'after the edit'])
    expect(r.text).not.toMatch(/removed/)
  })

  it('reads tabs and line breaks inside a run as a tab and a newline', async () => {
    const r = await readDocx(docx('<w:p><w:r><w:t>a</w:t><w:tab/><w:t>b</w:t><w:br/><w:t>c</w:t></w:r></w:p>'))
    expect(r.text).toBe('a\tb\nc')
  })

  it('decides by the namespace address, not by the prefix', async () => {
    const other = 'urn:not-wordprocessingml'
    const foreign = `<w:document xmlns:w="${other}"><w:body><w:p><w:r><w:t>not ours</w:t></w:r></w:p></w:body></w:document>`
    expect((await readDocx(foreign)).messageKey).toBe('unreadable')

    const ours = `<zx:document xmlns:zx="${WML}"><zx:body><zx:p><zx:r><zx:t>ours</zx:t></zx:r></zx:p></zx:body></zx:document>`
    const r = await readDocx(ours)
    expect({ key: r.messageKey, text: r.text }).toEqual({ key: 'imported', text: 'ours' })
  })

  it('reads indented XML, as Word writes it, without inventing paragraphs from the whitespace', async () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="${WML}">
  <w:body>
    <w:p>
      <w:r>
        <w:t>Zorvan Quillfeather</w:t>
      </w:r>
    </w:p>
    <w:p/>
  </w:body>
</w:document>`
    const r = await readDocx(xml)
    expect(r.text.split('\n')).toEqual(['Zorvan Quillfeather', ''])
  })

  it('reads the shapes Word and other writers really produce', async () => {
    const cases: { what: string; xml: string; text: string }[] = [
      { what: 'revision ids on the elements',
        xml: docx('<w:p w:rsidR="00A1B2C3" w:rsidRDefault="00A1B2C3"><w:r w:rsidR="00A1B2C3"><w:t xml:space="preserve"> padded </w:t></w:r></w:p>'),
        text: ' padded ' },
      { what: 'a greater-than sign inside an attribute value',
        xml: docx('<w:p><w:pPr><w:pStyle w:val="a>b"/></w:pPr><w:r><w:t>after the attribute</w:t></w:r></w:p>'),
        text: 'after the attribute' },
      { what: 'single-quoted namespace declarations',
        xml: `<w:document xmlns:w='${WML}'><w:body><w:p><w:r><w:t>quoted</w:t></w:r></w:p></w:body></w:document>`,
        text: 'quoted' },
      { what: 'a default namespace instead of a prefix',
        xml: `<document xmlns="${WML}"><body><p><r><t>no prefix at all</t></r></p></body></document>`,
        text: 'no prefix at all' },
      { what: 'a byte order mark before the declaration',
        xml: `\uFEFF${docx('<w:p><w:r><w:t>with a mark</w:t></w:r></w:p>')}`,
        text: 'with a mark' },
      { what: 'an empty body element closed on itself',
        xml: `<w:document xmlns:w="${WML}"><w:body/></w:document>`,
        text: '' },
      { what: 'text that is escaped twice',
        xml: docx('<w:p><w:r><w:t>&amp;amp; and &amp;lt;</w:t></w:r></w:p>'),
        text: '&amp; and &lt;' },
    ]
    for (const { what, xml, text } of cases) {
      const r = await readDocx(xml)
      expect({ what, text: r.text }).toEqual({ what, text })
      expect({ what, key: r.messageKey }).toEqual({ what, key: text === '' ? 'empty' : 'imported' })
    }
  })

  it('takes no text from a comment, even one that holds a whole paragraph', async () => {
    const r = await readDocx(docx(
      '<!-- <w:p><w:r><w:t>not in the document</w:t></w:r></w:p> -->'
      + '<w:p><w:r><w:t>really in the document</w:t></w:r></w:p>'))
    expect(r.text).toBe('really in the document')
  })

  // The old reader searched to the end of the part for a closing tag it never found, once per unclosed paragraph, so
  // the cost grew with the square of the size. Four times the input must cost about four times the work.
  it('walks unclosed paragraphs once, so four times the input costs about four times the time', async () => {
    const SMALL = 40_000
    const time = async (n: number): Promise<number> => {
      const xml = `<w:document xmlns:w="${WML}"><w:body>${'<w:p>'.repeat(n)}`
      const start = performance.now()
      const r = await readDocx(xml)
      expect(r.messageKey).toBe('unreadable')
      return performance.now() - start
    }
    await time(1_000)                                     // warm the code paths up
    const small = Math.min(await time(SMALL), await time(SMALL))
    const large = Math.min(await time(SMALL * 4), await time(SMALL * 4))
    expect(large).toBeLessThan(small * 8 + 120)
  })
})

describe('extractImportText: characters nobody can see', () => {
  const none: UnzipEntryFn = async () => null
  const unseen = 'One\u0000two\u0001\u0080\u009b\u0007\u000b\u001b\u007f￾ three\tfour नाम ‍–'
  const seen = 'Onetwo three\tfour नाम ‍–'

  it('are dropped from pasted text and from a text file, and nothing else is', async () => {
    expect((await extractImportText(paste(unseen), { unzip: none })).text).toBe(seen)
    expect((await extractImportText(paste('One\u0085two'), { unzip: none })).text).toBe('One\ntwo')
    expect((await extractImportText(file('a.txt', enc(unseen)), { unzip: none })).text).toBe(seen)
  })

  it('are dropped from a .docx that writes them as codes', async () => {
    const xml = DOC_XML.replace('Mirel Tandakar', 'Mirel&#7;&#xFFFE; Tanda&#x1b;kar')
    expect((await extractImportText(file('a.docx', PK), { unzip: unzipWith(xml) })).text).toContain('Mirel Tandakar')
  })
})
