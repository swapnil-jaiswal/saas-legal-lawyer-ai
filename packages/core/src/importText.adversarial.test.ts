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
// the older vector markup (v), the drawing position (wp) and the package relations (r). A part that names one of
// these prefixes without declaring it is not XML, and is refused, so every fixture declares what it uses.
const MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006'
const ROOT = `<w:document xmlns:w="${WML}" xmlns:mc="${MC}" xmlns:wps="urn:made-up:wps"`
  + ` xmlns:v="urn:made-up:v" xmlns:wp="urn:made-up:wp" xmlns:r="urn:made-up:r">`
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

  // Changed where it asserted the defect: this case used to require that a w:sym gave no character at all. A symbol
  // element carries its own character code in w:char, so the character it names is kept; a drawing holds no text
  // character and still gives none, and the words either side are untouched.
  it('keeps the character a symbol names, invents nothing for a drawing, and keeps the text around them', async () => {
    const r = await readDocx(docx(
      '<w:p><w:r><w:t>Before</w:t></w:r><w:r><w:sym w:font="Wingdings" w:char="F0B7"/></w:r>'
      + '<w:r><w:t> after</w:t></w:r><w:r><w:drawing><wp:inline/></w:drawing></w:r><w:r><w:t> and last</w:t></w:r></w:p>'))
    expect(r.text).toBe('Before\uF0B7 after and last')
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

  it('takes no text from a footnote, an endnote, a comment or a header: only word/document.xml is read', async () => {
    const unzip = vi.fn(async (_zip: Uint8Array, entry: string) => (entry === 'word/document.xml'
      ? enc(docx('<w:p><w:r><w:t>The order was read</w:t></w:r>'
        + '<w:r><w:footnoteReference w:id="2"/></w:r><w:r><w:endnoteReference w:id="3"/></w:r>'
        + '<w:r><w:commentReference w:id="5"/></w:r></w:p>'))
      : null))
    const r = await extractImportText(file('invented-order.docx', PK), { unzip })
    expect(r.text).toBe('The order was read')
    expect(unzip).toHaveBeenCalledTimes(1)
    expect(unzip).toHaveBeenCalledWith(PK, 'word/document.xml')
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
