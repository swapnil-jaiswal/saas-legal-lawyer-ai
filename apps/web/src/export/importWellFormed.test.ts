// Does the import's own well-formedness rule agree with the browser's real XML parser? Core has no DOM and takes no
// dependency, so the comparison lives here, beside the web app, where DOMParser is the parser the browser itself
// uses. Every case states what the real parser says; the import must say the same, in both directions: a part the
// real parser refuses gives no text at all, and a part it reads is read here too.
//
// The list is deliberately long and deliberately small: one fault per case, each a fault seen in a real file, in a
// fixture someone wrote by hand, or in the review that asked for this comparison. Two differences are kept on
// purpose and stated at the foot of the file; every other case must agree.
import { describe, expect, it, vi } from 'vitest'
import { extractImportText } from '@arzi/core/importText'
import type { ImportInput, UnzipEntryFn } from '@arzi/core/export'

const WML = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const enc = (s: string): Uint8Array => new TextEncoder().encode(s)
const PK = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0x50, 0x4b, 0x01, 0x02])
const unzipWith = (xml: string): UnzipEntryFn =>
  vi.fn(async (_zip: Uint8Array, entry: string) => (entry === 'word/document.xml' ? enc(xml) : null))
const input = (): ImportInput => ({ fileName: 'invented-order.docx', mime: null, bytes: PK, pasted: null })

/** What the browser's XML parser says: a document it cannot read holds a parsererror element. */
const realParses = (xml: string): boolean =>
  new DOMParser().parseFromString(xml, 'application/xml').getElementsByTagName('parsererror').length === 0

/** What the import says: a damaged part comes back as unreadable, and anything else was read. */
const oursReads = async (xml: string): Promise<boolean> =>
  (await extractImportText(input(), { unzip: unzipWith(xml) })).messageKey !== 'unreadable'

const doc = (body: string, root = `<w:document xmlns:w="${WML}">`): string =>
  `<?xml version="1.0" encoding="UTF-8"?>${root}<w:body>${body}</w:body></w:document>`
const paragraph = '<w:p><w:r><w:t>Zorvan Quillfeather was heard</w:t></w:r></w:p>'
const emptyBody = `<w:document xmlns:w="${WML}"><w:body/></w:document>`

interface Case { readonly what: string; readonly xml: string; readonly real: boolean }

const CASES: readonly Case[] = [
  // ---- parts a reader must accept -------------------------------------------------------------------------
  { what: 'an ordinary part', xml: doc(paragraph), real: true },
  { what: 'an empty body closed on itself', xml: emptyBody, real: true },
  { what: 'whitespace around the root', xml: `  ${emptyBody}\n  `, real: true },
  { what: 'a comment, an instruction and CDATA', xml: doc(`<!-- c --><w:p><?made up?><w:r><w:t>a <![CDATA[<b> &amp; c]]> d</w:t></w:r></w:p>`), real: true },
  { what: 'a declaration with standalone and a mark before it', xml: `\uFEFF<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${doc(paragraph).slice(38)}`, real: true },
  { what: 'single-quoted attribute values', xml: doc(`<w:p w:rsidR='00A1'><w:r><w:t>x</w:t></w:r></w:p>`), real: true },
  { what: 'a default namespace instead of a prefix', xml: `<document xmlns="${WML}"><body><p><r><t>x</t></r></p></body></document>`, real: true },
  { what: 'single quotes inside a double-quoted value', xml: doc(`<w:p w:val="it's"><w:r><w:t>x</w:t></w:r></w:p>`), real: true },
  { what: 'a greater-than sign inside an attribute value', xml: doc(`<w:p w:val="a>b"><w:r><w:t>x</w:t></w:r></w:p>`), real: true },
  { what: 'a greater-than sign in the text', xml: doc(`<w:p><w:r><w:t>a > b</w:t></w:r></w:p>`), real: true },
  { what: 'the end of a CDATA section escaped in text', xml: doc(`<w:p><w:r><w:t>a ]]&gt; b</w:t></w:r></w:p>`), real: true },
  { what: 'named and numeric references in text', xml: doc(`<w:p><w:r><w:t>&amp; &lt; &gt; &quot; &apos; &#65; &#x41;</w:t></w:r></w:p>`), real: true },
  { what: 'references in an attribute value', xml: doc(`<w:p w:val="a&amp;b&#45;c"><w:r><w:t>x</w:t></w:r></w:p>`), real: true },
  { what: 'a nested element with its own namespace', xml: doc(`<x:p xmlns:x="urn:made-up:x"><w:r><w:t>inside</w:t></w:r></x:p>`), real: true },
  { what: 'an element closed on itself with a space', xml: doc('<w:p /><w:p><w:r><w:t>x</w:t></w:r></w:p>'), real: true },
  { what: 'an end tag with a space before the angle', xml: doc('<w:p><w:r><w:t>x</w:t></w:r></w:p >'), real: true },
  { what: 'attributes written over several lines', xml: doc('<w:p\n  w:rsidR="00A1"\n  w:rsidRDefault="00B2"\n><w:r><w:t>x</w:t></w:r></w:p>'), real: true },
  { what: 'an attribute in the xml namespace', xml: doc('<w:p><w:r><w:t xml:space="preserve"> x </w:t></w:r></w:p>'), real: true },
  { what: 'two namespace declarations on one element', xml: doc('<x:p xmlns:x="urn:made-up:x" xmlns:y="urn:made-up:y"><w:r><w:t>x</w:t></w:r></x:p>'), real: true },
  { what: 'an instruction beside the declaration', xml: `<?xml version="1.0"?><?mso-application progid="Word.Document"?>${emptyBody}`, real: true },
  { what: 'a comment before the root', xml: `<!-- before -->${emptyBody}`, real: true },
  { what: 'an element name with a dash, a dot and a digit', xml: doc('<x-a.b2 xmlns:x-a.b2="urn:made-up:n"><w:r><w:t>x</w:t></w:r></x-a.b2>'), real: true },
  { what: 'a namespace bound to the same address twice', xml: doc('<x:p xmlns:x="urn:made-up:x"><y:q xmlns:y="urn:made-up:x"><w:r><w:t>x</w:t></w:r></y:q></x:p>'), real: true },

  // ---- parts a reader must refuse ------------------------------------------------------------------------
  { what: 'formatting marks out of order', xml: doc('<w:p><w:r><w:rPr><w:b></w:i></w:rPr><w:t>x</w:t></w:r></w:p>'), real: false },
  { what: 'a paragraph left open', xml: doc('<w:p><w:r><w:t>x'), real: false },
  { what: 'an attribute value with no quotes', xml: doc('<w:p w:rsidR=00A1B2C3><w:r><w:t>x</w:t></w:r></w:p>'), real: false },
  { what: 'the same attribute twice', xml: doc('<w:p w:rsidR="a" w:rsidR="b"><w:r><w:t>x</w:t></w:r></w:p>'), real: false },
  { what: 'an attribute value holding a less-than sign', xml: doc('<w:p w:rsidR="a<b"><w:r><w:t>x</w:t></w:r></w:p>'), real: false },
  { what: 'two attributes with no space between them', xml: doc('<w:p w:rsidR="00A1"w:rsidRDefault="00B2"><w:r><w:t>x</w:t></w:r></w:p>'), real: false },
  { what: 'a stray ampersand', xml: doc('<w:p><w:r><w:t>Mirel & Zorvan</w:t></w:r></w:p>'), real: false },
  { what: 'an entity nothing declared', xml: doc('<w:p><w:r><w:t>a&nbsp;b</w:t></w:r></w:p>'), real: false },
  { what: 'an ampersand at the end of the text', xml: doc('<w:p><w:r><w:t>a &</w:t></w:r></w:p>'), real: false },
  { what: 'a prefix no element declared', xml: doc('<x:p><w:r><w:t>x</w:t></w:r></x:p>'), real: false },
  { what: 'two roots', xml: `${emptyBody}${emptyBody}`, real: false },
  { what: 'text after the root', xml: `${emptyBody}junk`, real: false },
  { what: 'text before the root', xml: `junk${emptyBody}`, real: false },
  { what: 'a comment never closed', xml: doc('<w:p/><!-- never closed'), real: false },
  { what: 'a comment holding a double hyphen', xml: doc('<w:p/><!-- a -- b -->'), real: false },
  { what: 'a comment ending in a hyphen', xml: doc('<w:p/><!-- a ---->'), real: false },
  { what: 'CDATA never closed', xml: doc('<w:p><w:r><w:t><![CDATA[never closed</w:t></w:r></w:p>'), real: false },
  { what: 'a statement of a document type', xml: `<!DOCTYPE w:document [<!ENTITY x "y">]>${doc(paragraph)}`, real: false },
  { what: 'an entity declaration alone', xml: `<!ENTITY x "y">${doc(paragraph)}`, real: false },
  { what: 'a character reference beyond the range', xml: doc('<w:p><w:r><w:t>a&#x110000;b</w:t></w:r></w:p>'), real: false },
  { what: 'a character reference to half a pair', xml: doc('<w:p><w:r><w:t>a&#xD800;b</w:t></w:r></w:p>'), real: false },
  { what: 'a character reference with no digits', xml: doc('<w:p><w:r><w:t>a&#x;b</w:t></w:r></w:p>'), real: false },
  { what: 'the end of a CDATA section written in plain text', xml: doc('<w:p><w:r><w:t>a ]]> b</w:t></w:r></w:p>'), real: false },
  { what: 'an element name starting with a digit', xml: doc('<2p><w:r><w:t>x</w:t></w:r></2p>'), real: false },
  { what: 'an element name holding a question mark', xml: doc('<w:p?><w:r><w:t>x</w:t></w:r></w:p?>'), real: false },
  { what: 'a colon at the end of an element name', xml: doc('<w:><w:r><w:t>x</w:t></w:r></w:>'), real: false },
  { what: 'an attribute with no value at all', xml: doc('<w:p w:rsidR><w:r><w:t>x</w:t></w:r></w:p>'), real: false },
  { what: 'an attribute with an equals sign and no value', xml: doc('<w:p w:rsidR=><w:r><w:t>x</w:t></w:r></w:p>'), real: false },
  { what: 'an attribute value quoted twice-over', xml: doc('<w:p w:rsidR="a"b"><w:r><w:t>x</w:t></w:r></w:p>'), real: false },
  { what: 'an end tag carrying an attribute', xml: doc('<w:p><w:r><w:t>x</w:t></w:r></w:p w:x="1">'), real: false },
  { what: 'a slash separated from the angle', xml: doc('<w:p/ ><w:r><w:t>x</w:t></w:r></w:p>'), real: false },
  { what: 'a tag never closed', xml: doc('<w:p><w:r><w:t>x</w:t></w:r></w:p><w:p'), real: false },
  { what: 'an instruction never closed', xml: doc('<w:p/><?never closed'), real: false },
  { what: 'an instruction with no target', xml: doc('<w:p/><??>'), real: false },
  { what: 'a second declaration inside the body', xml: doc('<?xml version="1.0"?>'), real: false },
  { what: 'a declaration never closed', xml: `<?xml version="1.0"${doc(paragraph).slice(21)}`, real: false },
  { what: 'a declaration that is not the first thing in the part', xml: ` <?xml version="1.0"?>${emptyBody}`, real: false },
  { what: 'a declaration written with capital letters', xml: `<?XML version="1.0"?>${emptyBody}`, real: false },
  { what: 'a prefix bound to no address at all', xml: doc('<x:p xmlns:x=""><w:r><w:t>x</w:t></w:r></x:p>'), real: false },
  // One thing per case (review 14b minor 2): the reserved-prefix case below used an undeclared `x` prefix, so it
  // was refused for that reason and the reserved prefix was never tested. Each case here states one fault, and the
  // last one states that binding xml to its own address is correct.
  { what: 'the xml prefix bound to another address', xml: doc('<w:p xmlns:xml="urn:made-up:xml"><w:r><w:t>x</w:t></w:r></w:p>'), real: false },
  { what: 'another prefix bound to the xml address', xml: doc(`<w:p xmlns:f="http://www.w3.org/XML/1998/namespace"><w:r><w:t>x</w:t></w:r></w:p>`), real: false },
  { what: 'the xml address declared as the default namespace', xml: doc(`<w:p xmlns="http://www.w3.org/XML/1998/namespace"><w:r><w:t>x</w:t></w:r></w:p>`), real: false },
  { what: 'xmlns used as a prefix to bind', xml: doc('<w:p xmlns:xmlns="urn:made-up:x"><w:r><w:t>x</w:t></w:r></w:p>'), real: false },
  { what: 'xmlns used to name an element', xml: doc('<xmlns:q/><w:p><w:r><w:t>x</w:t></w:r></w:p>'), real: false },
  { what: 'the xml prefix bound to its own address', xml: doc(`<w:p xmlns:xml="http://www.w3.org/XML/1998/namespace"><w:r><w:t>x</w:t></w:r></w:p>`), real: true },
  { what: 'an element name holding a character XML does not allow', xml: doc('<w:p\u00B2><w:r><w:t>x</w:t></w:r></w:p\u00B2>'), real: false },
  { what: 'an element name holding an asterisk', xml: doc('<w:p*><w:r><w:t>x</w:t></w:r></w:p*>'), real: false },
  { what: 'an attribute name holding a character XML does not allow', xml: doc('<w:p a\u00B2b="1"><w:r><w:t>x</w:t></w:r></w:p>'), real: false },
  { what: 'a namespace prefix holding a character XML does not allow', xml: doc('<w:p xmlns:q\u00B2="urn:made-up:q"><w:r><w:t>x</w:t></w:r></w:p>'), real: false },
  { what: 'a namespace declaration with no prefix name', xml: doc('<w:p xmlns:="urn:made-up:n"><w:r><w:t>x</w:t></w:r></w:p>'), real: false },
  { what: 'the same namespace prefix declared twice', xml: doc('<w:p xmlns:x="urn:made-up:a" xmlns:x="urn:made-up:b"><w:r><w:t>x</w:t></w:r></w:p>'), real: false },
  { what: 'a raw control character in the text', xml: doc(`<w:p><w:r><w:t>one\u0007two</w:t></w:r></w:p>`), real: false },
  { what: 'a raw control character in an attribute', xml: doc(`<w:p w:val="a\u0001b"><w:r><w:t>x</w:t></w:r></w:p>`), real: false },
  { what: 'a bare angle bracket in the text', xml: doc('<w:p><w:r><w:t>a < b</w:t></w:r></w:p>'), real: false },
  { what: 'a tag that opens and never ends inside the text', xml: doc('<w:p><w:r><w:t>a <b and c> d</w:t></w:r></w:p>'), real: false },
  { what: 'an element closed under another name', xml: doc('<w:p><w:r><w:t>x</w:t></w:p></w:r>'), real: false },
  { what: 'one close too many', xml: doc('<w:p><w:r><w:t>x</w:t></w:r></w:p></w:p>'), real: false },
  { what: 'an empty tag with nothing in it', xml: doc('<><w:r><w:t>x</w:t></w:r></>'), real: false },
  { what: 'a closing tag with nothing open', xml: `${emptyBody}</w:body>`, real: false },
  { what: 'a quotation mark left open in a value', xml: doc('<w:p w:val="a><w:r><w:t>x</w:t></w:r></w:p>'), real: false },
]

describe('the import agrees with the browser parser about what a readable part is', () => {
  it('gives the same verdict as DOMParser on every case', async () => {
    const disagreements: unknown[] = []
    for (const { what, xml, real } of CASES) {
      const parsed = realParses(xml)
      const ours = await oursReads(xml)
      if (parsed !== real || ours !== parsed) disagreements.push({ what, stated: real, parsed, ours })
    }
    expect(disagreements).toEqual([])
  })

  it('states what it says about every case it is given, so a case cannot pass unread', () => {
    expect(CASES.length).toBeGreaterThanOrEqual(60)
    for (const c of CASES) expect({ what: c.what, real: typeof c.real }).toEqual({ what: c.what, real: 'boolean' })
  })

  it('reads a part whose prefix is declared deeper than the root, where both parsers agree', async () => {
    const xml = doc('<x:p xmlns:x="urn:made-up:x"><w:r><w:t>inside</w:t></w:r></x:p>')
    expect({ real: realParses(xml), ours: await oursReads(xml) }).toEqual({ real: true, ours: true })
  })
})

// The one difference the import keeps on purpose, stated with its reason rather than hidden in a skipped case:
// a reference to a character XML itself cannot hold, such as control code 7 or the non-character FFFE. The browser
// refuses the whole part; the import reads the part and drops the character. An earlier round fixed it that way
// because Word writes page and column marks as such codes, and losing the paragraph around them would lose words
// the advocate can see. A test beside this one holds that behaviour. Every other case above agrees in both
// directions, including a statement of a document type, which the browser refuses as this import does.
describe('the import keeps its one stated difference, and nothing else', () => {
  it('drops a character the part cannot hold instead of the paragraph around it', async () => {
    const xml = doc('<w:p><w:r><w:t>Mirel Tandakar&#7; and&#xFFFE; Rovan Selk</w:t></w:r></w:p>')
    expect(realParses(xml)).toBe(false)
    expect(await oursReads(xml)).toBe(true)
    const r = await extractImportText(input(), { unzip: unzipWith(xml) })
    expect(r.text).toBe('Mirel Tandakar and Rovan Selk')
  })
})
