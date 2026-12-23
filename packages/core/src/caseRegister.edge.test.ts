// Hard edge cases of the case register, written from CASE_REGISTER_PLAN.md (sections 2 and 4) and the contract
// comments in caseTypes.ts, caseState.ts and caseMerge.ts. Every name, date and fact here is invented.
import { describe, expect, it } from 'vitest'
import { AT, LATER, caseRecordOf, entryOf, factOf, orderOf, personOf, versionOf } from './caseFixtures'
import { caseOverLimit, mergeCaseRecords as merge } from './caseMerge'
import { entryState, readCaseRecord, readVersion, sameContent } from './caseState'
import type { CaseEntry, CaseRecord, CaseVersion, OrderContent } from './caseTypes'

// Three devices whose clocks disagree by hours about the same afternoon. dev-c's clock reads exactly what dev-b's
// reads on the same millisecond.
const clockAhead = '2031-05-02T18:30:00.000Z'
const clockBehind = '2031-05-02T02:15:00.000Z'
const sameMs = clockBehind

const versionIdsOf = (entry: CaseEntry): string[] =>
  entry.versions.map((one) => readVersion(one)?.id ?? 'unreadable')

/** One entry with count versions in a chain: v0 is the first, v1 follows v0 and so on. */
const chainOf = (entryId: string, count: number, text: string): CaseEntry =>
  entryOf(entryId, ...Array.from({ length: count }, (_, i) => versionOf(`v${i}`, i === 0
    ? { content: factOf(text) }
    : { content: factOf(`${text} Mark ${i}.`), reason: 'later', after: [`v${i - 1}`] })))

describe('merge with clocks that disagree (plan 4.7)', () => {
  // Plan 4.7: "Merging two copies of a case record is the union of their versions, entry by entry, by version id, and
  // the union of `people`. It gives the same result in any order and changes nothing when repeated. No conflict copy
  // of a case is ever made and no clock is consulted."
  const shared = versionOf('v1', { content: factOf('The gate was locked.'), approvedAt: clockBehind, device: 'dev-b' })
  const ahead = caseRecordOf({
    name: { value: 'Quill 2031', at: clockAhead, device: 'dev-a' },
    entries: [entryOf('e1', shared, versionOf('v2', { content: factOf('The gate was locked by order.'),
      reason: 'corrected', after: ['v1'], approvedAt: clockAhead, device: 'dev-a' }))],
  })
  const behind = caseRecordOf({
    name: { value: 'Quill 2031', at: clockBehind, device: 'dev-b' },
    entries: [entryOf('e1', shared, versionOf('w2', { content: factOf('The gate was locked for two days.'),
      reason: 'corrected', after: ['v1'], approvedAt: clockBehind, device: 'dev-b' }))],
  })
  const sameMillisecond = caseRecordOf({
    name: { value: 'Quill 2031', at: clockBehind, device: 'dev-c' },
    entries: [entryOf('e1', shared, versionOf('x2', { content: factOf('The gate was locked at noon.'),
      reason: 'corrected', after: ['v1'], approvedAt: sameMs, device: 'dev-c' }))],
  })

  it('gives one record in any order, changes nothing when repeated and loses no version', () => {
    const orders = [
      [ahead, behind, sameMillisecond], [ahead, sameMillisecond, behind], [behind, ahead, sameMillisecond],
      [behind, sameMillisecond, ahead], [sameMillisecond, ahead, behind], [sameMillisecond, behind, ahead],
    ] as const
    const results: CaseRecord[] = orders.map(([x, y, z]) => merge(merge(x, y), z))
    const first = results[0]!
    for (const result of results.slice(1)) expect(result).toEqual(first)
    expect(merge(first, first)).toEqual(first)
    expect(merge(first, behind)).toEqual(first)
    expect(versionIdsOf(first.entries[0]!).sort()).toEqual(['v1', 'v2', 'w2', 'x2'])
    const state = entryState(first.entries[0]!)
    expect(state.kind).toBe('conflict')
    if (state.kind === 'conflict') expect(state.versions.map((one) => one.id)).toEqual(['v2', 'w2', 'x2'])
  })

  // Plan 4.3: "The version in force is the one that no other version follows. Clocks decide nothing here."
  it('keeps a version in force though its clock reads hours behind its parent, and at the same millisecond', () => {
    const aheadParent = versionOf('v1', { approvedAt: clockAhead, device: 'dev-a' })
    const behindEdit = versionOf('v2', { content: factOf('The gate was locked for two days.'), reason: 'corrected',
      after: ['v1'], approvedAt: clockBehind, device: 'dev-b' })
    expect(entryState(entryOf('e1', aheadParent, behindEdit))).toEqual({ kind: 'usable', version: behindEdit })

    const behindParent = versionOf('v1', { approvedAt: clockBehind, device: 'dev-b' })
    const sameInstant = versionOf('w2', { content: factOf('The gate was locked at noon.'), reason: 'corrected',
      after: ['v1'], approvedAt: clockBehind, device: 'dev-b' })
    expect(entryState(entryOf('e1', behindParent, sameInstant))).toEqual({ kind: 'usable', version: sameInstant })
  })
})

describe('deleted on one device, edited on another (plan 4.3 and 4.7)', () => {
  // Plan 4.7: "Two versions in force for one entry is a **conflict**, with two exceptions: two versions with identical
  // content count as one, and two withdrawals count as one. A withdrawal against an edit is a conflict."
  // So the expected result is a conflict: the withdrawal and the edit both stand in force, every version stays, and
  // neither side wins. The advocate settles it by picking one or typing a third version that follows both (4.7).
  const first = versionOf('v1', { content: factOf('The gate was locked.'), approvedAt: clockBehind, device: 'dev-b' })
  const withdrawal = versionOf('v2', { content: factOf('The gate was locked.'), reason: 'withdrawn', after: ['v1'],
    approvedAt: clockAhead, device: 'dev-a' })
  const edit = versionOf('w2', { content: factOf('The gate was locked for two days.'), reason: 'corrected',
    after: ['v1'], approvedAt: clockBehind, device: 'dev-b' })
  const deletedThere = caseRecordOf({ entries: [entryOf('e1', first, withdrawal)] })
  const editedThere = caseRecordOf({ entries: [entryOf('e1', first, edit)] })

  it('keeps all three versions and makes the entry a conflict, in either merge order', () => {
    for (const both of [merge(deletedThere, editedThere), merge(editedThere, deletedThere)]) {
      const entry = both.entries[0]!
      expect(versionIdsOf(entry).sort()).toEqual(['v1', 'v2', 'w2'])
      const state = entryState(entry)
      expect(state.kind).toBe('conflict')
      if (state.kind === 'conflict') expect(state.versions.map((one) => one.id)).toEqual(['v2', 'w2'])
    }
  })

  it('reads a hand-merged withdrawal against an edit as a conflict and never as a winner', () => {
    const state = entryState(entryOf('e1', first, withdrawal, edit))
    expect(state.kind).toBe('conflict')
    if (state.kind === 'conflict') expect(state.versions.map((one) => one.id)).toEqual(['v2', 'w2'])
    expect(entryState(entryOf('e1', first, withdrawal)).kind).toBe('withdrawn')
    expect(entryState(entryOf('e1', first, edit)).kind).toBe('usable')
  })
})

describe('five hundred entries with several versions each (plan 4.10)', () => {
  it('reads and states 500 entries of five versions inside a second each and loses no version', () => {
    const entries = Array.from({ length: 500 }, (_, i) => chainOf(`e${i}`, 5, `Fact ${i} about the gate.`))
    const record = caseRecordOf({ entries })
    const readStart = performance.now()
    const read = readCaseRecord(JSON.parse(JSON.stringify(record)) as unknown)
    const readMs = performance.now() - readStart
    expect(read).not.toBeNull()
    expect(read?.entries).toHaveLength(500)
    expect(readMs).toBeLessThan(1000)

    const stateStart = performance.now()
    let usable = 0
    let versions = 0
    for (const entry of record.entries) {
      versions += entry.versions.length
      const state = entryState(entry)
      if (state.kind === 'usable' && state.version.id === 'v4') usable += 1
    }
    const stateMs = performance.now() - stateStart
    expect(usable).toBe(500)
    expect(versions).toBe(2500)
    expect(stateMs).toBeLessThan(1000)

    const versionStart = performance.now()
    let readCount = 0
    for (const entry of record.entries) {
      for (const raw of entry.versions) if (readVersion(raw) !== null) readCount += 1
    }
    const versionMs = performance.now() - versionStart
    expect(readCount).toBe(2500)
    expect(versionMs).toBeLessThan(1000)
  })

  it('merges two 500-entry records of five versions each inside a second and keeps every version', () => {
    const versions = Array.from({ length: 5 }, (_, i) => versionOf(`v${i}`, i === 0
      ? { content: factOf('The gate was locked.') }
      : { content: factOf(`The gate was locked. Mark ${i}.`), reason: 'later', after: [`v${i - 1}`] }))
    const older = caseRecordOf({ entries: Array.from({ length: 500 }, (_, i) => entryOf(`e${i}`, ...versions.slice(0, 4))) })
    const newer = caseRecordOf({ entries: Array.from({ length: 500 }, (_, i) => entryOf(`e${i}`, ...versions)) })
    const start = performance.now()
    const both = merge(older, newer)
    const ms = performance.now() - start
    expect(ms).toBeLessThan(1000)
    expect(both.entries).toHaveLength(500)
    expect(both.entries.every((entry) => entry.versions.length === 5)).toBe(true)
    expect(both.entries.reduce((total, entry) => total + entry.versions.length, 0)).toBe(2500)
    expect(both.entries.every((entry) => entryState(entry).kind === 'usable')).toBe(true)
  })

  // Plan 4.10: "At most 500 entries in a case and 50 versions of one entry."
  it('holds the limits at exactly 500 entries and 50 versions, and reports the counts past them', () => {
    const chain = Array.from({ length: 50 }, (_, i) => versionOf(`v${i}`, i === 0
      ? { content: factOf('The gate was locked.') }
      : { content: factOf(`The gate was locked. Mark ${i}.`), reason: 'later', after: [`v${i - 1}`] }))
    const atLimit = caseRecordOf({ entries: Array.from({ length: 500 }, (_, i) => entryOf(`e${i}`, ...chain)) })
    expect(caseOverLimit(atLimit)).toBeNull()
    const oneMoreEntry = caseRecordOf({ entries: [...atLimit.entries, entryOf('e500', chain[0]!)] })
    expect(caseOverLimit(oneMoreEntry)).toEqual({ entries: 501, longest: 50 })
    const oneMoreVersion = caseRecordOf({ entries: [entryOf('e1', ...chain,
      versionOf('v50', { content: factOf('One more.'), reason: 'later', after: ['v49'] }))] })
    expect(caseOverLimit(oneMoreVersion)).toEqual({ entries: 1, longest: 51 })
  })
})

describe('Devanagari-only and empty strings (plan 2 rule 2 and 4.3)', () => {
  const HINDI_TEXT = 'दुकान को मुहर लगाई गई थी।'
  const HINDI_TITLE = 'ज़ोरवान क्विल की अर्जी'
  const HINDI_NAME = 'मिरेल टंडाकर'

  it('keeps Hindi-only titles, texts and names without a Latin letter or a changed code point', () => {
    for (const text of [HINDI_TEXT, HINDI_TITLE, HINDI_NAME]) expect(/[A-Za-z]/.test(text)).toBe(false)
    const hindiText = versionOf('v1', { content: factOf(HINDI_TEXT), source: { kind: 'paper', draftId: 'd1', title: HINDI_TITLE } })
    expect(readVersion(hindiText)).toEqual(hindiText)
    expect(entryState(entryOf('e1', hindiText))).toEqual({ kind: 'usable', version: hindiText })
    const record = caseRecordOf({
      name: { value: `${HINDI_NAME} २०३१`, at: AT, device: 'dev-a' },
      people: [personOf('p1', HINDI_NAME, ['मिरेल', 'ज़ोरवान क्विल'])],
      entries: [entryOf('e1', hindiText)],
    })
    expect(readCaseRecord(JSON.parse(JSON.stringify(record)) as unknown)).toEqual(record)
    expect(sameContent(factOf(HINDI_TEXT), factOf(HINDI_TEXT))).toBe(true)
    // A nukta is part of the word: the two spellings are different texts, not the same item.
    expect(sameContent(factOf('ज़ोरवान'), factOf('जोरवान'))).toBe(false)
  })

  it('reads an empty text, a whitespace-only text and an empty source title as shape-valid and usable', () => {
    // caseState.ts readVersion: "The version when every field is of the contract's shape, else null." entryState's
    // unreadable list is fixed: any version unreadable, a parent missing, a circle, an id twice with different
    // content, or no version. An empty string is still a string, so it is not on that list.
    const empty = versionOf('v1', { content: factOf('') })
    const spaced = versionOf('v1', { content: factOf('   ') })
    const newlines = versionOf('v1', { content: factOf('\n\t ') })
    const bareTitle = versionOf('v1', { source: { kind: 'paper', draftId: 'd1', title: '' } })
    const spacedTitle = versionOf('v1', { source: { kind: 'paper', draftId: 'd1', title: '   ' } })
    for (const one of [empty, spaced, newlines, bareTitle, spacedTitle]) {
      expect(readVersion(one)).toEqual(one)
      expect(entryState(entryOf('e1', one))).toEqual({ kind: 'usable', version: one })
    }
    const record = caseRecordOf({ entries: [entryOf('e1', empty), entryOf('e2', spaced), entryOf('e3', bareTitle)] })
    expect(readCaseRecord(JSON.parse(JSON.stringify(record)) as unknown)).toEqual(record)
  })

  it('refuses an empty or blank who and where where the contract needs them', () => {
    // caseTypes.ts CaseVersion.by: "admitted: who admitted it and where, both needed. other_side_says: who says it.
    // Otherwise null."
    const admittedWithBlankWho = versionOf('v1', { standing: 'admitted', by: { who: '', where: 'Counter-affidavit, para 4' } })
    const admittedWithBlankWhere = versionOf('v1', { standing: 'admitted', by: { who: 'Invented witness', where: '' } })
    const admittedWithSpaces = versionOf('v1', { standing: 'admitted', by: { who: '   ', where: '   ' } })
    const admittedWithNothing = versionOf('v1', { standing: 'admitted' })
    const oursWithBy = versionOf('v1', { by: { who: 'Invented witness', where: 'Para 4' } })
    for (const bad of [admittedWithBlankWho, admittedWithBlankWhere, admittedWithSpaces, admittedWithNothing, oursWithBy]) {
      expect(readVersion(bad)).toBeNull()
      expect(entryState(entryOf('e1', bad))).toEqual({ kind: 'unreadable' })
    }
    const otherSays = versionOf('v1', { standing: 'other_side_says', by: { who: 'Invented defendant', where: '' } })
    expect(readVersion(otherSays)).toEqual(otherSays)
    expect(entryState(entryOf('e1', otherSays))).toEqual({ kind: 'usable', version: otherSays })
    const otherSaysWithBlankWho = versionOf('v1', { standing: 'other_side_says', by: { who: ' ', where: 'Para 2' } })
    expect(readVersion(otherSaysWithBlankWho)).toBeNull()
  })

  it('holds reason and after to their contract: null and empty on the first version only', () => {
    // caseTypes.ts: reason "null on the first version only"; after "empty on the first version only".
    const first = versionOf('v1')
    expect(readVersion(first)).toEqual(first)
    const later = versionOf('v2', { content: factOf('It was sealed in May.'), reason: 'corrected', after: ['v1'] })
    expect(readVersion(later)).toEqual(later)
    const noReason = versionOf('v2', { after: ['v1'] })
    const noParent = versionOf('v2', { reason: 'corrected' })
    const withdrawnNoParent = versionOf('v2', { reason: 'withdrawn' })
    const strangeReason = versionOf('v2', { reason: 'latest' as unknown as CaseVersion['reason'], after: ['v1'] })
    for (const bad of [noReason, noParent, withdrawnNoParent, strangeReason]) {
      expect(readVersion(bad)).toBeNull()
      expect(entryState(entryOf('e1', bad))).toEqual({ kind: 'unreadable' })
    }
  })

  it('reads a blank case name and refuses a record with an unknown key or another schema version', () => {
    // caseTypes.ts decision 5: a deleted case "holds no entries, people or papers and a blank name".
    const blank = caseRecordOf({ name: { value: '', at: AT, device: 'dev-a' }, deleted: true })
    expect(readCaseRecord(JSON.parse(JSON.stringify(blank)) as unknown)).toEqual(blank)
    expect(readCaseRecord({ ...blank, extra: 1 })).toBeNull()
    expect(readCaseRecord({ ...blank, schemaVersion: 2 })).toBeNull()
    expect(readCaseRecord({ ...blank, deleted: 'yes' })).toBeNull()
    expect(readCaseRecord({ ...blank, entries: [{}] })).toBeNull()
    expect(readCaseRecord({ ...blank, people: [{ id: 'p1', name: 'Zorvan Quill', aliases: [], kind: 'party', hide: 'no' }] })).toBeNull()
  })
})

describe('rules the existing tests leave out (plan 4.2, 4.3 and 4.7)', () => {
  // Plan 4.7: "no clock is consulted"; caseTypes.ts decision 4: the later change wins. Merge order is not a clock.
  it('keeps the name of the later change whatever order the records are merged in', () => {
    const ahead = caseRecordOf({ name: { value: 'Zorvan Quill 2031', at: clockAhead, device: 'dev-a' } })
    const behind = caseRecordOf({ name: { value: 'Quill 2031', at: clockBehind, device: 'dev-b' } })
    expect(merge(ahead, behind).name).toEqual({ value: 'Zorvan Quill 2031', at: clockAhead, device: 'dev-a' })
    expect(merge(behind, ahead).name).toEqual({ value: 'Zorvan Quill 2031', at: clockAhead, device: 'dev-a' })
    expect(merge(ahead, behind)).toEqual(merge(behind, ahead))
  })

  // caseTypes.ts decision 4: "The later change wins; ties go to the greater device, then the greater value."
  it('breaks a tie on the same millisecond by the greater device, then the greater value', () => {
    const low = caseRecordOf({ name: { value: 'Zorvan Quill 2031', at: AT, device: 'dev-a' } })
    // The greater device wins even when its value is the smaller one.
    const highDevice = caseRecordOf({ name: { value: 'A Quill 2031', at: AT, device: 'dev-b' } })
    const highValue = caseRecordOf({ name: { value: 'Zorvan Quill 2031', at: AT, device: 'dev-a' } })
    expect(merge(low, highDevice).name).toEqual({ value: 'A Quill 2031', at: AT, device: 'dev-b' })
    expect(merge(highDevice, low).name).toEqual({ value: 'A Quill 2031', at: AT, device: 'dev-b' })
    expect(merge(low, highValue).name).toEqual({ value: 'Zorvan Quill 2031', at: AT, device: 'dev-a' })
  })

  // caseMerge.ts: "Pure; no clock, no limit." The record given is never changed.
  it('leaves both records given exactly as they were', () => {
    const left = caseRecordOf({ entries: [entryOf('e1', versionOf('v1'))], people: [personOf('p1', 'Zorvan Quill', ['Quill'])] })
    const right = caseRecordOf({ entries: [entryOf('e2', versionOf('w1'))], people: [personOf('p2', 'मिरेल टंडाकर', ['मिरेल'])] })
    const leftBefore = structuredClone(left)
    const rightBefore = structuredClone(right)
    const both = merge(left, right)
    expect(left).toEqual(leftBefore)
    expect(right).toEqual(rightBefore)
    expect(both).not.toBe(left)
    expect(both).not.toBe(right)
  })

  // Plan 4.7: "the union of their versions, entry by entry, by version id". One id with the same content is one version.
  it('keeps one copy of a version both sides hold with the same content', () => {
    const edit = versionOf('v2', { content: factOf('It was sealed in May.'), reason: 'corrected', after: ['v1'] })
    const one = (): CaseRecord => caseRecordOf({ entries: [entryOf('e1', versionOf('v1'), edit)] })
    const both = merge(one(), one())
    expect(both.entries).toHaveLength(1)
    expect(versionIdsOf(both.entries[0]!).sort()).toEqual(['v1', 'v2'])
    const state = entryState(both.entries[0]!)
    expect(state.kind).toBe('usable')
    if (state.kind === 'usable') expect(state.version.id).toBe('v2')
  })

  // Plan 4.7: "the union of `people`"; "`people` only grows by merging."
  it('unions people with every spelling and every hidden-word change once', () => {
    const hideA = { id: 'h1', value: true, after: [], at: AT, device: 'dev-a' }
    const hideB = { id: 'h2', value: false, after: ['h1'], at: LATER, device: 'dev-b' }
    const left = caseRecordOf({ people: [{ ...personOf('p1', 'Zorvan Quill', ['Quill']), hide: [hideA] }] })
    const right = caseRecordOf({ people: [{ ...personOf('p1', 'Zorvan Quill', ['Quill', 'ज़ोरवान क्विल']), hide: [hideB] }] })
    const both = merge(left, right)
    expect(both.people).toHaveLength(1)
    const person = both.people[0]!
    expect(person.aliases).toHaveLength(2)
    expect(new Set(person.aliases)).toEqual(new Set(['Quill', 'ज़ोरवान क्विल']))
    expect(person.hide.map((change) => change.id).sort()).toEqual(['h1', 'h2'])
    expect(merge(right, left)).toEqual(both)
  })

  // Plan 4.2: "'Delete this case' removes the record and every link to it on all devices after one confirmation that
  // names what goes." caseTypes.ts decision 5: "Deleted wins over every edit in a merge, and the merged record holds no
  // entries, people or papers and a blank name."
  it('lets a deleted case beat an edit on another device and does not bring it back', () => {
    const gone = caseRecordOf({ deleted: true, name: { value: '', at: AT, device: 'dev-a' } })
    const edited = caseRecordOf({
      name: { value: 'Zorvan Quill 2031', at: LATER, device: 'dev-b' },
      entries: [entryOf('e1', versionOf('v1'), versionOf('v2', { content: factOf('It was sealed in May.'),
        reason: 'corrected', after: ['v1'] }))],
      people: [personOf('p1', 'Zorvan Quill')],
      papers: [{ draftId: 'd1', title: { value: 'Invented petition', at: AT, device: 'dev-a' }, purpose: null, filed: [] }],
    })
    for (const both of [merge(gone, edited), merge(edited, gone)]) {
      expect(both).toMatchObject({ id: 'd1', deleted: true, entries: [], people: [], papers: [], name: { value: '' } })
    }
    expect(merge(merge(gone, edited), edited)).toMatchObject({ deleted: true, entries: [], people: [], papers: [],
      name: { value: '' } })
  })

  // caseMerge.ts: "Union of entries, versions, people, papers and changes by id, each list in id order."
  it('puts entries, versions and people in id order whatever order they arrive in', () => {
    const v1 = versionOf('v1')
    const v2 = versionOf('v2', { content: factOf('It was sealed in May.'), reason: 'corrected', after: ['v1'] })
    const left = caseRecordOf({
      entries: [entryOf('e2', v2, v1), entryOf('e3', versionOf('z9'))],
      people: [personOf('p2', 'मिरेल टंडाकर'), personOf('p1', 'Zorvan Quill')],
    })
    const right = caseRecordOf({ entries: [entryOf('e1', versionOf('a1'))], people: [personOf('p0', 'Quill')] })
    const both = merge(left, right)
    expect(both.entries.map((entry) => entry.id)).toEqual(['e1', 'e2', 'e3'])
    expect(both.entries[1]?.versions.map((one) => readVersion(one)?.id)).toEqual(['v1', 'v2'])
    expect(both.people.map((person) => person.id)).toEqual(['p0', 'p1', 'p2'])
    expect(merge(right, left)).toEqual(both)
  })

  // Plan 4.3: a version that names a parent missing from the history makes the entry unreadable, and so does a
  // circle; a version received twice is one version when every field is the same.
  it('calls a version that follows itself a circle, and a copy with reordered keys the same version', () => {
    const selfFollow = versionOf('v1', { content: factOf('It was sealed in May.'), reason: 'later', after: ['v1'] })
    expect(readVersion(selfFollow)).toEqual(selfFollow)
    expect(entryState(entryOf('e1', selfFollow))).toEqual({ kind: 'unreadable' })

    const v1 = versionOf('v1')
    const reordered = Object.fromEntries(Object.entries(v1).reverse()) as unknown as CaseVersion
    expect(readVersion(reordered)).toEqual(v1)
    expect(entryState(entryOf('e1', v1, reordered))).toEqual({ kind: 'usable', version: v1 })
  })

  // Plan 4.3: "The version in force is the one that no other version follows." Plan 2 rule 6: "older versions stay".
  it('keeps a version that follows a withdrawal in force and keeps every older version', () => {
    const v1 = versionOf('v1', { content: factOf('The gate was locked.') })
    const withdrawn = versionOf('w2', { content: factOf('The gate was locked.'), reason: 'withdrawn', after: ['v1'] })
    const revised = versionOf('v3', { content: factOf('The gate was opened.'), reason: 'later', after: ['w2'] })
    const entry = entryOf('e1', v1, withdrawn, revised)
    expect(entryState(entry)).toEqual({ kind: 'usable', version: revised })
    expect(entry.versions.map((one) => readVersion(one)?.id)).toEqual(['v1', 'w2', 'v3'])
  })

  // Plan 4.3: an order holds "whether it is interim or final and its state: in force, stayed, modified or set aside".
  // Plan 4.7: "two versions with identical content count as one"; different content in force is a conflict.
  it('calls two order versions that differ only in state a conflict and counts identical orders as one', () => {
    const order = orderOf('Seal the shop.')
    const first = versionOf('a0', { content: order })
    const edit = (id: string, state: OrderContent['state'], after = 'a0', reason: CaseVersion['reason'] = 'varied_by_order') =>
      versionOf(id, { content: { ...order, state }, reason, after: [after] })
    const stayedOrder: OrderContent = { ...order, state: 'stayed' }
    const modifiedOrder: OrderContent = { ...order, state: 'modified' }
    expect(sameContent(stayedOrder, modifiedOrder)).toBe(false)
    const conflict = entryState(entryOf('e1', first, edit('z9', 'stayed'), edit('a1', 'modified')))
    expect(conflict.kind).toBe('conflict')
    if (conflict.kind === 'conflict') expect(conflict.versions.map((one) => one.id)).toEqual(['a1', 'z9'])
    const identical = entryState(entryOf('e1', first, edit('z9', 'stayed'), edit('a1', 'stayed')))
    expect(identical).toEqual({ kind: 'usable', version: edit('a1', 'stayed') })
  })
})
