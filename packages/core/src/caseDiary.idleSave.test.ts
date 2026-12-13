// A save that changes nothing, against a note kept from an older build. These cases were written by the
// break-the-code pass (piece Y4A) and are kept here under a plain name, with the two smaller fields they also cover.
//
// The rule they hold changeEntry to is the one in the head comment of caseDiary.ts: a change that changes nothing keeps
// the array as it is and stamps nothing, so an idle save never wins a merge against real text. A stored note longer
// than DIARY_NOTE_MAX is kept whole by readDiary on purpose ("a read never rewrites the words the advocate saved"), so
// a patch that names exactly the text already stored must not cut it.
import { describe, expect, it } from 'vitest'
import { DIARY_NOTE_MAX, DIARY_TEXT_MAX, changeEntry, readDiary } from './caseDiary'
import type { DiaryEntry } from './caseDiary'
import { mergeDiary } from './caseDiaryMerge'
import { mergeDrafts } from './drafts'

const at = (second: number): string => new Date(Date.UTC(2026, 0, 1, 10, 0, second)).toISOString()

const entry = (over: Partial<DiaryEntry> = {}): DiaryEntry => ({
  id: 'a',
  hearingDate: '2026-03-01',
  orderNote: 'order',
  nextDate: null,
  courtOrJudge: '',
  toDo: '',
  createdAt: at(0),
  updatedAt: at(0),
  removedAt: null,
  ...over,
})

describe('a hearing note kept from an older build', () => {
  // Input: a stored entry whose order note is 400 characters (a draft written before the 280 limit, or a backup
  // restored from one; readDiary keeps every word the advocate saved, it never cuts on read).
  // Expected: a named value that is the value already stored changes nothing: the note keeps its 400 characters and
  // no stamp moves, as the head comment promises.
  it('keeps its words and its stamp when a patch names them again', () => {
    const storedNote = 'k'.repeat(DIARY_NOTE_MAX + 120)
    const stored = readDiary([entry({ orderNote: storedNote })])
    expect(stored[0]?.orderNote).toHaveLength(DIARY_NOTE_MAX + 120)

    const after = changeEntry(stored, 'a', { orderNote: storedNote }, at(9))
    expect(after[0]?.orderNote).toHaveLength(DIARY_NOTE_MAX + 120)
    expect(after[0]?.updatedAt).toBe(at(0))
  })

  // Input: two devices. Device A wrote the real order note of one hearing at 10:00:05; device B only re-rendered its
  // box, so its copy of that same hearing names the older 400 character note and is stamped 10:00:09.
  // Expected: a copy that names exactly what it already held is not a later change, so A's words stand.
  it('does not let an idle re-render beat the real later words of another device', () => {
    const storedNote = 'k'.repeat(DIARY_NOTE_MAX + 120)
    const real = entry({ orderNote: 'the order as the advocate wrote it last', updatedAt: at(5) })
    const idleSource = entry({ orderNote: storedNote, updatedAt: at(0) })
    const idleAfterRender = changeEntry([idleSource], 'a', { orderNote: storedNote }, at(9))

    const merged = mergeDiary([real], idleAfterRender)
    expect(merged[0]?.orderNote).toBe('the order as the advocate wrote it last')
  })

  // The same rule for the two shorter lines: a stored line longer than DIARY_TEXT_MAX survives a patch that names it.
  it('keeps a longer court line and a longer to do line, and stamps nothing', () => {
    const court = 'c'.repeat(DIARY_TEXT_MAX + 40)
    const toDo = 'd'.repeat(DIARY_TEXT_MAX + 40)
    const stored = readDiary([entry({ courtOrJudge: court, toDo })])

    const after = changeEntry(stored, 'a', { courtOrJudge: court, toDo }, at(9))
    expect(after[0]?.courtOrJudge).toHaveLength(DIARY_TEXT_MAX + 40)
    expect(after[0]?.toDo).toHaveLength(DIARY_TEXT_MAX + 40)
    expect(after[0]?.updatedAt).toBe(at(0))
  })

  // A patch that really changes a word still cuts and still stamps: the rule above never freezes a stored value.
  it('still cuts and stamps a note the advocate really types', () => {
    const long = 'e'.repeat(DIARY_NOTE_MAX + 120)
    const stored = readDiary([entry()])

    const after = changeEntry(stored, 'a', { orderNote: long }, at(9))
    expect(after[0]?.orderNote).toHaveLength(DIARY_NOTE_MAX)
    expect(after[0]?.updatedAt).toBe(at(9))
  })
})

describe('three devices that each kept a hearing of their own', () => {
  // No other test joins three devices' diaries through mergeDrafts. The merge of the three must keep every hearing
  // whichever order the devices met in, make no conflict copy, and fill the next date from the latest hearing the
  // joined diary names (caseDiaryTracker.ts).
  const draft = (over: Partial<Record<'a' | 'b' | 'c', number>>, stamp: number, diary: DiaryEntry[]) => ({
    schemaVersion: 1,
    meta: {
      id: 'd1', title: 'Case', versions: { ...over }, revision: 1, createdAt: at(0), updatedAt: at(stamp),
      deleted: false, orderNote: '', nextDate: null as string | null, matterId: 'm1',
    },
    body: { sections: [], facts: 'text', diary },
  })
  const hearing = (id: string, day: string, next: string, stamp: number): DiaryEntry =>
    entry({ id, hearingDate: day, nextDate: next, orderNote: id, createdAt: at(stamp), updatedAt: at(stamp) })

  const first = draft({ a: 2 }, 1, [hearing('ea', '2026-02-01', '2026-03-01', 1)])
  const second = draft({ b: 1 }, 2, [hearing('eb', '2026-02-02', '2026-04-02', 2)])
  const third = draft({ c: 1 }, 3, [hearing('ec', '2026-02-03', '2026-05-03', 3)])
  let ids = 0
  const newId = (): string => `copy${(ids += 1)}`

  it('keeps all three hearings and the next date of the latest one, in either order of meeting', () => {
    const ab = mergeDrafts(first as never, second as never, at(9), newId)
    const abThenC = mergeDrafts(ab.record as never, third as never, at(9), newId)
    const bc = mergeDrafts(second as never, third as never, at(9), newId)
    const bcThenA = mergeDrafts(first as never, bc.record as never, at(9), newId)

    const idsOf = (result: { record: { body: { diary?: DiaryEntry[] } } | null }): string[] =>
      (result.record?.body.diary ?? []).map((row) => row.id).sort()

    expect(idsOf(abThenC)).toEqual(['ea', 'eb', 'ec'])
    expect(idsOf(bcThenA)).toEqual(['ea', 'eb', 'ec'])
    expect(abThenC.conflictCopy).toBeNull()
    expect(bcThenA.conflictCopy).toBeNull()
    expect(abThenC.record?.meta.nextDate).toBe('2026-05-03')
    expect(bcThenA.record?.meta.nextDate).toBe('2026-05-03')
  })
})
