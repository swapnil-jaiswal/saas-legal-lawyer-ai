// Piece S4A-1, my own tests: the hard cases the brief names beyond the planner's file. Every value here is invented.
import { describe, expect, it } from 'vitest'
import {
  DIARY_NOTE_MAX, DIARY_TEXT_MAX, LEGACY_ROW_ID, MAX_DIARY_ENTRIES, addEntry, changeEntry, diaryRows, lastRemoved,
  openEntries, readDiary, removeEntry, undoRemove,
} from './caseDiary'
import type { DiaryEntry, DiaryEntryInput } from './caseDiary'

const NOW = '2030-01-10T10:00:00.000Z'
const LATER = '2030-01-11T10:00:00.000Z'

const input = (over: Partial<DiaryEntryInput> = {}): DiaryEntryInput => ({
  hearingDate: '2026-04-02', orderNote: 'Adjourned.', nextDate: '2026-05-20',
  courtOrJudge: '', toDo: '', ...over,
})

const stored = (over: Partial<DiaryEntry> = {}): DiaryEntry => ({
  id: 'e1', hearingDate: '2026-04-02', orderNote: 'Adjourned.', nextDate: '2026-05-20', courtOrJudge: '', toDo: '',
  createdAt: NOW, updatedAt: NOW, removedAt: null, ...over,
})

const nextId = (): string => 'made-up-id'

describe('an id is plain data', () => {
  it('keeps __proto__, constructor and prototype as the ids they are', () => {
    const ids = ['__proto__', 'constructor', 'prototype']
    const list = readDiary(ids.map((id) => stored({ id })))
    expect(list.map((entry) => entry.id)).toEqual(ids)
    for (const id of ids) {
      const changed = changeEntry(list, id, { toDo: 'Bring the file' }, LATER)
      expect(changed.find((entry) => entry.id === id)?.toDo).toBe('Bring the file')
      expect(removeEntry(changed, id, LATER).find((entry) => entry.id === id)?.removedAt).toBe(LATER)
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(Object.getPrototypeOf({})).toBe(Object.prototype)
  })

  it('drops an id that is a number or an object, and keeps a very long one', () => {
    const long = 'i'.repeat(10000)
    const list = readDiary([stored({ id: 7 as unknown as string }), stored({ id: { name: 'e2' } as unknown as string }),
      stored({ id: long })])
    expect(list.map((entry) => entry.id)).toEqual([long])
  })
})

describe('only a real day is a date', () => {
  const notDays = ['2026-02-30', '2026-13-01', '2026-00-10', '2026-01-32', '2026-02-29', '2026-4-2', ' 2026-04-02',
    '2026-04-02T00:00:00.000Z', '', 'tomorrow', '0000-02-30']
  const realDays = ['2026-04-02', '2024-02-29', '2026-01-31', '0050-03-01', '0000-01-01']

  it('reads a day that does not exist as no date', () => {
    const list = readDiary(notDays.map((hearingDate, index) => stored({ id: `bad-${index}`, hearingDate })))
    expect(list.map((entry) => entry.hearingDate)).toEqual(notDays.map(() => null))
  })

  it('keeps a day that exists, the year 0050 and the year 0000 among them', () => {
    const list = readDiary(realDays.map((hearingDate, index) => stored({ id: `good-${index}`, hearingDate })))
    expect(list.map((entry) => entry.hearingDate)).toEqual(realDays)
  })

  it('writes the same rule through addEntry and changeEntry', () => {
    expect(addEntry([], input({ hearingDate: '2026-02-30', nextDate: '0050-13-01' }), NOW, nextId)[0])
      .toEqual(stored({ id: 'made-up-id', hearingDate: null, nextDate: null }))
    expect(changeEntry([stored()], 'e1', { hearingDate: '2026-02-30', nextDate: '0050-03-01' }, LATER)[0])
      .toEqual(stored({ hearingDate: null, nextDate: '0050-03-01', updatedAt: LATER }))
  })
})

describe('text is cut, never refused', () => {
  it('keeps the whole stored text of an old entry, however long', () => {
    const note = 'a'.repeat(10000)
    expect(readDiary([stored({ orderNote: note })])[0]?.orderNote).toHaveLength(10000)
  })

  it('keeps 280 characters and cuts 281 to 280', () => {
    expect(addEntry([], input({ orderNote: 'b'.repeat(DIARY_NOTE_MAX) }), NOW, nextId)[0]?.orderNote)
      .toHaveLength(DIARY_NOTE_MAX)
    expect(addEntry([], input({ orderNote: 'b'.repeat(DIARY_NOTE_MAX + 1) }), NOW, nextId)[0]?.orderNote)
      .toHaveLength(DIARY_NOTE_MAX)
  })

  it('cuts a paste of ten thousand characters in the order note and both short lines', () => {
    const [entry] = addEntry([], input({ orderNote: 'c'.repeat(10000), courtOrJudge: 'd'.repeat(10000),
      toDo: 'e'.repeat(10000) }), NOW, nextId)
    expect(entry?.orderNote).toHaveLength(DIARY_NOTE_MAX)
    expect(entry?.courtOrJudge).toHaveLength(DIARY_TEXT_MAX)
    expect(entry?.toDo).toHaveLength(DIARY_TEXT_MAX)
  })

  it('reads a note of spaces as empty text, and writes one as empty text', () => {
    expect(addEntry([], input({ orderNote: '   ', courtOrJudge: '\t\n' }), NOW, nextId)[0])
      .toEqual(stored({ id: 'made-up-id', orderNote: '', courtOrJudge: '' }))
    expect(diaryRows([], { nextDate: null, orderNote: '   ' })).toEqual([])
  })

  it('leaves a surrogate pair out of the cut rather than storing half of it', () => {
    const pair = '👩'
    const straddling = 'a'.repeat(DIARY_NOTE_MAX - 1) + pair + 'b'
    const kept = addEntry([], input({ orderNote: straddling }), NOW, nextId)[0]?.orderNote ?? ''
    expect(kept).toBe('a'.repeat(DIARY_NOTE_MAX - 1))
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(kept)).toBe(false)
    expect(/[\uDC00-\uDFFF]/.test(kept)).toBe(false)
    const fitting = 'a'.repeat(DIARY_NOTE_MAX - 2) + pair
    expect(addEntry([], input({ orderNote: fitting }), NOW, nextId)[0]?.orderNote).toBe(fitting)
  })
})

describe('one step of undo is one answer', () => {
  const base = [stored({ id: 'e1' }), stored({ id: 'e2' }), stored({ id: 'e3' })]

  it('settles two removals in one millisecond by the id, whatever the stored order', () => {
    const once = removeEntry(removeEntry(base, 'e1', NOW), 'e2', NOW)
    const other = removeEntry(removeEntry([base[2] ?? stored(), base[1] ?? stored(), base[0] ?? stored()], 'e2', NOW),
      'e1', NOW)
    expect(lastRemoved(once)?.id).toBe('e1')
    expect(lastRemoved(once)?.id).toBe(lastRemoved(once)?.id)
    expect(lastRemoved(other)?.id).toBe(lastRemoved(once)?.id)
    expect(lastRemoved(readDiary(once))?.id).toBe('e1')
  })

  it('brings back the last removal only', () => {
    const two = removeEntry(removeEntry(base, 'e1', NOW), 'e3', LATER)
    expect(lastRemoved(two)?.id).toBe('e3')
    expect(lastRemoved(undoRemove(two, 'e3', LATER))?.id).toBe('e1')
    expect(lastRemoved(undoRemove(undoRemove(two, 'e3', LATER), 'e1', LATER))).toBeNull()
  })
})

describe('the rows are a total order', () => {
  it('settles more than 200 entries of one date and one stamp by the id, every time', () => {
    const many = Array.from({ length: MAX_DIARY_ENTRIES + 5 }, (_, index) =>
      stored({ id: `e${String(index).padStart(3, '0')}`, hearingDate: null, updatedAt: NOW }))
    const rows = diaryRows(many, { nextDate: null, orderNote: '' }).map((row) => row.id)
    const reversed = diaryRows([...many].reverse(), { nextDate: null, orderNote: '' }).map((row) => row.id)
    expect(rows).toHaveLength(MAX_DIARY_ENTRIES + 5)
    expect(reversed).toEqual(rows)
    expect(rows).toEqual([...rows].sort())
    expect(new Set(rows).size).toBe(rows.length)
  })

  it('leaves the caller array and its order untouched', () => {
    const list = [stored({ id: 'e2', hearingDate: '2026-04-02' }), stored({ id: 'e1', hearingDate: '2026-06-11' })]
    const before = [...list]
    diaryRows(list, { nextDate: null, orderNote: '' })
    expect(list).toEqual(before)
    const read = [stored({ id: 'e2' }), stored({ id: 'e1' })]
    const readBefore = [...read]
    openEntries(read)
    expect(read).toEqual(readBefore)
  })

  it('shows the legacy row first and keeps its own words as the meta holds them', () => {
    const rows = diaryRows([stored({ id: 'e1' })], { nextDate: '2026-05-20', orderNote: ' Adjourned. ' })
    expect(rows[0]).toEqual({ id: LEGACY_ROW_ID, hearingDate: null, orderNote: ' Adjourned. ', nextDate: '2026-05-20',
      courtOrJudge: '', toDo: '', legacy: true })
    expect(rows.map((row) => row.id)).toEqual([LEGACY_ROW_ID, 'e1'])
  })
})

describe('an id the list does not hold', () => {
  const base = [stored({ id: 'e1' })]

  it('is refused by every change, and reads as nothing to undo', () => {
    for (const id of ['e9', '', '   ', '__proto__', 'legacy']) {
      expect(() => changeEntry(base, id, { toDo: 'x' }, LATER), id).toThrow(`unknown diary entry: ${id}`)
      expect(() => removeEntry(base, id, LATER), id).toThrow(`unknown diary entry: ${id}`)
      expect(() => undoRemove(base, id, LATER), id).toThrow(`unknown diary entry: ${id}`)
    }
    expect(lastRemoved([])).toBeNull()
    expect(openEntries([])).toEqual([])
    expect(diaryRows([], { nextDate: null, orderNote: '' })).toEqual([])
  })

  it('is not invented by a patch that changes nothing', () => {
    expect(changeEntry(base, 'e1', { orderNote: ' Adjourned. ' }, LATER)).toBe(base)
    expect(changeEntry(base, 'e1', { hearingDate: '2026-04-02', nextDate: '2026-05-20' }, LATER)).toBe(base)
  })
})

describe('the stored list', () => {
  it('keeps the first 200 entries in stored order, and drops a tombstones row from the screen', () => {
    const many = Array.from({ length: MAX_DIARY_ENTRIES + 3 }, (_, index) => stored({ id: `e${index}` }))
    expect(readDiary(many).map((entry) => entry.id))
      .toEqual(Array.from({ length: MAX_DIARY_ENTRIES }, (_, index) => `e${index}`))
    const list = readDiary(removeEntry(many.slice(0, 2), 'e0', LATER))
    expect(list.map((entry) => entry.removedAt)).toEqual([LATER, null])
    expect(openEntries(list).map((entry) => entry.id)).toEqual(['e1'])
  })

  it('fills the list to its limit and refuses to grow it further', () => {
    const atLimit = Array.from({ length: MAX_DIARY_ENTRIES - 1 }, (_, index) => stored({ id: `e${index}` }))
    const full = addEntry(atLimit, input(), NOW, nextId)
    expect(full).toHaveLength(MAX_DIARY_ENTRIES)
    expect(() => addEntry(full, input(), NOW, nextId)).toThrow('diary is full')
    expect(atLimit).toHaveLength(MAX_DIARY_ENTRIES - 1)
  })

  it('drops a list that is not a list at all, and keeps what it can read', () => {
    for (const value of [undefined, null, 0, '', 'e1', true, {}, { length: 1 }, { 0: stored() }, new Map()]) {
      expect(readDiary(value), String(value)).toEqual([])
    }
    const damaged = [stored({ id: 'e1', createdAt: 'yesterday' }), stored({ id: 'e2', updatedAt: '2030-02-30T10:00:00.000Z' }),
      stored({ id: 'e3' }), stored({ id: 'e3', orderNote: 'second' })]
    expect(readDiary(damaged).map((entry) => entry.id)).toEqual(['e3'])
    expect(openEntries(readDiary(damaged)).map((entry) => entry.orderNote)).toEqual(['Adjourned.'])
  })
})
