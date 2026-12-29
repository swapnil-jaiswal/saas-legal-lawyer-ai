// The proof table of the smaller check through real .docx files made here: sixty ordinary edits give no finding,
// forty real changes are each found. Every name, date, amount and citation is invented.
import { describe, expect, it } from 'vitest'
import { checkFinalWord } from '@arzi/core/finalWord'
import { readEditedFile } from './finalWordReaders'
import { writeZipStore } from '../../export/zip'

const enc = (text: string): Uint8Array => new TextEncoder().encode(text)
const WML = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const esc = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const p = (text: string): string => `<w:p><w:r><w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p>`
const tc = (text: string): string => `<w:tc><w:p><w:r><w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p></w:tc>`
const tr = (...cells: string[]): string => `<w:tr>${cells.join('')}</w:tr>`
const tbl = (...rows: string[]): string => `<w:tbl>${rows.join('')}</w:tbl>`

interface Body {
  lines: string[]
  table: string[][]
  tail: string[]
}

const BASE: Body = {
  lines: [
    'IN THE COURT OF THE DISTRICT JUDGE, MEERPUR',
    '1. The petitioner lives at Meerpur.',
    '2. The shop was sealed on 12.03.2030.',
    '3. The fee of Rs. 5,00,000/- was paid.',
    '4. The rule is reported in 2031 SCC OnLine All 9055.',
    '5. The notice was served on 15.04.2030.',
    '6. The sum of Rs. 25,000 was deposited.',
    '7. The hearing was on 2 to 5 March 2030.',
    '8. The deposit of रु. २५,००० was made.',
    '9. The costs were रु. ३,५०,००० and the fee रु. १,२५,०००.',
    '10. The expenses were रु. १,५०,००० and रु. २,५००.',
    '11. The petitioner paid Rs. 500 and 700 in cash.',
    '12. The costs were Rs. 10,000 to 15,000.',
    '13. The rent was 12 and 15 March 2030 for two months.',
    '14. The deed of साढ़े तीन लाख रुपये was kept.',
    '15. The receipt of सवा लाख रुपये and डेढ़ लाख रुपये was shown.',
    '16. The voucher of ढाई हजार रुपये was filed.',
    '17. The order was passed on बारह मार्च २०३०.',
    '18. The fee of 500 रूपये was paid on 12.03.2030.',
    '19. The hearing was on 5th, 7th and 9th March 2030.',
    '20. The advance of पौने दो लाख रुपये was kept.',
    '21. The receipt says Rs. 5,00,000/- (in words Rupees Five Lakh).',
    '22. The bond is for Rupees Five Lakh only.',
    '23. The draught is RS. 5,00,000 in all.',
    '24. The clerk kept 25,000/- in the box.',
    '25. The first instalment of Rs. 50,000 was paid on 14.03.2030.',
    '26. The second instalment of Rs. 60,000 was paid on 15.03.2030.',
    'Dated: ________',
    'Verified at Meerpur on this ____ day of April, 2030.',
    'The rent of Rs. 10,000 to 15,000 was usual.',
    'The blank leaves Rs. 500, two copies.',
    'The blank leaves Rs. 500 and two books.',
    'Party A and Party B signed.',
    '12. 03. 2030',
  ],
  table: [
    ['Item', 'Amount', 'Remarks', 'Date'],
    ['Fee', '5000', '', '12.03.2030'],
    ['Cost', '700', '', '15.06.2031'],
  ],
  tail: [
    'माननीय जिला न्यायाधीश, मीरपुर के न्यायालय में',
    'याचिका संख्या ७',
    '१. याचिकाकर्ता मीरपुर का निवासी है।',
    '२. दुकान १२.०३.२०३० को सील की गई।',
    '३. याचिकाकर्ता ने रु. ५,००,०००/- शुल्क दिया।',
  ],
}

const bodyXml = (body: Body): string => {
  const table = body.table.length === 0 ? '' : tbl(...body.table.map((row) => tr(...row.map(tc))))
  return `<w:document xmlns:w="${WML}"><w:body>${body.lines.map(p).join('')}${table}${body.tail.map(p).join('')}</w:body></w:document>`
}
const readBody = async (body: Body): Promise<string> => {
  const zip = writeZipStore([{ name: 'word/document.xml', data: enc(bodyXml(body)) }])
  const read = await readEditedFile(new File([Uint8Array.from(zip)], 'proof-invented.docx'))
  if (!('text' in read)) throw new Error('refused')
  return read.text
}

type Edit = (body: Body) => Body
const withLines = (edit: (lines: string[]) => string[]): Edit => (body) => ({ ...body, lines: edit(body.lines) })
const withTail = (edit: (lines: string[]) => string[]): Edit => (body) => ({ ...body, tail: edit(body.tail) })
const withTable = (edit: (rows: string[][]) => string[][]): Edit => (body) => ({ ...body, table: edit(body.table) })
const rep = (from: string, to: string): Edit => withLines((lines) => lines.map((line) => line.replace(from, to)))
const lineRep = (at: number, from: string, to: string): Edit =>
  withLines((lines) => lines.map((line, i) => (i === at ? line.replace(from, to) : line)))
const bothInstalments = (mark: string): Edit =>
  withLines((lines) => lines.map((line) => (/^2[56]\. The (first|second) instalment/.test(line) ? `${line} ${mark}` : line)))
const tailRep = (from: string, to: string): Edit => withTail((lines) => lines.map((line) => line.replace(from, to)))
const replaceLine = (at: number, ...next: string[]): Edit => withLines((lines) => [...lines.slice(0, at), ...next, ...lines.slice(at + 1)])
const swapLines = (a: number, b: number): Edit => withLines((lines) => {
  const copy = [...lines]
  const first = copy[a] as string
  copy[a] = copy[b] as string
  copy[b] = first
  return copy
})
const swapTail = (a: number, b: number): Edit => withTail((lines) => {
  const copy = [...lines]
  const first = copy[a] as string
  copy[a] = copy[b] as string
  copy[b] = first
  return copy
})
const swapTableRows = (a: number, b: number): Edit => withTable((rows) => {
  const copy = rows.map((row) => [...row])
  const first = copy[a] as string[]
  copy[a] = copy[b] as string[]
  copy[b] = first
  return copy
})
const setCell = (row: number, col: number, value: string): Edit => withTable((rows) =>
  rows.map((cells, at) => (at === row ? cells.map((cell, colAt) => (colAt === col ? value : cell)) : cells)))

const renumber: Edit = withLines((lines) => {
  let n = 7
  return lines.map((line) => (/^\d+\.\s/.test(line) && !/^\d+\.\s*\d{1,2}\.\s*\d{4}$/.test(line)
    ? line.replace(/^\d+\./, `${n++}.`) : line))
})
const bracketLabels: Edit = withLines((lines) => lines.map((line) =>
  (/^\d+\.\s*\d{1,2}\.\s*\d{4}$/.test(line) ? line : line.replace(/^(\d+)\.\s/, '$1) '))))
const hindiRenumber: Edit = withTail((lines) => {
  const digits = ['१', '२', '३']
  const next = ['४', '५', '६']
  return lines.map((line) => {
    const at = digits.findIndex((digit) => line.startsWith(`${digit}. `))
    return at === -1 ? line : `${next[at]}. ${line.slice(3)}`
  })
})

const ORDINARY: [string, Edit][] = [
  ['renumbered', renumber],
  ['labels as brackets', bracketLabels],
  ['title retyped', rep('IN THE COURT OF THE DISTRICT JUDGE, MEERPUR', 'In the Court of the District Judge, Meerpur')],
  ['a typo fixed', rep('lives at Meerpur', 'resides at Meerpur')],
  ['a word changed', rep('was sealed', 'was locked')],
  ['another word changed', rep('was served', 'was given')],
  ['a word added', rep('The petitioner lives', 'The petitioner now lives')],
  ['a tense changed', rep('was paid', 'has been paid')],
  ['paragraphs joined', withLines((lines) => [lines[0] as string, `${lines[1]} ${lines[2]}`, ...lines.slice(3)])],
  ['a paragraph split', replaceLine(2, '2. The shop was sealed', 'on 12.03.2030.')],
  ['a signing line added', withLines((lines) => [...lines, 'Place: Meerpur'])],
  ['a signature blank added', withLines((lines) => [...lines, 'Signature of the deponent: ______'])],
  ['a stamp added', withLines((lines) => [...lines, 'OFFICE OF THE MUNICIPAL BOARD — RECEIVED'])],
  ['two paragraphs moved', swapLines(10, 11)],
  ['a paragraph added', withLines((lines) => [...lines, '21. The petitioner wrote again.'])],
  ['a paragraph removed', withLines((lines) => [lines[0] as string, ...lines.slice(2)])],
  ['date written as words', rep('12.03.2030', '12 March 2030')],
  ['date with slashes', rep('12.03.2030', '12/03/2030')],
  ['date with hyphens', rep('12.03.2030', '12-03-2030')],
  ['date with a non-breaking hyphen', rep('12.03.2030', '12\u201103\u20112030')],
  ['a non-breaking space', rep('on 12.03.2030', 'on\u00A012.03.2030')],
  ['another date written as words', rep('15.04.2030', '15 April 2030')],
  ['ordinal days retyped without suffixes', rep('5th, 7th and 9th March 2030', '5, 7 and 9 March 2030')],
  ['amount as lakh', rep('Rs. 5,00,000/-', 'Rs 5 lakh')],
  ['amount with a rupee sign', rep('Rs. 5,00,000/-', '₹5,00,000')],
  ['amount in rupees', rep('Rs. 5,00,000/-', '5,00,000 rupees')],
  ['amount in Hindi digits', rep('Rs. 5,00,000/-', 'रु. ५,००,०००')],
  ['amount without /-', rep('Rs. 5,00,000/-', 'Rs. 5,00,000')],
  ['sum in Hindi words', rep('Rs. 25,000', 'पच्चीस हजार रुपये')],
  ['sum in Hindi digits', rep('Rs. 25,000', 'रु. २५,०००')],
  ['a day range as two dates', rep('2 to 5 March 2030', '2 March 2030 and 5 March 2030')],
  ['two days with the month once', rep('12 and 15 March 2030', '12 March 2030 and 15 March 2030')],
  ['पौने दो लाख in digits', rep('पौने दो लाख रुपये', 'रु. १,७५,०००')],
  ['साढ़े in digits', rep('साढ़े तीन लाख रुपये', 'रु. ३,५०,०००')],
  ['सवा in digits', rep('सवा लाख रुपये', 'रु. १,२५,०००')],
  ['डेढ़ in digits', rep('डेढ़ लाख रुपये', 'रु. १,५०,०००')],
  ['ढाई in digits', rep('ढाई हजार रुपये', 'रु. २,५००')],
  ['Hindi day word as digits', rep('बारह मार्च २०३०', '१२ मार्च २०३०')],
  ['Hindi mark रू', rep('रु. २५,०००', 'रू. २५,०००')],
  ['रूपये corrected to रुपये', rep('500 रूपये', '500 रुपये')],
  ['रूपये written as ₹', rep('500 रूपये', '₹500')],
  ['a word added to a sum list', rep('in cash', 'by cash')],
  ['a closing line added', withLines((lines) => [...lines, 'End of the paper.'])],
  ['Hindi paragraph added', withTail((lines) => [...lines, '४. आवेदक को आदेश की प्रति नहीं मिली।'])],
  ['Hindi paragraphs renumbered', hindiRenumber],
  ['Hindi signing lines added', withTail((lines) => [...lines, 'स्थान: मीरपुर', 'दिनांक: ____', 'हस्ताक्षर: ______'])],
  ['Hindi paragraphs moved', swapTail(3, 4)],
  ['Hindi date restyled', tailRep('१२.०३.२०३०', '१२ मार्च २०३०')],
  ['Hindi amount restyled', tailRep('रु. ५,००,०००/-', '₹५,००,०००')],
  ['Hindi paragraphs joined', withTail((lines) => [lines[0] as string, lines[1] as string, `${lines[2]} ${lines[3]}`, lines[4] as string])],
  ['Hindi title retyped', tailRep('मीरपुर के न्यायालय में', 'मीरपुर के न्यायालय में (प्रति)')],
  ['a table row moved', swapTableRows(1, 2)],
  ['an unmarked table figure changed', setCell(1, 1, '6000')],
  ['an empty remarks cell filled', setCell(1, 2, 'paid')],
  ['a table row added with an unmarked figure', withTable((rows) => [...rows, ['Tax', '300', '', '']])],
  ['dates exchanged between table rows', withTable((rows) => rows.map((cells, at) =>
    (at === 1 ? cells.map((cell, col) => (col === 3 ? '15.06.2031' : cell))
      : at === 2 ? cells.map((cell, col) => (col === 3 ? '12.03.2030' : cell)) : cells)))],
  ['a caption line added above the table', withLines((lines) => [...lines, 'Amount in Rs.'])],
  ['Place: Meerpur added after the table', withTail((lines) => [...lines, 'Place: Meerpur'])],
  ['the table heading retyped', setCell(0, 1, 'Fee Amount')],
  ['a closing Hindi line added', withTail((lines) => [...lines, 'समाप्त।'])],
  ['Rs. added to a sum with /-', lineRep(24, '25,000/-', 'Rs. 25,000/-')],
  ['Rs. added to RS.', lineRep(23, 'RS. 5,00,000', 'Rs. RS. 5,00,000')],
  ['a check mark added to both instalments', bothInstalments('✓')],
  ['the date after Dated filled', lineRep(27, 'Dated: ________', 'Dated: 20.04.2030')],
  ['the verification date filled', lineRep(28, 'this ____ day', 'this 20th day')],
  ['a court fee line added', withLines((lines) => [...lines, 'Court fee of Rs. 250 affixed.'])],
  ['copies written with a figure', lineRep(30, 'two copies', '2 copies')],
  ['books written with a figure', lineRep(31, 'two books', '2 books')],
  ['party labels put in brackets', lineRep(32, 'Party A and Party B', '[Party A] and [Party B]')],
]

const codeEdit = (code: string): Edit => withLines((lines) => [...lines, `21. The record mentions ${code}.`])
const lostEdit = (from: string, to: string): Edit => rep(from, to)

const CHANGES: [string, Edit, 'citation' | 'date' | 'amount' | 'namecode'][] = [
  ...([['Rs. 6,00,000/-', 'sum 1', 'Rs. 5,00,000/-'], ['₹2,00,000', 'sum 2', 'Rs. 5,00,000/-'],
    ['5,50,000 rupees', 'sum 3', 'Rs. 5,00,000/-'], ['रु. २६,०००', 'sum 4', 'रु. २५,०००'],
    ['Rs. 26,000', 'sum 5', 'Rs. 25,000'], ['साढ़े चार लाख रुपये', 'sum 6', 'साढ़े तीन लाख रुपये'],
    ['600 रूपये', 'sum 7', '500 रूपये'], ['दो लाख रुपये', 'sum 8', 'पौने दो लाख रुपये']] as const)
    .map(([to, name, from]): [string, Edit, 'amount'] => [`a sum: ${name}`, rep(from, to), 'amount']),
  ...([['13.03.2030', 'date 1', '12.03.2030'], ['12.03.2031', 'date 2', '12.03.2030'],
    ['11.03.2030', 'date 3', '12.03.2030'], ['16.04.2030', 'date 4', '15.04.2030'],
    ['3 to 5 March 2030', 'date 5', '2 to 5 March 2030'], ['12 and 16 March 2030', 'date 6', '12 and 15 March 2030'],
    ['6th, 7th and 9th March 2030', 'date 7', '5th, 7th and 9th March 2030'],
    ['तेरह मार्च २०३०', 'date 8', 'बारह मार्च २०३०']] as const)
    .map(([to, name, from]): [string, Edit, 'date'] => [`a date: ${name}`, rep(from, to), 'date']),
  ...['[[PARTY_3]]', '[[party_2]]', '[[ PARTY _ 4 ]]', '[[PARTY_5]', '［［PARTY_6］］', 'PARTY_7', '[PARTY 1', '[PARTY 1A]']
    .map((code, at): [string, Edit, 'namecode'] => [`a name code: ${at + 1} ${code}`, codeEdit(code), 'namecode']),
  ...([['Rs.', 'lost 1', 'Rs. 25,000'], ['Rs. 500 and', 'lost 2', 'Rs. 500 and 700'],
    ['Rs. 10,000 to', 'lost 3', 'Rs. 10,000 to 15,000'], ['रु.', 'lost 4', 'रु. १,२५,०००'],
    ['रु.', 'lost 5', 'रु. २५,०००'], ['रुपये', 'lost 6', 'ढाई हजार रुपये'],
    ['लाख रुपये', 'lost 7', 'सवा लाख रुपये'], ['रूपये', 'lost 8', '500 रूपये']] as const)
    .map(([to, name, from]): [string, Edit, 'amount'] => [`a lost number in a paragraph: ${name}`,
      name === 'lost 3' ? lineRep(12, from, to) : lostEdit(from, to), 'amount']),
  ...Array.from({ length: 8 }, (_, at): [string, Edit, 'citation'] =>
    [`a citation: ${at + 1}`, rep('9055', String(9056 + at)), 'citation']),
  ['a sum: words only', lineRep(22, 'Five Lakh', 'Six Lakh'), 'amount'],
  ['a sum: capitals RS.', lineRep(23, 'RS. 5,00,000', 'RS. 6,00,000'), 'amount'],
  ['a sum: closed by /-', lineRep(24, '25,000/-', '26,000/-'), 'amount'],
  ['a sum: words beside digits', lineRep(21, 'Five Lakh', 'Six Lakh'), 'amount'],
  ['a sum: end of a to range before was', lineRep(29, '15,000', '16,000'), 'amount'],
  ['a date: a line that starts with a spaced dotted date', lineRep(33, '12. 03. 2030', '13. 03. 2030'), 'date'],
]

const PROMISED = ['citation', 'date', 'amount', 'namecode']

describe('the proof table through real .docx files', () => {
  it('has sixty-nine ordinary edits and forty-six real changes of the promised kinds', () => {
    expect(ORDINARY).toHaveLength(69)
    expect(CHANGES).toHaveLength(46)
    expect(new Set(CHANGES.map((one) => one[2]))).toEqual(new Set(PROMISED))
  })
  it('gives no finding for any of the sixty ordinary edits', async () => {
    const draft = await readBody(BASE)
    for (const [name, edit] of ORDINARY) {
      const edited = await readBody(edit(BASE))
      const findings = checkFinalWord(draft, edited).findings
      expect(findings, name).toEqual([])
    }
  })
  it('gives no finding when 290 date paragraphs each add crossed', async () => {
    const lines = Array.from({ length: 290 }, (_, at) =>
      `${at + 1}. The instalment was paid on ${String((at % 28) + 1).padStart(2, '0')}.03.2030.`)
    const draft = await readBody({ lines, table: [], tail: [] })
    const edited = await readBody({ lines: lines.map((line) => `${line} crossed`), table: [], tail: [] })
    expect(checkFinalWord(draft, edited).findings).toEqual([])
  })
  it('finds every one of the forty real changes', async () => {
    const draft = await readBody(BASE)
    for (const [name, edit, kind] of CHANGES) {
      const edited = await readBody(edit(BASE))
      const findings = checkFinalWord(draft, edited).findings
      expect(findings.length, name).toBeGreaterThan(0)
      expect(findings.every((one) => PROMISED.includes(one.kind)), name).toBe(true)
      expect(findings.some((one) => one.kind === kind), name).toBe(true)
      if (name.startsWith('a name code:') || name.startsWith('a lost number in a paragraph:')) expect(findings, name).toHaveLength(1)
    }
  })
})
