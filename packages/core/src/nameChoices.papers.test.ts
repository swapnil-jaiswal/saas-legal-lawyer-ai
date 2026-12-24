import { describe, expect, it } from 'vitest'
import { caseRecordOf } from '@arzi/core/caseFixtures'
import {
  emptyNameChoices, mergeNameChoices, nameChoicesOfRecord, readNameChoices, withConfirmedAlias, withWordChoice,
  type CaseNameChoices,
} from './nameChoices'

const AT = '2031-03-01T10:00:00.000Z'

describe('papers in the name choices item', () => {
  const withPapers = (): CaseNameChoices => ({
    caseId: 'c1',
    people: { p1: { words: { rao: { choice: 'ask', at: AT } }, confirmedAliases: [] } },
    papers: { m1: { rao: ['k1', 'k2'], das: ['k3'] }, m2: { rao: ['k4'] } },
  })

  it('reads an item with papers and keeps an item without it valid', () => {
    const item = withPapers()
    expect(readNameChoices(item)).toEqual(item)
    expect(readNameChoices({ caseId: 'c1', people: {} })).toEqual({ caseId: 'c1', people: {} })
  })

  it('is strict about the shape of papers', () => {
    expect(readNameChoices({ caseId: 'c1', people: {}, papers: [] })).toEqual({ caseId: 'c1', people: {} })
    expect(readNameChoices({ caseId: 'c1', people: {}, papers: { m1: ['k1'] } })).toEqual({ caseId: 'c1', people: {}, papers: {} })
    expect(readNameChoices({ caseId: 'c1', people: {}, papers: { m1: { rao: [1] } } }))
      .toEqual({ caseId: 'c1', people: {}, papers: { m1: { rao: [] } } })
    expect(readNameChoices({ caseId: 'c1', people: {}, papers: { '': { rao: ['k1'] } } })).toEqual({ caseId: 'c1', people: {}, papers: {} })
    expect(readNameChoices({ caseId: 'c1', people: {}, papers: { m1: { '': ['k1'] } } })).toEqual({ caseId: 'c1', people: {}, papers: { m1: {} } })
    expect(readNameChoices({ caseId: 'c1', people: {}, papers: { m1: ['k1'], m2: { rao: ['k2'] } } }))
      .toEqual({ caseId: 'c1', people: {}, papers: { m2: { rao: ['k2'] } } })
    expect(readNameChoices({ caseId: 'c1', people: {}, papers: { m1: { rao: ['k1'] } }, extra: true }))
      .toEqual({ caseId: 'c1', people: {}, papers: { m1: { rao: ['k1'] } }, extra: true })
  })

  it('is kept by a word choice and a confirmed alias', () => {
    const item = readNameChoices(withPapers())!
    expect(withWordChoice(item, 'p1', 'das', 'hide', AT).papers).toEqual(item.papers)
    expect(withConfirmedAlias(item, 'p1', 'Mira').papers).toEqual(item.papers)
  })

  it('joins the sentence keys when two devices merge', () => {
    const a: CaseNameChoices = { ...withPapers(), papers: { m1: { rao: ['k2', 'k1'] }, m2: { rao: ['k4'] } } }
    const b: CaseNameChoices = { ...withPapers(), papers: { m1: { rao: ['k3', 'k1'], das: ['k5'] } } }
    const merged = mergeNameChoices(a, b)
    expect(merged.papers).toEqual({
      m1: { das: ['k5'], rao: ['k1', 'k2', 'k3'] },
      m2: { rao: ['k4'] },
    })
  })

  it('does not add papers to an item that never had it', () => {
    const merged = mergeNameChoices(emptyNameChoices('c1'), null)
    expect(Object.keys(merged)).toEqual(['caseId', 'people'])
  })

  it('a deleted case empties its item and its papers', () => {
    const record = caseRecordOf({ deleted: true })
    const item = { ...withPapers(), caseId: record.id }
    expect(nameChoicesOfRecord(record, item)).toEqual(emptyNameChoices(record.id))
    expect(() => nameChoicesOfRecord(record, withPapers())).toThrow(TypeError)
  })
})
