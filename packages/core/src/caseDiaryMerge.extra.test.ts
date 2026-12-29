// Piece S4A-2's own tests, beyond the planner's: the properties the contract promises hold for every pair of lists,
// the cap, damaged input, and the round trip through piece 1's reader once it is built.
import { describe, expect, it } from 'vitest'
import { MAX_DIARY_ENTRIES, readDiary } from './caseDiary'
import type { DiaryEntry } from './caseDiary'
import { mergeDiary } from './caseDiaryMerge'

const T1 = '2030-01-10T10:00:00.000Z'
const T2 = '2030-01-10T10:00:01.000Z'
const T3 = '2030-01-10T10:00:02.000Z'

const entry = (over: Partial<DiaryEntry> = {}): DiaryEntry => ({
  id: 'e1', hearingDate: '2026-04-02', orderNote: 'Adjourned.', nextDate: '2026-05-20', courtOrJudge: '', toDo: '',
  createdAt: T1, updatedAt: T1, removedAt: null, ...over,
})

const stamp = (offset: number): string => new Date(Date.parse(T1) + offset).toISOString()

// A fixed-seed generator, so a failure names the same pair of lists every time.
const nextRandom = (seed: number): (() => number) => {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const randomList = (random: () => number, ids: readonly string[]): DiaryEntry[] => {
  const pick = <T>(values: readonly T[]): T => values[Math.floor(random() * values.length)] as T
  return ids.map((id) => {
    const updatedAt = pick([T1, T2, T3, stamp(1)])
    const removed = random() < 0.3
    return entry({
      id, updatedAt, removedAt: removed ? updatedAt : null,
      orderNote: pick(['', 'Adjourned.', 'Part heard.', 'Arguments heard.']),
      hearingDate: pick([null, '2026-04-02', '2026-04-09']),
    })
  })
}

describe('the same two lists always give the same array', () => {
  it('merge(a, b) equals merge(b, a) on random lists with tombstones and equal stamps', () => {
    const random = nextRandom(20260402)
    const pool = ['r0', 'r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8', 'r9']
    for (let pair = 0; pair < 10; pair += 1) {
      const a = randomList(random, pool.filter(() => random() < 0.8))
      const b = randomList(random, pool.filter(() => random() < 0.8))
      const forward = mergeDiary(a, b)
      expect(mergeDiary(b, a)).toEqual(forward)
      expect(mergeDiary(a, b)).toEqual(forward)
      // One id, one row: a list that repeats an id settles it rather than showing it twice.
      const held = forward.map((row) => row.id)
      expect(new Set(held).size).toBe(held.length)
      expect([...held].sort()).toEqual(held)
    }
  })

  it('never drifts: merge(merge(a, b), c) equals merge(a, merge(b, c)) without removals', () => {
    const random = nextRandom(20261213)
    const pool = ['k0', 'k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7']
    for (let step = 0; step < 25; step += 1) {
      const lists = [0, 1, 2].map(() => randomList(random, pool.filter(() => random() < 0.85))
        .map((row) => ({ ...row, removedAt: null })))
      const [a = [], b = [], c = []] = lists
      expect(mergeDiary(mergeDiary(a, b), c)).toEqual(mergeDiary(a, mergeDiary(b, c)))
    }
  })

  it('takes the later stamp when two copies are one millisecond apart, and settles equal stamps', () => {
    const early = entry({ id: 'x1', orderNote: 'early', updatedAt: stamp(0) })
    const late = entry({ id: 'x1', orderNote: 'late', updatedAt: stamp(1) })
    expect(mergeDiary([early], [late])).toEqual([late])
    expect(mergeDiary([late], [early])).toEqual([late])

    const left = entry({ id: 'x2', orderNote: 'left', updatedAt: stamp(5) })
    const right = entry({ id: 'x2', orderNote: 'right', updatedAt: stamp(5) })
    const forward = mergeDiary([left], [right])
    expect(forward).toHaveLength(1)
    expect(mergeDiary([right], [left])).toEqual(forward)
    expect([left, right]).toContainEqual(forward[0])
  })

  it('keeps two entries with the same stamp and the same words under different ids', () => {
    const twins = [entry({ id: 'y1', updatedAt: T2 }), entry({ id: 'y2', updatedAt: T2 })]
    expect(mergeDiary(twins, [])).toEqual(twins)
    expect(mergeDiary([], twins)).toEqual(twins)
    expect(mergeDiary([twins[0] as DiaryEntry], [twins[1] as DiaryEntry])).toEqual(twins)
  })

  it('keeps a tombstone the other device never heard of, weeks later', () => {
    const away = entry({ id: 'z1', updatedAt: T1 })
    const goneWhileAway = entry({ id: 'z1', updatedAt: T3, removedAt: T3 })
    expect(mergeDiary([away], [goneWhileAway])).toEqual([goneWhileAway])
    expect(mergeDiary([goneWhileAway], [away])).toEqual([goneWhileAway])
    // And the same for an id only the far device holds at all.
    expect(mergeDiary([], [entry({ id: 'z2', removedAt: T2, updatedAt: T2 })])).toEqual([
      entry({ id: 'z2', removedAt: T2, updatedAt: T2 }),
    ])
  })
})

describe('the cap', () => {
  it('settles 500 entries a side with 250 ids in common and keeps the 200 newest stamps', () => {
    const shared = Array.from({ length: 250 }, (_, index) => entry({ id: `s${index}`, updatedAt: stamp(2000 + index) }))
    const local = [...Array.from({ length: 250 }, (_, index) => entry({ id: `u${index}`, updatedAt: stamp(index) })), ...shared]
    const remote = [...Array.from({ length: 250 }, (_, index) => entry({ id: `v${index}`, updatedAt: stamp(1000 + index) })), ...shared]
    const merged = mergeDiary(local, remote)
    expect(merged).toHaveLength(MAX_DIARY_ENTRIES)
    const expected = shared.slice(50).map((row) => row.id).sort()
    expect(merged.map((row) => row.id)).toEqual(expected)
    expect(mergeDiary(remote, local)).toEqual(merged)
  })

  it('keeps the newest tombstone when the list is over the cap', () => {
    const many = Array.from({ length: MAX_DIARY_ENTRIES }, (_, index) => entry({ id: `c${index}`, updatedAt: stamp(index) }))
    const newest = entry({ id: 'c-removed', updatedAt: stamp(9999), removedAt: stamp(9999) })
    const merged = mergeDiary([...many, newest], [])
    expect(merged).toHaveLength(MAX_DIARY_ENTRIES)
    expect(merged.map((row) => row.id)).toContain('c-removed')
    expect(merged.map((row) => row.id)).not.toContain('c0')
  })

  it('drops the same rows on both devices when every stamp is equal', () => {
    // The cap has no timestamp to cut on, so the same total order has to pick the same rows on both sides.
    const all = Array.from({ length: MAX_DIARY_ENTRIES + 5 }, (_, index) => entry({
      id: `w${index}`, updatedAt: T2, orderNote: index % 2 === 0 ? 'held' : 'gone',
      removedAt: index % 2 === 0 ? null : T2,
    }))
    const local = all.filter((_, index) => index % 2 === 0)
    const remote = all.filter((_, index) => index % 2 === 1)
    const forward = mergeDiary(local, remote)
    expect(forward).toHaveLength(MAX_DIARY_ENTRIES)
    expect(mergeDiary(remote, local)).toEqual(forward)
    expect(mergeDiary(all, all)).toEqual(forward)
  })
})

describe('a damaged list', () => {
  const junk = [null, undefined, 7, 'text', [], {}, { id: '' }, { id: 5 }, { id: 'j1' }]
  const damaged = junk as unknown as DiaryEntry[]

  it('never throws, never invents an id, and keeps the entries it can read', () => {
    expect(mergeDiary(damaged, [])).toEqual([{ id: 'j1' }])
    expect(mergeDiary([], damaged)).toEqual([{ id: 'j1' }])
    expect(mergeDiary(null as unknown as DiaryEntry[], damaged)).toEqual([{ id: 'j1' }])
    expect(mergeDiary(undefined as unknown as DiaryEntry[], undefined as unknown as DiaryEntry[])).toEqual([])
  })

  it('lets the readable copy beat a damaged stamp instead of keeping the unreadable one', () => {
    const broken = entry({ id: 'q1', updatedAt: 'not a stamp', orderNote: 'broken' })
    const good = entry({ id: 'q1', updatedAt: T1, orderNote: 'good' })
    expect(mergeDiary([broken], [good])).toEqual([good])
    expect(mergeDiary([good], [broken])).toEqual([good])
  })

  it('treats a stamp naming no real day as unreadable, so it never beats a readable one', () => {
    const broken = entry({ id: 'q3', updatedAt: '2030-02-30T10:00:00.000Z', orderNote: 'broken' })
    const good = entry({ id: 'q3', updatedAt: T1, orderNote: 'good' })
    expect(mergeDiary([broken], [good])).toEqual([good])
    expect(mergeDiary([good], [broken])).toEqual([good])
  })

  it('never shows a damaged removal as a live entry', () => {
    const broken = entry({ id: 'q2', removedAt: 5 as unknown as string, updatedAt: T1, orderNote: 'gone' })
    const live = entry({ id: 'q2', updatedAt: T1, orderNote: 'live' })
    expect(mergeDiary([broken], [live])).toEqual([broken])
    expect(mergeDiary([live], [broken])).toEqual([broken])
  })
})

describe('the merge leaves its inputs alone', () => {
  it('does not change either list and returns a new array', () => {
    const local = [entry({ id: 'm2' }), entry({ id: 'm1', updatedAt: T2 })]
    const remote = [entry({ id: 'm1', updatedAt: T3, orderNote: 'later' })]
    const before = JSON.stringify([local, remote])
    const merged = mergeDiary(local, remote)
    expect(JSON.stringify([local, remote])).toBe(before)
    expect(merged).not.toBe(local)
    expect(merged).not.toBe(remote)
  })
})

// The round trip through piece 1's reader: a future break fails here instead of being skipped.

describe('the round trip through piece 1', () => {
  it('gives back exactly what the merge settled, nothing dropped', () => {
    const local = [entry({ id: 't1' }), entry({ id: 't3', updatedAt: T2, courtOrJudge: 'Court room 4' })]
    const remote = [entry({ id: 't2', removedAt: T2, updatedAt: T2 }), entry({ id: 't3', updatedAt: T3, toDo: 'File reply' })]
    const merged = mergeDiary(local, remote)
    expect(readDiary(JSON.parse(JSON.stringify(merged)))).toEqual(merged)
  })
})
