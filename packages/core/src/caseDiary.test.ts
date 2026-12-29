// Piece S4A-1: the entries of one draft's case diary. Exact values, edge cases and hostile input. Every test here
// fails with 'not built yet' until caseDiary.ts is written.
import { beforeEach, describe, expect, it } from 'vitest'
import {
  DIARY_NOTE_MAX, DIARY_TEXT_MAX, LEGACY_ROW_ID, MAX_DIARY_ENTRIES, addEntry, changeEntry, diaryRows, lastRemoved,
  openEntries, readDiary, removeEntry, undoRemove,
} from './caseDiary'
import type { DiaryEntry, DiaryEntryInput } from './caseDiary'
import { CASE_DIARY_WORDS } from './caseDiaryMessages'
import { CASE_DIARY_WORDS_HI } from './caseDiaryMessagesHi'

const NOW = '2030-01-10T10:00:00.000Z'
const LATER = '2030-01-11T10:00:00.000Z'

const input = (over: Partial<DiaryEntryInput> = {}): DiaryEntryInput => ({
  hearingDate: '2026-04-02', orderNote: 'Matter adjourned to the next date.', nextDate: '2026-05-20',
  courtOrJudge: 'Court room 4', toDo: 'File the counter affidavit', ...over,
})

const stored = (over: Partial<DiaryEntry> = {}): DiaryEntry => ({
  id: 'e1', hearingDate: '2026-04-02', orderNote: 'Adjourned.', nextDate: '2026-05-20', courtOrJudge: '', toDo: '',
  createdAt: NOW, updatedAt: NOW, removedAt: null, ...over,
})

let counter = 0
const ids = (): string => {
  counter += 1
  return `new-${counter}`
}

describe('readDiary', () => {
  it('reads a value that is not a list as no entries at all', () => {
    for (const value of [undefined, null, 0, '', 'e1', true, {}, { length: 1 }, { 0: stored() }]) {
      expect(readDiary(value), String(value)).toEqual([])
    }
  })

  it('keeps a well formed entry exactly', () => {
    expect(readDiary([stored()])).toEqual([stored()])
  })

  it('drops an entry it cannot name, and keeps the ones it can', () => {
    const list = [null, 7, 'e1', [], { id: '' }, { id: '   ' }, { name: 'e2' }, stored({ id: 'e9' })]
    expect(readDiary(list).map((entry) => entry.id)).toEqual(['e9'])
  })

  it('reads a damaged date as no date and a damaged text as empty', () => {
    const [entry] = readDiary([{ id: 'e1', hearingDate: '2026-02-30', nextDate: 'tomorrow', orderNote: 9,
      courtOrJudge: null, toDo: {}, createdAt: NOW, updatedAt: NOW }])
    expect(entry).toEqual(stored({ id: 'e1', hearingDate: null, nextDate: null, orderNote: '' }))
  })

  it('drops an entry whose stamps cannot be read, because no merge could place it', () => {
    const list = [stored({ id: 'e1', updatedAt: '2030-02-30T10:00:00.000Z' }),
      stored({ id: 'e2', createdAt: 'yesterday', updatedAt: NOW }), stored({ id: 'e3' })]
    expect(readDiary(list).map((entry) => entry.id)).toEqual(['e3'])
  })

  it('keeps the first of two entries with one id, so one id never names two rows', () => {
    const list = [stored({ id: 'e1', orderNote: 'first' }), stored({ id: 'e1', orderNote: 'second' })]
    expect(readDiary(list).map((entry) => entry.orderNote)).toEqual(['first'])
  })

  it('reads a damaged removedAt as the entry own stamp, so a tombstone never comes back as a live hearing', () => {
    const [entry] = readDiary([stored({ removedAt: 'not a stamp', updatedAt: NOW })])
    expect(entry?.removedAt).toBe(NOW)
  })

  it('drops a key the contract does not name and never throws on hostile input', () => {
    const hostile = JSON.parse('{"__proto__":{"polluted":true},"id":"e1","constructor":"x","orderNote":"kept",'
      + '"createdAt":"2030-01-10T10:00:00.000Z","updatedAt":"2030-01-10T10:00:00.000Z"}')
    const [entry] = readDiary([hostile])
    expect(entry).toEqual(stored({ id: 'e1', hearingDate: null, orderNote: 'kept', nextDate: null }))
    expect(Object.keys(entry ?? {}).sort()).toEqual(['courtOrJudge', 'createdAt', 'hearingDate', 'id', 'nextDate',
      'orderNote', 'removedAt', 'toDo', 'updatedAt'])
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('keeps at most MAX_DIARY_ENTRIES and reads the same list back as a list', () => {
    const many = Array.from({ length: MAX_DIARY_ENTRIES + 5 }, (_, index) => stored({ id: `e${index}` }))
    expect(readDiary(many)).toHaveLength(MAX_DIARY_ENTRIES)
    expect(readDiary(readDiary(many))).toEqual(readDiary(many))
  })
})

describe('addEntry', () => {
  // Each case starts from the first id: the counter below is one shared list, and a case that spent 'new-1' would
  // otherwise hand the next case 'new-2'. Every case names the id it expects from the start of the run.
  beforeEach(() => {
    counter = 0
  })

  it('adds one entry with the caller stamp and id, trimmed and with the empty lines kept', () => {
    // The two empty lines are named here, so the expectation states them instead of leaning on input() defaults.
    const list = addEntry([], input({ orderNote: '  Adjourned to 20 May.  ', courtOrJudge: '', toDo: '' }), NOW, ids)
    expect(list).toEqual([stored({ id: 'new-1', orderNote: 'Adjourned to 20 May.' })])
  })

  it('keeps an empty list as one entry with no date at all', () => {
    const list = addEntry([], input({ hearingDate: null, nextDate: null, orderNote: '', courtOrJudge: '', toDo: '' }),
      NOW, ids)
    expect(list).toEqual([stored({ id: 'new-1', hearingDate: null, nextDate: null, orderNote: '', courtOrJudge: '',
      toDo: '' })])
  })

  it('stores a date that is not a real day as no date, and cuts a long text to its limit', () => {
    const [entry] = addEntry([], input({ hearingDate: '2026-02-30', nextDate: '2026-13-01',
      orderNote: 'x'.repeat(DIARY_NOTE_MAX + 40), courtOrJudge: 'c'.repeat(DIARY_TEXT_MAX + 5) }), NOW, ids)
    expect(entry?.hearingDate).toBeNull()
    expect(entry?.nextDate).toBeNull()
    expect(entry?.orderNote).toHaveLength(DIARY_NOTE_MAX)
    expect(entry?.courtOrJudge).toHaveLength(DIARY_TEXT_MAX)
  })

  it('never splits a character in half at the cut', () => {
    const family = '👩‍👩‍👧'
    const [entry] = addEntry([], input({ orderNote: family.repeat(DIARY_NOTE_MAX) }), NOW, ids)
    const kept = entry?.orderNote ?? ''
    // A lone half of a surrogate pair is not text: the cut lands on a whole character or not at all.
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(kept)).toBe(false)
    expect(kept.length).toBeLessThanOrEqual(DIARY_NOTE_MAX)
  })

  it('refuses to grow a full list instead of dropping a word', () => {
    const full = Array.from({ length: MAX_DIARY_ENTRIES }, (_, index) => stored({ id: `e${index}` }))
    expect(() => addEntry(full, input(), NOW, ids)).toThrow('diary is full')
  })
})

describe('changeEntry', () => {
  const base = [stored({ id: 'e1' }), stored({ id: 'e2', hearingDate: '2026-05-20' })]

  it('replaces only the fields the patch names and restamps updatedAt', () => {
    const list = changeEntry(base, 'e1', { toDo: 'Bring the vakalatnama' }, LATER)
    expect(list[0]).toEqual(stored({ toDo: 'Bring the vakalatnama', updatedAt: LATER }))
    expect(list[1]).toEqual(base[1])
  })

  it('keeps createdAt and leaves the array as it is when nothing changes', () => {
    expect(changeEntry(base, 'e1', {}, LATER)).toBe(base)
    expect(changeEntry(base, 'e1', { orderNote: 'Adjourned.' }, LATER)).toBe(base)
  })

  it('trims, cuts and date checks the same way addEntry does', () => {
    const [entry] = changeEntry(base, 'e1', { orderNote: '   done   ', hearingDate: '2026-04-31' }, LATER)
    expect(entry?.orderNote).toBe('done')
    expect(entry?.hearingDate).toBeNull()
  })

  it('refuses an id the list does not hold and a removed entry', () => {
    expect(() => changeEntry(base, 'e9', { toDo: 'x' }, LATER)).toThrow('unknown diary entry: e9')
    const removed = removeEntry(base, 'e1', LATER)
    expect(() => changeEntry(removed, 'e1', { toDo: 'x' }, LATER)).toThrow('diary entry is removed: e1')
  })
})

describe('removeEntry and undoRemove', () => {
  const base = [stored({ id: 'e1' }), stored({ id: 'e2' })]

  it('keeps the entry as a tombstone and hides it from the screen', () => {
    const list = removeEntry(base, 'e1', LATER)
    expect(list).toHaveLength(2)
    expect(list[0]).toEqual(stored({ id: 'e1', removedAt: LATER, updatedAt: LATER }))
    expect(openEntries(list).map((entry) => entry.id)).toEqual(['e2'])
  })

  it('removes once: a second removal changes nothing', () => {
    const once = removeEntry(base, 'e1', LATER)
    expect(removeEntry(once, 'e1', NOW)).toBe(once)
    expect(() => removeEntry(base, 'gone', LATER)).toThrow('unknown diary entry: gone')
  })

  it('names the last removal and brings it back, and only the last one', () => {
    const two = removeEntry(removeEntry(base, 'e1', NOW), 'e2', LATER)
    expect(lastRemoved(two)?.id).toBe('e2')
    const back = undoRemove(two, 'e2', LATER)
    expect(back.find((entry) => entry.id === 'e2')).toEqual(stored({ id: 'e2', updatedAt: LATER }))
    expect(back.find((entry) => entry.id === 'e1')?.removedAt).toBe(NOW)
    expect(lastRemoved(back)?.id).toBe('e1')
    expect(lastRemoved(base)).toBeNull()
  })

  it('leaves a live entry as it is when it is brought back twice', () => {
    const list = removeEntry(base, 'e1', LATER)
    const back = undoRemove(list, 'e1', LATER)
    expect(undoRemove(back, 'e1', NOW)).toBe(back)
    expect(() => undoRemove(base, 'gone', LATER)).toThrow('unknown diary entry: gone')
  })
})

describe('diaryRows', () => {
  it('shows the draft own next date and note first, without a stored entry behind it', () => {
    const rows = diaryRows([stored({ id: 'e1' })], { nextDate: '2026-05-20', orderNote: 'Adjourned.' })
    expect(rows.map((row) => row.id)).toEqual([LEGACY_ROW_ID, 'e1'])
    expect(rows[0]).toEqual({ id: LEGACY_ROW_ID, hearingDate: null, orderNote: 'Adjourned.', nextDate: '2026-05-20',
      courtOrJudge: '', toDo: '', legacy: true })
    expect(rows[1]?.legacy).toBe(false)
  })

  it('shows no legacy row when the draft holds neither a next date nor a note', () => {
    expect(diaryRows([], { nextDate: null, orderNote: '' })).toEqual([])
    expect(diaryRows([], { nextDate: null, orderNote: '   ' })).toEqual([])
    expect(diaryRows([], { nextDate: '2026-05-20', orderNote: '' }).map((row) => row.id)).toEqual([LEGACY_ROW_ID])
  })

  it('shows the newest hearing first, an entry with no date last, and never a tombstone', () => {
    const entries = [stored({ id: 'e1', hearingDate: '2026-04-02' }), stored({ id: 'e2', hearingDate: '2026-06-11' }),
      stored({ id: 'e3', hearingDate: null }), stored({ id: 'e4', hearingDate: '2026-01-05', removedAt: NOW })]
    expect(diaryRows(entries, { nextDate: null, orderNote: '' }).map((row) => row.id)).toEqual(['e2', 'e1', 'e3'])
  })

  it('settles one date of hearing by the later stamp and then by the id, whatever the stored order', () => {
    const a = stored({ id: 'e1', hearingDate: '2026-04-02', updatedAt: LATER })
    const b = stored({ id: 'e2', hearingDate: '2026-04-02', updatedAt: NOW })
    const c = stored({ id: 'e3', hearingDate: '2026-04-02', updatedAt: NOW })
    expect(diaryRows([a, b, c], { nextDate: null, orderNote: '' }).map((row) => row.id)).toEqual(['e1', 'e2', 'e3'])
    expect(diaryRows([c, b, a], { nextDate: null, orderNote: '' }).map((row) => row.id)).toEqual(['e1', 'e2', 'e3'])
  })

  it('reads a stamp naming no real day as no stamp at all when it orders the rows', () => {
    const real = stored({ id: 'e1', hearingDate: '2026-04-02', updatedAt: NOW })
    const odd = stored({ id: 'e2', hearingDate: '2026-04-02', updatedAt: '2030-02-30T10:00:00.000Z' })
    expect(diaryRows([odd, real], { nextDate: null, orderNote: '' }).map((row) => row.id)).toEqual(['e1', 'e2'])
    expect(diaryRows([real, odd], { nextDate: null, orderNote: '' }).map((row) => row.id)).toEqual(['e1', 'e2'])
  })
})

describe('the words of the screen', () => {
  it('holds every key in both languages, with no dash and no half translated line', () => {
    for (const [key, words] of Object.entries(CASE_DIARY_WORDS)) {
      expect(words.en.trim(), key).not.toBe('')
      expect(words.hi.trim(), key).not.toBe('')
      expect(CASE_DIARY_WORDS_HI[key as keyof typeof CASE_DIARY_WORDS_HI], key).toBe(words.hi)
      expect(words.en).not.toContain(' - ')
      expect(words.en).not.toMatch(/[\u2013\u2014]/)
      expect(words.en).not.toMatch(/\w, and\b/)
    }
  })
})
