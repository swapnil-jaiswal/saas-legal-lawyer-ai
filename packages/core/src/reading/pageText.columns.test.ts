import { describe, expect, it } from 'vitest'
import { orderPageText } from './pageText'

const run = (str: string, x: number, y: number) => ({ str, x, y, width: str.length * 5, height: 11 })

describe('two columns set close, as a law report prints them', () => {
  // columns at 60..290 and 305..535: a gutter of 15 points, under 5 percent of the page
  const rows = [1, 2, 3, 4, 5, 6, 7].map((n) => [`left ${n} `.padEnd(46, 'a'), `right ${n} `.padEnd(46, 'b')] as const)
  const header = run('IN THE HIGH COURT', 260, 800)
  const items = [header, ...rows.flatMap(([l, r], i) => [run(l, 60, 760 - i * 14), run(r, 305, 760 - i * 14)])]

  it('reads the left column to its end before the right one', () => {
    expect(orderPageText(items)).toBe(['IN THE HIGH COURT', ...rows.map((r) => r[0]), ...rows.map((r) => r[1])].join('\n'))
  })

  it('keeps the short last line of a paragraph in its own column', () => {
    const short = [...items, run('Act.', 60, 640), run('c'.repeat(46), 305, 640)]
    const lines = orderPageText(short).split('\n')
    expect(lines.indexOf('Act.')).toBe(lines.indexOf(rows[6]?.[0] ?? '') + 1)
    expect(lines.at(-1)).toBe('c'.repeat(46))
  })

  it('still reads a list of dates line by line', () => {
    const list = [0, 1, 2, 3, 4, 5, 6].flatMap((i) => [run('03.04.2024', 60, 700 - i * 14), run('d'.repeat(70), 122, 700 - i * 14)])
    expect(orderPageText(list).split('\n')[0]).toBe(`03.04.2024 ${'d'.repeat(70)}`)
  })
})
