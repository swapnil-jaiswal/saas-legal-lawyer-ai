// Every everyday way to write a telephone number in India warns before the text is sent, and ordinary figures of a
// case do not. The numbers are invented and built from pieces.
import { describe, expect, it } from 'vitest'
import { previewMask } from './masking'

const warn = (text: string): readonly string[] => previewMask(text, { entries: [] } as never).warnings
const sentence = (number: string): string => `The petitioner can be reached on ${number} in the evening.`
const SPACES = [' ', '\u00a0', '\u202f', '\u2009', '-', '\u2010', '\u2011', '\u2013', '\u2014', '\u2212', '.', ' - ']

describe('a mobile number', () => {
  const digits = ['98', '765', '43210'].join('')
  const cuts = [[5], [3, 6], [4, 7], [2, 4, 6, 8]]
  const heads = ['', '0', '+91', '+91 ', '+91-', '91 ', '0091 ', '+91 (0) ', '(+91) ']
  const forms = [digits, ...cuts.flatMap((cut) => SPACES.filter((gap) => cut.length < 4 || gap.length === 1 && gap !== '.')
    .map((gap) => [0, ...cut].map((from, at) => digits.slice(from, cut[at])).join(gap)))]
  it.each(heads)('warns behind %j in every grouping', (head) => {
    expect(forms.filter((form) => warn(sentence(head + form)).length === 0).map((form) => head + form)).toEqual([])
  })
})

describe('a landline number', () => {
  const codes = [['11', 8], ['522', 7], ['120', 7], ['5542', 6]] as const
  const body = '23456789'
  it.each(codes)('warns with the area code %s', (code, length) => {
    const run = body.slice(0, length)
    const numbers = [run, ...[' ', '-', '\u00a0', '\u2013'].map((gap) => run.slice(0, length - 4 < 3 ? 3 : length - 4) + gap + run.slice(length - 4 < 3 ? 3 : length - 4))]
    const heads = [`0${code}-`, `0${code} `, `(0${code}) `, `0${code}\u2013`, `0${code}\u00a0`, `0${code}.`, `0${code} - `,
      `+91-${code}-`, `+91 ${code} `, `+91 (${code}) `, `0091 ${code} `, `+91-0${code}-`]
    const silent = heads.flatMap((head) => numbers.map((number) => head + number)).filter((form) => warn(sentence(form)).length === 0)
    expect(silent).toEqual([])
    expect(warn(sentence(`(0${code})${run}`))).not.toEqual([])
    expect(warn(sentence(`0${code}${run}`))).not.toEqual([])
  })
})

describe('ordinary figures', () => {
  it.each(['12.10.2024', '01-02-2025 and 03-04-2025', 'Rs. 1,00,00,000/-', 'Rs. 98,76,54,321', 'Sections 302, 307, 323 and 34 IPC',
    'W.P.(C) 7654/2024', 'CS(OS) 987/2023', 'FIR No. 0612/2023 u/s 420/406', '2023-24 and 2024-25', 'CNR DLCT010123452024',
    'Diary No. 678901/2024', 'Account 12345678901234', '8123 of 2024', 'Khasra No. 0123/4, area 0.0250 hectare', 'pages 101-110',
    'AIR 1978 SC 597', '(2014) 8 SCC 273', 'PIN 226001', 'Plot No. 045 measuring 1200 square feet', '10.30 a.m. on 05.06.2024'])('%s gives no warning', (text) => {
    expect(warn(`It is stated that ${text} is on the record.`)).toEqual([])
  })
})
