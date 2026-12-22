// C7: the paper list of a case.
import { describe, expect, it } from 'vitest'
import { AT, caseRecordOf, entryOf, factOf, linkOf, matterOf, paperFact, paperOf, stampOf, versionOf } from './caseFixtures'
import { mergeCaseRecords } from './caseMerge'
import { filedMarkOf, paperRows, setFiledMark, setPurpose } from './casePapers'

const linked = { caseLink: { root: 'd1', sourceDraftId: 'd1' } }

describe('the paper list', () => {
  it('shows the paper’s own relief and an empty purpose until one is typed', () => {
    const all = [paperOf('d1', matterOf({ reliefSought: 'Open  the shop.' })), paperOf('d2', matterOf(linked), { status: 'filed' })]
    expect(paperRows(caseRecordOf(), all)).toMatchObject([{ draftId: 'd1', state: 'being_drafted', relief: 'Open  the shop.', purpose: '', filed: 'not_set' },
      { draftId: 'd2', state: 'filed' }])
    expect(paperRows(setPurpose(caseRecordOf(), 'd1', 'Invented paper d1', 'To open the shop', stampOf()), all)[0]?.purpose).toBe('To open the shop')
  })
  it('shows a copy under its original and a removed paper as removed', () => {
    const copy = paperOf('c1', matterOf(linked), { title: 'Invented paper d2 (conflict copy)' })
    const record = caseRecordOf({ papers: [{ draftId: 'old', title: { value: 'Invented old paper', at: AT, device: 'dev-a' }, purpose: null, filed: [] }] })
    const rows = paperRows(record, [paperOf('d1'), paperOf('d2', matterOf(linked)), copy])
    expect(rows.map((row) => [row.draftId, row.state, row.copies])).toEqual([['d1', 'being_drafted', []], ['d2', 'being_drafted', ['c1']], ['old', 'removed', []]])
  })
  it('lets "changed after download" win when two devices disagree, and a later mark follow both', () => {
    const base = caseRecordOf()
    const both = mergeCaseRecords(setFiledMark(base, 'd1', 'T', 'as_it_stands', stampOf('a')), setFiledMark(base, 'd1', 'T', 'changed_after_download', stampOf('b')))
    expect(filedMarkOf(both, 'd1')).toBe('changed_after_download')
    expect(filedMarkOf(setFiledMark(both, 'd1', 'T', 'as_it_stands', stampOf('c')), 'd1')).toBe('as_it_stands')
  })
  it('names a filed paper that holds words since corrected', () => {
    const v1 = versionOf('v1', { content: factOf('Old.') })
    const record = caseRecordOf({ entries: [entryOf('e1', v1, versionOf('v2', { content: factOf('New.'), reason: 'corrected', after: ['v1'] }))] })
    const body = matterOf({ facts: [paperFact('f1', 'Old.')], caseRegister: { version: 1, state: 'in', links: [linkOf('f1', 'e1', v1)] } })
    expect(paperRows(record, [paperOf('d1', body, { status: 'filed' })])[0]?.holdsCorrected).toBe(true)
    expect(paperRows(record, [paperOf('d1', body)])[0]?.holdsCorrected).toBe(false)
  })
})
