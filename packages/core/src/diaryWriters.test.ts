// Two devices write over the same hearing: both texts are kept. One device corrects a hearing while the other only
// adds one: no second copy of the draft. Invented text only.
import { describe, expect, it } from 'vitest'
import { addEntry, changeEntry, readDiary, removeEntry } from './caseDiary'
import type { DiaryEntry, DiaryEntryInput } from './caseDiary'
import { markDiarySave } from './diaryWriters'
import { bumpVersion, mergeDrafts } from './drafts'
import type { DraftRecord } from './types'

const at = (minute: number): string => new Date(Date.UTC(2031, 2, 1, 10, minute)).toISOString()
const hearing = (over: Partial<DiaryEntryInput>): DiaryEntryInput =>
  ({ hearingDate: '2031-04-02', orderNote: '', nextDate: null, courtOrJudge: '', toDo: '', ...over })
const START: DraftRecord = {
  schemaVersion: 1,
  meta: { id: 'm1', title: 'Invented v. Invented', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
    orderNote: '', paperSize: 'legal', createdAt: at(0), updatedAt: at(0), versions: { d0: 1 }, revision: 1, deleted: false },
  body: { kind: 'matter', version: 1 },
}
const save = (from: DraftRecord, device: string, minute: number, change: (list: DiaryEntry[]) => DiaryEntry[]): DraftRecord =>
  markDiarySave(from, { ...from, meta: bumpVersion(from.meta, device, at(minute)),
    body: { ...from.body, diary: change(readDiary(from.body.diary)) } }, device)
const notes = (draft: DraftRecord | null | undefined): string[] => readDiary(draft?.body.diary).map((entry) => entry.orderNote)
const merge = (a: DraftRecord, b: DraftRecord) => mergeDrafts(a, b, at(59), () => 'copy-1')

const both = save(START, 'd1', 1, (list) => addEntry(list, hearing({ orderNote: 'Ajourned for reply.' }), at(1), () => 'e1'))
const corrected = save(both, 'd1', 5, (list) => changeEntry(list, 'e1', { orderNote: 'Adjourned for reply.' }, at(5)))

describe('the same hearing written over on two devices', () => {
  const other = save(both, 'd2', 6, (list) => changeEntry(list, 'e1', { orderNote: 'गवाह अनुपस्थित, जिरह टली।' }, at(6)))

  it('keeps the words the join leaves out in a copy, whichever side is named first', () => {
    for (const merged of [merge(corrected, other), merge(other, corrected)]) {
      expect(notes(merged.record)).toEqual(['गवाह अनुपस्थित, जिरह टली।'])
      expect(notes(merged.conflictCopy)).toEqual(['Adjourned for reply.'])
    }
  })

  it('makes no second copy when the joined draft meets either side again', () => {
    const joined = merge(corrected, other).record
    expect(merge(joined!, other).conflictCopy).toBeNull()
    expect(merge(corrected, joined!).conflictCopy).toBeNull()
  })

  it('keeps an edit of a hearing the other device removed later', () => {
    const removed = save(both, 'd2', 9, (list) => removeEntry(list, 'e1', at(9)))
    expect(notes(merge(corrected, removed).conflictCopy)).toEqual(['Adjourned for reply.'])
  })

  it('keeps "Adjourned" beside "Not adjourned", and copies nothing when the later words go on from the earlier', () => {
    const say = (device: string, minute: number, orderNote: string) =>
      save(both, device, minute, (list) => changeEntry(list, 'e1', { orderNote }, at(minute)))
    expect(notes(merge(say('d1', 5, 'adjourned'), say('d2', 6, 'Not adjourned')).conflictCopy)).toEqual(['adjourned'])
    expect(notes(merge(say('d1', 5, 'Deposit Rs 500'), say('d2', 6, 'Deposit Rs 5000')).conflictCopy)).toEqual(['Deposit Rs 500'])
    expect(merge(say('d1', 5, 'Adjourned.'), say('d2', 6, 'Adjourned. Costs imposed.')).conflictCopy).toBeNull()
  })
})

describe('a hearing only one device changed', () => {
  it('makes no copy for a field one device cleared while the other went on writing', () => {
    const base = save(both, 'd1', 2, (list) => changeEntry(list, 'e1', { toDo: 'File reply.' }, at(2)))
    const cleared = save(base, 'd1', 5, (list) => changeEntry(list, 'e1', { toDo: '' }, at(5)))
    const longer = save(base, 'd2', 6, (list) => changeEntry(list, 'e1', { orderNote: 'Ajourned for reply. Costs.' }, at(6)))
    expect(merge(cleared, longer).conflictCopy).toBeNull()
  })

  const added = save(both, 'd2', 7, (list) => addEntry(list, hearing({ orderNote: 'Next.' }), at(7), () => 'e2'))

  it('is joined without a copy, also after many rounds', () => {
    let left = both
    let right = added
    for (let round = 0; round < 10; round += 1) {
      left = save(left, 'd1', 10 + round * 2, (list) => changeEntry(list, 'e1', { orderNote: `Form ${round}.` }, at(10 + round * 2)))
      right = save(right, 'd2', 11 + round * 2, (list) =>
        addEntry(list, hearing({}), at(11 + round * 2), () => `n${round}`))
      const merged = merge(left, right)
      expect(merged.conflictCopy).toBeNull()
      expect(notes(merged.record)[0]).toBe(`Form ${round}.`)
      left = merged.record!
      right = merged.record!
    }
  })

  it('makes no copy for entries stored by a build that wrote no marks', () => {
    const bare = (draft: DraftRecord): DraftRecord => {
      const { diaryBy: _marks, ...meta } = draft.meta
      return { ...draft, meta }
    }
    expect(merge(bare(corrected), bare(added)).conflictCopy).toBeNull()
    expect(() => merge({ ...corrected, meta: { ...corrected.meta, diaryBy: { e1: 'x' } as never } }, added)).not.toThrow()
  })
})

describe('three devices, many orders', () => {
  // A small generator, so every run is the same run.
  const random = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }

  it('loses no words without a copy, copies only what two devices wrote apart, and settles', () => {
    let copies = 0
    for (let run = 0; run < 300; run += 1) {
      const next = random(run + 1)
      const devices = ['d1', 'd2', 'd3']
      const held = new Map(devices.map((device) => [device, both]))
      let drive = both
      let minute = 10
      const kept: string[] = []
      // The words each device holds or has seen, by the entry they were written over.
      const seen = new Map(devices.map((device) => [device, new Set(['Ajourned for reply.'])]))
      const written = new Set<string>()
      const over = new Set<string>()
      const sync = (device: string): void => {
        const merged = mergeDrafts(held.get(device)!, drive, at(minute), () => `copy-${copies += 1}`)
        if (merged.conflictCopy !== null) kept.push(...notes(merged.conflictCopy))
        held.set(device, merged.record!)
        drive = merged.record!
        for (const text of notes(drive)) seen.get(device)!.add(text)
      }
      for (let step = 0; step < 14; step += 1) {
        const device = devices[Math.floor(next() * 3)]!
        minute += 1
        const mine = held.get(device)!
        if (next() < 0.4) { sync(device); continue }
        const text = `run ${run} step ${step}`
        if (next() < 0.3) {
          held.set(device, save(mine, device, minute, (list) => addEntry(list, hearing({ orderNote: `new ${text}` }), at(minute), () => `x${step}`)))
        } else {
          over.add(notes(mine)[0]!)
          written.add(text)
          held.set(device, save(mine, device, minute, (list) => changeEntry(list, 'e1', { orderNote: text }, at(minute))))
        }
      }
      for (const device of [...devices, ...devices]) sync(device)
      const last = notes(drive)
      for (const device of devices) expect(notes(held.get(device))).toEqual(last)
      // Every text that nobody wrote over on purpose stands in the draft or in a copy.
      for (const text of written) if (!over.has(text)) expect([...last, ...kept]).toContain(text)
      // A copy never brings back only words that were replaced on purpose.
      for (const text of kept.filter((one) => written.has(one))) expect(over.has(text) && last.includes(text)).toBe(false)
    }
    expect(copies).toBeGreaterThan(0)
  })
})
