// Piece S4A-3, beyond the planner's test: the hard cases of the brief. Same rules, read from the outside only, so a
// change in tracker.ts or drafts.ts that moved the value would show up here too.
import { describe, expect, it } from 'vitest'
import type { DiaryEntry } from './caseDiary'
import { diaryNextDate, nextDatePatch } from './caseDiaryTracker'
import { trackerRows, weekView } from './tracker'
import { dueList } from './drafts'
import type { DraftMeta } from './types'

const T1 = '2030-01-10T10:00:00.000Z'
const T2 = '2030-01-10T10:00:01.000Z'
const T3 = '2030-01-10T10:00:02.000Z'

const entry = (over: Partial<DiaryEntry> = {}): DiaryEntry => ({
  id: 'e1', hearingDate: '2026-04-02', orderNote: 'Adjourned.', nextDate: '2026-05-20', courtOrJudge: '', toDo: '',
  createdAt: T1, updatedAt: T1, removedAt: null, ...over,
})

// The marker as any stored word, not only the two this build writes: these cases read a hand-edited backup's value.
type TestMeta = Omit<DraftMeta, 'nextDateFrom'> & { nextDateFrom?: string }

const meta = (over: Partial<TestMeta> = {}): TestMeta => ({
  id: 'm1', title: 'Invented bail plea', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
  orderNote: '', paperSize: 'A4', createdAt: T1, updatedAt: T1, versions: { d1: 1 }, revision: 1, deleted: false, ...over,
})

// A stored word the type does not name reaches the screens as a DraftMeta too: it is read from a file, not typed by this
// build. These are the only places the cases hand such a record to a screen.
const asDraft = (value: TestMeta): DraftMeta => value as unknown as DraftMeta

// A shuffle that always comes out the same way on every machine, so a failure can be looked at again.
const shuffled = <T,>(items: readonly T[], seed: number): T[] => {
  const out = [...items]
  let state = seed
  for (let i = out.length - 1; i > 0; i -= 1) {
    state = (state * 1103515245 + 12345) % 2147483648
    const j = state % (i + 1)
    const a = out[i] as T
    const b = out[j] as T
    out[i] = b
    out[j] = a
  }
  return out
}

const years = (from: number, to: number): string[] =>
  Array.from({ length: to - from + 1 }, (_, i) => String(from + i))

describe('the latest next date, whatever order the list was stored in', () => {
  const sameHearing = [entry({ id: 'e1', hearingDate: '2026-06-11', nextDate: '2026-07-30', updatedAt: T1 }),
    entry({ id: 'e2', hearingDate: '2026-06-11', nextDate: '2026-07-31', updatedAt: T2 })]

  it('settles two entries with one date of hearing by the later change, in every stored order', () => {
    for (let seed = 1; seed <= 8; seed += 1) expect(diaryNextDate(shuffled(sameHearing, seed))).toBe('2026-07-31')
  })

  it('settles equal stamps by the id ascending, by its letters and never by how the list was stored', () => {
    const pair = [entry({ id: 'e2', hearingDate: '2026-06-11', nextDate: '2026-08-01' }),
      entry({ id: 'e10', hearingDate: '2026-06-11', nextDate: '2026-08-02' })]
    // 'e10' is the smaller id as letters, so it is the answer, not the entry stored first.
    for (let seed = 1; seed <= 6; seed += 1) expect(diaryNextDate(shuffled(pair, seed))).toBe('2026-08-02')
    for (let seed = 1; seed <= 6; seed += 1) expect(diaryNextDate(shuffled([...pair].reverse(), seed))).toBe('2026-08-02')
  })

  it('prefers the entry with a hearing date, and reads the hearingless one when it is the only candidate', () => {
    expect(diaryNextDate([entry({ id: 'e1', hearingDate: '2026-04-02', nextDate: '2026-05-20' }),
      entry({ id: 'e2', hearingDate: null, nextDate: '2027-01-01' })])).toBe('2026-05-20')
    expect(diaryNextDate([entry({ id: 'e1', hearingDate: '2026-04-02', nextDate: null }),
      entry({ id: 'e2', hearingDate: null, nextDate: '2027-01-01' })])).toBe('2027-01-01')
    expect(diaryNextDate([entry({ id: 'e1', hearingDate: '2026-04-02', nextDate: null }),
      entry({ id: 'e2', hearingDate: null, nextDate: null })])).toBeNull()
  })

  it('gives one answer over 200 entries in any stored order', () => {
    const many = Array.from({ length: 200 }, (_, i) =>
      entry({
        id: `e${String(i).padStart(3, '0')}`,
        // The years repeat on purpose: 80 hearings, 200 entries, so most ties are real ties.
        hearingDate: `${2010 + (i % 80)}-01-01`,
        nextDate: `2099-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`,
        updatedAt: new Date(Date.UTC(2030, 0, 1) + i * 1000).toISOString(),
      }))
    // The latest hearing is 2089, and of its two entries i=159 changed last.
    const expected = '2099-06-20'
    for (let seed = 1; seed <= 5; seed += 1) expect(diaryNextDate(shuffled(many, seed))).toBe(expected)
    expect(diaryNextDate([...many].reverse())).toBe(expected)
    expect(diaryNextDate(many)).toBe(expected)
  })

  it('passes a date in the past, a date years ahead and today through as the advocate entered them', () => {
    expect(diaryNextDate([entry({ hearingDate: '1999-12-31', nextDate: '2000-01-15' })])).toBe('2000-01-15')
    expect(diaryNextDate([entry({ hearingDate: '2026-04-02', nextDate: '2035-12-31' })])).toBe('2035-12-31')
    expect(diaryNextDate([entry({ hearingDate: '2026-04-02', nextDate: '2026-05-01' })])).toBe('2026-05-01')
    // The same answer whatever "today" is: this module never reads a clock.
    expect(nextDatePatch(meta(), [entry({ nextDate: '2000-01-15' })])).toEqual({ nextDate: '2000-01-15', nextDateFrom: 'diary' })
  })
})

describe('who owns the value', () => {
  const entries = [entry({ hearingDate: '2026-06-11', nextDate: '2026-07-30' })]

  it('clears a value the diary owns when every entry is removed, and leaves the advocate own value alone', () => {
    const gone = [entry({ removedAt: T2, updatedAt: T2 }), entry({ id: 'e2', removedAt: T3, updatedAt: T3 })]
    expect(nextDatePatch(meta({ nextDate: '2026-07-30', nextDateFrom: 'diary' }), gone))
      .toEqual({ nextDate: null, nextDateFrom: 'diary' })
    expect(nextDatePatch(meta({ nextDate: '2026-08-01' }), gone)).toBeNull()
    expect(nextDatePatch(meta({ nextDate: '2026-08-01', nextDateFrom: 'advocate' }), gone)).toBeNull()
    expect(nextDatePatch(meta({ nextDate: null, nextDateFrom: 'advocate' }), gone)).toBeNull()
  })

  it('reads every other marker as the advocate own, so it writes nothing', () => {
    for (const marker of ['Diary', ' diary', 'diary ', 'DIARY', 'advocate', '']) {
      expect(nextDatePatch(meta({ nextDate: null, nextDateFrom: marker }), entries)).toBeNull()
      expect(nextDatePatch(meta({ nextDate: '2026-08-01', nextDateFrom: marker }), entries)).toBeNull()
    }
    // A marker of another kind is not the diary's word either.
    const strange = { nextDate: null, nextDateFrom: true } as unknown as TestMeta
    expect(nextDatePatch(strange, entries)).toBeNull()
  })

  it('fills an empty value a draft saved before the feature holds, and invents nothing into an empty diary', () => {
    expect(nextDatePatch(meta({ nextDate: null }), entries)).toEqual({ nextDate: '2026-07-30', nextDateFrom: 'diary' })
    expect(nextDatePatch(meta({ nextDate: null }), [])).toBeNull()
    expect(nextDatePatch(meta({ nextDate: null }), [entry({ nextDate: null })])).toBeNull()
    // A diary-owned empty value with an empty diary is already what the diary names: nothing to write.
    expect(nextDatePatch(meta({ nextDate: null, nextDateFrom: 'diary' }), [])).toBeNull()
  })
})

describe('what is never written', () => {
  const entries = [entry({ hearingDate: '2026-06-11', nextDate: '2026-07-30' })]

  it('writes the next date and the marker, and changes nothing in the meta it was given', () => {
    const draft = meta({ dueDate: '2026-06-20', orderNote: 'Matter adjourned.' })
    const before = JSON.stringify(draft)
    const patch = nextDatePatch(draft, entries)
    expect(Object.keys(patch ?? {}).sort()).toEqual(['nextDate', 'nextDateFrom'])
    expect(JSON.stringify(draft)).toBe(before)
    // A patch carries no due date, no order note and no limitation of any kind.
    expect(JSON.stringify(patch)).not.toMatch(/due|order|limit/i)
  })

  it('leaves the due date of the draft to the rule it always had when the diary holds the only date', () => {
    const dated = meta({ dueDate: '2026-08-15' })
    const patch = nextDatePatch(dated, entries)
    const filled = meta({ ...dated, nextDate: patch?.nextDate ?? dated.nextDate })
    // The row waits on the nearer of the two, exactly as before: the diary's day is earlier here.
    expect(trackerRows([asDraft(filled)], {}, '2026-05-01')[0]?.due).toBe('2026-07-30')
    // A due date earlier than the diary's stays the row's due, and the meta's due date is untouched.
    const early = meta({ dueDate: '2026-05-05' })
    const earlyPatch = nextDatePatch(early, entries)
    const earlyFilled = meta({ ...early, nextDate: earlyPatch?.nextDate ?? early.nextDate })
    expect(trackerRows([asDraft(earlyFilled)], {}, '2026-05-01')[0]?.due).toBe('2026-05-05')
    expect(early.dueDate).toBe('2026-05-05')
  })

  it('keeps one matter in one row and one due entry however many hearings the diary holds', () => {
    const many = [entry({ id: 'e1', hearingDate: '2026-04-02', nextDate: '2026-05-20' }),
      entry({ id: 'e2', hearingDate: '2026-06-11', nextDate: '2026-07-30' }),
      entry({ id: 'e3', hearingDate: '2025-03-01', nextDate: '2025-04-01' })]
    const filled = meta({ nextDate: diaryNextDate(many) })
    expect(trackerRows([asDraft(filled)], {}, '2026-05-01')).toHaveLength(1)
    expect(dueList([asDraft(filled)], '2026-05-01', 400).map((row) => row.id)).toEqual(['m1'])
    const week = weekView([asDraft(filled)], '2026-07-27')
    const placed = week.days.flatMap((day) => day.rows)
    expect(placed).toHaveLength(1)
    expect(week.overdue).toHaveLength(0)
  })
})

describe('damaged data is dropped, never thrown over', () => {
  it('reads a next date this build cannot use as no next date at all', () => {
    for (const bad of ['', ' 2026-05-20', '2030-02-30', '2026-13-01', 20260520, true, null, undefined]) {
      expect(diaryNextDate([entry({ nextDate: bad as unknown as string })])).toBeNull()
    }
    // A good entry beside a damaged one still answers, and the damaged one never outranks it.
    expect(diaryNextDate([entry({ id: 'e1', hearingDate: '2030-01-01', nextDate: '2031-01-01' }),
      entry({ id: 'e2', hearingDate: '2026-04-02', nextDate: 'nonsense' as unknown as string })])).toBe('2031-01-01')
  })

  it('ranks a hearing date this build cannot use as no hearing date', () => {
    expect(diaryNextDate([entry({ id: 'e1', hearingDate: '2026-02-30' as unknown as string, nextDate: '2026-03-01' }),
      entry({ id: 'e2', hearingDate: '2020-01-01', nextDate: '2020-02-01' })])).toBe('2020-02-01')
  })

  it('ranks an updated stamp naming no real day below a readable one', () => {
    const real = entry({ id: 'e1', hearingDate: '2026-06-11', nextDate: '2026-07-30', updatedAt: T1 })
    const odd = entry({ id: 'e2', hearingDate: '2026-06-11', nextDate: '2026-08-01',
      updatedAt: '2030-02-30T10:00:00.000Z' })
    expect(diaryNextDate([real, odd])).toBe('2026-07-30')
    expect(diaryNextDate([odd, real])).toBe('2026-07-30')
  })

  it('takes a damaged removal stamp as a removal, so a removed hearing never becomes the latest again', () => {
    expect(diaryNextDate([entry({ nextDate: '2026-05-20', removedAt: 'not a stamp' as unknown as string })])).toBeNull()
  })

  it('skips junk in the list and answers null for a list this build cannot read', () => {
    const junk = [null, undefined, 7, 'x', {}, entry({ nextDate: '2026-05-20' })] as unknown as DiaryEntry[]
    expect(diaryNextDate(junk)).toBe('2026-05-20')
    for (const bad of [null, undefined, 'x', 7, {}]) {
      expect(diaryNextDate(bad as unknown as DiaryEntry[])).toBeNull()
      // A caller that hands over a damaged list gets no patch and no throw.
      expect(nextDatePatch(meta(), bad as unknown as DiaryEntry[])).toBeNull()
    }
    expect(nextDatePatch(null as unknown as TestMeta, [entry()])).toBeNull()
  })

  it('gives the same answer twice for the same list, so a save of an idle draft writes nothing', () => {
    const list = [entry({ id: 'e1', hearingDate: '2026-06-11', nextDate: '2026-07-30' })]
    const first = nextDatePatch(meta(), list)
    expect(first).toEqual({ nextDate: '2026-07-30', nextDateFrom: 'diary' })
    // The value the patch names is the value it keeps, so a second run asks for no write.
    expect(nextDatePatch(meta({ nextDate: '2026-07-30', nextDateFrom: 'diary' }), list)).toBeNull()
  })

  it('answers the same over the years a hearing can carry', () => {
    for (const year of years(1990, 2040)) {
      expect(diaryNextDate([entry({ hearingDate: `${year}-01-01`, nextDate: `${year}-02-01` })])).toBe(`${year}-02-01`)
    }
  })
})
