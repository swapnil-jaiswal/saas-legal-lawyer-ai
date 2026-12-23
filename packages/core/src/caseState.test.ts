// C2a-1: what a stored entry is worth.
import { describe, expect, it } from 'vitest'
import { AT, caseRecordOf, entryOf, factOf, versionOf } from './caseFixtures'
import { changesInForce, entryState, readCaseRecord, readVersion, sameContent } from './caseState'

const v1 = versionOf('v1')
const next = (id: string, text: string, after = ['v1']) => versionOf(id, { content: factOf(text), reason: 'corrected', after })
const gone = (id: string) => versionOf(id, { reason: 'withdrawn', after: ['v1'] })

describe('entryState', () => {
  it('gives the one version no other follows', () => {
    expect(entryState(entryOf('e', next('v2', 'It was sealed in May.'), v1))).toMatchObject({ kind: 'usable', version: { id: 'v2' } })
    expect(entryState(entryOf('e', v1, gone('v2'))).kind).toBe('withdrawn')
  })
  it('never falls back to an older version when any version is damaged', () => {
    for (const bad of [{ ...next('v2', 'x'), standing: 'sure' }, { id: 'v2' }, null, { ...next('v2', 'x'), added: 1 }, next('v2', 'x', ['missing'])]) {
      expect(entryState(entryOf('e', v1, bad))).toEqual({ kind: 'unreadable' })
    }
    expect(entryState(entryOf('e'))).toEqual({ kind: 'unreadable' })
    expect(entryState(entryOf('e', next('a', 'x', ['b']), next('b', 'x', ['a'])))).toEqual({ kind: 'unreadable' })
    expect(entryState(entryOf('e', v1, versionOf('v1', { content: factOf('Other words.') })))).toEqual({ kind: 'unreadable' })
  })
  it('calls two different edits, and a withdrawal against an edit, a conflict', () => {
    expect(entryState(entryOf('e', v1, next('v2', 'One.'), next('v3', 'Two.')))).toMatchObject({ kind: 'conflict', versions: [{ id: 'v2' }, { id: 'v3' }] })
    expect(entryState(entryOf('e', v1, next('v2', 'One.'), gone('v3'))).kind).toBe('conflict')
  })
  it('counts identical edits, and two withdrawals, as one', () => {
    expect(entryState(entryOf('e', v1, next('v3', 'One.'), { ...next('v2', 'One.'), device: 'dev-b' }))).toMatchObject({ kind: 'usable', version: { id: 'v2' } })
    expect(entryState(entryOf('e', v1, gone('v2'), gone('v3'))).kind).toBe('withdrawn')
  })
})

describe('reading', () => {
  it('reads a version of the contract and nothing else', () => {
    expect(readVersion(v1)).toEqual(v1)
    expect(readVersion({ ...v1, content: { kind: 'rumour', text: 'x' } })).toBeNull()
  })
  it('keeps a damaged version inside a readable record exactly as received', () => {
    const record = caseRecordOf({ entries: [entryOf('e', v1, { odd: true })] })
    expect(readCaseRecord(JSON.parse(JSON.stringify(record)))).toEqual(record)
    expect(readCaseRecord({ meta: { id: 'x' } })).toBeNull()
  })
  it('compares content and finds changes in force', () => {
    expect(sameContent(factOf('A.'), factOf('A.'))).toBe(true)
    expect(sameContent(factOf('A.'), factOf('A.', '2031-01-01'))).toBe(false)
    const change = (id: string, after: string[]) => ({ id, value: true, after, at: AT, device: 'dev-a' })
    expect(changesInForce([change('c', ['a']), change('b', ['a']), change('a', [])]).map((one) => one.id)).toEqual(['b', 'c'])
  })
})
