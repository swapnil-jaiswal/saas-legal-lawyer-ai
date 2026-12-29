// Hostile tests for the text import: what a real Word program writes into word/document.xml, what a broken,
// protected, renamed or absurdly deep file comes back as, and how a text file's bytes are turned into words.
//
// Every case runs on the real reader. Only the unzip step is injected, as the browser's own step is injected in
// the app; a case that needs a part other than word/document.xml still gets a function that refuses, so a reader
// that wandered into footnotes, headers or a second part would be caught. Names are made up (Zorvan
// Quillfeather, Mirel Tandakar, Rovan Selk), and no case waits on a timer or compares two short times.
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

const PK = cat([0x50, 0x4b, 0x03, 0x04], enc('rest-of-zip'))
const PK_TRUNCATED = Uint8Array.from([0x50, 0x4b, 0x03, 0x04])
// What a Word file saved with a password to open starts with: a compound file, not a zip. The parts are encrypted,
// so nothing in it can be read as WordprocessingML.
const OLE_PROTECTED = cat([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], enc('EncryptedPackage'), [0, 0, 0, 0])
const PDF = enc('%PDF-1.7\n1 0 obj << /Length 44 >> stream\nBT /F1 12 Tf 72 712 Td (Zorvan Quillfeather) Tj ET\nendstream endobj\n%%EOF\n')

const WML = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
// The addresses a real Word file declares on its root: the compatibility rules (mc), DrawingML text boxes (wps),
// the DrawingML main part (a), the older vector markup (v), the drawing position (wp) and the package relations
// (r). A part that names one of these prefixes without declaring it is not XML, and is refused, so every fixture
// declares what it uses. They are the real addresses Word writes, because what a branch of mc:Choice asks for is
// decided by the namespace its prefix is bound to.
const MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006'
const WPS = 'http://schemas.microsoft.com/office/word/2010/wordprocessingShape'
const VML = 'urn:schemas-microsoft-com:vml'
const WP = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing'
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const ROOT = `<w:document xmlns:w="${WML}" xmlns:mc="${MC}" xmlns:wps="${WPS}"`
  + ` xmlns:v="${VML}" xmlns:wp="${WP}" xmlns:a="${A}" xmlns:r="${REL}">`
const docx = (body: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?>${ROOT}<w:body>${body}</w:body></w:document>`
const unzipWith = (xml: string | null): UnzipEntryFn =>
  vi.fn(async (_zip: Uint8Array, entry: string) => (entry === 'word/document.xml' && xml !== null ? enc(xml) : null))
// A file that names no part at all: any request for a part is an error, so a case that must not unzip fails loudly.
const refusesUnzip: UnzipEntryFn = async () => { throw new Error('no part may be read for this file') }
const readDocx = (xml: string | null, unzip: UnzipEntryFn = unzipWith(xml)) =>
  extractImportText(file('invented-order.docx', PK), { unzip })
const lines = (t: string): string[] => t.split('\n')

describe('a Word file as Word writes it: text in every place it can sit', () => {
  it('reads the cells of a table in reading order, and a table inside a cell after the cell text', async () => {
    const r = await readDocx(docx(
      '<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/></w:tblPr>'
      + '<w:tr><w:tc><w:p><w:r><w:t>Cell A1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Cell B1</w:t></w:r></w:p></w:tc></w:tr>'
      + '<w:tr><w:tc><w:p><w:r><w:t>Cell A2</w:t></w:r></w:p>'
      + '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Nested cell</w:t></w:r></w:p></w:tc></w:tr></w:tbl>'
      + '</w:tc><w:tc><w:p><w:r><w:t>Cell B2</w:t></w:r></w:p></w:tc></w:tr>'
      + '</w:tbl>'
      + '<w:p><w:r><w:t>After the table</w:t></w:r></w:p>'))
    expect(r.messageKey).toBe('imported')
    expect(lines(r.text)).toEqual(['Cell A1', 'Cell B1', 'Cell A2', 'Nested cell', 'Cell B2', 'After the table'])
    expect(r.paragraphCount).toBe(6)
  })

  it('reads a merged cell once: a cell that continues another is marked, not repeated', async () => {
    const r = await readDocx(docx(
      '<w:tbl><w:tr><w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr><w:p><w:r><w:t>Across both</w:t></w:r></w:p></w:tc></w:tr>'
      + '<w:tr><w:tc><w:tcPr><w:vMerge w:val="restart"/></w:tcPr><w:p><w:r><w:t>Down the column</w:t></w:r></w:p></w:tc>'
      + '<w:tc><w:tcPr><w:vMerge/></w:tcPr><w:p/></w:tc></w:tr></w:tbl>'))
    expect(r.text).toBe('Across both\nDown the column\n')
    expect(r.text.match(/Across both/g)).toHaveLength(1)
  })

  it('reads the text of a text box, and reads a box written once only once', async () => {
    const once = '<w:p><w:r><w:drawing><wps:txbx><w:txbxContent>'
      + '<w:p><w:r><w:t>Boxed words</w:t></w:r></w:p></w:txbxContent></wps:txbx></w:drawing></w:r></w:p>'
      + '<w:p><w:r><w:t>Body words</w:t></w:r></w:p>'
    const r = await readDocx(docx(once))
    expect(r.messageKey).toBe('imported')
    expect(r.text.match(/Boxed words/g)).toHaveLength(1)
    expect(r.text).toContain('Body words')
  })

  // DEFECT: a text box that Word writes carries its content twice, once in mc:Choice (DrawingML) and once in
  // mc:Fallback (VML), so an older reader still shows it. The reader collects every w:t it meets, whatever
  // encloses it, so both copies land in the imported text and the advocate reads the boxed words twice.
  // Input: the same paragraph with an mc:AlternateContent holding one box. Out: 'Boxed wordsBoxed words' merged
  // into the anchoring paragraph, and paragraphCount 1 for a file with one box and one paragraph.
  // Smallest fix: in enter(), count mc:Fallback (packages/core/src/importText.ts:202) and collect no text while it
  // is open, the same way insideDeleted already suppresses text at line 211.
  it('reads the content of an alternate-content text box once, not once per branch', async () => {
    const r = await readDocx(docx(
      '<w:p><w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wps:txbx><w:txbxContent>'
      + '<w:p><w:r><w:t>Boxed words</w:t></w:r></w:p>'
      + '</w:txbxContent></wps:txbx></w:drawing></mc:Choice><mc:Fallback><w:pict><v:shape><v:textbox><w:txbxContent>'
      + '<w:p><w:r><w:t>Boxed words</w:t></w:r></w:p>'
      + '</w:txbxContent></v:textbox></v:shape></w:pict></mc:Fallback></mc:AlternateContent></w:r></w:p>'
      + '<w:p><w:r><w:t>Body words</w:t></w:r></w:p>'))
    expect(r.text.match(/Boxed words/g)).toHaveLength(1)
    expect(r.text).toContain('Body words')
  })

  it('reads the body text of a content control, including one that holds two paragraphs', async () => {
    const r = await readDocx(docx(
      '<w:sdt><w:sdtPr><w:alias w:val="Party details"/></w:sdtPr><w:sdtContent>'
      + '<w:p><w:r><w:t>Inside the control</w:t></w:r></w:p>'
      + '<w:p><w:r><w:t>And its second paragraph</w:t></w:r></w:p>'
      + '</w:sdtContent></w:sdt>'
      + '<w:p><w:r><w:t>Outside the control</w:t></w:r></w:p>'))
    expect(lines(r.text)).toEqual(['Inside the control', 'And its second paragraph', 'Outside the control'])
    expect(r.text).not.toContain('Party details')
  })

  it('reads a field result and never the instruction, so a path in a HYPERLINK field stays out of the text', async () => {
    const r = await readDocx(docx(
      '<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r>'
      + '<w:r><w:instrText xml:space="preserve"> HYPERLINK "file:///C:/made-up/orders/scan-01.txt" </w:instrText></w:r>'
      + '<w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>the order dated 3 March</w:t></w:r>'
      + '<w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>'
      + '<w:p><w:fldSimple w:instr=" PAGE "><w:r><w:t>7</w:t></w:r></w:fldSimple></w:p>'))
    expect(lines(r.text)).toEqual(['the order dated 3 March', '7'])
    expect(r.text).not.toMatch(/HYPERLINK|instr|file:|\/made-up|C:/)
  })

  it('reads a hyperlink by its words, and the address it points at is not text', async () => {
    const r = await readDocx(docx(
      '<w:p><w:hyperlink r:id="rId7" w:history="1"><w:r><w:rPr><w:rStyle w:val="Hyperlink"/></w:rPr>'
      + '<w:t>the linked words</w:t></w:r></w:hyperlink><w:r><w:t> after it</w:t></w:r></w:p>'))
    expect(r.text).toBe('the linked words after it')
  })

  it('keeps numbered and bulleted paragraphs as typed, adding no label of its own', async () => {
    const r = await readDocx(docx(
      '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="3"/></w:numPr></w:pPr><w:r><w:t>First numbered</w:t></w:r></w:p>'
      + '<w:p><w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="3"/></w:numPr></w:pPr><w:r><w:t>Second numbered</w:t></w:r></w:p>'))
    expect(lines(r.text)).toEqual(['First numbered', 'Second numbered'])
  })

  it('reads Hindi written with complex-script properties, with its marks and a soft hyphen, exactly', async () => {
    const hindi = 'ज़ोरवन क्विलफ़ेदर ने आदेश पढ़ा'
    const r = await readDocx(docx(
      '<w:p><w:r><w:rPr><w:rFonts w:ascii="Nirmala UI" w:cs="Nirmala UI"/><w:cs/><w:rtl/>'
      + '<w:lang w:bidi="hi-IN"/><w:szCs w:val="24"/></w:rPr><w:t xml:space="preserve">'
      + hindi + '</w:t></w:r></w:p>'
      + '<w:p><w:r><w:t>soft\u00ADhyphen Mirel Tandakar \u2713 \u{1D54F}</w:t></w:r></w:p>'))
    expect(lines(r.text)[0]).toBe(hindi)
    expect(lines(r.text)[1]).toBe('soft\u00ADhyphen Mirel Tandakar \u2713 \u{1D54F}')
    expect(r.paragraphCount).toBe(2)
  })

  // Changed where it asserted the defect (review 14b finding 3): this case used to require that Wingdings F0B7 was
  // read as a bullet, which it is not in the Wingdings font, and that every other symbol gave nothing at all. A
  // symbol is now read by its font, and a symbol whose character is not certain is said aloud as "[symbol]".
  it('writes a symbol as the character its font is certain to give, and the words [symbol] for one it is not', async () => {
    // Wingdings F0B7 is not a bullet in that font: it is no character this reader is sure of.
    const notABullet = await readDocx(docx(
      '<w:p><w:r><w:t>Before</w:t></w:r><w:r><w:sym w:font="Wingdings" w:char="F0B7"/></w:r>'
      + '<w:r><w:t> after</w:t></w:r><w:r><w:drawing><wp:inline/></w:drawing></w:r><w:r><w:t> and last</w:t></w:r></w:p>'))
    expect(notABullet.text).toBe('Before[symbol] after and last')

    // The bullet of the Symbol font, and each mark of Wingdings this reader is sure of.
    const certain = await readDocx(docx('<w:p><w:r><w:sym w:font="Symbol" w:char="F0B7"/></w:r>'
      + '<w:r><w:sym w:font="symbol" w:char="B7"/></w:r>'
      + '<w:r><w:sym w:font="Wingdings" w:char="F06C"/></w:r><w:r><w:sym w:font="Wingdings" w:char="F0A7"/></w:r>'
      + '<w:r><w:sym w:font="Wingdings" w:char="F06E"/></w:r><w:r><w:sym w:font="wingdings" w:char="F0D8"/></w:r>'
      + '<w:r><w:sym w:font="Wingdings" w:char="F0FC"/></w:r><w:r><w:sym w:font="Wingdings" w:char="F076"/></w:r>'
      + '<w:r><w:sym w:font="Wingdings" w:char="F071"/></w:r><w:r><w:sym w:font="Wingdings" w:char="F0A8"/></w:r></w:p>'))
    expect(certain.text).toBe('\u2022\u2022\u25cf\u25aa\u25a0\u27a4\u2713\u2756\u25a1\u25ab')

    // A code this reader is not sure of is said aloud, never dropped and never guessed: no box, no replacement
    // mark, and the words around it stay where they were.
    const unsure = await readDocx(docx('<w:p><w:r><w:t>a</w:t></w:r><w:r><w:sym w:font="Symbol" w:char="F061"/></w:r>'
      + '<w:r><w:sym w:char="F0B7"/></w:r><w:r><w:sym w:font="Invented" w:char="F041"/></w:r>'
      + '<w:r><w:sym w:font="Wingdings 2" w:char="F06C"/></w:r><w:r><w:sym w:font="Wingdings" w:char="F0FE"/></w:r>'
      + '<w:r><w:t>b</w:t></w:r></w:p>'))
    expect(unsure.text).toBe('a[symbol][symbol][symbol][symbol][symbol]b')
    expect(unsure.text).not.toMatch(/[\uE000-\uF8FF]/)

    // A private-use character written straight into the words is read by the font of its run, and the same code
    // in a run with no symbol font is a box elsewhere, so it still does not reach the draft.
    const inText = await readDocx(docx('<w:p><w:r><w:rPr><w:rFonts w:ascii="Wingdings" w:hAnsi="Wingdings"/></w:rPr>'
      + '<w:t>a\uF06Cb\uF0A7c</w:t></w:r>'
      + '<w:r><w:rPr><w:rFonts w:ascii="Symbol"/></w:rPr><w:t>\uF0B7</w:t></w:r>'
      + '<w:r><w:rPr><w:rFonts w:ascii="Wingdings"/></w:rPr><w:t>\uF041</w:t></w:r></w:p>'))
    expect(inText.text).toBe('a\u25cfb\u25aac\u2022[symbol]')

    const plain = await readDocx(docx('<w:p><w:r><w:t>a\uF0B7<![CDATA[b\uF0FC]]>c</w:t></w:r></w:p>'))
    expect(plain.text).toBe('abc')
  })

  it('keeps an inserted paragraph and drops a deleted one, however a program marks the deletion', async () => {
    const r = await readDocx(docx(
      // a whole paragraph deleted: the run is a delText, and the paragraph mark itself is marked deleted
      '<w:p><w:pPr><w:rPr><w:del w:id="1" w:author="Mirel Tandakar"/></w:rPr></w:pPr>'
      + '<w:del w:id="1" w:author="Mirel Tandakar"><w:r><w:delText>removed paragraph</w:delText></w:r></w:del></w:p>'
      // a whole paragraph inserted
      + '<w:p><w:pPr><w:rPr><w:ins w:id="2" w:author="Mirel Tandakar"/></w:rPr></w:pPr>'
      + '<w:ins w:id="2" w:author="Mirel Tandakar"><w:r><w:t>inserted paragraph</w:t></w:r></w:ins></w:p>'
      // text in an insertion that sits inside a deletion cannot be in the document
      + '<w:p><w:del w:id="3"><w:ins w:id="4"><w:r><w:t>removed and inserted</w:t></w:r></w:ins></w:del>'
      + '<w:r><w:t> kept after both</w:t></w:r></w:p>'))
    expect(lines(r.text).filter((l) => l !== '')).toEqual(['inserted paragraph', ' kept after both'])
    expect(r.text).not.toMatch(/removed/)
  })

  it('drops text a program moved away and keeps the copy that moved to its new place', async () => {
    const r = await readDocx(docx(
      '<w:p><w:moveFrom w:id="1" w:author="Rovan Selk"><w:r><w:delText>moved away</w:delText></w:r></w:moveFrom>'
      + '<w:moveTo w:id="2" w:author="Rovan Selk"><w:r><w:t>moved here</w:t></w:r></w:moveTo></w:p>'))
    expect(r.text).toBe('moved here')
  })

  it('takes no text from a footnote, an endnote, a comment or a header: only word/document.xml gives words', async () => {
    const unzip = vi.fn(async (_zip: Uint8Array, entry: string) => (entry === 'word/document.xml'
      ? enc(docx('<w:p><w:r><w:t>The order was read</w:t></w:r>'
        + '<w:r><w:footnoteReference w:id="2"/></w:r><w:r><w:endnoteReference w:id="3"/></w:r>'
        + '<w:r><w:commentReference w:id="5"/></w:r></w:p>'))
      : null))
    const r = await extractImportText(file('invented-order.docx', PK), { unzip })
    expect(r.text).toBe('The order was read')
    // The note parts are opened only to say that notes were left out; their words never come in. The styles part
    // is opened to see whether the default paragraph style carries a list; the numbering part is not, as none is used.
    expect(unzip.mock.calls.map((call) => call[1]))
      .toEqual(['word/document.xml', 'word/styles.xml', 'word/footnotes.xml', 'word/endnotes.xml'])
  })
})

describe('files as they arrive: protected, renamed, cut off, absurdly deep, empty', () => {
  it('refuses a Word file that asks for a password before it reads any part', async () => {
    const input = file('protected-order.docx', OLE_PROTECTED)
    expect(classifyImport(input)).toBe('unsupported')
    const r = await extractImportText(input, { unzip: refusesUnzip })
    expect({ kind: r.kind, key: r.messageKey, text: r.text, count: r.paragraphCount, annexure: r.annexure })
      .toEqual({ kind: 'unsupported', key: 'unsupported', text: '', count: 0, annexure: null })
  })

  it('decides by the bytes when a file is renamed: a .pdf named .docx is a PDF and is not read', async () => {
    const renamed = await extractImportText(file('order.docx', PDF), { unzip: refusesUnzip })
    expect(renamed.kind).toBe('pdf')
    expect(renamed.messageKey).toBe('pdf_attached_not_read')
    expect(renamed.text).toBe('')

    const other = await extractImportText(file('order.pdf', PK), { unzip: unzipWith(docx('<w:p><w:r><w:t>from the zip</w:t></w:r></w:p>')) })
    expect({ kind: other.kind, text: other.text }).toEqual({ kind: 'docx', text: 'from the zip' })
  })

  it('refuses a zip that is cut off after its header, and an empty zip, without throwing', async () => {
    for (const bytes of [PK_TRUNCATED, Uint8Array.from([0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0])]) {
      const r = await extractImportText(file('order.docx', bytes), { unzip: unzipWith(null) })
      expect({ key: r.messageKey, text: r.text }).toEqual({ key: 'unreadable', text: '' })
    }
  })

  it('refuses a document part that is cut off inside the first paragraph without inventing the rest', async () => {
    const r = await readDocx(docx('<w:p><w:r><w:t>kept so far'))   // the part ends here, mid-text
    expect({ key: r.messageKey, text: r.text }).toEqual({ key: 'unreadable', text: '' })
  })

  it('reads a part nested thousands of elements deep without overflowing the stack', async () => {
    const depth = 5_000
    const xml = `<w:document xmlns:w="${WML}"><w:body>${'<w:tbl><w:tr><w:tc>'.repeat(depth)}`
      + '<w:p><w:r><w:t>at the bottom</w:t></w:r></w:p>' + '</w:tc></w:tr></w:tbl>'.repeat(depth)
      + '</w:body></w:document>'
    const start = performance.now()
    const r = await readDocx(xml)
    const took = performance.now() - start
    expect({ key: r.messageKey, text: r.text }).toEqual({ key: 'imported', text: 'at the bottom' })
    // A generous ceiling: this is linear work on about 700 KB, so any machine that runs the suite finishes it.
    expect(took).toBeLessThan(5_000)
  })

  it('refuses a file that holds twenty thousand unclosed paragraphs as one whole wrong file', async () => {
    const xml = `<w:document xmlns:w="${WML}"><w:body>${'<w:p>'.repeat(20_000)}`
    const r = await readDocx(xml)
    expect({ key: r.messageKey, text: r.text }).toEqual({ key: 'unreadable', text: '' })
  })

  it('says a document with no text is empty, and one with text only in deleted runs is empty too', async () => {
    const noText = await readDocx(docx('<w:p/><w:p><w:r><w:t>   </w:t></w:r></w:p>'))
    expect({ key: noText.messageKey, count: noText.paragraphCount }).toEqual({ key: 'empty', count: 0 })

    const onlyDeleted = await readDocx(docx('<w:p><w:del w:id="1"><w:r><w:delText>all gone</w:delText></w:r></w:del></w:p>'))
    expect({ key: onlyDeleted.messageKey, text: onlyDeleted.text }).toEqual({ key: 'empty', text: '' })
  })
})

describe('a text file: what the bytes hold, whatever program saved it', () => {
  it('reads UTF-8 without a mark, with an astral character and Hindi, exactly', async () => {
    const text = 'Zorvan Quillfeather \u{1F4C4} ने आदेश पढ़ा\nSecond line'
    const r = await extractImportText(file('facts.txt', enc(text)), { unzip: refusesUnzip })
    expect({ key: r.messageKey, text: r.text, count: r.paragraphCount })
      .toEqual({ key: 'imported', text, count: 2 })
  })

  // DEFECT: Windows saves a text file as "Unicode" (UTF-16 little endian with a byte order mark) by default in
  // its older Save-as list, and UTF-16 big endian files are common from other tools. decodeUtf8 runs every byte
  // through TextDecoder('utf-8'), so the mark becomes two U+FFFD and every ASCII letter is followed by a NUL.
  // Input: FF FE then 'Mirel Tandakar\r\nSecond line' in UTF-16LE. Out: messageKey 'imported' (so the advocate is
  // told it worked) with text '\uFFFD\uFFFDM\u0000i\u0000r\u0000...' — one garbled line, paragraphCount 1.
  // Smallest fix: read the first two bytes in extractImportText (packages/core/src/importText.ts:313) and decode
  // with TextDecoder('utf-16le'/'utf-16be') when they are FF FE or FE FF, and only then with 'utf-8'.
  it('reads a text box inside a text box once, and the words after both', async () => {
    const box = (inner: string): string => '<mc:AlternateContent><mc:Choice Requires="wps"><w:p><w:r><w:t>Box</w:t></w:r></w:p>'
      + `</mc:Choice><mc:Fallback><w:p><w:r><w:t>Old</w:t></w:r></w:p>${inner}</mc:Fallback></mc:AlternateContent>`
    const r = await readDocx(docx(`${box(box(''))}<w:p><w:r><w:t>After</w:t></w:r></w:p>`))
    expect(r.text).toBe('Box\nAfter')
  })

  it('reads a UTF-16 text file with a byte order mark as the words it holds', async () => {
    const words = 'Mirel Tandakar was heard\nSecond line'
    const le = cat([0xff, 0xfe], Uint8Array.from(words.split('').flatMap((c) => [c.charCodeAt(0) & 0xff, c.charCodeAt(0) >> 8])))
    const be = cat([0xfe, 0xff], Uint8Array.from(words.split('').flatMap((c) => [c.charCodeAt(0) >> 8, c.charCodeAt(0) & 0xff])))
    for (const bytes of [le, be]) {
      const r = await extractImportText(file('facts.txt', bytes), { unzip: refusesUnzip })
      expect({ key: r.messageKey, text: r.text, count: r.paragraphCount })
        .toEqual({ key: 'imported', text: words, count: 2 })
    }
  })

  // DEFECT: a text file saved in the old Windows code page (1252) is not UTF-8: a curly apostrophe is one byte
  // 0x92 and an accented letter is one byte 0xE9. decodeUtf8 turns each of them into U+FFFD, so a quoted order
  // number and an accented name read back as replacement marks in text the advocate is about to draft from.
  // Input: 'Mirel Tandakar' + 0x92 + 's order, caf' + 0xE9 + ', was read.' Out: the same with two U+FFFD.
  // Smallest fix: in extractImportText (packages/core/src/importText.ts:313), decode strictly as UTF-8 first and
  // fall back to TextDecoder('windows-1252') only when that decode fails.
  it('reads a text file in the old Windows encoding with its quotation mark and accent intact', async () => {
    const bytes = cat(enc('Mirel Tandakar'), [0x92], enc('s order, caf'), [0xe9], enc(', was read.'))
    const r = await extractImportText(file('facts.txt', bytes), { unzip: refusesUnzip })
    expect(r.text).toBe('Mirel Tandakar\u2019s order, caf\u00e9, was read.')
    expect(r.text).not.toContain('\uFFFD')
  })

  it('keeps a declaration-looking line in the text file as words, because a text file is not XML', async () => {
    const raw = '<?xml version="1.0"?>\n<!DOCTYPE html>\nThe order stands.'
    const r = await extractImportText(file('facts.txt', enc(raw)), { unzip: refusesUnzip })
    expect({ key: r.messageKey, text: r.text }).toEqual({ key: 'imported', text: raw })
  })
})

describe('what the result tells the advocate, and what it never carries', () => {
  it('counts the paragraphs it gives, and says a file of blank lines is empty', async () => {
    const r = await extractImportText(file('facts.txt', enc('one\n\n\ntwo\n   \nthree\n')), { unzip: refusesUnzip })
    expect({ count: r.paragraphCount, text: r.text }).toEqual({ count: 3, text: 'one\n\n\ntwo\n   \nthree\n' })

    const blank = await extractImportText(file('facts.txt', enc('\n \n\t\n\u00a0\n')), { unzip: refusesUnzip })
    expect({ key: blank.messageKey, count: blank.paragraphCount }).toEqual({ key: 'empty', count: 0 })
  })

  it('carries the kind, the text, the count, the annexure and a message key, and nothing else', async () => {
    const cases: ImportInput[] = [
      file('Mirel Tandakar order.txt', enc('a line')),
      file('Mirel Tandakar order.pdf', PDF),
      file('Mirel Tandakar order.docx', OLE_PROTECTED),
    ]
    for (const input of cases) {
      const r = await extractImportText(input, { unzip: unzipWith(docx('<w:p><w:r><w:t>a line</w:t></w:r></w:p>')) })
      expect(Object.keys(r).sort()).toEqual(['annexure', 'kind', 'messageKey', 'paragraphCount', 'text'])
      expect(JSON.stringify(r)).not.toMatch(/Mirel|order\.(txt|pdf|docx)|fileName|mime/)
    }
  })

  it('gives a PDF no text and marks whether it holds text operators, and reads no part for it', async () => {
    const typed = await extractImportText(file('order.pdf', PDF), { unzip: refusesUnzip })
    expect({ key: typed.messageKey, scanned: typed.annexure?.scanned, text: typed.text })
      .toEqual({ key: 'pdf_attached_not_read', scanned: false, text: '' })
    const scanned = await extractImportText(file('order.pdf', enc('%PDF-1.4\n1 0 obj << /Subtype /Image >> stream\n\u0001\u0002\nendstream\n%%EOF')), { unzip: refusesUnzip })
    expect({ key: scanned.messageKey, scanned: scanned.annexure?.scanned }).toEqual({ key: 'pdf_attached_not_read', scanned: true })
  })
})

// The second round of the import finding (sol-14b finding 3, op-14b minors 2, 3 and 5): a correct file must be
// read whatever spelling of the addresses it uses, whatever encoding its part is written in, and whichever branch
// of a markup-compatibility choice the standard says to take; a damaged one must still be refused.
describe('a correct part in every spelling the standard allows, and the damage XML 1.0 calls damage', () => {
  const STRICT_WML = 'http://purl.oclc.org/ooxml/wordprocessingml/main'
  const STRICT_REL = 'http://purl.oclc.org/ooxml/officeDocument/relationships'
  const utf16 = (text: string, big: boolean): Uint8Array => {
    const units: number[] = []
    for (let i = 0; i < text.length; i += 1) {
      const code = text.charCodeAt(i)
      if (big) units.push(code >> 8, code & 0xff)
      else units.push(code & 0xff, code >> 8)
    }
    return Uint8Array.from(units)
  }
  const unzipBytes = (bytes: Uint8Array | null): UnzipEntryFn =>
    vi.fn(async (_zip: Uint8Array, entry: string) => (entry === 'word/document.xml' ? bytes : null))
  const readBytes = (bytes: Uint8Array | null) => extractImportText(file('invented-order.docx', PK), { unzip: unzipBytes(bytes) })
  const parts = (body: string): string => '<w:body>' + body + '</w:body>'
  const words = '<w:p><w:r><w:t>Zorvan Quillfeather was heard</w:t></w:r></w:p>'

  // op-14b minor 2: Word offers "Strict Open XML Document" under Save As, and every address in the part then takes
  // the ISO/IEC 29500 strict spelling. The elements and the words are the same, so the part is read the same way.
  it('reads a Strict Open XML part, naming the main part and the relationships by their strict addresses', async () => {
    for (const preamble of ['', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>']) {
      const xml = `${preamble}<w:document xmlns:w="${STRICT_WML}" xmlns:r="${STRICT_REL}">`
        + parts('<w:p><w:r><w:t xml:space="preserve">Strict wording</w:t></w:r></w:p>')
        + '</w:document>'
      const r = await readDocx(xml)
      expect({ preamble, key: r.messageKey, text: r.text }).toEqual({ preamble, key: 'imported', text: 'Strict wording' })
    }

    // The strict address is the WordprocessingML one; another address with the same shape is still not ours.
    const near = `<w:document xmlns:w="http://purl.oclc.org/ooxml/wordprocessingml/2006/main">${parts(words)}</w:document>`
    expect((await readDocx(near)).messageKey).toBe('unreadable')
  })

  it('refuses UTF-16 bytes that hold half a character', async () => {
    const xml = `<w:document xmlns:w="${STRICT_WML}">${parts('<w:p><w:r><w:t>Zorvan X</w:t></w:r></w:p>')}</w:document>`
    const bytes = (text: string): Uint8Array => {
      const out = new Uint8Array(2 + text.length * 2)
      out.set([0xff, 0xfe])
      for (let i = 0; i < text.length; i += 1) out.set([text.charCodeAt(i) & 0xff, text.charCodeAt(i) >> 8], 2 + i * 2)
      return out
    }
    expect((await readBytes(bytes(xml))).messageKey).toBe('imported')
    expect((await readBytes(bytes(xml.replace('X', '\uD800')))).messageKey).toBe('unreadable')
  })

  it('reads a part in a markup-compatibility choice written with the strict addresses', async () => {
    const xml = `<w:document xmlns:w="${STRICT_WML}" xmlns:mc="${MC}" xmlns:wps="${WPS}" xmlns:v="${VML}">`
      + parts('<w:p><mc:AlternateContent><mc:Choice Requires="wps"><w:p><w:r><w:t>Strict box</w:t></w:r></w:p>'
        + '</mc:Choice><mc:Fallback><w:p><w:r><w:t>Strict box</w:t></w:r></w:p></mc:Fallback></mc:AlternateContent></w:p>')
      + '</w:document>'
    const r = await readDocx(xml)
    expect({ key: r.messageKey, text: r.text }).toEqual({ key: 'imported', text: 'Strict box' })
    expect(r.text.match(/Strict box/g)).toHaveLength(1)
  })

  // sol-14b finding 3: a UTF-16 part with a byte order mark was refused, and the mark was read as two replacement
  // marks. Word reads and writes all four forms, so all four are read.
  it('reads the document part in UTF-16 with a mark in either order, and UTF-8 with or without one', async () => {
    const body = `<w:document xmlns:w="${WML}">${parts(words)}</w:document>`
    const declared = (encoding: string): string => `<?xml version="1.0" encoding="${encoding}"?>` + body
    const cases: { what: string; bytes: Uint8Array }[] = [
      { what: 'UTF-16LE with a mark', bytes: cat([0xff, 0xfe], utf16(declared('UTF-16'), false)) },
      { what: 'UTF-16BE with a mark', bytes: cat([0xfe, 0xff], utf16(declared('UTF-16BE'), true)) },
      { what: 'UTF-16LE with a mark and no declaration', bytes: cat([0xff, 0xfe], utf16(body, false)) },
      { what: 'UTF-8 with a mark', bytes: cat([0xef, 0xbb, 0xbf], enc(declared('UTF-8'))) },
      { what: 'UTF-8 without a mark', bytes: enc(declared('UTF-8')) },
      { what: 'UTF-8 with a lower-case name', bytes: enc(declared('utf-8')) },
    ]
    for (const { what, bytes } of cases) {
      const r = await readBytes(bytes)
      expect({ what, key: r.messageKey, text: r.text })
        .toEqual({ what, key: 'imported', text: 'Zorvan Quillfeather was heard' })
    }
  })

  // A declaration that names an encoding the bytes are not in is a wrong file, and reading it would give noise.
  it('refuses a declaration that names an encoding the part is not written in', async () => {
    const body = `<w:document xmlns:w="${WML}">${parts(words)}</w:document>`
    const wrong = [
      enc(`<?xml version="1.0" encoding="UTF-16"?>${body}`),                       // UTF-8 bytes, UTF-16 declared
      cat([0xff, 0xfe], utf16(`<?xml version="1.0" encoding="UTF-8"?>${body}`, false)),
      cat([0xef, 0xbb, 0xbf], enc(`<?xml version="1.0" encoding="windows-1252"?>${body}`)),
      cat([0xc3, 0x28], enc('<w:document')),                                        // not UTF-8 at all
      enc(`<?xml version="1.0" encoding="UTF-8"?><?xml version="1.0"?>${body}`),    // a second declaration
    ]
    for (const bytes of wrong) {
      const r = await readBytes(bytes)
      expect({ key: r.messageKey, text: r.text }).toEqual({ key: 'unreadable', text: '' })
    }
  })

  // sol-14b finding 3: a namespace address written with a valid character reference was refused, because the
  // address was compared as it stood rather than as the characters it stands for.
  it('reads a namespace address and an attribute written with character references and entities', async () => {
    const referenced = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/ma&#105;n">`
      + parts('<w:p><w:r><w:t>address by reference</w:t></w:r></w:p>') + '</w:document>'
    const r = await readDocx(referenced)
    expect({ key: r.messageKey, text: r.text }).toEqual({ key: 'imported', text: 'address by reference' })

    // Any prefix, and an entity inside its address.
    const entity = `<zx:document xmlns:zx="urn:made-up:order&amp;receipt">`
      + parts('<zx:p><zx:r><zx:t>entity in an address</zx:t></zx:r></zx:p>') + '</zx:document>'
    const other = await readDocx(entity)
    expect({ key: other.messageKey, text: other.text }).toEqual({ key: 'unreadable', text: '' })   // not our address

    const oursEntity = `<w:document xmlns:w="urn:made-up:w"><w:body><w:p><w:r><w:t>other address</w:t></w:r></w:p>`
      + `</w:body></w:document>`
    expect((await readDocx(oursEntity)).messageKey).toBe('unreadable')

    // A reference in an ordinary attribute value is the character it names, not the four characters of the code.
    const attribute = await readDocx(docx('<w:p><w:pPr><w:pStyle w:val="a&#45;b&amp;c"/></w:pPr>'
      + '<w:r><w:t>after the attribute</w:t></w:r></w:p>'))
    expect({ key: attribute.messageKey, text: attribute.text }).toEqual({ key: 'imported', text: 'after the attribute' })
  })

  // op-14b minor 5: two attributes with no white space between them is damage, and the browser's parser refuses it.
  it('refuses attributes written without white space between them, and a raw control character', async () => {
    const damaged = [
      docx('<w:p w:rsidR="00A1"w:rsidRDefault="00B2"><w:r><w:t>words</w:t></w:r></w:p>'),
      docx('<w:p w:val="a"w:val2="b"><w:r><w:t>words</w:t></w:r></w:p>'),
      docx('<w:p><w:r><w:t>one\u0007two</w:t></w:r></w:p>'),
      docx('<w:p><w:r><w:pStyle w:val="a\u0001b"/></w:r></w:p>'),
    ]
    for (const xml of damaged) {
      const r = await readDocx(xml)
      expect({ xml: xml.slice(-30), key: r.messageKey, text: r.text }).toEqual({ xml: xml.slice(-30), key: 'unreadable', text: '' })
    }
    // White space, of every kind, still separates attributes.
    const spaced = await readDocx(docx('<w:p\tw:rsidR="00A1"\n  w:rsidRDefault="00B2" ><w:r><w:t>words</w:t></w:r></w:p>'))
    expect({ key: spaced.messageKey, text: spaced.text }).toEqual({ key: 'imported', text: 'words' })
  })
})

// Markup compatibility is decided by the standard (ISO/IEC 29500-3): the first mc:Choice whose Requires names only
// namespaces this reader understands is taken, otherwise the mc:Fallback; never both, and never a choice this
// reader does not understand. The reviewer's proof was an unsupported Choice that said "not the chosen branch"
// beside a Fallback that said "approved", and Arzi read the choice.
describe('markup compatibility: one branch, and the one the standard names', () => {
  const alternate = (inner: string): string => `<mc:AlternateContent>${inner}</mc:AlternateContent>`
  const choice = (requires: string, words: string): string =>
    `<mc:Choice Requires="${requires}"><w:p><w:r><w:t>${words}</w:t></w:r></w:p></mc:Choice>`
  const fallback = (words: string): string => `<mc:Fallback><w:p><w:r><w:t>${words}</w:t></w:r></w:p></mc:Fallback>`
  const unknownRoot = `<w:document xmlns:w="${WML}" xmlns:mc="${MC}" xmlns:wps="${WPS}" xmlns:zz="urn:made-up:not-understood">`
  const unknownDoc = (body: string): string => `${unknownRoot}<w:body>${body}</w:body></w:document>`

  it('takes the Fallback when the Choice asks for a namespace this reader does not know', async () => {
    const r = await readDocx(unknownDoc('<w:p><w:r>' + alternate(choice('zz', 'not the chosen branch') + fallback('approved'))
      + '</w:r></w:p>'))
    expect({ key: r.messageKey, text: r.text }).toEqual({ key: 'imported', text: 'approved' })
    expect(r.text).not.toContain('not the chosen branch')
  })

  it('decides by the namespace a branch asks for, whatever prefix names the rules', async () => {
    const r = await readDocx(docx('<w:p><w:r>'
      + `<m:AlternateContent xmlns:m="${MC}" xmlns:yy="urn:made-up:not-understood">`
      + '<m:Choice Requires="yy"><w:p><w:r><w:t>unknown branch</w:t></w:r></w:p></m:Choice>'
      + '<m:Choice Requires="wps"><w:p><w:r><w:t>taken</w:t></w:r></w:p></m:Choice>'
      + '<m:Fallback><w:p><w:r><w:t>fallback</w:t></w:r></w:p></m:Fallback></m:AlternateContent></w:r></w:p>'))
    expect({ key: r.messageKey, text: r.text }).toEqual({ key: 'imported', text: 'taken' })

    const invented = await readDocx(unknownDoc('<w:p><w:r>' + alternate(choice('zz', 'unknown branch') + fallback('the fallback'))
      + '</w:r></w:p>'))
    expect({ key: invented.messageKey, text: invented.text }).toEqual({ key: 'imported', text: 'the fallback' })
  })

  it('takes the first Choice it understands, and never a later one, and never the Fallback beside it', async () => {
    const r = await readDocx(unknownDoc('<w:p><w:r>' + alternate(
      choice('zz', 'first unknown') + choice('wps', 'first known') + choice('wps', 'second known') + fallback('the fallback'))
      + '</w:r></w:p>'))
    expect(r.text).toBe('first known')

    const known = await readDocx(docx('<w:p><w:r>' + alternate(choice('wps', 'taken') + fallback('dropped')) + '</w:r></w:p>'))
    expect(known.text).toBe('taken')
  })

  it('gives nothing from content whose every choice is unsupported and which has no Fallback', async () => {
    const r = await readDocx(unknownDoc('<w:p><w:r><w:t>before</w:t></w:r><w:r>'
      + alternate(choice('zz', 'unknown branch')) + '</w:r><w:r><w:t>after</w:t></w:r></w:p>'))
    expect({ key: r.messageKey, text: r.text }).toEqual({ key: 'imported', text: 'beforeafter' })
  })

  // The shape Word really writes for a text box: the DrawingML branch in the Choice, the same box in older VML in
  // the Fallback. Both branches hold the same words, so the words must come exactly once, whichever is taken.
  it('reads a text box exactly once in the shape Word writes it, with its real drawing namespaces', async () => {
    const box = (branch: 'choice' | 'fallback', words: string): string => branch === 'choice'
      ? `<mc:Choice Requires="wps"><w:drawing><wp:anchor><a:graphic><a:graphicData uri="${WPS}"><wps:wsp><wps:txbx>`
        + `<w:txbxContent><w:p><w:r><w:t>${words}</w:t></w:r></w:p></w:txbxContent></wps:txbx></wps:wsp>`
        + '</a:graphicData></a:graphic></wp:anchor></w:drawing></mc:Choice>'
      : `<mc:Fallback><w:pict><v:shape><v:textbox><w:txbxContent><w:p><w:r><w:t>${words}</w:t></w:r></w:p>`
        + '</w:txbxContent></v:textbox></v:shape></w:pict></mc:Fallback>'
    const r = await readDocx(docx('<w:p><w:r>' + alternate(box('choice', 'Boxed words')) + '</w:r></w:p>'
      + '<w:p><w:r><w:t>Body words</w:t></w:r></w:p>'))
    expect(r.messageKey).toBe('imported')
    expect(r.text.match(/Boxed words/g)).toHaveLength(1)
    expect(r.text).toContain('Body words')

    // The same file with a choice this reader cannot take prints the words of the fallback, once.
    const unsupported = await readDocx(docx('<w:p><w:r>' + alternate(
      `<mc:Choice Requires="zz"><w:drawing><wps:txbx><w:txbxContent><w:p><w:r><w:t>Dropped words</w:t></w:r></w:p>`
      + '</w:txbxContent></wps:txbx></w:drawing></mc:Choice>' + box('fallback', 'Boxed words')) + '</w:r></w:p>'))
    expect(unsupported.text).toBe('Boxed words')
    expect(unsupported.text).not.toContain('Dropped')
  })

  it('never takes a choice whose prefixes are not bound at all, and never mixes two branches', async () => {
    const unbound = await readDocx(docx('<w:p><w:r>' + alternate(choice('not-declared', 'unbound branch') + fallback('the fallback'))
      + '</w:r></w:p>'))
    expect(unbound.text).toBe('the fallback')

    const both = await readDocx(docx('<w:p><w:r>' + alternate(choice('wps', 'the choice') + fallback('the fallback'))
      + '</w:r></w:p>'))
    expect(both.text).toBe('the choice')
    expect(both.text).not.toContain('the fallback')
  })

  // The same rule one step further: a choice that names two namespaces is taken only when both are understood,
  // and content nested inside a branch is decided by its own choice.
  it('takes a choice only when every namespace it names is understood, down to the nested content', async () => {
    const mixed = await readDocx(unknownDoc('<w:p><w:r>'
      + alternate(choice('wps zz', 'partly unknown') + choice('wps wps', 'both known') + fallback('the fallback'))
      + '</w:r></w:p>'))
    expect(mixed.text).toBe('both known')

    const nested = await readDocx(unknownDoc('<w:p><w:r>' + alternate(
      `<mc:Choice Requires="wps"><w:p><w:r><w:t>outer</w:t></w:r>`
      + alternate(choice('zz', 'inner unknown') + fallback('inner fallback')) + '</w:p></mc:Choice>' + fallback('outer fallback'))
      + '</w:r></w:p>'))
    // Changed where it asserted the defect (review 14b finding 3): the boxed paragraph used to be joined onto the
    // word before it ("outerinner fallback"); each paragraph is now a line of its own.
    expect(lines(nested.text)).toEqual(['outer', 'inner fallback'])
    expect(nested.text).not.toContain('outer fallback')
    expect(nested.text).not.toContain('inner unknown')
  })
})

// Trying to break the reader's own fix: the same answers written in ways a real Word file never writes them.
describe('the reader at the edges of its own rules', () => {
  const MC_URI = 'http://schemas.openxmlformats.org/markup-compatibility/2006'

  it('reads the second copy of a text box once even when its branch is named by another prefix', async () => {
    const r = await readDocx(docx(
      `<m:AlternateContent xmlns:m="${MC_URI}"><m:Choice Requires="wps"><w:p><w:r><w:t>Boxed words</w:t></w:r></w:p></m:Choice>`
      + '<m:Fallback><w:p><w:r><w:t>Boxed words</w:t></w:r></w:p></m:Fallback></m:AlternateContent>'
      + '<w:p><w:r><w:t>Body words</w:t></w:r></w:p>'))
    expect(r.text.match(/Boxed words/g)).toHaveLength(1)
    expect(r.text).toContain('Body words')
  })

  it('takes no character from a symbol, a tab or a break that sits in a deleted run', async () => {
    const r = await readDocx(docx('<w:p><w:del w:id="1"><w:r><w:t>gone</w:t><w:noBreakHyphen/><w:tab/>'
      + '<w:cr/><w:sym w:font="Invented" w:char="00A7"/></w:r></w:del><w:r><w:t>kept</w:t></w:r></w:p>'))
    expect(r.text).toBe('kept')
  })

  it('keeps a nonbreaking hyphen and a carriage return inside a text box, which is a paragraph of its own', async () => {
    const r = await readDocx(docx('<w:p><w:r><w:drawing><wps:txbx><w:txbxContent>'
      + '<w:p><w:r><w:t>non</w:t><w:noBreakHyphen/><w:t>payment</w:t><w:cr/><w:t>Second line</w:t></w:r></w:p>'
      + '</w:txbxContent></wps:txbx></w:drawing></w:r></w:p>'))
    expect(r.text).toBe('non\u2011payment\nSecond line')
  })

  it('refuses the same attribute given twice under two prefixes bound to one address', async () => {
    const r = await readDocx(docx(`<w:p w:rsidR="00A1" z:rsidR="00B2" xmlns:z="${WML}"><w:r><w:t>x</w:t></w:r></w:p>`))
    expect({ key: r.messageKey, text: r.text }).toEqual({ key: 'unreadable', text: '' })
  })

  it('refuses an element closed under a prefix other than the one it opened with', async () => {
    const r = await readDocx(docx(`<w:p xmlns:z="${WML}"><w:r><w:t>x</w:t></z:r></w:p>`))
    expect({ key: r.messageKey, text: r.text }).toEqual({ key: 'unreadable', text: '' })
  })

  it('reads text under the WordprocessingML address however a program binds it, and not under another one', async () => {
    const shadowed = `<w:document xmlns:w="${WML}" xmlns:o="urn:made-up:other"><w:body>`
      + '<o:p><o:r><o:t>not ours</o:t></o:r></o:p><w:p><w:r><w:t>ours</w:t></w:r></w:p></w:body></w:document>'
    const r = await readDocx(shadowed)
    expect({ key: r.messageKey, text: r.text }).toEqual({ key: 'imported', text: 'ours' })
  })

  // A quarter of a million paragraphs is the largest part the app is built to read. The reader walks every tag once,
  // so this costs about a second and a half here; the ceiling is wide enough for a loaded machine and still catches
  // a reader that looks to the end of the part for each paragraph, which would take a minute.
  it('reads two hundred and fifty thousand paragraphs in one walk', async () => {
    const paragraph = '<w:p><w:r><w:t>x</w:t></w:r></w:p>'
    const xml = `<w:document xmlns:w="${WML}"><w:body>${paragraph.repeat(250_000)}</w:body></w:document>`
    const start = performance.now()
    const r = await readDocx(xml)
    const took = performance.now() - start
    expect({ key: r.messageKey, count: r.paragraphCount }).toEqual({ key: 'imported', count: 250_000 })
    expect(took).toBeLessThan(10_000)
  }, 30_000)
})

// sol-14b finding 3, first half: a text box, a content control, a footnote body and any other block nested inside
// a paragraph hold paragraphs of their own. The reader collected every w:t into the paragraph that held the box, so
// two boxed paragraphs came back as one word ("Grant stayRefuse costs"), and a box in the middle of a sentence cut
// that sentence where the box stood. Each boxed paragraph is now a paragraph of its own, placed after the paragraph
// that holds it, and the words of the holding paragraph stay together.
describe('a block nested inside a paragraph: its paragraphs are separate, and come after the one that holds it', () => {
  const boxed = (sentences: readonly string[]): string =>
    '<w:r><w:drawing><wps:txbx><w:txbxContent>'
    + sentences.map((s) => `<w:p><w:r><w:t>${s}</w:t></w:r></w:p>`).join('')
    + '</w:txbxContent></wps:txbx></w:drawing></w:r>'
  const vmlBoxed = (sentences: readonly string[]): string =>
    '<w:r><w:pict><v:shape><v:textbox><w:txbxContent>'
    + sentences.map((s) => `<w:p><w:r><w:t>${s}</w:t></w:r></w:p>`).join('')
    + '</w:txbxContent></v:textbox></v:shape></w:pict></w:r>'

  it('keeps two paragraphs of a text box apart, and counts them apart', async () => {
    const r = await readDocx(docx(`<w:p>${boxed(['Grant stay', 'Refuse costs'])}</w:p>`))
    expect(r.messageKey).toBe('imported')
    expect(r.text).toBe('Grant stay\nRefuse costs')
    expect(r.paragraphCount).toBe(2)

    const vml = await readDocx(docx(`<w:p>${vmlBoxed(['Grant stay', 'Refuse costs'])}</w:p>`))
    expect(vml.text).toBe('Grant stay\nRefuse costs')
  })

  it('does not cut a sentence where a text box stands in it, and puts the box after the sentence', async () => {
    const r = await readDocx(docx(
      '<w:p><w:r><w:t>Costs are</w:t></w:r>' + boxed(['granted in the box'])
      + '<w:r><w:t> payable by the State</w:t></w:r></w:p>'))
    expect(lines(r.text)).toEqual(['Costs are payable by the State', 'granted in the box'])
  })

  it('keeps the paragraphs of a content control inside a paragraph apart from its words', async () => {
    const r = await readDocx(docx(
      '<w:p><w:r><w:t>Before</w:t></w:r><w:sdt><w:sdtPr><w:alias w:val="Party details"/></w:sdtPr><w:sdtContent>'
      + '<w:p><w:r><w:t>One</w:t></w:r></w:p><w:p><w:r><w:t>Two</w:t></w:r></w:p>'
      + '</w:sdtContent></w:sdt><w:r><w:t> after</w:t></w:r></w:p>'))
    expect(lines(r.text)).toEqual(['Before after', 'One', 'Two'])
    expect(r.text).not.toContain('Party details')
  })

  it('keeps the paragraphs of a footnote body inside a paragraph apart from its words', async () => {
    const r = await readDocx(docx(
      '<w:p><w:r><w:t>Seen</w:t></w:r><w:r><w:footnoteReference w:id="2"/></w:r>'
      + '<w:footnote w:id="2"><w:p><w:r><w:t>Footnote words</w:t></w:r></w:p></w:footnote>'
      + '<w:r><w:t> again</w:t></w:r></w:p>'))
    expect(lines(r.text)).toEqual(['Seen again', 'Footnote words'])
  })

  it('keeps a box inside a box in reading order, each of its paragraphs after the one that holds it', async () => {
    const outer = '<w:p><w:r><w:t>Outer</w:t></w:r><w:r><w:drawing><wps:txbx><w:txbxContent>'
      + '<w:p><w:r><w:t>Middle</w:t></w:r>' + boxed(['Inner']) + '</w:p>'
      + '<w:p><w:r><w:t>Middle again</w:t></w:r></w:p>'
      + '</w:txbxContent></wps:txbx></w:drawing></w:r><w:r><w:t> after the box</w:t></w:r></w:p>'
    const r = await readDocx(docx(outer))
    expect(lines(r.text)).toEqual(['Outer after the box', 'Middle', 'Inner', 'Middle again'])
  })

  it('takes no paragraph from a branch of a choice it does not take, and keeps a plain blank paragraph', async () => {
    const r = await readDocx(docx('<w:p><w:r><mc:AlternateContent><mc:Choice Requires="zz">'
      + '<w:p><w:r><w:t>dropped branch</w:t></w:r></w:p></mc:Choice><mc:Fallback>'
      + '<w:p><w:r><w:t>kept branch</w:t></w:r></w:p></mc:Fallback></mc:AlternateContent></w:r></w:p>'
      + '<w:p/>'))
    expect(lines(r.text)).toEqual(['kept branch', ''])
    expect(r.text).not.toContain('dropped')
  })
})

// sol-14b minor 2: the reader took a damaged namespace binding and an illegal name the browser's parser refuses.
// A part that binds the reserved prefix `xml` to another address, binds another prefix to the `xml` address, uses
// `xmlns` as a prefix, or gives an element or an attribute a name XML does not allow is refused whole.
describe('damaged markup: the reserved prefix, its address, and names that are not XML names', () => {
  const bad = async (body: string): Promise<void> => {
    const r = await readDocx(docx(body))
    expect({ body, key: r.messageKey, text: r.text }).toEqual({ body, key: 'unreadable', text: '' })
  }

  it('refuses the xml prefix bound to another address, and another prefix bound to its address', async () => {
    const xmlAddress = 'http://www.w3.org/XML/1998/namespace'
    await bad('<w:p xmlns:xml="urn:made-up:xml"><w:r><w:t>x</w:t></w:r></w:p>')
    await bad('<w:p xmlns:f="' + xmlAddress + '"><w:r><w:t>x</w:t></w:r></w:p>')
    await bad('<w:p xmlns="' + xmlAddress + '"><w:r><w:t>x</w:t></w:r></w:p>')
    await bad('<w:p xmlns:f="' + xmlAddress + '" xml:lang="en"><w:r><w:t>x</w:t></w:r></w:p>')
  })

  it('refuses xmlns used as a prefix to bind, or to name an element or an attribute', async () => {
    await bad('<w:p xmlns:xmlns="urn:made-up:x"><w:r><w:t>x</w:t></w:r></w:p>')
    await bad('<xmlns:q/><w:p><w:r><w:t>x</w:t></w:r></w:p>')
    await bad('<w:p xmlns:q="urn:made-up:q" xmlns:q="urn:made-up:r"><w:r><w:t>x</w:t></w:r></w:p>')
  })

  it('reads a correct part that binds xml to its own address', async () => {
    const r = await readDocx(docx('<w:p xmlns:xml="http://www.w3.org/XML/1998/namespace">'
      + '<w:r><w:t xml:space="preserve">bound the right way</w:t></w:r></w:p>'))
    expect({ key: r.messageKey, text: r.text }).toEqual({ key: 'imported', text: 'bound the right way' })
  })

  it('refuses an element or an attribute name that is not a legal XML name', async () => {
    await bad('<w:p\u00B2><w:r><w:t>x</w:t></w:r></w:p\u00B2>')          // a character no name may hold
    await bad('<w:p*><w:r><w:t>x</w:t></w:r></w:p*>')
    await bad('<w:1p><w:r><w:t>x</w:t></w:r></w:1p>')                    // a name may not begin with a digit
    await bad('<w:-p><w:r><w:t>x</w:t></w:r></w:-p>')
    await bad('<w:.p><w:r><w:t>x</w:t></w:r></w:.p>')
    await bad('<w::p><w:r><w:t>x</w:t></w:r></w::p>')                    // two colons
    await bad('<w:p a\u00B2b="1"><w:r><w:t>x</w:t></w:r></w:p>')
    await bad('<w:p xmlns:q\u00B2="urn:made-up:q"><w:r><w:t>x</w:t></w:r></w:p>')
  })

  it('still reads every legal name, however unusual', async () => {
    for (const name of ['_p', 'p-a.b1', 'p\u0300', 'p\u00B7', '\u00E9l', '\u4E2D\u6587', 'p\u{1F600}']) {
      const onAttribute = await readDocx(docx(`<w:p ${name}="1"><w:r><w:t>named</w:t></w:r></w:p>`))
      expect({ name, key: onAttribute.messageKey, text: onAttribute.text }).toEqual({ name, key: 'imported', text: 'named' })
      const asElement = await readDocx(docx(`<w:${name}><w:p><w:r><w:t>named</w:t></w:r></w:p></w:${name}>`))
      expect({ name, key: asElement.messageKey, text: asElement.text }).toEqual({ name, key: 'imported', text: 'named' })
    }
    const astral = await readDocx(docx('<w:p a\u{1F600}b="1"><w:r><w:t>x</w:t></w:r></w:p>'))
    expect(astral.messageKey).toBe('imported')
  })
})

// Trying to break each fix in the other direction: the same rules written in shapes a real file may hold, and the
// correct files that must still be read after the rules were tightened.
describe('the three fixes at their edges', () => {
  const boxedWords = (words: string): string =>
    '<w:drawing><wps:txbx><w:txbxContent><w:p><w:r><w:t>' + words + '</w:t></w:r></w:p></w:txbxContent></wps:txbx></w:drawing>'

  it('reads two boxes in one paragraph in order, and a table inside a box cell by cell', async () => {
    const twoBoxes = await readDocx(docx('<w:p><w:r><w:t>Hold</w:t></w:r><w:r>' + boxedWords('First box') + '</w:r>'
      + '<w:r>' + boxedWords('Second box') + '</w:r><w:r><w:t> it</w:t></w:r></w:p>'))
    expect(lines(twoBoxes.text)).toEqual(['Hold it', 'First box', 'Second box'])

    const tableInBox = await readDocx(docx('<w:p><w:r>' + '<w:drawing><wps:txbx><w:txbxContent>'
      + '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Cell one</w:t></w:r></w:p></w:tc>'
      + '<w:tc><w:p><w:r><w:t>Cell two</w:t></w:r></w:p></w:tc></w:tr></w:tbl>'
      + '</w:txbxContent></wps:txbx></w:drawing>' + '</w:r></w:p>'))
    expect(lines(tableInBox.text)).toEqual(['Cell one', 'Cell two'])
  })

  it('takes nothing from a box in a deleted run or in a branch it does not take', async () => {
    const deleted = await readDocx(docx('<w:p><w:del w:id="1"><w:r>' + boxedWords('deleted box') + '</w:r></w:del>'
      + '<w:r><w:t>kept</w:t></w:r></w:p>'))
    expect(deleted.text).toBe('kept')

    const suppressed = await readDocx(docx('<w:p><w:r><mc:AlternateContent><mc:Choice Requires="zz"><w:r>'
      + boxedWords('unknown box') + '</w:r></mc:Choice><mc:Fallback><w:r>' + boxedWords('kept box')
      + '</w:r></mc:Fallback></mc:AlternateContent></w:r></w:p>'))
    expect(lines(suppressed.text)).toEqual(['kept box'])
  })

  it('keeps a blank paragraph blank, and a box with an empty paragraph as one blank line', async () => {
    const blank = await readDocx(docx('<w:p><w:r><w:t>word</w:t></w:r></w:p><w:p><w:r>' + boxedWords('') + '</w:r></w:p><w:p/>'))
    expect(lines(blank.text)).toEqual(['word', '', ''])
    expect(blank.paragraphCount).toBe(1)
  })

  it('reads a box at the bottom of three levels in reading order', async () => {
    const deepest = '<w:p><w:r><w:t>Third</w:t></w:r></w:p>'
    const inner = '<w:p><w:r><w:t>Second</w:t></w:r><w:r><w:drawing><wps:txbx><w:txbxContent>' + deepest
      + '</w:txbxContent></wps:txbx></w:drawing></w:r></w:p>'
    const outer = '<w:p><w:r><w:t>First</w:t></w:r><w:r><w:drawing><wps:txbx><w:txbxContent>' + inner
      + '</w:txbxContent></wps:txbx></w:drawing></w:r></w:p>'
    const r = await readDocx(docx(outer))
    expect(lines(r.text)).toEqual(['First', 'Second', 'Third'])
  })

  it('reads a symbol of a run by that run font, whatever the spelling of the code or the name', async () => {
    const r = await readDocx(docx('<w:p><w:r><w:sym w:font=" Wingdings " w:char="f06c"/></w:r>'
      + '<w:r><w:rPr><w:rFonts w:hAnsi="Wingdings"/></w:rPr><w:t>\uF0A7</w:t></w:r>'
      + '<w:r><w:rPr><w:rFonts w:cs="Wingdings"/></w:rPr><w:t>\uF06C</w:t></w:r>'
      + '<w:r><w:rPr><w:rFonts w:ascii="Webdings"/></w:rPr><w:t>\uF06C</w:t></w:r>'
      + '<w:r><w:rPr><w:rFonts w:ascii="Wingdings"/></w:rPr><w:t>\uE010</w:t></w:r>'
      + '<w:r><w:t>\uF06C</w:t></w:r></w:p>'))
    // The font named with spaces, the high-ANSI font, then the complex-script font; a symbol font with no map of its
    // own is said aloud; a private-use code outside the symbol page, and one in a run with no font, are still boxes.
    expect(r.text).toBe('\u25cf\u25aa\u25cf[symbol]')
  })

  it('reads a symbol the same way in a table cell and in a text box', async () => {
    const r = await readDocx(docx('<w:tbl><w:tr><w:tc><w:p><w:r><w:sym w:font="Wingdings" w:char="F0FC"/></w:r></w:p></w:tc></w:tr></w:tbl>'
      + '<w:p><w:r><w:drawing><wps:txbx><w:txbxContent><w:p><w:r><w:sym w:font="Wingdings" w:char="F076"/></w:r></w:p>'
      + '</w:txbxContent></wps:txbx></w:drawing></w:r></w:p>'))
    expect(lines(r.text)).toEqual(['\u2713', '\u2756'])
  })

  it('reads a prefix whose name merely begins with xml, and the xml prefix used as declared', async () => {
    const named = await readDocx(docx('<w:p xmlns:xmlx="urn:made-up:x"><xmlx:q/><w:r><w:t>read</w:t></w:r></w:p>'))
    expect({ key: named.messageKey, text: named.text }).toEqual({ key: 'imported', text: 'read' })

    const declared = await readDocx(docx('<w:p xmlns:xml="http://www.w3.org/XML/1998/namespace">'
      + '<xml:q/><w:r><w:t xml:space="preserve"> still read</w:t></w:r></w:p>'))
    expect({ key: declared.messageKey, text: declared.text }).toEqual({ key: 'imported', text: ' still read' })
  })

  it('refuses a damaged binding but reads the same element once it names its prefix legally', async () => {
    const legal = await readDocx(docx('<x-a.b2 xmlns:x-a.b2="urn:made-up:n"><w:p><w:r><w:t>legal</w:t></w:r></w:p></x-a.b2>'))
    expect({ key: legal.messageKey, text: legal.text }).toEqual({ key: 'imported', text: 'legal' })
    const damaged = await readDocx(docx('<x-a.b*2 xmlns:x-a.b*2="urn:made-up:n"><w:p><w:r><w:t>no</w:t></w:r></w:p></x-a.b*2>'))
    expect({ key: damaged.messageKey, text: damaged.text }).toEqual({ key: 'unreadable', text: '' })
  })
})
