// Does the import's own well-formedness rule agree with the browser's real XML parser? Core has no DOM and takes no
// dependency, so the comparison lives here, beside the web app, where DOMParser is the parser the browser itself
// uses. Every case states what the real parser says; the import must say the same, in both directions: a part the
// real parser refuses gives no text at all, and a part it reads is read here too.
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
  { what: 'an ordinary part', xml: doc(paragraph), real: true },
  { what: 'an empty body closed on itself', xml: emptyBody, real: true },
  { what: 'whitespace around the root', xml: `  ${emptyBody}\n  `, real: true },
  { what: 'a comment, an instruction and CDATA', xml: doc(`<!-- c --><w:p><?made up?><w:r><w:t>a <![CDATA[<b> &amp; c]]> d</w:t></w:r></w:p>`), real: true },
  { what: 'formatting marks out of order', xml: doc('<w:p><w:r><w:rPr><w:b></w:i></w:rPr><w:t>x</w:t></w:r></w:p>'), real: false },
  { what: 'a paragraph left open', xml: doc('<w:p><w:r><w:t>x'), real: false },
  { what: 'an attribute value with no quotes', xml: doc('<w:p w:rsidR=00A1B2C3><w:r><w:t>x</w:t></w:r></w:p>'), real: false },
  { what: 'the same attribute twice', xml: doc('<w:p w:rsidR="a" w:rsidR="b"><w:r><w:t>x</w:t></w:r></w:p>'), real: false },
  { what: 'an attribute value holding a less-than sign', xml: doc('<w:p w:rsidR="a<b"><w:r><w:t>x</w:t></w:r></w:p>'), real: false },
  { what: 'a stray ampersand', xml: doc('<w:p><w:r><w:t>Mirel & Zorvan</w:t></w:r></w:p>'), real: false },
  { what: 'an entity nothing declared', xml: doc('<w:p><w:r><w:t>a&nbsp;b</w:t></w:r></w:p>'), real: false },
  { what: 'a prefix no element declared', xml: doc('<x:p><w:r><w:t>x</w:t></w:r></x:p>'), real: false },
  { what: 'two roots', xml: `${emptyBody}${emptyBody}`, real: false },
  { what: 'text after the root', xml: `${emptyBody}junk`, real: false },
  { what: 'a comment never closed', xml: doc('<w:p/><!-- never closed'), real: false },
  { what: 'CDATA never closed', xml: doc('<w:p><w:r><w:t><![CDATA[never closed</w:t></w:r></w:p>'), real: false },
  { what: 'a statement of a document type', xml: `<!DOCTYPE w:document [<!ENTITY x "y">]>${doc(paragraph)}`, real: false },
  { what: 'an entity declaration alone', xml: `<!ENTITY x "y">${doc(paragraph)}`, real: false },
  { what: 'a character reference beyond the range', xml: doc('<w:p><w:r><w:t>a&#x110000;b</w:t></w:r></w:p>'), real: false },
  { what: 'a character reference to half a pair', xml: doc('<w:p><w:r><w:t>a&#xD800;b</w:t></w:r></w:p>'), real: false },
  { what: 'the end of a CDATA section written in plain text', xml: doc('<w:p><w:r><w:t>a ]]> b</w:t></w:r></w:p>'), real: false },
]

describe('the import agrees with the browser parser about what a readable part is', () => {
  it('gives the same verdict as DOMParser on every case', async () => {
    for (const { what, xml, real } of CASES) {
      expect({ what, real: realParses(xml), ours: await oursReads(xml) }).toEqual({ what, real, ours: real })
    }
  })

  it('reads a part whose prefix is declared deeper than the root, where both parsers agree', async () => {
    const xml = doc('<x:p xmlns:x="urn:made-up:x"><w:r><w:t>inside</w:t></w:r></x:p>')
    expect({ real: realParses(xml), ours: await oursReads(xml) }).toEqual({ real: true, ours: true })
  })

  // The one place the two differ, kept on purpose and stated rather than hidden: a reference to a character XML
  // cannot hold, such as the control code 7 or the non-character FFFE. The browser refuses the whole part. The
  // import reads the part and drops the character, because an earlier round fixed it that way and a test beside it
  // holds the behaviour: those codes arrive from real Word files as page and column marks, and losing the paragraph
  // around them would be worse than losing a character nobody can see.
  it('keeps its documented difference: an unmakable character is dropped, not the paragraph around it', async () => {
    const xml = doc('<w:p><w:r><w:t>Mirel Tandakar&#7; and&#xFFFE; Rovan Selk</w:t></w:r></w:p>')
    expect(realParses(xml)).toBe(false)
    expect(await oursReads(xml)).toBe(true)
    const r = await extractImportText(input(), { unzip: unzipWith(xml) })
    expect(r.text).toBe('Mirel Tandakar and Rovan Selk')
  })
})
