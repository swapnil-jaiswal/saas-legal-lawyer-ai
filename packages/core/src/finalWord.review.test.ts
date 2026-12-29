// The review of the final Word check: Hindi sums, dates, amounts without a rupee mark, swapped values and name codes.
// Every name, date, amount and citation here is invented.
import { describe, expect, it, vi } from 'vitest'
import { checkFinalWord } from './finalWord'
import { extractFinalWordText } from './importText'
import type { ImportInput, UnzipEntryFn } from './export'

const text = (...lines: string[]): string => lines.join('\n')
const CITE = ['2031', 'SCC', 'OnLine', 'All', '9055'].join(' ')

describe('Hindi sums are read by value', () => {
  it.each([
    ['रू. ५००', 'रु. ५००'],
    ['रू ५००', 'रु ५००'],
    ['रू० ५००', 'रु. ५००'],
    ['रु. ५००', 'रु 500'],
    ['रु. २५,०००', 'पच्चीस हजार रुपये'],
    ['पाँच हजार रुपये', 'रु. ५,०००'],
    ['सवा लाख रुपये', 'रु. १,२५,०००'],
    ['डेढ़ लाख रुपये', 'रु. १,५०,०००'],
    ['ढाई हजार रुपये', 'रु. २,५००'],
    ['साढ़े तीन लाख रुपये', 'रु. ३,५०,०००'],
  ])('%s equals %s', (a, b) => {
    expect(checkFinalWord(text(`१. शुल्क ${a} दिया।`), text(`१. शुल्क ${b} दिया।`)).findings).toEqual([])
  })

  it.each([
    ['रु. ५००', 'रु. ६००'],
    ['रु. २५,०००', 'रु. २६,०००'],
    ['पच्चीस हजार रुपये', 'छब्बीस हजार रुपये'],
    ['सवा लाख रुपये', 'डेढ़ लाख रुपये'],
    ['साढ़े तीन लाख रुपये', 'साढ़े चार लाख रुपये'],
  ])('%s changed to %s is reported as an amount', (a, b) => {
    const findings = checkFinalWord(text(`१. शुल्क ${a} दिया।`), text(`१. शुल्क ${b} दिया।`)).findings
    expect(findings.map((one) => one.kind)).toEqual(['amount', 'amount'])
  })
})

describe('figures without a rupee mark in an amount list', () => {
  it('reads every figure of "Rs. 500 and 700" as an amount', () => {
    const findings = checkFinalWord(text('१. शुल्क Rs. 500 and 700 दिया।'), text('१. शुल्क Rs. 500 and 800 दिया।')).findings
    expect(findings.map((one) => one.kind)).toEqual(['amount', 'amount'])
  })
  it('reads every figure of "Rs. 10,000 to 15,000" as an amount', () => {
    const findings = checkFinalWord(text('1. The fee was Rs. 10,000 to 15,000.'), text('1. The fee was Rs. 10,000 to 16,000.')).findings
    expect(findings.map((one) => one.kind)).toEqual(['amount', 'amount'])
  })
})

describe('dates written another way', () => {
  it.each([
    ['2 to 5 March 2030', '2 March 2030 and 5 March 2030'],
    ['12. 03. 2030', '12.03.2030'],
    ['१२ मार्च २०३०', 'बारह मार्च २०३०'],
    ['12 and 15 March 2030', '12 March 2030 and 15 March 2030'],
    ['12\u201103\u20112030', '12-03-2030'],
  ])('%s equals %s', (a, b) => {
    expect(checkFinalWord(text(`१. घटना ${a} को हुई।`), text(`१. घटना ${b} को हुई।`)).findings).toEqual([])
  })
  it('reads non-breaking spaces in an amount like plain spaces', () => {
    expect(checkFinalWord(text('1. The fee was Rs.\u00A05\u00A0lakh.'), text('1. The fee was Rs. 5 lakh.')).findings).toEqual([])
  })
  it('reports a changed day in "12 and 15 March 2030"', () => {
    const findings = checkFinalWord(text('1. The hearing was on 12 and 15 March 2030.'), text('1. The hearing was on 12 and 16 March 2030.')).findings
    expect(findings.map((one) => one.kind)).toEqual(['date', 'date'])
  })
  it('reports "12. 03. 2030" changed to "13. 03. 2030"', () => {
    const findings = checkFinalWord(text('1. The order was passed on 12. 03. 2030.'), text('1. The order was passed on 13. 03. 2030.')).findings
    expect(findings.map((one) => one.kind)).toEqual(['date', 'date'])
  })
})

describe('two values exchanged between lines', () => {
  it('is reported though a word was added to a line', () => {
    const draft = text('1. The fee was paid on 12.03.2030 by the petitioner.',
      '2. The notice was served on 15.03.2030 by the respondent.')
    const edited = text('1. The fee was duly paid on 15.03.2030 by the petitioner.',
      '2. The notice was served on 12.03.2030 by the respondent.')
    const findings = checkFinalWord(draft, edited).findings
    expect(findings.map((one) => one.kind)).toEqual(['date', 'date', 'date', 'date'])
  })
  it('gives nothing when whole paragraphs move', () => {
    const draft = text('1. The shop was sealed on 12.03.2030.', '2. The fee was Rs. 5,00,000/-.')
    const edited = text('2. The fee was Rs. 5,00,000/-.', '1. The shop was sealed on 12.03.2030.')
    expect(checkFinalWord(draft, edited).findings).toEqual([])
  })
})

describe('name codes left in the file', () => {
  it.each(['[PARTY]', '[[PARTY_X]]', '[PARTY 1A]', '[PARTY 1'])('finds %s', (code) => {
    const draft = text('The record mentions the name in the list.')
    const edited = text(`The record mentions ${code} in the list.`)
    const findings = checkFinalWord(draft, edited).findings
    expect(findings[0]?.kind).toBe('namecode')
    expect(findings[0]?.words).toBe(code)
  })
  it('does not read counterparty2 as a name code', () => {
    const edited = text('The counterparty2 signed the deed.')
    expect(checkFinalWord(edited, edited).findings).toEqual([])
  })
})

describe('a table column headed with an amount name', () => {
  const WML = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
  const p = (t: string): string => `<w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`
  const tc = (t: string): string => `<w:tc><w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p></w:tc>`
  const tr = (...cells: string[]): string => `<w:tr>${cells.join('')}</w:tr>`
  const tbl = (...rows: string[]): string => `<w:tbl>${rows.join('')}</w:tbl>`
  const docx = (body: string): string =>
    `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="${WML}"><w:body>${body}</w:body></w:document>`
  const PK = Uint8Array.from([0x50, 0x4b, 0x03, 0x04])
  const read = async (body: string): Promise<string> => (await extractFinalWordText(
    { fileName: 'invented.docx', mime: null, bytes: PK, pasted: null } as ImportInput,
    { unzip: vi.fn(async (_zip: Uint8Array, entry: string) => (entry === 'word/document.xml'
      ? new TextEncoder().encode(docx(body)) : null)) } as { unzip: UnzipEntryFn },
  )).text
  it.each([['Amount'], ['Rs.'], ['₹'], ['रु'], ['राशि']])('leaves a figure without Rs. or ₹ under the heading %s unread, as the screen says', async (heading) => {
    const sheet = (fee: string): string => p('Details.') + tbl(
      tr(tc('Item'), tc(heading)),
      tr(tc('Fee'), tc(fee)),
      tr(tc('Cost'), tc('700')),
    )
    const draft = await read(sheet('5000'))
    const edited = await read(sheet('6000'))
    expect(checkFinalWord(draft, edited).findings).toEqual([])
  })
  it('still reads a figure with a rupee mark in a table cell', async () => {
    const sheet = (fee: string): string => p('Details.') + tbl(
      tr(tc('Item'), tc('Amount')),
      tr(tc('Fee'), tc(fee)),
      tr(tc('Cost'), tc('700')),
    )
    const findings = checkFinalWord(await read(sheet('Rs. 5000')), await read(sheet('Rs. 6000'))).findings
    expect(findings.map((one) => [one.kind, 'change' in one ? one.change : ''])).toEqual([
      ['amount', 'gone'], ['amount', 'added'],
    ])
  })
  it('reads no finding when a row moves in a table', async () => {
    const sheet = (flip: boolean): string => p('Details.') + tbl(
      tr(tc('Item'), tc('Amount')),
      ...(flip ? [tr(tc('Cost'), tc('700')), tr(tc('Fee'), tc('5000'))]
        : [tr(tc('Fee'), tc('5000')), tr(tc('Cost'), tc('700'))]),
    )
    expect(checkFinalWord(await read(sheet(false)), await read(sheet(true))).findings).toEqual([])
  })
})

describe('the full check still reads a citation and a plain figure', () => {
  it('finds a citation that changed', () => {
    const findings = checkFinalWord(text(`1. The rule is in ${CITE}.`),
      text('1. The rule is in 2031 SCC OnLine All 9056.')).findings
    expect(findings.map((one) => one.kind)).toEqual(['citation', 'citation'])
  })
})
