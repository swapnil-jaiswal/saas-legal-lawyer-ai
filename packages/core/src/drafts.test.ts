import { describe, expect, it, vi } from 'vitest'
import type { DraftMeta, DraftRecord } from './types'
import { bumpVersion, dueList, isIsoTimestamp, mergeDrafts, sortDrafts, validateMeta } from './drafts'

const TODAY = '2030-01-10'

const meta = (over: Partial<DraftMeta> = {}): DraftMeta => ({
  id: 'd1',
  title: 'Invented writ petition',
  status: 'in_progress',
  dueDate: null,
  urgent: false,
  nextDate: null,
  orderNote: '',
  paperSize: 'A4',
  createdAt: '2030-01-01T09:00:00Z',
  updatedAt: '2030-01-01T09:00:00Z',
  versions: { devA: 1 },
  revision: 1,
  deleted: false,
  ...over,
})

const rec = (over: Partial<DraftMeta> = {}, body: Record<string, unknown> = { text: 'placeholder' }): DraftRecord => ({
  schemaVersion: 1,
  meta: meta(over),
  body,
})

const ids = (list: DraftMeta[]): string[] => list.map((m) => m.id)

describe('dueList', () => {
  it('due within horizon', () => {
    expect(ids(dueList([meta({ dueDate: '2030-01-13' })], TODAY, 7))).toEqual(['d1'])
  })

  it('due beyond horizon', () => {
    expect(dueList([meta({ dueDate: '2030-01-18' })], TODAY, 7)).toEqual([])
  })

  it('nextDate counts', () => {
    expect(ids(dueList([meta({ nextDate: TODAY })], TODAY, 7))).toEqual(['d1'])
  })

  it('overdue included', () => {
    expect(ids(dueList([meta({ dueDate: '2030-01-08', status: 'in_progress' })], TODAY, 7))).toEqual(['d1'])
  })

  it('filed excluded', () => {
    expect(dueList([meta({ dueDate: TODAY, status: 'filed' })], TODAY, 7)).toEqual([])
  })

  it('archived excluded', () => {
    expect(dueList([meta({ dueDate: TODAY, status: 'archived' })], TODAY, 7)).toEqual([])
  })

  it('deleted excluded', () => {
    expect(dueList([meta({ dueDate: TODAY, deleted: true })], TODAY, 7)).toEqual([])
  })

  it('due order', () => {
    const list = [
      meta({ id: 'a', dueDate: '2030-01-11', urgent: false }),
      meta({ id: 'b', dueDate: '2030-01-15', urgent: true }),
      meta({ id: 'c', dueDate: '2030-01-12', urgent: false }),
      meta({ id: 'd', dueDate: '2030-01-13', urgent: true }),
    ]
    expect(ids(dueList(list, TODAY, 7))).toEqual(['d', 'b', 'a', 'c'])
  })
})

describe('sortDrafts', () => {
  it('sort list', () => {
    const list = [
      meta({ id: 'a', updatedAt: '2030-01-01T09:00:00Z' }),
      meta({ id: 'b', updatedAt: '2030-01-05T09:00:00Z', deleted: true }),
      meta({ id: 'c', updatedAt: '2030-01-03T09:00:00Z' }),
      meta({ id: 'd', updatedAt: '2030-01-02T09:00:00Z' }),
    ]
    expect(ids(sortDrafts(list))).toEqual(['c', 'd', 'a', 'b'])
  })
})

describe('validateMeta', () => {
  it('validate long note', () => {
    expect(validateMeta(meta({ orderNote: 'x'.repeat(281) }))).toEqual(['orderNote too long'])
  })

  it('validate bad date', () => {
    expect(validateMeta(meta({ dueDate: '2030-13-01' }))).toHaveLength(1)
  })

  it('valid vector', () => {
    expect(validateMeta(meta({ versions: { devA: 2, devB: 3 }, revision: 5 }))).toEqual([])
  })

  it('revision must equal the sum of versions', () => {
    expect(validateMeta(meta({ versions: { devA: 2, devB: 3 }, revision: 4 }))).toHaveLength(1)
  })

  it('deleted and urgent must be booleans', () => {
    expect(validateMeta(meta({ deleted: 'false' as unknown as boolean }))).toEqual(['deleted must be true or false'])
    expect(validateMeta(meta({ urgent: 'yes' as unknown as boolean }))).toEqual(['urgent must be true or false'])
  })

  it('timestamps are accepted up to milliseconds only', () => {
    expect(validateMeta(meta({ updatedAt: '2030-01-01T09:00:00.123Z' }))).toEqual([])
    expect(validateMeta(meta({ updatedAt: '2030-01-01T09:00:00.1234Z' }))).toEqual(['updatedAt is not a valid date and time'])
    expect(validateMeta(meta({ createdAt: '2030-01-01T09:00:00.0001Z' }))).toEqual(['createdAt is not a valid date and time'])
  })

  it('version counts must be positive whole numbers', () => {
    expect(validateMeta(meta({ versions: { devA: 0, devB: 1 }, revision: 1 }))).toHaveLength(1)
    expect(validateMeta(meta({ versions: { devA: 1.5, devB: 1 }, revision: 2.5 }))).toHaveLength(1)
    expect(validateMeta(meta({ versions: { devA: -1, devB: 2 }, revision: 1 }))).toHaveLength(1)
  })

  it('version counts must be whole numbers that can be counted exactly', () => {
    const over = Number.MAX_SAFE_INTEGER + 1 // 2^53: a whole number, but one this language cannot add 1 to
    expect(validateMeta(meta({ versions: { devA: over }, revision: over })))
      .toEqual(['versions counts must be positive whole numbers'])
  })

  it('a sum past the exactly countable numbers is refused', () => {
    const versions = { devA: Number.MAX_SAFE_INTEGER, devB: 1 }
    expect(validateMeta(meta({ versions, revision: Number.MAX_SAFE_INTEGER + 1 })))
      .toEqual(['versions add up beyond the largest exact whole number'])
  })

  it('dates must exist in the calendar', () => {
    expect(validateMeta(meta({ createdAt: '2031-02-30T09:00:00Z' }))).toEqual(['createdAt is not a valid date and time'])
    expect(validateMeta(meta({ updatedAt: '2030-01-01T24:00:00Z' }))).toEqual(['updatedAt is not a valid date and time'])
    expect(validateMeta(meta({ updatedAt: '2030-01-01T09:60:00Z' }))).toEqual(['updatedAt is not a valid date and time'])
    expect(validateMeta(meta({ dueDate: '2031-02-30' }))).toEqual(['dueDate is not a valid date'])
  })

  it('dates in the years 0000 to 0099 are those years, not 19xx', () => {
    expect(validateMeta(meta({ createdAt: '0050-06-01T09:00:00Z', updatedAt: '0099-12-31T23:59:59.999Z' }))).toEqual([])
    expect(validateMeta(meta({ dueDate: '0000-01-01', nextDate: '0099-12-31' }))).toEqual([])
    expect(isIsoTimestamp('0001-01-01T00:00:00.000000Z')).toBe(true)
    // The calendar still decides, and it reads the year as given: 0000 is a leap year, 0099 is not.
    expect(validateMeta(meta({ dueDate: '0000-02-29' }))).toEqual([])
    expect(validateMeta(meta({ dueDate: '0099-02-29' }))).toEqual(['dueDate is not a valid date'])
    expect(validateMeta(meta({ createdAt: '0050-02-30T09:00:00Z' }))).toEqual(['createdAt is not a valid date and time'])
  })
})

describe('bumpVersion', () => {
  const NOW = '2030-01-10T12:00:00Z'

  it('a save that would leave the exact whole numbers throws, it never stands still', () => {
    // A count at the limit: adding one would give a number this language cannot tell from the same number.
    const atLimit = meta({ versions: { devA: Number.MAX_SAFE_INTEGER }, revision: Number.MAX_SAFE_INTEGER })
    expect(() => bumpVersion(atLimit, 'devA', NOW)).toThrow(/largest exact whole number/)
    // The count itself can rise, but the revision, the sum of the vector, would leave the range with it.
    const roomForOne = meta({
      versions: { devA: Number.MAX_SAFE_INTEGER - 1, devB: 1 },
      revision: Number.MAX_SAFE_INTEGER,
    })
    expect(() => bumpVersion(roomForOne, 'devA', NOW)).toThrow(/largest exact whole number/)
  })

  it('counts a save on the device', () => {
    const before = meta({ versions: { devA: 2 }, revision: 2 })
    const after = bumpVersion(before, 'devA', NOW)
    expect(after.versions).toEqual({ devA: 3 })
    expect(after.revision).toBe(3)
    expect(after.updatedAt).toBe(NOW)
    expect(before.versions).toEqual({ devA: 2 })
    expect(before.revision).toBe(2)
  })

  it('adds a new device', () => {
    const after = bumpVersion(meta({ versions: { devA: 2 }, revision: 2 }), 'devB', NOW)
    expect(after.versions).toEqual({ devA: 2, devB: 1 })
    expect(after.revision).toBe(3)
  })
})

describe('mergeDrafts', () => {
  const NOW = '2030-01-10T12:00:00Z'

  it('merge local only', () => {
    const local = rec()
    expect(mergeDrafts(local, null, NOW, () => 'new-1').winner).toBe('local')
  })

  it('merge remote only', () => {
    const remote = rec()
    const result = mergeDrafts(null, remote, NOW, () => 'new-1')
    expect(result).toEqual({ winner: 'remote', record: remote, conflictCopy: null })
  })

  it('merge equal vectors does nothing', () => {
    const local = rec({ versions: { devA: 2, devB: 1 }, revision: 3 })
    const remote = rec({ versions: { devB: 1, devA: 2 }, revision: 3 })
    const newId = vi.fn(() => 'new-1')
    const result = mergeDrafts(local, remote, NOW, newId)
    expect(result.winner).toBe('none')
    expect(result.conflictCopy).toBeNull()
    expect(newId).not.toHaveBeenCalled()
  })

  it('a dominated version loses without a copy', () => {
    const local = rec({ versions: { devA: 2, devB: 1 }, revision: 3, updatedAt: '2030-01-09T15:00:00Z' }, { text: 'older' })
    const remote = rec({ versions: { devA: 3, devB: 1 }, revision: 4, updatedAt: '2030-01-09T10:00:00Z',
      title: 'Invented writ petition, revised' }, { text: 'newer' })
    const newId = vi.fn(() => 'new-1')
    const result = mergeDrafts(local, remote, NOW, newId)
    expect(result.winner).toBe('remote')
    expect(result.record).toEqual(remote)
    expect(result.conflictCopy).toBeNull()
    expect(newId).not.toHaveBeenCalled()
  })

  it('concurrent offline edits with unequal revision counts keep both', () => {
    // devA saved five times offline; devB saved once on top of devA's first save, later in time.
    const local = rec({ versions: { devA: 5 }, revision: 5, updatedAt: '2030-01-09T10:00:00Z' }, { text: 'local text' })
    const remote = rec({ versions: { devA: 1, devB: 1 }, revision: 2, updatedAt: '2030-01-09T11:00:00Z' }, { text: 'remote text' })
    const newId = vi.fn(() => 'new-1')
    const result = mergeDrafts(local, remote, NOW, newId)
    expect(result.winner).toBe('remote')
    expect(result.record?.body).toEqual({ text: 'remote text' })
    expect(result.record?.meta.versions).toEqual({ devA: 5, devB: 1 })
    expect(result.record?.meta.revision).toBe(6)
    expect(result.record?.meta.id).toBe('d1')
    expect(newId).toHaveBeenCalledTimes(1)
    expect(result.conflictCopy?.meta.id).toBe('new-1')
    expect(result.conflictCopy?.meta.title).toBe('Invented writ petition (conflict copy)')
    expect(result.conflictCopy?.body).toEqual({ text: 'local text' })
    expect(result.conflictCopy?.meta.versions).toEqual({ 'new-1': 1 })
    expect(result.conflictCopy?.meta.revision).toBe(1)
    expect(result.conflictCopy?.meta.deleted).toBe(false)
  })

  it('merge gives the same winner from both sides', () => {
    const a = rec({ versions: { devA: 3 }, revision: 3, updatedAt: '2030-01-09T10:00:00Z' }, { text: 'text a' })
    const b = rec({ versions: { devA: 1, devB: 2 }, revision: 3, updatedAt: '2030-01-09T11:00:00Z' }, { text: 'text b' })
    const onA = mergeDrafts(a, b, NOW, () => 'new-1')
    const onB = mergeDrafts(b, a, NOW, () => 'new-1')
    expect(onA.winner).toBe('remote')
    expect(onB.winner).toBe('local')
    expect(onA.record).toEqual(onB.record)
    expect(onA.conflictCopy).toEqual(onB.conflictCopy)
  })

  it('equal updatedAt still gives the same winner from both sides', () => {
    const at = '2030-01-09T10:00:00Z'
    const a = rec({ versions: { devA: 2 }, revision: 2, updatedAt: at }, { text: 'text a' })
    const b = rec({ versions: { devB: 2 }, revision: 2, updatedAt: at }, { text: 'text b' })
    const onA = mergeDrafts(a, b, NOW, () => 'new-1')
    const onB = mergeDrafts(b, a, NOW, () => 'new-1')
    expect(onA.record).toEqual(onB.record)
    expect(onA.conflictCopy?.body).toEqual(onB.conflictCopy?.body)
    expect(onA.record?.meta.versions).toEqual({ devA: 2, devB: 2 })
  })

  it('merge never drops in-progress', () => {
    // The deletion is later in time and has more saves, so only the rule that a live edit
    // concurrent with a deletion survives can keep the local draft.
    const local = rec({ versions: { devA: 2 }, revision: 2, status: 'in_progress', updatedAt: '2030-01-09T09:00:00Z' }, { text: 'kept' })
    const remote = rec({ versions: { devA: 1, devB: 3 }, revision: 4, deleted: true, updatedAt: '2030-01-09T11:00:00Z' })
    const result = mergeDrafts(local, remote, NOW, () => 'new-1')
    expect(result.winner).toBe('local')
    expect(result.record?.meta.deleted).toBe(false)
    expect(result.record?.body).toEqual({ text: 'kept' })
    expect(result.record?.meta.versions).toEqual({ devA: 2, devB: 3 })
    expect(result.record?.meta.revision).toBe(5)
    expect(result.conflictCopy).toBeNull()
  })

  it('deletion against a concurrent edit keeps the edit from both sides', () => {
    const edit = rec({ versions: { devA: 1, devB: 1 }, revision: 2, updatedAt: '2030-01-09T09:00:00Z' }, { text: 'edited' })
    const tomb = rec({ versions: { devA: 2 }, revision: 2, deleted: true, updatedAt: '2030-01-09T11:00:00Z' })
    const onA = mergeDrafts(tomb, edit, NOW, () => 'new-1')
    const onB = mergeDrafts(edit, tomb, NOW, () => 'new-1')
    expect(onA.winner).toBe('remote')
    expect(onB.winner).toBe('local')
    expect(onA.record).toEqual(onB.record)
    expect(onA.record?.meta.deleted).toBe(false)
    expect(onA.record?.body).toEqual({ text: 'edited' })
    expect(onA.conflictCopy).toBeNull()
  })

  it('a deletion that saw the edit wins', () => {
    const local = rec({ versions: { devA: 1, devB: 1 }, revision: 2 }, { text: 'edited' })
    const remote = rec({ versions: { devA: 2, devB: 1 }, revision: 3, deleted: true })
    const result = mergeDrafts(local, remote, NOW, () => 'new-1')
    expect(result.winner).toBe('remote')
    expect(result.record).toEqual(remote)
    expect(result.conflictCopy).toBeNull()
  })

  it('merge both null', () => {
    expect(mergeDrafts(null, null, NOW, () => 'new-1')).toEqual({ winner: 'none', record: null, conflictCopy: null })
  })
})

// Equal vectors but different content: two writers shared a device id (e.g. after a restore from a backup).
describe('mergeDrafts with equal vectors', () => {
  const NOW = '2030-01-10T12:00:00Z'
  const V = { devA: 2, devB: 1 }

  /** JSON with the keys of every object sorted, as the contract's last tie-break compares it. */
  const sortedJson = (value: unknown): string => {
    if (Array.isArray(value)) return `[${value.map(sortedJson).join(',')}]`
    if (value !== null && typeof value === 'object') {
      const obj = value as Record<string, unknown>
      return `{${Object.keys(obj).sort().map((k) => `${JSON.stringify(k)}:${sortedJson(obj[k])}`).join(',')}}`
    }
    return JSON.stringify(value)
  }

  const both = (a: DraftRecord, b: DraftRecord) => ({
    onA: mergeDrafts(a, b, NOW, () => 'new-1'),
    onB: mergeDrafts(b, a, NOW, () => 'new-1'),
  })

  // Check the extra entry without prescribing a hash algorithm.
  const mergeEntry = (record: DraftRecord | null, original: Record<string, number>) => {
    if (!record) throw new Error('missing merged record')
    const { versions, revision } = record.meta
    const extra = Object.keys(versions).filter((key) => !(key in original))
    expect(extra).toEqual([expect.stringMatching(/^m:.+$/)])
    const key = extra[0]!
    expect(versions).toEqual({ ...original, [key]: 1 })
    expect(revision).toBe(Object.values(versions).reduce((sum, count) => sum + count, 0))
    expect(validateMeta(record.meta)).toEqual([])
    return key
  }

  it('identifies the unordered pair of whole records, independent of key order, clock and copy id', () => {
    const a = rec({ versions: V, revision: 3 }, { text: 'alpha', parts: [{ x: 1, y: 2 }] })
    const b = rec({ versions: V, revision: 3 }, { text: 'beta' })
    const key = mergeEntry(mergeDrafts(a, b, NOW, () => 'copy-a').record, V)
    const reordered = rec({ versions: { devB: 1, devA: 2 }, revision: 3 }, { parts: [{ y: 2, x: 1 }], text: 'alpha' })
    const reverse = mergeDrafts(b, reordered, '2030-01-11T12:00:00Z', () => 'copy-b')
    expect(mergeEntry(reverse.record, V)).toBe(key)
    const changed = (r: DraftRecord) => ({ ...r, meta: { ...r.meta, orderNote: 'Invented note' } })
    expect(mergeEntry(mergeDrafts(changed(a), b, NOW, () => 'copy-a').record, V)).not.toBe(key)
    expect(mergeEntry(mergeDrafts(a, changed(b), NOW, () => 'copy-a').record, V)).not.toBe(key)
  })

  it('is ahead of both originals but concurrent with a later edit of the losing r4', () => {
    const v4 = rec({ id: 'X', versions: { d: 4 }, revision: 4 }, { text: 'v4' })
    const r4 = rec({ id: 'X', versions: { d: 4 }, revision: 4 }, { text: 'r4' })
    const { onA, onB } = both(v4, r4)
    const merged = onA.record
    const key = mergeEntry(merged, { d: 4 })
    expect(merged).toEqual(onB.record)
    expect(merged?.body).toEqual(v4.body)
    expect(onA.conflictCopy?.body).toEqual(r4.body)
    for (const original of [v4, r4]) {
      expect(mergeDrafts(merged, original, NOW, () => 'unused')).toEqual({
        winner: 'local', record: merged, conflictCopy: null,
      })
    }
    const later = { ...r4, meta: bumpVersion(r4.meta, 'b', NOW), body: { text: 'r4 edited' } }
    expect(later.meta.versions).toEqual({ d: 4, b: 1 })
    const next = mergeDrafts(merged, later, NOW, () => 'new-2')
    expect(next.record?.meta.versions).toEqual({ d: 4, b: 1, [key]: 1 })
    expect(next.record?.meta.revision).toBe(6)
    expect(next.record?.body).toEqual(later.body)
    expect(next.conflictCopy?.body).toEqual(v4.body)
  })

  it('keeps an own __proto__ property of the body in both results', () => {
    // JSON.parse gives the body an own "__proto__" data property; cloning must not set the prototype instead.
    const withProto = JSON.parse('{"text":"one","__proto__":{"text":"hidden"}}') as Record<string, unknown>
    const loser = rec({ versions: V, revision: 3, updatedAt: '2030-01-09T10:00:00Z' }, withProto)
    const winner = rec({ versions: V, revision: 3, updatedAt: '2030-01-09T11:00:00Z' }, { text: 'two' })
    const result = mergeDrafts(loser, winner, NOW, () => 'copy-1')
    expect(result.winner).toBe('remote')
    const copyBody = result.conflictCopy?.body
    expect(Object.getOwnPropertyDescriptor(copyBody, '__proto__')?.value).toEqual({ text: 'hidden' })
    expect(Object.getPrototypeOf(copyBody)).toBe(Object.prototype)
    expect(copyBody?.text).toBe('one')
  })

  it('different merge histories get different marks and lose no text', () => {
    const a = rec({ versions: V, revision: 3 }, { text: 'text a' })
    const b = rec({ versions: V, revision: 3 }, { text: 'text b' })
    const c = rec({ versions: V, revision: 3 }, { text: 'text c' })
    const textOf = (record: DraftRecord | null | undefined): unknown => record?.body.text
    const ab = mergeDrafts(a, b, NOW, () => 'copy-ab')
    const ac = mergeDrafts(a, c, NOW, () => 'copy-ac')
    const keyAB = mergeEntry(ab.record, V)
    const keyAC = mergeEntry(ac.record, V)
    // At least 128 bits of mark, written as 32 hex characters.
    expect(keyAB).toMatch(/^m:[0-9a-f]{32}$/)
    expect(keyAB).not.toBe(keyAC)
    // Each merge kept the text of both sides.
    expect(new Set([textOf(ab.record), textOf(ab.conflictCopy)])).toEqual(new Set(['text a', 'text b']))
    expect(new Set([textOf(ac.record), textOf(ac.conflictCopy)])).toEqual(new Set(['text a', 'text c']))
    // A later save on the A/B branch must not be ahead of the A/C branch, so the A/C text survives.
    const branch = ab.record as DraftRecord
    const bumped: DraftRecord = { ...branch, meta: bumpVersion(branch.meta, 'devA', NOW) }
    const next = mergeDrafts(bumped, ac.record, NOW, () => 'copy-next')
    const kept = [textOf(next.record), textOf(next.conflictCopy)]
    expect(kept).toContain('text c')
    expect(kept.sort()).toEqual([textOf(ab.record), textOf(ac.record)].sort())
  })

  it('equal vectors with equal content give none and write nothing', () => {
    const local = rec({ versions: { devA: 2, devB: 1 }, revision: 3 }, { text: 'same' })
    const remote = structuredClone(rec({ versions: { devB: 1, devA: 2 }, revision: 3 }, { text: 'same' }))
    const newId = vi.fn(() => 'new-1')
    const result = mergeDrafts(local, remote, NOW, newId)
    expect(result.winner).toBe('none')
    expect(result.record).toEqual(local)
    expect(result.conflictCopy).toBeNull()
    expect(newId).not.toHaveBeenCalled()
  })

  it('equal vectors with different content are concurrent: the later updatedAt wins, the loser becomes a copy', () => {
    const older = rec({ versions: V, revision: 3, updatedAt: '2030-01-09T10:00:00Z' }, { text: 'older edit' })
    const newer = rec({ versions: V, revision: 3, updatedAt: '2030-01-09T11:00:00Z' }, { text: 'newer edit' })
    const newId = vi.fn(() => 'new-1')
    const result = mergeDrafts(older, newer, NOW, newId)
    expect(result.winner).toBe('remote')
    expect(result.record?.body).toEqual({ text: 'newer edit' })
    mergeEntry(result.record, V)
    expect(result.record?.meta.updatedAt).toBe('2030-01-09T11:00:00Z')
    expect(newId).toHaveBeenCalledTimes(1)
    expect(result.conflictCopy?.meta.id).toBe('new-1')
    expect(result.conflictCopy?.meta.versions).toEqual({ 'new-1': 1 })
    expect(result.conflictCopy?.meta.revision).toBe(1)
    expect(result.conflictCopy?.meta.createdAt).toBe(NOW)
    expect(result.conflictCopy?.meta.updatedAt).toBe(NOW)
    expect(result.conflictCopy?.meta.title).toBe('Invented writ petition (conflict copy)')
    expect(result.conflictCopy?.body).toEqual({ text: 'older edit' })
    const { onA, onB } = both(older, newer)
    expect(onA.winner).toBe('remote')
    expect(onB.winner).toBe('local')
    expect(onA.record).toEqual(onB.record)
    expect(onA.conflictCopy).toEqual(onB.conflictCopy)
  })

  it('equal vectors and equal updatedAt: the record whose sorted-key JSON sorts last wins, on both sides', () => {
    const at = '2030-01-09T10:00:00Z'
    // Key order is chosen so that plain JSON.stringify would pick the other record.
    const alpha = rec({ versions: V, revision: 3, updatedAt: at }, { text: 'alpha' })
    const alphaFirst: DraftRecord = { schemaVersion: alpha.schemaVersion, meta: alpha.meta, body: alpha.body }
    const beta = rec({ versions: V, revision: 3, updatedAt: at }, { text: 'beta' })
    const betaFirst = { body: beta.body, meta: beta.meta, schemaVersion: beta.schemaVersion } as DraftRecord
    expect(sortedJson(betaFirst) > sortedJson(alphaFirst)).toBe(true)
    expect(JSON.stringify(alphaFirst) > JSON.stringify(betaFirst)).toBe(true)
    const { onA, onB } = both(alphaFirst, betaFirst)
    expect(onA.winner).toBe('remote')
    expect(onB.winner).toBe('local')
    expect(onA.record?.body).toEqual({ text: 'beta' })
    expect(onA.record).toEqual(onB.record)
    expect(onA.conflictCopy?.body).toEqual({ text: 'alpha' })
    expect(onA.conflictCopy).toEqual(onB.conflictCopy)
  })

  it('equal vectors: a difference only in a field other than the body still counts as concurrent', () => {
    const at = '2030-01-09T10:00:00Z'
    const a = rec({ versions: V, revision: 3, updatedAt: at, orderNote: 'note a' })
    const b = rec({ versions: V, revision: 3, updatedAt: at, orderNote: 'note b' })
    const { onA, onB } = both(a, b)
    expect(onA.winner).not.toBe('none')
    expect(onA.record).toEqual(onB.record)
    mergeEntry(onA.record, V)
    expect(onA.record?.meta.orderNote).toBe('note b')
    expect(onA.conflictCopy?.meta.orderNote).toBe('note a')
  })

  it('equal vectors: a live record beats a tombstone, which is dropped, on both sides', () => {
    const live = rec({ versions: V, revision: 3, updatedAt: '2030-01-09T09:00:00Z' }, { text: 'kept' })
    const tomb = rec({ versions: V, revision: 3, updatedAt: '2030-01-09T11:00:00Z', deleted: true })
    const { onA, onB } = both(tomb, live)
    expect(onA.winner).toBe('remote')
    expect(onB.winner).toBe('local')
    expect(onA.record).toEqual(onB.record)
    expect(onA.record?.meta.deleted).toBe(false)
    mergeEntry(onA.record, V)
    expect(onA.record?.body).toEqual({ text: 'kept' })
    expect(onA.conflictCopy).toBeNull()
    expect(onB.conflictCopy).toBeNull()
  })

  it('once both sides hold the winner they are equal and merge gives none', () => {
    const a = rec({ versions: V, revision: 3, updatedAt: '2030-01-09T10:00:00Z' }, { text: 'text a' })
    const b = rec({ versions: V, revision: 3, updatedAt: '2030-01-09T11:00:00Z' }, { text: 'text b' })
    const { onA, onB } = both(a, b)
    const heldByA = onA.record
    const heldByB = onB.record
    expect(heldByA).not.toBeNull()
    expect(heldByB).not.toBeNull()
    if (heldByA === null || heldByB === null) return
    const again = mergeDrafts(structuredClone(heldByA), structuredClone(heldByB), NOW, () => 'new-2')
    expect(again.winner).toBe('none')
    expect(again.conflictCopy).toBeNull()
    expect(again.record).toEqual(heldByA)
  })
})
