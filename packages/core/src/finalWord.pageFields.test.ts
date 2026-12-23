// Page fields and the index page column in the final Word check. Every name and figure is invented.
import { describe, expect, it, vi } from 'vitest'
import { checkFinalWord } from './finalWord'
import { extractFinalWordText, extractImportText } from './importText'
import type { ImportInput, UnzipEntryFn } from './export'

const enc = (s: string): Uint8Array => new TextEncoder().encode(s)
const PK = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, ...enc('rest-of-zip')])
const WML = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const docx = (body: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="${WML}"><w:body>${body}</w:body></w:document>`
const p = (text: string): string => `<w:p><w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`
const tc = (text: string): string => `<w:tc><w:p><w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p></w:tc>`
const tr = (...cells: string[]): string => `<w:tr>${cells.join('')}</w:tr>`
const tbl = (...rows: string[]): string => `<w:tbl>${rows.join('')}</w:tbl>`

const readMarked = (body: string) => extractFinalWordText(
  { fileName: 'invented.docx', mime: null, bytes: PK, pasted: null } as ImportInput,
  { unzip: vi.fn(async (_zip: Uint8Array, entry: string) => (entry === 'word/document.xml' ? enc(docx(body)) : null)) } as { unzip: UnzipEntryFn },
)
const readPlain = async (body: string): Promise<string> => (await extractImportText(
  { fileName: 'invented.docx', mime: null, bytes: PK, pasted: null },
  { unzip: async (_zip: Uint8Array, entry: string) => (entry === 'word/document.xml' ? enc(docx(body)) : null) },
)).text

const INDEX_HEAD = p('INDEX')
const simpleField = (instr: string, shown: string): string =>
  `<w:tc><w:p><w:fldSimple w:instr="${instr}"><w:r><w:t xml:space="preserve">${shown}</w:t></w:r></w:fldSimple></w:p></w:tc>`
const complexField = (instr: string, shown: string): string =>
  '<w:tc><w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r>'
  + `<w:r><w:instrText xml:space="preserve">${instr}</w:instrText></w:r>`
  + `<w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t xml:space="preserve">${shown}</w:t></w:r>`
  + '<w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:tc>'

const checkBodies = async (draftBody: string, editedBody: string) => checkFinalWord(
  (await readMarked(draftBody)).text,
  (await readMarked(editedBody)).text,
)

describe('the page column filled by Word fields gives no finding', () => {
  it('reads a simple PAGEREF field and a complex PAGEREF field as marked page numbers only', async () => {
    const draft = INDEX_HEAD + tbl(
      tr(tc('Sl. No.'), tc('Particulars'), tc('Annexure'), tc('Page No.')),
      tr(tc('1'), tc('The fee receipt'), tc(''), simpleField(' PAGEREF bm_fee \\h ', ' ')),
      tr(tc('2'), tc('The impounding order'), tc(''), complexField(' PAGEREF bm_order \\h ', ' ')),
    )
    const edited = INDEX_HEAD + tbl(
      tr(tc('Sl. No.'), tc('Particulars'), tc('Annexure'), tc('Page No.')),
      tr(tc('1'), tc('The fee receipt'), tc(''), simpleField(' PAGEREF bm_fee \\h ', '12')),
      tr(tc('2'), tc('The impounding order'), tc(''), complexField(' PAGEREF bm_order \\h ', '15')),
    )
    expect((await checkBodies(draft, edited)).findings).toEqual([])
  })

  it('leaves a page range and Hindi digits behind PAGEREF unread', async () => {
    const draft = INDEX_HEAD + tbl(
      tr(tc('Sl. No.'), tc('Particulars'), tc('Annexure'), tc('Page No.')),
      tr(tc('1'), tc('The fee receipt'), tc(''), simpleField(' PAGEREF bm_fee \\h ', ' ')),
      tr(tc('2'), tc('The impounding order'), tc(''), simpleField(' PAGEREF bm_order \\h ', ' ')),
    )
    const edited = INDEX_HEAD + tbl(
      tr(tc('Sl. No.'), tc('Particulars'), tc('Annexure'), tc('Page No.')),
      tr(tc('1'), tc('The fee receipt'), tc(''), simpleField(' PAGEREF bm_fee \\h ', '12-15')),
      tr(tc('2'), tc('The impounding order'), tc(''), simpleField(' PAGEREF bm_order \\h ', '१२')),
    )
    expect((await checkBodies(draft, edited)).findings).toEqual([])
  })

  it('ignores a TOC field\'s own page number but still reads a number in its heading', async () => {
    const toc = (page: string): string =>
      '<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r>'
      + '<w:r><w:instrText xml:space="preserve"> TOC \\o "1-3" \\h </w:instrText></w:r>'
      + '<w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>Heading 2030</w:t></w:r>'
      + '<w:r><w:tab/></w:r><w:r><w:t>' + page + '</w:t></w:r>'
      + '<w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>'
    const draft = toc('3') + p('The body begins.')
    const edited = toc('7').replace('Heading 2030', 'Heading 2031') + p('The body begins.')
    const findings = (await checkBodies(draft, edited)).findings
    expect(findings.map((one) => [one.kind, one.words])).toEqual([['number', '2030'], ['number', '2031']])
  })

  it('leaves ordinary imported text exactly as before (no marks)', async () => {
    const text = await readPlain('<w:p><w:fldSimple w:instr=" PAGE "><w:r><w:t>7</w:t></w:r></w:fldSimple></w:p>')
    expect(text).toBe('7')
  })
})

describe('the index page column filled by hand gives no finding, found by heading and column', () => {
  it('ignores plain numbers in the Page No. column of the INDEX table', async () => {
    const draft = INDEX_HEAD + tbl(
      tr(tc('Sl. No.'), tc('Particulars'), tc('Annexure'), tc('Page No.')),
      tr(tc('1'), tc('The fee receipt'), tc(''), tc('')),
      tr(tc('2'), tc('The impounding order'), tc(''), tc('')),
    )
    const edited = INDEX_HEAD + tbl(
      tr(tc('Sl. No.'), tc('Particulars'), tc('Annexure'), tc('Page No.')),
      tr(tc('1'), tc('The fee receipt'), tc(''), tc('12')),
      tr(tc('2'), tc('The impounding order'), tc(''), tc('15')),
    )
    expect((await checkBodies(draft, edited)).findings).toEqual([])
  })

  it('names the changes as before when the index cannot be recognised', async () => {
    const draft = p('CONTENTS') + tbl(
      tr(tc('Sl. No.'), tc('Particulars'), tc('Annexure'), tc('Page No.')),
      tr(tc('1'), tc('The fee receipt'), tc(''), tc('')),
    )
    const edited = p('CONTENTS') + tbl(
      tr(tc('Sl. No.'), tc('Particulars'), tc('Annexure'), tc('Page No.')),
      tr(tc('1'), tc('The fee receipt'), tc(''), tc('12')),
    )
    const findings = (await checkBodies(draft, edited)).findings
    expect(findings.map((one) => [one.kind, one.words])).toEqual([['number', '12']])
  })

  it('still names a changed number in the description of an index row', async () => {
    const draft = INDEX_HEAD + tbl(
      tr(tc('Sl. No.'), tc('Particulars'), tc('Annexure'), tc('Page No.')),
      tr(tc('1'), tc('Order dated 12.03.2030'), tc(''), tc('')),
    )
    const edited = INDEX_HEAD + tbl(
      tr(tc('Sl. No.'), tc('Particulars'), tc('Annexure'), tc('Page No.')),
      tr(tc('1'), tc('Order dated 13.03.2030'), tc(''), tc('12')),
    )
    const findings = (await checkBodies(draft, edited)).findings
    expect(findings.every((one) => one.kind === 'date')).toBe(true)
    expect(findings).toHaveLength(2)
  })
})

describe('numbers outside a page column are still named', () => {
  it('names an amount in a table cell changed from 5000 to 6000', async () => {
    const table = (amount: string): string => tbl(
      tr(tc('Item'), tc('Amount')),
      tr(tc('Fee'), tc(amount)),
    )
    const findings = (await checkBodies(p('Details.') + table('5000'), p('Details.') + table('6000'))).findings
    expect(findings.map((one) => [one.kind, 'change' in one ? one.change : '', one.words])).toEqual([
      ['number', 'gone', '5000'], ['number', 'added', '6000'],
    ])
  })

  it('names a lone number changed in the body', async () => {
    const findings = (await checkBodies(p('The list') + p('12') + p('End'), p('The list') + p('13') + p('End'))).findings
    expect(findings).toHaveLength(2)
  })

  it('names a date changed in a table cell', async () => {
    const table = (date: string): string => tbl(
      tr(tc('Event'), tc('Date')),
      tr(tc('The hearing'), tc(date)),
    )
    const findings = (await checkBodies(p('Dates.') + table('12.03.2030'), p('Dates.') + table('13.03.2030'))).findings
    expect(findings.map((one) => one.kind)).toEqual(['date', 'date'])
  })
})
