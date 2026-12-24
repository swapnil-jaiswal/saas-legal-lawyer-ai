// Word writes "12th" with the "th" raised. It belongs to its number, never to a line of its own above the sentence.
// Invented words only.
import { describe, expect, it } from 'vitest'
import { orderPageText } from './pageText'

const run = (str: string, x: number, y: number, height: number, width: number) => ({ str, x, y, height, width })

describe('a raised ordinal ending', () => {
  it.each(['st', 'nd', 'rd', 'th'])('stays after its number (%s)', (ending) => {
    const text = orderPageText([
      run('Signed on the 12', 50, 700, 12, 96), run(ending, 146, 704.5, 7.8, 8),
      run(' day of March.', 154, 700, 12, 84), run('The seller was present.', 50, 686, 12, 140)])
    expect(text).toBe(`Signed on the 12${ending} day of March.\nThe seller was present.`)
  })

  it('stays after a number that ends the line', () => {
    expect(orderPageText([run('heard on the 3', 50, 700, 12, 84), run('rd', 134, 704.5, 7.8, 8),
      run('of May next.', 50, 686, 12, 72)])).toBe('heard on the 3rd\nof May next.')
  })
})
