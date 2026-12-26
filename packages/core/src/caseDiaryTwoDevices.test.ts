// Piece S4A-FIN: two devices, one diary. Each device adds a hearing while it is away from the other, and after the join
// both hearings are in the draft: in a draft closed on both sides (the sync merge, drafts.ts) and in the draft open in
// the workspace (the take up, caseDiaryMerge.ts). Also the one date an advocate cleared by hand, which the diary must
// never hand back. Made-up words only.
import { describe, expect, it } from 'vitest'
import { addEntry, changeEntry, openEntries, readDiary, removeEntry, undoRemove } from './caseDiary'
import type { DiaryEntry } from './caseDiary'
import { mergeDiary } from './caseDiaryMerge'
import { nextDatePatch } from './caseDiaryTracker'
import { mergeDrafts } from './drafts'
import type { DraftMeta, DraftRecord, IsoDateTime } from './types'

const NOW = '2031-03-01T10:00:00.000Z'
const A = '2031-03-01T10:00:01.000Z'
const B = '2031-03-01T10:00:02.000Z'

const record = (over: Partial<DraftMeta> = {}, body: Record<string, unknown> = {}): DraftRecord => ({
  schemaVersion: 1,
  meta: { id: 'm1', title: 'Invented bail plea', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
    orderNote: '', paperSize: 'A4', createdAt: NOW, updatedAt: NOW, versions: { d1: 1 }, revision: 1, deleted: false,
    ...over },
  body: { kind: 'matter', version: 2, bareFacts: 'Invented facts of an invented matter.', ...body },
})

const entry = (over: Partial<DiaryEntry> = {}): DiaryEntry => ({
  id: 'e1', hearingDate: '2026-04-02', orderNote: '', nextDate: null, courtOrJudge: '', toDo: '',
  createdAt: A, updatedAt: A, removedAt: null, ...over,
})

// Device 1 heard the matter on 2 April and names 20 May next; device 2 was at the 11 June hearing and names 30 July.
const onDeviceOne = record({ versions: { d1: 1 }, revision: 1, updatedAt: A },
  { diary: [entry({ id: 'e1', hearingDate: '2026-04-02', nextDate: '2026-05-20' })] })
const onDeviceTwo = record({ versions: { d2: 1 }, revision: 1, updatedAt: B },
  { diary: [entry({ id: 'e2', hearingDate: '2026-06-11', nextDate: '2026-07-30' })] })

const ids = (value: unknown): string[] => readDiary(value).map((one) => one.id)

describe('a draft closed on both devices', () => {
  it('keeps both hearings after the sync, and makes no conflict copy of the draft', () => {
    const merged = mergeDrafts(onDeviceOne, onDeviceTwo, NOW, () => 'copy-1')
    expect(merged.conflictCopy).toBeNull()
    expect(merged.record).not.toBeNull()
    expect(ids(merged.record?.body.diary)).toEqual(['e1', 'e2'])
  })

  it('gives the same diary whichever side is named first', () => {
    const left = mergeDrafts(onDeviceOne, onDeviceTwo, NOW, () => 'copy-1').record
    const right = mergeDrafts(onDeviceTwo, onDeviceOne, NOW, () => 'copy-1').record
    expect(ids(right?.body.diary)).toEqual(ids(left?.body.diary))
    expect(right?.body).toEqual(left?.body)
    expect(right?.meta.nextDate).toBe(left?.meta.nextDate)
  })

  it('fills the next date from the joined diary, which is the later hearing it names', () => {
    const merged = mergeDrafts(onDeviceOne, onDeviceTwo, NOW, () => 'copy-1').record
    expect(merged?.meta.nextDate).toBe('2026-07-30')
    expect(merged?.meta.nextDateFrom).toBe('diary')
  })

  it('keeps one entry per id when the same hearing was written on both sides', () => {
    const same = record({ versions: { d2: 1 }, revision: 1, updatedAt: B },
      { diary: [entry({ id: 'e1', hearingDate: '2026-04-02', nextDate: '2026-05-20', orderNote: 'Adjourned.', updatedAt: B })] })
    const merged = mergeDrafts(record({ updatedAt: A },
      { diary: [entry({ id: 'e1', updatedAt: A })] }), same, NOW, () => 'copy-1').record
    const rows = readDiary(merged?.body.diary)
    expect(rows.map((one) => one.id)).toEqual(['e1'])
    // The later change wins, as caseDiaryMerge.ts says: the note written on the second device is the one kept.
    expect(rows[0]?.orderNote).toBe('Adjourned.')
  })

  it('does not join two drafts that differ in anything but the diary', () => {
    const changed = record({ versions: { d2: 1 }, revision: 1, updatedAt: B, title: 'Another invented title' },
      { diary: [entry({ id: 'e2' })] })
    const merged = mergeDrafts(onDeviceOne, changed, NOW, () => 'copy-1')
    // A different title is a different edit: it keeps the copy rule every other field already had. The later side wins
    // the draft as it is, and the other side's hearing survives in the copy.
    expect(merged.conflictCopy).not.toBeNull()
    expect(ids(merged.record?.body.diary)).toEqual(['e2'])
    expect(ids(merged.conflictCopy?.body.diary)).toEqual(['e1'])
  })
})

describe('the draft open in the workspace', () => {
  it('keeps both hearings when the body another device wrote is taken up', () => {
    // What the workspace does: it holds the entries typed here, takes up the stored body, then joins the two lists.
    const held = readDiary(onDeviceOne.body.diary)
    const adopted = readDiary(onDeviceTwo.body.diary)
    const joined = mergeDiary(adopted, held)
    expect(ids(joined)).toEqual(['e1', 'e2'])
    // And the save that follows names the next date of the later hearing.
    expect(nextDatePatch({ nextDate: null }, joined)).toEqual({ nextDate: '2026-07-30', nextDateFrom: 'diary' })
  })
})

describe('a next date the advocate cleared by hand', () => {
  it('is never filled again from the diary, at a save or at a sync', () => {
    const cleared: DraftMeta = { ...onDeviceOne.meta, nextDate: null, nextDateFrom: 'advocate' }
    expect(nextDatePatch({ nextDate: cleared.nextDate, nextDateFrom: cleared.nextDateFrom },
      readDiary(onDeviceOne.body.diary))).toBeNull()
    // The same rule when the cleared record meets another device's hearing in the merge.
    const late = record({ versions: { d1: 2 }, revision: 2, updatedAt: '2031-03-01T10:00:09.000Z',
      nextDate: null, nextDateFrom: 'advocate' }, { diary: [entry({ id: 'e3' })] })
    const merged = mergeDrafts(late, onDeviceTwo, NOW, () => 'copy-1').record
    expect(merged?.meta.nextDate).toBeNull()
    expect(merged?.meta.nextDateFrom).toBe('advocate')
    expect(ids(merged?.body.diary)).toEqual(['e2', 'e3'])
  })

  it('still lets the advocate own a date this build never writes a word for', () => {
    // A hand-edited backup's marker: read as the advocate's own, so nothing is filled and nothing errors.
    expect(nextDatePatch({ nextDate: null, nextDateFrom: 'something else' }, readDiary(onDeviceTwo.body.diary)))
      .toBeNull()
  })
})

// ---- piece S4-FIN: the copy rule, and a diary stored damaged ------------------------------------------------
const withDiary = (diary: unknown, over: Partial<DraftMeta> = {}, body: Record<string, unknown> = {}): DraftRecord => {
  const base = record(over, { ...body, diary })
  return base
}

describe('a difference outside the diary still gives a copy', () => {
  it('gives a copy when the two devices store the draft in a different form', () => {
    const local = withDiary([entry({ id: 'e1' })])
    const remote = { ...withDiary([entry({ id: 'e2' })], { versions: { d2: 1 }, updatedAt: B }),
      schemaVersion: 2 } as unknown as DraftRecord
    const merged = mergeDrafts(local, remote, NOW, () => 'copy-1')
    // The form is not the diary: the ordinary copy rule holds, and neither hearing is lost.
    expect(merged.conflictCopy).not.toBeNull()
    expect(ids(merged.record?.body.diary)).toEqual(['e2'])
    expect(ids(merged.conflictCopy?.body.diary)).toEqual(['e1'])
  })

  it('gives a copy for a due date, a status and a body field, one at a time', () => {
    const base = withDiary([entry({ id: 'e1' })])
    const others: Partial<DraftMeta>[] = [
      { dueDate: '2026-05-05' }, { status: 'ready' }, { urgent: true }, { orderNote: 'Adjourned.' },
    ]
    for (const over of others) {
      const merged = mergeDrafts(base, withDiary([entry({ id: 'e2' })], { versions: { d2: 1 }, updatedAt: B, ...over }),
        NOW, () => 'copy-1')
      expect(merged.conflictCopy, JSON.stringify(over)).not.toBeNull()
    }
    const facts = mergeDrafts(base, withDiary([entry({ id: 'e2' })], { versions: { d2: 1 }, updatedAt: B },
      { bareFacts: 'Another invented sentence.' }), NOW, () => 'copy-1')
    expect(facts.conflictCopy).not.toBeNull()
  })
})

describe('a diary stored damaged on one side', () => {
  it('keeps the other side\'s entries when the damaged field reads as no list at all', () => {
    for (const damaged of ['a string', 42, { entries: [] }, null]) {
      const merged = mergeDrafts(withDiary(damaged), withDiary([entry({ id: 'e2' })]), NOW, () => 'copy-1').record
      // The field that reads nothing is no reason to drop the hearing the other device holds.
      expect(ids(merged?.body.diary), JSON.stringify(damaged)).toEqual(['e2'])
    }
  })

  it('lets the other side\'s entry live again when a removal was stored damaged', () => {
    // The damaged side names the day of the hearing as the day it was removed: caseDiary.ts reads that as a tombstone
    // stamped at its own updatedAt, which is later than the other device's live entry.
    const damaged = withDiary([entry({ id: 'e1', removedAt: 'the day it was struck off' as unknown as IsoDateTime,
      updatedAt: B })], { versions: { d2: 1 }, updatedAt: B })
    const live = withDiary([entry({ id: 'e1', updatedAt: A })])
    const merged = mergeDrafts(damaged, live, NOW, () => 'copy-1')
    expect(merged.conflictCopy).toBeNull()
    const kept = readDiary(merged.record?.body.diary)
    // The removal nobody could read does not delete the hearing the other device holds.
    expect(kept.map((one) => one.id)).toEqual(['e1'])
    expect(kept[0]?.removedAt).toBeNull()
  })

  it('keeps a real removal that is stored with a stamp', () => {
    // The same shape, with a real stamp: the advocate did remove it, so it stays removed.
    const removed = withDiary([entry({ id: 'e1', removedAt: B, updatedAt: B })], { versions: { d2: 1 }, updatedAt: B })
    const merged = mergeDrafts(removed, withDiary([entry({ id: 'e1', updatedAt: A })]), NOW, () => 'copy-1').record
    expect(readDiary(merged?.body.diary)[0]?.removedAt).toBe(B)
  })

  it('drops the unreadable entry and keeps every readable one on both sides', () => {
    const broken = { id: 'e3', orderNote: 'no stamps at all' }
    const damaged = withDiary([entry({ id: 'e1' }), broken], { versions: { d2: 1 }, updatedAt: B })
    const merged = mergeDrafts(damaged, withDiary([entry({ id: 'e2' })]), NOW, () => 'copy-1').record
    expect(ids(merged?.body.diary)).toEqual(['e1', 'e2'])
  })
})

describe('the same hearing written over on both devices', () => {
  const written = (over: Partial<DiaryEntry>, device: string, at: string): DraftRecord =>
    record({ versions: { d0: 1, [device]: 1 }, revision: 2, updatedAt: at },
      { diary: [entry({ createdAt: NOW, updatedAt: at, ...over })] })
  const first = written({ orderNote: 'गवाह अनुपस्थित, जिरह टली।' }, 'd1', A)
  const second = written({ orderNote: 'Invented witness examined in part.' }, 'd2', B)

  it('keeps the words the join leaves out in a conflict copy, whichever side is named first', () => {
    for (const [left, right] of [[first, second], [second, first]] as const) {
      const merged = mergeDrafts(left, right, NOW, () => 'copy-1')
      expect(readDiary(merged.record?.body.diary)[0]?.orderNote).toBe('Invented witness examined in part.')
      expect(readDiary(merged.conflictCopy?.body.diary)[0]?.orderNote).toBe('गवाह अनुपस्थित, जिरह टली।')
    }
  })

  it('keeps a next date that the other side replaced', () => {
    const merged = mergeDrafts(written({ nextDate: '2026-08-14' }, 'd1', A), written({ nextDate: '2026-05-20' }, 'd2', B),
      NOW, () => 'copy-1')
    expect(readDiary(merged.conflictCopy?.body.diary)[0]?.nextDate).toBe('2026-08-14')
  })

  it('makes no copy when the later words still hold the earlier ones', () => {
    const merged = mergeDrafts(written({ orderNote: 'Adjourned.' }, 'd1', A),
      written({ orderNote: 'Adjourned. Costs imposed.' }, 'd2', B), NOW, () => 'copy-1')
    expect(merged.conflictCopy).toBeNull()
  })
})

describe('the words left out of a join are on the newer draft', () => {
  it('copies them too, when that draft also has a later hearing of its own', () => {
    const at = (note: string): DiaryEntry => entry({ createdAt: NOW, updatedAt: note === 'Older note.' ? A : B, orderNote: note })
    const newerDraft = record({ versions: { d1: 2 }, revision: 2, updatedAt: '2031-03-01T10:00:09.000Z' },
      { diary: [at('Older note.'), entry({ id: 'e9' })] })
    const olderDraft = record({ versions: { d2: 2 }, revision: 2, updatedAt: B }, { diary: [at('Later note.')] })
    const merged = mergeDrafts(newerDraft, olderDraft, NOW, () => 'copy-1')
    expect(readDiary(merged.record?.body.diary).map((one) => one.orderNote)).toEqual(['Later note.', ''])
    expect(readDiary(merged.conflictCopy?.body.diary).map((one) => one.orderNote)).toEqual(['Older note.', ''])
  })
})

describe('the second device\'s clock is five hours behind', () => {
  const ahead = '2031-03-01T15:00:00.000Z'
  const behind = '2031-03-01T10:05:00.000Z'
  const made = addEntry([], { hearingDate: '2026-04-02', orderNote: 'Invented order.', nextDate: null, courtOrJudge: '', toDo: '' },
    ahead, () => 'e1')
  const other = record({ versions: { d0: 1, d1: 1 }, revision: 2, updatedAt: ahead },
    { diary: [...made, entry({ id: 'e2', createdAt: ahead, updatedAt: ahead })] })
  const merged = (diary: DiaryEntry[]): DiaryEntry[] => readDiary(mergeDrafts(
    record({ versions: { d0: 1, d2: 1 }, revision: 2, updatedAt: behind }, { diary }), other, NOW, () => 'copy-1').record?.body.diary)

  it('does not bring back a hearing removed there', () => {
    expect(openEntries(merged(removeEntry(made, 'e1', behind))).map((one) => one.id)).toEqual(['e2'])
  })

  it('keeps a change typed there, and an undone removal', () => {
    const changed = changeEntry(made, 'e1', { orderNote: 'गवाह अनुपस्थित।' }, behind)
    expect(merged(changed)[0]?.orderNote).toBe('गवाह अनुपस्थित।')
    const undone = undoRemove(removeEntry(changed, 'e1', behind), 'e1', behind)
    expect(merged(undone)[0]?.removedAt).toBeNull()
  })
})
