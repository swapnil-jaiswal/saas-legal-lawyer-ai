import { describe, expect, it } from 'vitest'
import { groupLines } from './check'
import type { PdfTextItem } from './pdf'

// One run of text as pdfjs hands it back: the place it starts, its width and its size, in points.
const run = (str: string, x: number, y: number, width: number, size = 14): PdfTextItem => ({ str, x, y, width, height: size })

describe('groupLines', () => {
  it('joins runs that stand on one baseline, and puts a space where they are apart', () => {
    const lines = groupLines([
      run('Made-up', 126, 700, 60),
      // A word gap of 10 points at 14 point type: a real space between the two runs.
      run('order', 196, 700, 40),
      // No gap at all: 'order' ends exactly where 'with' starts, so the two runs are one word cut by the printer.
      run('with', 236, 700, 30),
      run('held', 266, 700, 28),
    ], 841.9)
    expect(lines).toHaveLength(1)
    expect(lines[0]?.text).toBe('Made-up orderwithheld')
    expect(lines[0]?.leftPt).toBe(126)
    expect(lines[0]?.rightPt).toBe(294)
  })

  it('keeps two baselines apart by more than two and a half points as two lines, top first', () => {
    const lines = groupLines([
      run('second line', 126, 660, 80),
      run('first line', 126, 700, 70),
    ], 841.9)
    expect(lines.map((line) => line.text)).toEqual(['first line', 'second line'])
    expect(lines[0]?.fromTopPt).toBeCloseTo(141.9, 1)
  })

  it('reads the middle of a line from its two edges, not from where it was drawn', () => {
    const [line] = groupLines([run('INDEX', 300, 700, 40)], 841.9)
    expect(line?.centrePt).toBe(320)
  })

  it('gives nothing for a page with no text', () => {
    expect(groupLines([], 841.9)).toEqual([])
  })

  it('takes the size of the tallest run on the line', () => {
    const [line] = groupLines([run('small', 126, 700, 30, 10), run('BIG', 160, 700, 40, 18)], 841.9)
    expect(line?.sizePt).toBe(18)
  })
})
