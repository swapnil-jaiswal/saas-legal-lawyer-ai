// Page fields and the index page column in the final Word check. Every name and figure is invented.
import { describe, expect, it, vi } from 'vitest'
import { checkFinalWordFull } from './finalWord'
import { extractFinalWordText, extractImportText } from './importText'
import type { ImportInput, UnzipEntryFn } from './export'

// Joined from parts, so that no citation stands in this file.
const cite = (number: number): string => ['2031', 'SCC', 'OnLine', 'All', number].join(' ')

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

const checkBodies = async (draftBody: string, editedBody: string) => checkFinalWordFull(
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

const INDEX_HEADER = tr(tc('Sl. No.'), tc('Particulars'), tc('Annexure'), tc('Page No.'))
const indexCell = (cell: string): string => INDEX_HEAD + tbl(
  INDEX_HEADER,
  tr(tc('1'), tc('The fee receipt'), tc(''), tc(cell)),
)
const simpleFieldHtml = (shown: string): string =>
  `<w:p><w:fldSimple w:instr=" PAGEREF bm_fee \\h "><w:r><w:t xml:space="preserve">${shown}</w:t></w:r></w:fldSimple></w:p>`
const pairsOf = (findings: { kind: string; words: string; change?: string }[]): string[] =>
  findings.map((one) => `${one.kind}:${one.change ?? ''}:${one.words}`)

describe('only page-number-shaped text is left out of the comparison', () => {
  it('leaves digits, Hindi digits, roman numerals, ranges, lists and p./pp./पृ. out of the page column', async () => {
    const shapes = ['12', '१२', 'xiv', '12-15', '12 to 15', '12, 15', 'p. 12', 'pp. 12-15', 'पृ. १२']
    for (const shape of shapes) {
      expect((await checkBodies(indexCell(''), indexCell(shape))).findings, shape).toEqual([])
    }
  })

  it('also leaves those shapes out inside a PAGEREF field', async () => {
    const shapes = ['7', '१२', 'ix', '12-15', '12 to 15', '12, 15', 'p. 12', 'pp. 12-15', 'पृ. १२']
    for (const shape of shapes) {
      expect((await checkBodies(simpleFieldHtml(''), simpleFieldHtml(shape))).findings, shape).toEqual([])
    }
  })

  it('still names a date, an amount, a citation and words with a number in the page column', async () => {
    const date = pairsOf((await checkBodies(indexCell('12.03.2030'), indexCell('13.03.2030'))).findings)
    expect(date).toEqual(['date:gone:12.03.2030', 'date:added:13.03.2030'])
    const amount = pairsOf((await checkBodies(indexCell('5000'), indexCell('6000'))).findings)
    expect(amount).toEqual(['number:gone:5000', 'number:added:6000'])
    const cited = pairsOf((await checkBodies(
      indexCell(cite(77)),
      indexCell(cite(78)),
    )).findings)
    expect(cited).toEqual([`citation:gone:${cite(77)}`, `citation:added:${cite(78)}`])
    const words = pairsOf((await checkBodies(indexCell('Annexure 2'), indexCell('Annexure 3'))).findings)
    expect(words).toEqual(['number:gone:2', 'number:added:3'])
  })

  it('still names a date and an amount inside a PAGEREF field', async () => {
    const date = pairsOf((await checkBodies(simpleFieldHtml('12.03.2030'), simpleFieldHtml('13.03.2030'))).findings)
    expect(date).toEqual(['date:gone:12.03.2030', 'date:added:13.03.2030'])
    const amount = pairsOf((await checkBodies(simpleFieldHtml('5000'), simpleFieldHtml('6000'))).findings)
    expect(amount).toEqual(['number:gone:5000', 'number:added:6000'])
  })
})

describe('a page field marks only its own result', () => {
  it('does not hide the text after an unclosed PAGEREF field', async () => {
    const openField = '<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r>'
      + '<w:r><w:instrText xml:space="preserve"> PAGEREF bm_fee \\h </w:instrText></w:r>'
      + '<w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>12</w:t></w:r></w:p>'
    const draft = p('The fee was 5000 on 12.03.2030.') + p(`The rule stands in ${cite(77)}.`)
    const edited = openField + p('The fee was 6000 on 13.03.2030.') + p(`The rule stands in ${cite(78)}.`)
    const pairs = pairsOf((await checkBodies(draft, edited)).findings)
    expect(pairs.sort()).toEqual([
      `citation:added:${cite(78)}`,
      `citation:gone:${cite(77)}`,
      'date:added:13.03.2030',
      'date:gone:12.03.2030',
      'number:added:6000',
      'number:gone:5000',
    ].sort())
  })

  it('names the change that follows an unclosed PAGEREF field in both files', async () => {
    const openField = '<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r>'
      + '<w:r><w:instrText xml:space="preserve"> PAGEREF bm_fee \\h </w:instrText></w:r>'
      + '<w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>12</w:t></w:r></w:p>'
    const pairs = pairsOf((await checkBodies(
      openField + p('The fee was 5000 on 12.03.2030.'),
      openField + p('The fee was 6000 on 13.03.2030.'),
    )).findings)
    expect(pairs).toEqual([
      'date:gone:12.03.2030', 'date:added:13.03.2030',
      'number:gone:5000', 'number:added:6000',
    ])
  })

  it('names the change after the end of a PAGEREF field', async () => {
    const inline = (after: string): string =>
      '<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r>'
      + '<w:r><w:instrText xml:space="preserve"> PAGEREF bm_fee \\h </w:instrText></w:r>'
      + '<w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>12</w:t></w:r>'
      + '<w:r><w:fldChar w:fldCharType="end"/></w:r>'
      + `<w:r><w:t xml:space="preserve"> ${after}</w:t></w:r></w:p>`
    const pairs = pairsOf((await checkBodies(inline('The fee was 5000.'), inline('The fee was 6000.'))).findings)
    expect(pairs).toEqual(['number:gone:5000', 'number:added:6000'])
  })
})

describe('a cell or field with a line break is marked line by line', () => {
  it('marks both lines of an index page cell', async () => {
    const cell = (second: string): string =>
      '<w:tc><w:p><w:r><w:t>12</w:t><w:br/><w:t>' + second + '</w:t></w:r></w:p></w:tc>'
    const sheet = (second: string): string => INDEX_HEAD + tbl(
      INDEX_HEADER,
      `<w:tr><w:tc>${p('1')}</w:tc>${tc('The fee receipt')}${tc('')}${cell(second)}</w:tr>`,
    )
    expect((await checkBodies(sheet('15'), sheet('16'))).findings).toEqual([])
  })

  it('marks both lines of a PAGEREF field result', async () => {
    const field = (second: string): string =>
      '<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r>'
      + '<w:r><w:instrText xml:space="preserve"> PAGEREF bm_fee \\h </w:instrText></w:r>'
      + '<w:r><w:fldChar w:fldCharType="separate"/></w:r>'
      + '<w:r><w:t>12</w:t><w:br/><w:t>' + second + '</w:t></w:r>'
      + '<w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>'
    expect((await checkBodies(field('15'), field('16'))).findings).toEqual([])
  })

  it('still names a date on the second line of an index page cell', async () => {
    const cell = (second: string): string =>
      '<w:tc><w:p><w:r><w:t>12</w:t><w:br/><w:t>' + second + '</w:t></w:r></w:p></w:tc>'
    const sheet = (second: string): string => INDEX_HEAD + tbl(
      INDEX_HEADER,
      `<w:tr><w:tc>${p('1')}</w:tc>${tc('The fee receipt')}${tc('')}${cell(second)}</w:tr>`,
    )
    const pairs = pairsOf((await checkBodies(sheet('12.03.2030'), sheet('13.03.2030'))).findings)
    expect(pairs).toEqual(['date:gone:12.03.2030', 'date:added:13.03.2030'])
  })
})

