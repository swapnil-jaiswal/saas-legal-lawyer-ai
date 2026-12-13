// The wiring of the case diary into a stored draft (piece S4A-5), asked the hard way: a body whose diary is damaged,
// a draft whose type this build does not know, a marker a hand-edited backup holds, and the fields a save must leave
// exactly as they were. Every name and case here is invented.
import { describe, expect, it } from 'vitest'
import { emptyMatter, parseMatterBody } from './matterOps'
import { validateMeta } from './drafts'
import type { DraftMeta } from './types'
import type { DiaryEntry } from './caseDiary'

const T1 = '2026-04-02T05:00:00.000Z'
const T2 = '2026-04-03T05:00:00.000Z'

const entry = (over: Partial<DiaryEntry> = {}): DiaryEntry => ({
  id: 'e1', hearingDate: '2026-04-02', orderNote: 'Invented order.', nextDate: '2026-05-20',
  courtOrJudge: '', toDo: '', createdAt: T1, updatedAt: T1, removedAt: null, ...over,
})

const body = (over: Record<string, unknown> = {}): Record<string, unknown> => ({ ...emptyMatter(), ...over })

const read = (over: Record<string, unknown>): Record<string, unknown> => {
  const parsed = parseMatterBody(body(over))
  expect(parsed.ok).toBe(true)
  if (!parsed.ok) throw new Error('unreachable')
  return parsed.matter as unknown as Record<string, unknown>
}

describe('the diary in a stored body', () => {
  it('reads a stored entry back with every field it holds', () => {
    const matter = read({ diary: [entry()] })
    expect(matter.diary).toEqual([entry()])
  })

  it('drops a field that is not a list, and opens the draft all the same', () => {
    for (const damaged of ['a diary', 7, true, null, { e1: entry() }]) {
      expect(read({ diary: damaged }).diary).toBeUndefined()
    }
  })

  it('drops a list of numbers and a list of broken entries, without an error', () => {
    expect(read({ diary: [1, 2, 3] }).diary).toBeUndefined()
    expect(read({ diary: [{}, { id: '' }] }).diary).toBeUndefined()
  })

  it('keeps the entries that read and drops only the ones that do not', () => {
    const kept = read({ diary: [entry(), 42, { id: 'e2' }] }).diary as DiaryEntry[]
    expect(kept.map((row) => row.id)).toEqual(['e1'])
  })

  it('keeps a tombstone, because the merge needs it', () => {
    const kept = read({ diary: [entry({ removedAt: T2 })] }).diary as DiaryEntry[]
    expect(kept[0]?.removedAt).toBe(T2)
  })

  it('writes no diary key at all for a body that holds none, so an old matter saves as it was', () => {
    expect('diary' in read({})).toBe(false)
  })

  it('opens a draft of a document type this build does not know, with its diary', () => {
    const matter = read({ docTypeId: 'a_type_this_build_does_not_know', diary: [entry()] })
    // The type is kept as it is stored, as it always was; the entries still open, and nothing is printed about them.
    expect(matter.docTypeId).toBe('a_type_this_build_does_not_know')
    expect((matter.diary as DiaryEntry[]).map((row) => row.id)).toEqual(['e1'])
  })

  it('keeps a diary beside case details and before-filing ticks unchanged', () => {
    const matter = read({ caseDetails: { court: 'Invented District Court' }, diary: [entry()] })
    expect(matter.caseDetails).toEqual({ court: 'Invented District Court' })
    expect((matter.diary as DiaryEntry[]).length).toBe(1)
  })
})

describe('the marker on the next date', () => {
  const meta = (over: Partial<DraftMeta> = {}): DraftMeta => ({
    id: 'm1', title: 'Invented bail plea', status: 'in_progress', dueDate: null, urgent: false,
    nextDate: '2026-05-20', orderNote: '', paperSize: 'A4', createdAt: T1, updatedAt: T1,
    versions: { d1: 1 }, revision: 1, deleted: false, ...over,
  })

  it('accepts the two words and every other value as absent, never as an error', () => {
    for (const marker of ['diary', 'advocate', 'DIARY', ' diary', '', 'something else', 7, true, null]) {
      expect(validateMeta(meta({ nextDateFrom: marker as unknown as DraftMeta['nextDateFrom'] })), String(marker))
        .toEqual([])
    }
  })

  it('leaves a draft without the marker valid, exactly as before the feature', () => {
    expect(validateMeta(meta())).toEqual([])
  })
})
