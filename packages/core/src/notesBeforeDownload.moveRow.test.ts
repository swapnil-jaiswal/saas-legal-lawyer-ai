import { describe, expect, it } from 'vitest'
import type { ChronologyEntry } from './matter'
import { moveRowToItsPlace, readWrittenDate } from './notesBeforeDownload'

const row = (id: string, dateText: string, date: string | null = null): ChronologyEntry =>
  ({ id, date, dateText, event: 'A made-up event.', factIds: [], annexureId: null, quote: null, status: 'confirmed' })
const ids = (rows: readonly ChronologyEntry[]): string => rows.map((entry) => entry.id).join('')

describe('moveRowToItsPlace', () => {
  it('puts the one row before the first later date, after a row of the same day', () => {
    const rows = [row('a', '1 May 2020'), row('b', '२ जून २०२१'), row('c', '3 July 2022'), row('d', '02.06.2021')]
    expect(ids(moveRowToItsPlace(rows, 'd'))).toBe('abdc')
  })

  it('leaves rows without a readable date where they are', () => {
    const rows = [row('a', 'on or about March 2019'), row('b', '1 May 2020'), row('c', '31.02.2020'),
      row('d', '1 January 2019')]
    expect(ids(moveRowToItsPlace(rows, 'd'))).toBe('adbc')
    expect(moveRowToItsPlace(rows, 'a')).toBe(rows)
    expect(moveRowToItsPlace(rows, 'c')).toBe(rows)
  })

  it('reads a date written with अप्रेल and puts the row in its place', () => {
    expect(readWrittenDate('१५ अप्रेल २०२१')).toBe('2021-04-15')
    expect(readWrittenDate('15 अप्रेल 2021')).toBe('2021-04-15')
    const rows = [row('a', '1 May 2020'), row('b', '1 July 2021'), row('c', '15 अप्रेल 2021')]
    expect(ids(moveRowToItsPlace(rows, 'c'))).toBe('acb')
  })

  it('hands back the same list for a row in place or gone', () => {
    const rows = [row('a', '1 May 2020'), row('b', '1 May 2021')]
    expect(moveRowToItsPlace(rows, 'b')).toBe(rows)
    expect(moveRowToItsPlace(rows, 'x')).toBe(rows)
  })

  it('never moves a second row, and the moved row is no longer below a later date', () => {
    let seed = 7
    const next = (n: number): number => { seed = (seed * 48271) % 2147483647; return seed % n }
    for (let run = 0; run < 2000; run += 1) {
      const rows = Array.from({ length: 1 + next(8) }, (_, at) => {
        const iso = next(5) === 0 ? null : `202${String(next(4))}-0${String(1 + next(3))}-01`
        return row(String(at), '', iso)
      })
      const picked = rows[next(rows.length)]!
      const moved = moveRowToItsPlace(rows, picked.id)
      expect(moved.filter((entry) => entry !== picked)).toEqual(rows.filter((entry) => entry !== picked))
      const above = moved.slice(0, moved.indexOf(picked))
      if (picked.date !== null) expect(above.every((entry) => (entry.date ?? '') <= picked.date!)).toBe(true)
    }
  })
})
