// C3a-1: the order offer, the settled withdrawal and the writes to a deleted case.
import { describe, expect, it } from 'vitest'
import { caseRecordOf, entryOf, factOf, matterOf, stampOf, versionOf } from './caseFixtures'
import { addEntry, addVersion, offersFromPaper, settleEntry, withdrawEntry, type EntryInput } from './caseEntries'
import { entryState } from './caseState'

const input = (over: Partial<EntryInput> = {}): EntryInput => ({ content: factOf('The shop was sealed.'), standing: 'ours', by: null,
  source: { kind: 'typed', document: 'Counter-affidavit', date: null, paragraph: '4', page: '2' }, ...over })

describe('the impugned order offered from a paper', () => {
  it('does not guess the finality or the state of the impugned order', () => {
    const [offer] = offersFromPaper(matterOf({ facts: [], chronology: [],
      impugnedOrder: { text: 'Seal it.', date: null, authority: 'Court', reference: '' } }))
    expect(offer?.content).toMatchObject({ finality: 'not_known', state: 'not_known' })
  })
})

describe('settling by choosing the withdrawn side', () => {
  it('keeps the entry withdrawn when the withdrawn version is chosen with another reason', () => {
    const v1 = versionOf('v1', { content: factOf('A.') })
    const gone = versionOf('w', { content: factOf('A.'), reason: 'withdrawn', after: ['v1'] })
    const edit = versionOf('v2', { content: factOf('B.'), reason: 'corrected', after: ['v1'] })
    const r = settleEntry(caseRecordOf({ entries: [entryOf('e1', v1, gone, edit)] }), 'e1', gone, 'corrected', stampOf())
    expect(r.ok && entryState(r.record.entries[0]!).kind).toBe('withdrawn')
  })
})

describe('writes to a deleted case', () => {
  const deleted = caseRecordOf({ deleted: true, entries: [entryOf('e1', versionOf('v1'))] })

  it('refuses every entry write with deleted and writes nothing', () => {
    expect(addEntry(deleted, input(), stampOf())).toEqual({ ok: false, problem: 'deleted' })
    expect(addVersion(deleted, 'e1', input(), 'later', stampOf())).toEqual({ ok: false, problem: 'deleted' })
    expect(withdrawEntry(deleted, 'e1', stampOf())).toEqual({ ok: false, problem: 'deleted' })
    expect(settleEntry(deleted, 'e1', input(), 'corrected', stampOf())).toEqual({ ok: false, problem: 'deleted' })
    expect(settleEntry(deleted, 'e1', versionOf('v2'), 'corrected', stampOf())).toEqual({ ok: false, problem: 'deleted' })
  })
})
